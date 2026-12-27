import {
  generateId,
  redactPII,
  sha256Hex,
  type ExperimentalArm,
  type GuardrailFinding,
  type OpenDGBLClient,
  type ScaffoldAuditRecord,
  type TimelineEvent,
} from '@opendgbl/core';
import {
  createLengthAndToneGuardrail,
  createPIIGuardrail,
  createSpoilerGuardrail,
  runGuardrailPipelineAsync,
} from './guardrails.js';
import type {
  ArmRoutingMode,
  Guardrail,
  HintBank,
  HintBankEntry,
  LLMProvider,
  PromptTemplate,
  ScaffoldContext,
  ScaffoldEngineOptions,
  ScaffoldResult,
  ScaffoldTurn,
} from './types.js';

export const DEFAULT_SOCRATIC_PROMPT_TEMPLATE: PromptTemplate = {
  id: 'socratic_dgbl_v1',
  version: '1.0.0',
  systemPrompt:
    'You are a Socratic learning tutor inside an educational game. Guide the learner with concise conceptual cues and open-ended questions. Never reveal exact answers, numeric solutions, or direct step-by-step spoilers.',
  buildUserPrompt(ctx: ScaffoldContext, sanitizedLearnerInput?: string): string {
    const parts: string[] = [
      `Level: ${ctx.levelId}`,
      `Requested scaffold level: ${ctx.intendedScaffoldLevel ?? ctx.hintStep ?? 1}`,
    ];
    if (ctx.gameState && Object.keys(ctx.gameState).length > 0) {
      parts.push(`Game state: ${JSON.stringify(ctx.gameState)}`);
    }
    if (sanitizedLearnerInput) {
      parts.push(`Learner question: ${sanitizedLearnerInput}`);
    } else {
      parts.push('Learner requested a hint without free-text input.');
    }
    return parts.join('\n');
  },
};

/**
 * Experimental scaffolding orchestrator enforcing strict 3-arm routing
 * (`control`, `static_hint`, `llm_adaptive`), multi-turn history tracking,
 * reload state hydration, budget/cooldown rate limiting, spoiler/pedagogy guardrails,
 * deterministic static fallback, and unified timeline fidelity logging.
 */
export class ScaffoldEngine {
  private readonly client: OpenDGBLClient;
  private readonly hintBank: HintBank;
  private readonly provider?: LLMProvider;
  private readonly promptTemplate: PromptTemplate;
  private readonly guardrails: Guardrail[];
  private readonly armRouting: Record<string, ArmRoutingMode>;
  private readonly controlMessage: string;
  private readonly defaultFallbackHint: string;
  private readonly staticModelId: string;
  private readonly modelParams?: ScaffoldEngineOptions['modelParams'];
  private readonly timeoutMs: number;
  private readonly maxHistoryTurns: number;
  private readonly maxScaffoldsPerLevel?: number;
  private readonly maxScaffoldsPerSession?: number;
  private readonly cooldownMs?: number;
  private readonly rateLimitMessage: string;
  private readonly scrubLearnerInputBeforeLLM: boolean;
  private readonly scrubLearnerInputInLocalLog: boolean;
  private readonly clock: () => number;
  private readonly rng?: () => number;

  private readonly hydratedSessions = new Set<string>();
  private readonly progressiveStepCounters = new Map<string, number>();
  private readonly historyByKey = new Map<string, ScaffoldTurn[]>();
  private readonly levelScaffoldCounts = new Map<string, number>();
  private readonly sessionScaffoldCounts = new Map<string, number>();
  private readonly lastScaffoldTimestampBySession = new Map<string, number>();

