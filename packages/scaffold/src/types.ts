import type {
  ExperimentalArm,
  GuardrailAction,
  GuardrailFinding,
  OpenDGBLClient,
  PIIRule,
  ScaffoldAuditRecord,
  ScaffoldModelParams,
  ScaffoldTokenUsage,
  ScaffoldTriggerType,
  TimelineEvent,
} from '@opendgbl/core';

export interface HintBankEntry {
  /** 1-indexed progressive hint step. */
  level: number;
  text: string;
  id?: string;
  /** Pedagogical scaffolding depth (e.g., 1=metacognitive, 2=conceptual, 3=worked example). */
  scaffoldLevel?: number;
}

/** Map from `levelId` (or `'default'`) to ordered progressive hints. */
export type HintBank = Record<string, HintBankEntry[]>;

export interface ScaffoldContext {
  levelId: string;
  stanzaId?: string;
  triggerType?: ScaffoldTriggerType;
  learnerInput?: string;
  gameState?: Record<string, unknown>;
  /** 1-indexed hint step; auto-increments per `(sessionId, levelId)` if omitted. */
  hintStep?: number;
  intendedScaffoldLevel?: number;
  /** Per-request forbidden answer strings checked by spoiler guardrails. */
  forbiddenAnswers?: string[];
  /** Explicit behavior codes attached to the logged scaffold event. */
  behaviorCodes?: string[];
  metadata?: Record<string, unknown>;
}

export interface ScaffoldResult {
  delivered: boolean;
  arm: ExperimentalArm;
  response: string;
  audit: ScaffoldAuditRecord;
  event: TimelineEvent;
  fidelityEvent?: TimelineEvent;
}

export interface PromptTemplate {
  id: string;
  version: string;
  systemPrompt: string;
  buildUserPrompt(ctx: ScaffoldContext, sanitizedLearnerInput?: string): string;
}

export interface ScaffoldTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface LLMRequest {
  systemPrompt: string;
  userPrompt: string;
  /** Prior PII-scrubbed multi-turn dialogue turns for this `(sessionId, levelId)`. */
  history?: readonly ScaffoldTurn[];
  modelParams?: ScaffoldModelParams;
  signal?: AbortSignal;
}

export interface LLMResponse {
  text: string;
  modelId: string;
  tokenUsage?: ScaffoldTokenUsage;
  latencyMs?: number;
}

export interface LLMProvider {
  readonly modelId: string;
  generate(request: LLMRequest): Promise<LLMResponse>;
}

export interface GuardrailContext {
  scaffoldContext: ScaffoldContext;
  learnerInput?: string;
  responseText: string;
  fallbackText: string;
  piiRules?: readonly PIIRule[];
}

export interface GuardrailResult {
  action: GuardrailAction;
  text: string;
  findings: GuardrailFinding[];
}

export interface Guardrail {
  readonly id: string;
  evaluate(ctx: GuardrailContext): GuardrailResult | Promise<GuardrailResult>;
}

export interface SyncGuardrail extends Guardrail {
  evaluate(ctx: GuardrailContext): GuardrailResult;
}

export interface AsyncGuardrail extends Guardrail {
  evaluate(ctx: GuardrailContext): Promise<GuardrailResult>;
}

export type ArmRoutingMode = 'control' | 'static_hint' | 'llm_adaptive';

export interface ScaffoldEngineOptions {
  client: OpenDGBLClient;
  hintBank: HintBank;
  provider?: LLMProvider;
  promptTemplate?: PromptTemplate;
  guardrails?: Guardrail[];
  /** Optional custom mapping from arm name to routing mode. */
  armRouting?: Record<string, ArmRoutingMode>;
  /** Neutral acknowledgement returned on control arm (defaults to empty string). */
  controlMessage?: string;
  /** Default static fallback message when hint bank has no matching entry. */
  defaultFallbackHint?: string;
  /** Static hint bank model identifier (defaults to `'static-bank-v1'`). */
  staticModelId?: string;
  /** Default model parameters forwarded to `LLMProvider`. */
  modelParams?: ScaffoldModelParams;
  /** Provider call timeout in milliseconds (defaults to 8000). */
  timeoutMs?: number;
  /** Maximum prior user/assistant turn pairs passed in `LLMRequest.history` (defaults to 6). */
  maxHistoryTurns?: number;
  /** Optional cap on scaffold requests per level within one session. */
  maxScaffoldsPerLevel?: number;
  /** Optional cap on total scaffold requests within one session. */
  maxScaffoldsPerSession?: number;
  /** Optional minimum cooldown interval (ms) between consecutive scaffold requests. */
  cooldownMs?: number;
  /** Neutral learner-facing message returned when budget or cooldown limit is exceeded. */
  rateLimitMessage?: string;
  /** Scrub PII from learnerInput before sending to external LLM (defaults to `true`). */
  scrubLearnerInputBeforeLLM?: boolean;
  /** Scrub PII from learnerInput stored in local event logs (defaults to `false`; bundle export always scrubs). */
  scrubLearnerInputInLocalLog?: boolean;
  /** Injectable clock for deterministic latency tests. */
  clock?: () => number;
  /** Injectable PRNG for deterministic request IDs. */
  rng?: () => number;
}

export interface FidelityArmSummary {
  requests: number;
  delivered: number;
  suppressed: number;
  guardrailTriggered: number;
  spoilerBlocks: number;
  fallbacks: number;
  rateLimited: number;
  meanLatencyMs: number;
}

export interface FidelitySummary {
  totalScaffoldRequests: number;
  deliveredCount: number;
  suppressedCount: number;
  guardrailTriggeredCount: number;
  spoilerBlockCount: number;
  piiRedactionCount: number;
  fallbackCount: number;
  rateLimitedCount: number;
  protocolDeviationCount: number;
  offlineBufferedCount: number;
  armAdherenceRate: number;
  guardrailTriggerRate: number;
  spoilerBlockRate: number;
  fallbackRate: number;
  meanLatencyMs: number;
  distinctPromptHashes: string[];
  distinctPromptTemplates: string[];
  distinctModelIds: string[];
  promptVersionDriftDetected: boolean;
  modelVersionDriftDetected: boolean;
  byArm: Record<string, FidelityArmSummary>;
}

export interface FidelitySummaryOptions {
  /** Model IDs recognized as non-LLM static/control implementations. */
  staticModelIds?: readonly string[];
}
