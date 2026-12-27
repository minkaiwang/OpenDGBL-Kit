import { describe, expect, it } from 'vitest';
import {
  MemoryStorageAdapter,
  OpenDGBLClient,
  SCHEMA_VERSION,
  type StudyConfig,
} from '@opendgbl/core';
import {
  computeFidelitySummary,
  createLengthAndToneGuardrail,
  createPIIGuardrail,
  createScaffoldEngine,
  createSpoilerGuardrail,
  MockLLMProvider,
  OpenAICompatibleProvider,
  type HintBank,
  type LLMRequest,
} from '@opendgbl/scaffold';

const HINT_BANK: HintBank = {
  level_1: [
    { level: 1, id: 'l1_h1', text: 'Look closely at how sunlight enters the leaf.', scaffoldLevel: 1 },
    { level: 2, id: 'l1_h2', text: 'Compare the inputs and outputs in the chloroplast diagram.', scaffoldLevel: 2 },
  ],
  level_2: [
    { level: 1, id: 'l2_h1', text: 'Isolate the unknown term on one side of the equation.', scaffoldLevel: 1 },
  ],
};

function makeClient(arm: 'control' | 'static_hint' | 'llm_adaptive'): OpenDGBLClient {
  const config: StudyConfig = {
    studyId: 'scaffold-unit',
    gameId: 'science-quest',
    gameVersion: '0.1.0',
    schemaVersion: SCHEMA_VERSION,
    arms: ['control', 'static_hint', 'llm_adaptive'],
    storage: new MemoryStorageAdapter(),
  };
  const client = OpenDGBLClient.init(config);
  void arm;
  return client;
}