  constructor(options: ScaffoldEngineOptions) {
    this.client = options.client;
    this.hintBank = options.hintBank;
    this.provider = options.provider;
    this.promptTemplate = options.promptTemplate ?? DEFAULT_SOCRATIC_PROMPT_TEMPLATE;
    this.guardrails = options.guardrails ?? [
      createPIIGuardrail(),
      createSpoilerGuardrail(),
      createLengthAndToneGuardrail(),
    ];
    this.armRouting = {
      control: 'control',
      static_hint: 'static_hint',
      llm_adaptive: 'llm_adaptive',
      ...options.armRouting,
    };
    this.controlMessage = options.controlMessage ?? '';
    this.defaultFallbackHint =
      options.defaultFallbackHint ??
      'Review the puzzle clues carefully and test one change at a time.';
    this.staticModelId = options.staticModelId ?? 'static-bank-v1';
    this.modelParams = options.modelParams;
    this.timeoutMs = options.timeoutMs ?? 8000;
    this.maxHistoryTurns = Math.max(0, options.maxHistoryTurns ?? 6);
    this.maxScaffoldsPerLevel = options.maxScaffoldsPerLevel;
    this.maxScaffoldsPerSession = options.maxScaffoldsPerSession;
    this.cooldownMs = options.cooldownMs;
    this.rateLimitMessage =
      options.rateLimitMessage ??
      'Please test your current idea in the game before requesting another hint.';
    this.scrubLearnerInputBeforeLLM = options.scrubLearnerInputBeforeLLM ?? true;
    this.scrubLearnerInputInLocalLog = options.scrubLearnerInputInLocalLog ?? false;
    this.clock = options.clock ?? options.client.getConfig().clock ?? (() => Date.now());
    this.rng = options.rng;
  }

  /**
   * Reconstructs progressive hint step counters, budget/cooldown state, and PII-scrubbed
   * multi-turn dialogue history from persisted timeline events (essential after `resumeSession`).
   */
  async hydrateFromStorage(sessionId?: string): Promise<void> {
    const targetSessionId = sessionId ?? this.client.getCurrentSession()?.sessionId;
    if (!targetSessionId) {
      return;
    }

    const events = await this.client.getEvents(targetSessionId);
    const sorted = [...events].sort((a, b) => a.seq - b.seq);
    const piiRules = this.client.getConfig().piiRules;

    // Reset state for this session before replaying persisted events
    this.sessionScaffoldCounts.set(targetSessionId, 0);
    this.lastScaffoldTimestampBySession.delete(targetSessionId);
    const prefix = `${targetSessionId}::`;
    for (const k of Array.from(this.progressiveStepCounters.keys())) {
      if (k.startsWith(prefix)) {
        this.progressiveStepCounters.delete(k);
      }
    }
    for (const k of Array.from(this.levelScaffoldCounts.keys())) {
      if (k.startsWith(prefix)) {
        this.levelScaffoldCounts.delete(k);
      }
    }
    for (const k of Array.from(this.historyByKey.keys())) {
      if (k.startsWith(prefix)) {
        this.historyByKey.delete(k);
      }
    }

    for (const ev of sorted) {
      if (ev.category !== 'scaffold' || !ev.scaffoldAudit) {
        continue;
      }
      const levelId = ev.levelId ?? 'default';
      const key = `${targetSessionId}::${levelId}`;

      const nextStep = (this.progressiveStepCounters.get(key) ?? 0) + 1;
      this.progressiveStepCounters.set(key, nextStep);
      this.levelScaffoldCounts.set(key, (this.levelScaffoldCounts.get(key) ?? 0) + 1);
      this.sessionScaffoldCounts.set(
        targetSessionId,
        (this.sessionScaffoldCounts.get(targetSessionId) ?? 0) + 1,
      );
      this.lastScaffoldTimestampBySession.set(targetSessionId, ev.timestampMs);

      const isDelivered =
        ev.eventType !== 'scaffold_suppressed' &&
        ev.scaffoldAudit.deliveredResponse.trim().length > 0;
      if (isDelivered) {
        const scrubbedUser = ev.scaffoldAudit.learnerInput
          ? redactPII(ev.scaffoldAudit.learnerInput, piiRules, 'learnerInput').text
          : undefined;
        this.appendHistory(key, scrubbedUser, ev.scaffoldAudit.deliveredResponse);
      }
    }

    this.hydratedSessions.add(targetSessionId);
  }

  /** Returns a copy of the PII-scrubbed multi-turn dialogue history for a `(sessionId, levelId)`. */
  getHistory(levelId: string, sessionId?: string): ScaffoldTurn[] {
    const sid = sessionId ?? this.client.getCurrentSession()?.sessionId;
    if (!sid) {
      return [];
    }
    return [...(this.historyByKey.get(`${sid}::${levelId}`) ?? [])];
  }

  /**
   * Processes a scaffolding request according to the active session's experimental arm,
   * automatically hydrating persisted state on resumed sessions and enforcing budget/cooldown caps.
   */
  async requestScaffold(ctx: ScaffoldContext): Promise<ScaffoldResult> {
    const session = this.client.getCurrentSession();
    if (!session) {
      throw new Error('Cannot request scaffold without an active OpenDGBL session.');
    }

    if (!this.hydratedSessions.has(session.sessionId)) {
      await this.hydrateFromStorage(session.sessionId);
    }

    const requestId = generateId('scaf', this.rng);
    const triggerType = ctx.triggerType ?? 'learner_initiated';
    const key = `${session.sessionId}::${ctx.levelId}`;
    const piiRules = this.client.getConfig().piiRules;

    const sanitizedLearnerInput =
      ctx.learnerInput !== undefined
        ? redactPII(ctx.learnerInput, piiRules, 'learnerInput').text
        : undefined;

    const storedLearnerInput =
      ctx.learnerInput !== undefined
        ? this.scrubLearnerInputInLocalLog
          ? sanitizedLearnerInput
          : ctx.learnerInput
        : undefined;

    // Enforce optional budget & cooldown rate limits before invoking LLM or advancing steps
    const rateLimitCheck = this.checkRateLimit(session.sessionId, key);
    if (rateLimitCheck) {
      return this.handleRateLimited({
        arm: session.arm,
        ctx,
        requestId,
        triggerType,
        storedLearnerInput,
        check: rateLimitCheck,
      });
    }

    const mode = this.resolveArmMode(session.arm);
    const step = this.resolveHintStep(session.sessionId, ctx.levelId, ctx.hintStep);
    const intendedScaffoldLevel = ctx.intendedScaffoldLevel ?? step;

    let result: ScaffoldResult;
    if (mode === 'control') {
      result = await this.handleControlArm(
        session.arm,
        ctx,
        requestId,
        triggerType,
        intendedScaffoldLevel,
        storedLearnerInput,
      );
    } else if (mode === 'static_hint') {
      result = await this.handleStaticHintArm(
        session.arm,
        ctx,
        requestId,
        triggerType,
        step,
        intendedScaffoldLevel,
        storedLearnerInput,
      );
    } else {
      const history = [...(this.historyByKey.get(key) ?? [])];
      result = await this.handleLLMAdaptiveArm(
        session.arm,
        ctx,
        requestId,
        triggerType,
        step,
        intendedScaffoldLevel,
        history,
        sanitizedLearnerInput,
        storedLearnerInput,
      );
    }

    // Update session/level budget counters, cooldown clock, and multi-turn history
    this.levelScaffoldCounts.set(key, (this.levelScaffoldCounts.get(key) ?? 0) + 1);
    this.sessionScaffoldCounts.set(
      session.sessionId,
      (this.sessionScaffoldCounts.get(session.sessionId) ?? 0) + 1,
    );
    this.lastScaffoldTimestampBySession.set(session.sessionId, result.event.timestampMs);

    if (result.delivered && result.response.trim().length > 0) {
      this.appendHistory(key, sanitizedLearnerInput, result.response);
    }

    return result;
  }

  /**
   * Records whether a learner adopted or acted upon a previously delivered scaffold.
   */
  async recordScaffoldAdoption(
    requestId: string,
    adopted: boolean,
    opts?: {
      levelId?: string;
      stanzaId?: string;
      behaviorCodes?: string[];
      payload?: Record<string, unknown>;
    },
  ): Promise<TimelineEvent> {
    const session = this.client.getCurrentSession();
    if (!session) {
      throw new Error('Cannot record scaffold adoption without an active OpenDGBL session.');
    }
    return this.client.logGameplay(
      'scaffold_adopted',
      {
        requestId,
        adopted,
        ...opts?.payload,
      },
      {
        levelId: opts?.levelId,
        stanzaId: opts?.stanzaId,
        behaviorCodes: opts?.behaviorCodes,
      },
    );
  }