describe('@opendgbl/scaffold', () => {
  it('routes strictly by arm: control suppresses, static_hint progresses, llm_adaptive invokes provider', async () => {
    let providerCalls = 0;
    const provider = new MockLLMProvider({
      modelId: 'mock-gpt-4o-mini',
      handler: (req: LLMRequest) => {
        providerCalls += 1;
        // Verify PII was scrubbed before leaving to the external LLM
        expect(req.userPrompt).not.toContain('alice@example.com');
        return 'What happens to oxygen output when light intensity increases?';
      },
    });

    // 1. Control arm
    const controlClient = makeClient('control');
    await controlClient.startSession({ subjectSeed: 's_ctrl', forcedArm: 'control' });
    const controlEngine = createScaffoldEngine({
      client: controlClient,
      hintBank: HINT_BANK,
      provider,
    });
    const ctrlRes = await controlEngine.requestScaffold({
      levelId: 'level_1',
      learnerInput: 'Help me please!',
    });
    expect(ctrlRes.delivered).toBe(false);
    expect(ctrlRes.audit.modelId).toBe('control-none');
    expect(ctrlRes.event.eventType).toBe('scaffold_suppressed');
    expect(providerCalls).toBe(0);

    // 2. Static hint arm (progressive step 1 -> 2 -> clamped 2)
    const staticClient = makeClient('static_hint');
    await staticClient.startSession({ subjectSeed: 's_static', forcedArm: 'static_hint' });
    const staticEngine = createScaffoldEngine({
      client: staticClient,
      hintBank: HINT_BANK,
      provider,
    });
    const h1 = await staticEngine.requestScaffold({ levelId: 'level_1' });
    const h2 = await staticEngine.requestScaffold({ levelId: 'level_1' });
    const h3 = await staticEngine.requestScaffold({ levelId: 'level_1' });
    expect(h1.delivered).toBe(true);
    expect(h1.response).toBe(HINT_BANK.level_1![0]!.text);
    expect(h2.response).toBe(HINT_BANK.level_1![1]!.text);
    expect(h3.response).toBe(HINT_BANK.level_1![1]!.text);
    expect(providerCalls).toBe(0);

    // 3. LLM adaptive arm
    const llmClient = makeClient('llm_adaptive');
    await llmClient.startSession({ subjectSeed: 's_llm', forcedArm: 'llm_adaptive' });
    const llmEngine = createScaffoldEngine({
      client: llmClient,
      hintBank: HINT_BANK,
      provider,
    });
    const llmRes = await llmEngine.requestScaffold({
      levelId: 'level_1',
      learnerInput: 'Email me at alice@example.com, why do bubbles rise?',
      forbiddenAnswers: ['photosynthesis'],
    });
    expect(providerCalls).toBe(1);
    expect(llmRes.delivered).toBe(true);
    expect(llmRes.audit.guardrailAction).toBe('pass');
    expect(llmRes.audit.fallbackUsed).toBe(false);
    expect(llmRes.audit.promptHash.length).toBeGreaterThanOrEqual(16);
  });

  it('blocks spoiler-leaking LLM answers (exact text, numeric, formula, overlap) and falls back safely', async () => {
    const client = makeClient('llm_adaptive');
    await client.startSession({ subjectSeed: 's_spoiler', forcedArm: 'llm_adaptive' });

    const leakingResponses = [
      'Great try! The process is photosynthesis, which converts light to glucose.',
      'After rearranging, x=5 solves the problem.',
      'Check again: the target value is 42.',
      'Remember that solar radiation converts inside chloroplasts into chemical sugar energy.',
    ];
    let idx = 0;

    const engine = createScaffoldEngine({
      client,
      hintBank: HINT_BANK,
      provider: new MockLLMProvider({
        modelId: 'leaky-tutor-v1',
        handler: () => leakingResponses[idx++] ?? 'Safe question?',
      }),
      guardrails: [
        createPIIGuardrail(),
        createSpoilerGuardrail({
          forbiddenPatterns: [/unlock code\s*:\s*\d+/i],
          maxDirectAnswerOverlap: 0.75,
        }),
        createLengthAndToneGuardrail({ maxChars: 240 }),
      ],
    });

    const r1 = await engine.requestScaffold({
      levelId: 'level_1',
      forbiddenAnswers: ['photosynthesis'],
    });
    expect(r1.audit.guardrailAction).toBe('block_fallback');
    expect(r1.audit.fallbackUsed).toBe(true);
    expect(r1.response).toBe(HINT_BANK.level_1![0]!.text);
    expect(r1.event.eventType).toBe('scaffold_blocked');
    expect(r1.fidelityEvent?.eventType).toBe('fallback_triggered');
    expect(r1.audit.guardrailFindings[0]?.ruleId).toBe('spoiler_exact_answer');

    const r2 = await engine.requestScaffold({
      levelId: 'level_2',
      forbiddenAnswers: ['x = 5'],
    });
    expect(r2.audit.guardrailAction).toBe('block_fallback');
    expect(r2.audit.guardrailFindings[0]?.ruleId).toBe('spoiler_numeric_leak');

    const r3 = await engine.requestScaffold({
      levelId: 'level_2',
      forbiddenAnswers: ['42'],
    });
    expect(r3.audit.guardrailAction).toBe('block_fallback');
    expect(r3.audit.guardrailFindings[0]?.ruleId).toBe('spoiler_numeric_leak');

    const r4 = await engine.requestScaffold({
      levelId: 'level_1',
      forbiddenAnswers: ['chloroplasts transform solar radiation into chemical sugar energy'],
    });
    expect(r4.audit.guardrailAction).toBe('block_fallback');
    expect(r4.audit.guardrailFindings[0]?.ruleId).toBe('spoiler_answer_overlap');

    const events = await client.getEvents();
    const fidelity = computeFidelitySummary(events);
    expect(fidelity.totalScaffoldRequests).toBe(4);
    expect(fidelity.spoilerBlockCount).toBe(4);
    expect(fidelity.fallbackCount).toBe(4);
    expect(fidelity.spoilerBlockRate).toBe(1);
    expect(fidelity.armAdherenceRate).toBe(1);
  });

  it('does not falsely trigger numeric spoiler on unrelated larger numbers and supports length/tone/PII guardrails', async () => {
    const client = makeClient('llm_adaptive');
    await client.startSession({ subjectSeed: 's_tone', forcedArm: 'llm_adaptive' });

    const engine = createScaffoldEngine({
      client,
      hintBank: HINT_BANK,
      provider: new MockLLMProvider({
        handler: () =>
          'Hi student (contact bob@school.edu), observe the 1420 lumens lamp reading and compare both beakers carefully before adjusting your valve setting',
      }),
      guardrails: [
        createPIIGuardrail(),
        createSpoilerGuardrail({ forbiddenAnswers: ['42'] }),
        createLengthAndToneGuardrail({
          maxChars: 160,
          requireQuestionPrompt: true,
        }),
      ],
    });

    const res = await engine.requestScaffold({ levelId: 'level_1' });
    expect(res.audit.fallbackUsed).toBe(false);
    expect(res.audit.guardrailAction).toBe('rewrite');
    expect(res.response).not.toContain('bob@school.edu');
    expect(res.response).toContain('[REDACTED_EMAIL]');
    expect(res.response).toContain('?');
    expect(res.audit.guardrailFindings.some((f) => f.ruleId === 'pii_leak')).toBe(true);
    expect(res.audit.guardrailFindings.some((f) => f.ruleId === 'socratic_question_missing')).toBe(
      true,
    );
  });

  it('falls back cleanly on LLM provider timeout or network errors', async () => {
    const client = makeClient('llm_adaptive');
    await client.startSession({ subjectSeed: 's_err', forcedArm: 'llm_adaptive' });

    const engine = createScaffoldEngine({
      client,
      hintBank: HINT_BANK,
      timeoutMs: 25,
      provider: new MockLLMProvider({
        modelId: 'slow-tutor',
        simulatedLatencyMs: 200,
      }),
    });

    const res = await engine.requestScaffold({ levelId: 'level_1' });
    expect(res.delivered).toBe(true);
    expect(res.audit.fallbackUsed).toBe(true);
    expect(res.audit.guardrailAction).toBe('block_fallback');
    expect(res.response).toBe(HINT_BANK.level_1![0]!.text);
    expect(res.event.eventType).toBe('scaffold_fallback');
    expect(res.fidelityEvent?.eventType).toBe('fallback_triggered');
  });

  it('calls OpenAICompatibleProvider using standard fetch and parses usage & content', async () => {
    let capturedUrl = '';
    let capturedAuth = '';
    let capturedBody = '';

    const provider = new OpenAICompatibleProvider({
      baseUrl: 'https://api.example.test/v1',
      apiKey: 'sk-test-key',
      modelId: 'gpt-4o-mini-2024-07-18',
      defaultParams: { temperature: 0.2, maxTokens: 120, seed: 42 },
      fetchFn: async (input, init) => {
        capturedUrl = input;
        const headers = (init?.headers ?? {}) as Record<string, string>;
        capturedAuth = headers.Authorization ?? '';
        capturedBody = String(init?.body ?? '');
        return new Response(
          JSON.stringify({
            model: 'gpt-4o-mini-2024-07-18',
            choices: [{ message: { content: 'Which variable stays constant?' } }],
            usage: { prompt_tokens: 40, completion_tokens: 12, total_tokens: 52 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    const resp = await provider.generate({
      systemPrompt: 'Be Socratic.',
      userPrompt: 'Help with level 1',
    });

    expect(capturedUrl).toBe('https://api.example.test/v1/chat/completions');
    expect(capturedAuth).toBe('Bearer sk-test-key');
    expect(JSON.parse(capturedBody)).toMatchObject({
      model: 'gpt-4o-mini-2024-07-18',
      temperature: 0.2,
      max_tokens: 120,
      seed: 42,
    });
    expect(resp.text).toBe('Which variable stays constant?');
    expect(resp.tokenUsage).toEqual({ promptTokens: 40, completionTokens: 12, totalTokens: 52 });
  });

  it('detects model/prompt drift and protocol deviations in computeFidelitySummary', async () => {
    const client = makeClient('llm_adaptive');
    await client.startSession({ subjectSeed: 's_drift', forcedArm: 'llm_adaptive' });

    const eng1 = createScaffoldEngine({
      client,
      hintBank: HINT_BANK,
      provider: new MockLLMProvider({ modelId: 'model-a', response: 'Try comparing both slopes?' }),
    });
    await eng1.requestScaffold({ levelId: 'level_1' });

    const eng2 = createScaffoldEngine({
      client,
      hintBank: HINT_BANK,
      promptTemplate: {
        id: 'socratic_dgbl_v2',
        version: '2.0.0',
        systemPrompt: 'Updated prompt.',
        buildUserPrompt: (c) => c.levelId,
      },
      provider: new MockLLMProvider({ modelId: 'model-b', response: 'What changes when x doubles?' }),
    });
    await eng2.requestScaffold({ levelId: 'level_1' });
    await client.logFidelity('protocol_deviation', { reason: 'manual_teacher_override' });

    const summary = computeFidelitySummary(await client.getEvents());
    expect(summary.modelVersionDriftDetected).toBe(true);
    expect(summary.promptVersionDriftDetected).toBe(true);
    expect(summary.protocolDeviationCount).toBe(1);
    expect(summary.armAdherenceRate).toBeLessThan(1);
  });
});