  private checkRateLimit(
    sessionId: string,
    levelKey: string,
  ): {
    reason: 'session_budget_exceeded' | 'level_budget_exceeded' | 'cooldown_active';
    limit: number;
    currentCount: number;
    remainingCooldownMs?: number;
  } | null {
    const sessionCount = this.sessionScaffoldCounts.get(sessionId) ?? 0;
    if (this.maxScaffoldsPerSession !== undefined && sessionCount >= this.maxScaffoldsPerSession) {
      return {
        reason: 'session_budget_exceeded',
        limit: this.maxScaffoldsPerSession,
        currentCount: sessionCount,
      };
    }

    const levelCount = this.levelScaffoldCounts.get(levelKey) ?? 0;
    if (this.maxScaffoldsPerLevel !== undefined && levelCount >= this.maxScaffoldsPerLevel) {
      return {
        reason: 'level_budget_exceeded',
        limit: this.maxScaffoldsPerLevel,
        currentCount: levelCount,
      };
    }

    if (this.cooldownMs !== undefined && this.cooldownMs > 0) {
      const lastTs = this.lastScaffoldTimestampBySession.get(sessionId);
      if (lastTs !== undefined) {
        const elapsed = this.clock() - lastTs;
        if (elapsed < this.cooldownMs) {
          return {
            reason: 'cooldown_active',
            limit: this.cooldownMs,
            currentCount: sessionCount,
            remainingCooldownMs: Math.max(0, this.cooldownMs - elapsed),
          };
        }
      }
    }

    return null;
  }

  private appendHistory(key: string, userMessage: string | undefined, assistantMessage: string): void {
    if (this.maxHistoryTurns <= 0) {
      return;
    }
    const list = this.historyByKey.get(key) ?? [];
    if (userMessage && userMessage.trim().length > 0) {
      list.push({ role: 'user', content: userMessage.trim() });
    }
    list.push({ role: 'assistant', content: assistantMessage.trim() });
    const maxMessages = this.maxHistoryTurns * 2;
    if (list.length > maxMessages) {
      list.splice(0, list.length - maxMessages);
    }
    this.historyByKey.set(key, list);
  }

  private async handleRateLimited(params: {
    arm: ExperimentalArm;
    ctx: ScaffoldContext;
    requestId: string;
    triggerType: ScaffoldAuditRecord['triggerType'];
    storedLearnerInput?: string;
    check: {
      reason: 'session_budget_exceeded' | 'level_budget_exceeded' | 'cooldown_active';
      limit: number;
      currentCount: number;
      remainingCooldownMs?: number;
    };
  }): Promise<ScaffoldResult> {
    const promptHash = await sha256Hex(
      `rate_limit:${params.check.reason}:${params.ctx.levelId}:${params.check.limit}`,
    );
    const audit: ScaffoldAuditRecord = {
      requestId: params.requestId,
      arm: params.arm,
      triggerType: params.triggerType,
      promptTemplateId: 'rate_limit',
      promptHash,
      modelId: 'rate-limiter',
      ...(params.storedLearnerInput !== undefined
        ? { learnerInput: params.storedLearnerInput }
        : {}),
      deliveredResponse: this.rateLimitMessage,
      guardrailAction: 'pass',
      guardrailFindings: [
        {
          ruleId: 'scaffold_rate_limited',
          severity: 'info',
          message: `Scaffold request blocked by ${params.check.reason} (limit=${params.check.limit}).`,
        },
      ],
      fallbackUsed: false,
      latencyMs: 0,
      intendedScaffoldLevel: params.ctx.intendedScaffoldLevel ?? 0,
      actualScaffoldLevel: 0,
    };

    const fidelityEvent = await this.client.logFidelity(
      'scaffold_rate_limited',
      {
        requestId: params.requestId,
        reason: params.check.reason,
        limit: params.check.limit,
        currentCount: params.check.currentCount,
        ...(params.check.remainingCooldownMs !== undefined
          ? { remainingCooldownMs: params.check.remainingCooldownMs }
          : {}),
        ...params.ctx.metadata,
      },
      {
        levelId: params.ctx.levelId,
        stanzaId: params.ctx.stanzaId,
        behaviorCodes: params.ctx.behaviorCodes,
        scaffoldAudit: audit,
      },
    );

    return {
      delivered: false,
      arm: params.arm,
      response: this.rateLimitMessage,
      audit,
      event: fidelityEvent,
      fidelityEvent,
    };
  }

  private resolveArmMode(arm: ExperimentalArm): ArmRoutingMode {
    return this.armRouting[arm] ?? 'llm_adaptive';
  }

  private resolveHintStep(sessionId: string, levelId: string, explicitStep?: number): number {
    const key = `${sessionId}::${levelId}`;
    if (explicitStep !== undefined && explicitStep >= 1) {
      this.progressiveStepCounters.set(key, explicitStep);
      return explicitStep;
    }
    const next = (this.progressiveStepCounters.get(key) ?? 0) + 1;
    this.progressiveStepCounters.set(key, next);
    return next;
  }

  private selectStaticHint(levelId: string, step: number): HintBankEntry {
    const entries = this.hintBank[levelId] ?? this.hintBank['default'] ?? [];
    if (entries.length === 0) {
      return { level: step, text: this.defaultFallbackHint, scaffoldLevel: step };
    }
    const sorted = [...entries].sort((a, b) => a.level - b.level);
    const exact = sorted.find((e) => e.level === step);
    if (exact) {
      return exact;
    }
    const clampedIndex = Math.min(Math.max(step - 1, 0), sorted.length - 1);
    return sorted[clampedIndex]!;
  }

  private async handleControlArm(
    arm: ExperimentalArm,
    ctx: ScaffoldContext,
    requestId: string,
    triggerType: ScaffoldAuditRecord['triggerType'],
    intendedScaffoldLevel: number,
    storedLearnerInput?: string,
  ): Promise<ScaffoldResult> {
    const promptHash = await sha256Hex(`control:no_scaffold:${ctx.levelId}`);
    const audit: ScaffoldAuditRecord = {
      requestId,
      arm,
      triggerType,
      promptTemplateId: 'control',
      promptHash,
      modelId: 'control-none',
      ...(storedLearnerInput !== undefined ? { learnerInput: storedLearnerInput } : {}),
      deliveredResponse: this.controlMessage,
      guardrailAction: 'pass',
      guardrailFindings: [],
      fallbackUsed: false,
      latencyMs: 0,
      intendedScaffoldLevel,
      actualScaffoldLevel: 0,
    };

    const event = await this.client.logScaffold(
      'scaffold_suppressed',
      audit,
      {
        reason: 'control_arm',
        ...ctx.metadata,
      },
      {
        levelId: ctx.levelId,
        stanzaId: ctx.stanzaId,
        behaviorCodes: ctx.behaviorCodes,
      },
    );

    return {
      delivered: false,
      arm,
      response: this.controlMessage,
      audit,
      event,
    };
  }

  private async handleStaticHintArm(
    arm: ExperimentalArm,
    ctx: ScaffoldContext,
    requestId: string,
    triggerType: ScaffoldAuditRecord['triggerType'],
    step: number,
    intendedScaffoldLevel: number,
    storedLearnerInput?: string,
  ): Promise<ScaffoldResult> {
    const hint = this.selectStaticHint(ctx.levelId, step);
    const promptHash = await sha256Hex(
      `static_hint:${ctx.levelId}:step=${step}:${hint.id ?? hint.text}`,
    );

    const audit: ScaffoldAuditRecord = {
      requestId,
      arm,
      triggerType,
      promptTemplateId: 'static_hint_bank',
      promptHash,
      modelId: this.staticModelId,
      ...(storedLearnerInput !== undefined ? { learnerInput: storedLearnerInput } : {}),
      deliveredResponse: hint.text,
      guardrailAction: 'pass',
      guardrailFindings: [],
      fallbackUsed: false,
      latencyMs: 0,
      intendedScaffoldLevel,
      actualScaffoldLevel: hint.scaffoldLevel ?? hint.level,
    };

    const event = await this.client.logScaffold(
      'scaffold_delivered',
      audit,
      {
        hintLevel: hint.level,
        hintId: hint.id,
        ...ctx.metadata,
      },
      {
        levelId: ctx.levelId,
        stanzaId: ctx.stanzaId,
        behaviorCodes: ctx.behaviorCodes,
      },
    );

    return {
      delivered: true,
      arm,
      response: hint.text,
      audit,
      event,
    };
  }

  private async handleLLMAdaptiveArm(
    arm: ExperimentalArm,
    ctx: ScaffoldContext,
    requestId: string,
    triggerType: ScaffoldAuditRecord['triggerType'],
    step: number,
    intendedScaffoldLevel: number,
    history: readonly ScaffoldTurn[],
    sanitizedLearnerInput?: string,
    storedLearnerInput?: string,
  ): Promise<ScaffoldResult> {
    const fallbackHint = this.selectStaticHint(ctx.levelId, step);
    const llmInput = this.scrubLearnerInputBeforeLLM ? sanitizedLearnerInput : ctx.learnerInput;
    const systemPrompt = this.promptTemplate.systemPrompt;
    const userPrompt = this.promptTemplate.buildUserPrompt(ctx, llmInput);
    const promptTemplateId = `${this.promptTemplate.id}@${this.promptTemplate.version}`;
    const historySignature = history.length > 0 ? `\n${JSON.stringify(history)}` : '';
    const promptHash = await sha256Hex(
      `${promptTemplateId}\n${systemPrompt}${historySignature}\n${userPrompt}`,
    );

    const startedMs = this.clock();

    if (!this.provider) {
      return this.logFallbackResult({
        arm,
        ctx,
        requestId,
        triggerType,
        promptTemplateId,
        promptHash,
        modelId: this.staticModelId,
        storedLearnerInput,
        fallbackHint,
        intendedScaffoldLevel,
        latencyMs: Math.max(0, this.clock() - startedMs),
        reason: 'missing_provider',
        findings: [
          {
            ruleId: 'provider_unavailable',
            severity: 'block',
            message: 'No LLMProvider configured; fell back to static hint.',
          },
        ],
      });
    }

    const abortController = new AbortController();
    const timeoutHandle = setTimeout(() => {
      abortController.abort();
    }, this.timeoutMs);

    try {
      const llmResponse = await this.provider.generate({
        systemPrompt,
        userPrompt,
        ...(history.length > 0 ? { history } : {}),
        modelParams: this.modelParams,
        signal: abortController.signal,
      });

      const guardrailResult = await runGuardrailPipelineAsync(this.guardrails, {
        scaffoldContext: ctx,
        learnerInput: sanitizedLearnerInput,
        responseText: llmResponse.text,
        fallbackText: fallbackHint.text,
        piiRules: this.client.getConfig().piiRules,
      });
      const latencyMs = llmResponse.latencyMs ?? Math.max(0, this.clock() - startedMs);

      if (guardrailResult.action === 'block_fallback') {
        return this.logFallbackResult({
          arm,
          ctx,
          requestId,
          triggerType,
          promptTemplateId,
          promptHash,
          modelId: llmResponse.modelId,
          storedLearnerInput,
          rawResponse: llmResponse.text,
          fallbackHint,
          intendedScaffoldLevel,
          latencyMs,
          tokenUsage: llmResponse.tokenUsage,
          reason: 'guardrail_block',
          findings: guardrailResult.findings,
        });
      }

      const audit: ScaffoldAuditRecord = {
        requestId,
        arm,
        triggerType,
        promptTemplateId,
        promptHash,
        modelId: llmResponse.modelId,
        ...(this.modelParams ? { modelParams: { ...this.modelParams } } : {}),
        ...(storedLearnerInput !== undefined ? { learnerInput: storedLearnerInput } : {}),
        rawResponse: llmResponse.text,
        deliveredResponse: guardrailResult.text,
        guardrailAction: guardrailResult.action,
        guardrailFindings: guardrailResult.findings,
        fallbackUsed: false,
        latencyMs,
        ...(llmResponse.tokenUsage ? { tokenUsage: llmResponse.tokenUsage } : {}),
        intendedScaffoldLevel,
        actualScaffoldLevel: intendedScaffoldLevel,
      };

      const event = await this.client.logScaffold(
        'scaffold_delivered',
        audit,
        {
          guardrailAction: guardrailResult.action,
          historyTurnCount: history.length,
          ...ctx.metadata,
        },
        {
          levelId: ctx.levelId,
          stanzaId: ctx.stanzaId,
          behaviorCodes: ctx.behaviorCodes,
        },
      );

      return {
        delivered: true,
        arm,
        response: guardrailResult.text,
        audit,
        event,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return this.logFallbackResult({
        arm,
        ctx,
        requestId,
        triggerType,
        promptTemplateId,
        promptHash,
        modelId: this.provider.modelId,
        storedLearnerInput,
        fallbackHint,
        intendedScaffoldLevel,
        latencyMs: Math.max(0, this.clock() - startedMs),
        reason: 'provider_error',
        findings: [
          {
            ruleId: 'provider_error_fallback',
            severity: 'block',
            message: `LLM provider failed (${message}); fell back to static hint.`,
          },
        ],
      });
    } finally {
      clearTimeout(timeoutHandle);
    }
  }

  private async logFallbackResult(params: {
    arm: ExperimentalArm;
    ctx: ScaffoldContext;
    requestId: string;
    triggerType: ScaffoldAuditRecord['triggerType'];
    promptTemplateId: string;
    promptHash: string;
    modelId: string;
    storedLearnerInput?: string;
    rawResponse?: string;
    fallbackHint: HintBankEntry;
    intendedScaffoldLevel: number;
    latencyMs: number;
    tokenUsage?: ScaffoldAuditRecord['tokenUsage'];
    reason: 'guardrail_block' | 'provider_error' | 'missing_provider';
    findings: GuardrailFinding[];
  }): Promise<ScaffoldResult> {
    const audit: ScaffoldAuditRecord = {
      requestId: params.requestId,
      arm: params.arm,
      triggerType: params.triggerType,
      promptTemplateId: params.promptTemplateId,
      promptHash: params.promptHash,
      modelId: params.modelId,
      ...(this.modelParams ? { modelParams: { ...this.modelParams } } : {}),
      ...(params.storedLearnerInput !== undefined
        ? { learnerInput: params.storedLearnerInput }
        : {}),
      ...(params.rawResponse !== undefined ? { rawResponse: params.rawResponse } : {}),
      deliveredResponse: params.fallbackHint.text,
      guardrailAction: 'block_fallback',
      guardrailFindings: params.findings,
      fallbackUsed: true,
      latencyMs: params.latencyMs,
      ...(params.tokenUsage ? { tokenUsage: params.tokenUsage } : {}),
      intendedScaffoldLevel: params.intendedScaffoldLevel,
      actualScaffoldLevel: params.fallbackHint.scaffoldLevel ?? params.fallbackHint.level,
    };

    const eventType =
      params.reason === 'guardrail_block' ? 'scaffold_blocked' : 'scaffold_fallback';

    const event = await this.client.logScaffold(
      eventType,
      audit,
      {
        fallbackReason: params.reason,
        fallbackHintLevel: params.fallbackHint.level,
        ...params.ctx.metadata,
      },
      {
        levelId: params.ctx.levelId,
        stanzaId: params.ctx.stanzaId,
        behaviorCodes: params.ctx.behaviorCodes,
      },
    );

    const fidelityEvent = await this.client.logFidelity(
      'fallback_triggered',
      {
        requestId: params.requestId,
        reason: params.reason,
        ruleIds: params.findings.map((f) => f.ruleId),
      },
      {
        levelId: params.ctx.levelId,
        stanzaId: params.ctx.stanzaId,
        scaffoldAudit: audit,
      },
    );

    return {
      delivered: true,
      arm: params.arm,
      response: params.fallbackHint.text,
      audit,
      event,
      fidelityEvent,
    };
  }
}

export function createScaffoldEngine(options: ScaffoldEngineOptions): ScaffoldEngine {
  return new ScaffoldEngine(options);
}
