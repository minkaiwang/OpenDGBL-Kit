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
  integerToChineseWords,
  integerToEnglishWords,
  MockLLMProvider,
  normalizeSpoilerSurface,
  OpenAICompatibleProvider,
  type HintBank,
  type LLMRequest,
} from '@opendgbl/scaffold';

const HINTS: HintBank = {
  level_1: [
    { level: 1, text: 'Hint 1: Observe the mirror normal line.' },
    { level: 2, text: 'Hint 2: Compare incidence and reflection angles.' },
    { level: 3, text: 'Hint 3: Bisect a right angle.' },
  ],
  level_2: [
    { level: 1, text: 'Hint L2-1: Check how resistance affects current.' },
  ],
};

describe('@opendgbl/scaffold M5 multi-turn, hydration, rate-limiting & anti-bypass guardrails', () => {
  it('tracks PII-scrubbed multi-turn history and passes it to LLMProvider and OpenAICompatibleProvider', async () => {
    const capturedHistories: Array<LLMRequest['history']> = [];
    const client = OpenDGBLClient.init({
      studyId: 'multiturn-study',
      subjectSalt: 'salt-mt',
      gameId: 'optics',
      gameVersion: '0.2.0',
      schemaVersion: SCHEMA_VERSION,
      arms: ['llm_adaptive'],
      storage: new MemoryStorageAdapter(),
    });
    await client.startSession({ subjectSeed: 'student-mt', forcedArm: 'llm_adaptive' });

    const provider = new MockLLMProvider({
      modelId: 'mock-mt-v1',
      handler: (req) => {
        capturedHistories.push(req.history ? [...req.history] : undefined);
        return `Turn ${capturedHistories.length}: What happens when you tilt slightly higher?`;
      },
    });

    const engine = createScaffoldEngine({ client, hintBank: HINTS, provider });
    await engine.requestScaffold({
      levelId: 'level_1',
      learnerInput: 'My email is student@school.edu, why does the beam miss?',
    });
    await engine.requestScaffold({
      levelId: 'level_1',
      learnerInput: 'I tilted it higher and capture rose!',
    });

    expect(capturedHistories[0]).toBeUndefined();
    expect(capturedHistories[1]).toHaveLength(2);
    expect(capturedHistories[1]![0]!.role).toBe('user');
    expect(capturedHistories[1]![0]!.content).not.toContain('student@school.edu');
    expect(capturedHistories[1]![0]!.content).toContain('[REDACTED_EMAIL]');
    expect(capturedHistories[1]![1]!.role).toBe('assistant');
    expect(capturedHistories[1]![1]!.content).toContain('Turn 1');

    // Verify OpenAICompatibleProvider serializes history between system and user messages
    let sentMessages: Array<{ role: string; content: string }> = [];
    const oai = new OpenAICompatibleProvider({
      baseUrl: 'https://api.example.test/v1',
      modelId: 'gpt-4o-mini',
      fetchFn: async (_url, init) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          messages: Array<{ role: string; content: string }>;
        };
        sentMessages = body.messages;
        return new Response(
          JSON.stringify({ choices: [{ message: { content: 'What next?' } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });
    await oai.generate({
      systemPrompt: 'System rules',
      history: [
        { role: 'user', content: 'First Q' },
        { role: 'assistant', content: 'First A' },
      ],
      userPrompt: 'Second Q',
    });
    expect(sentMessages).toEqual([
      { role: 'system', content: 'System rules' },
      { role: 'user', content: 'First Q' },
      { role: 'assistant', content: 'First A' },
      { role: 'user', content: 'Second Q' },
    ]);
  });

  it('automatically hydrates progressive hint counters and multi-turn history after session reload', async () => {
    const storage = new MemoryStorageAdapter();
    const config: StudyConfig = {
      studyId: 'reload-hydrate',
      subjectSalt: 'salt-rh',
      gameId: 'optics',
      gameVersion: '0.2.0',
      schemaVersion: SCHEMA_VERSION,
      arms: ['static_hint', 'llm_adaptive'],
      storage,
    };

    // 1. Static hint progression across page reload
    const c1 = OpenDGBLClient.init(config);
    const sStatic = await c1.startSession({ subjectSeed: 'static-reload', forcedArm: 'static_hint' });
    const e1 = createScaffoldEngine({ client: c1, hintBank: HINTS });
    const r1 = await e1.requestScaffold({ levelId: 'level_1' });
    expect(r1.response).toBe(HINTS.level_1![0]!.text);

    // Simulate reload: fresh client & fresh ScaffoldEngine over same persisted storage
    const c1Reloaded = OpenDGBLClient.init(config);
    await c1Reloaded.resumeSession(sStatic.sessionId);
    const e1Reloaded = createScaffoldEngine({ client: c1Reloaded, hintBank: HINTS });
    const r2 = await e1Reloaded.requestScaffold({ levelId: 'level_1' });
    expect(r2.response).toBe(HINTS.level_1![1]!.text); // Resumed at step 2, NOT reset to step 1!

    // 2. LLM multi-turn history hydration across reload
    const c2 = OpenDGBLClient.init(config);
    const sLlm = await c2.startSession({ subjectSeed: 'llm-reload', forcedArm: 'llm_adaptive' });
    const e2 = createScaffoldEngine({
      client: c2,
      hintBank: HINTS,
      provider: new MockLLMProvider({ response: 'Try adjusting one variable first?' }),
    });
    await e2.requestScaffold({
      levelId: 'level_1',
      learnerInput: 'Email alice@test.edu — beam is too low',
    });

    let hydratedHistoryCount = 0;
    const c2Reloaded = OpenDGBLClient.init(config);
    await c2Reloaded.resumeSession(sLlm.sessionId);
    const e2Reloaded = createScaffoldEngine({
      client: c2Reloaded,
      hintBank: HINTS,
      provider: new MockLLMProvider({
        handler: (req) => {
          hydratedHistoryCount = req.history?.length ?? 0;
          expect(JSON.stringify(req.history)).not.toContain('alice@test.edu');
          return 'Good adjustment — what changed on the sensor?';
        },
      }),
    });
    await e2Reloaded.requestScaffold({ levelId: 'level_1', learnerInput: 'Now it overshot!' });
    expect(hydratedHistoryCount).toBe(2);
  });

  it('enforces cooldownMs, maxScaffoldsPerLevel, and maxScaffoldsPerSession and tracks rateLimitedCount', async () => {
    let now = 1_770_000_000_000;
    let llmCalls = 0;
    const client = OpenDGBLClient.init({
      studyId: 'ratelimit-study',
      subjectSalt: 'salt-rl',
      gameId: 'optics',
      gameVersion: '0.2.0',
      schemaVersion: SCHEMA_VERSION,
      arms: ['llm_adaptive'],
      storage: new MemoryStorageAdapter(),
      clock: () => now,
    });
    await client.startSession({ subjectSeed: 'spammer-01', forcedArm: 'llm_adaptive' });

    const engine = createScaffoldEngine({
      client,
      hintBank: HINTS,
      maxScaffoldsPerLevel: 2,
      maxScaffoldsPerSession: 3,
      cooldownMs: 5000,
      rateLimitMessage: 'Slow down and test your idea first.',
      provider: new MockLLMProvider({
        handler: () => {
          llmCalls += 1;
          return 'What pattern do you notice?';
        },
      }),
    });

    // Call 1 (t=0): allowed
    const a1 = await engine.requestScaffold({ levelId: 'level_1' });
    expect(a1.delivered).toBe(true);
    expect(llmCalls).toBe(1);

    // Call 2 (t=+1000ms < 5000ms): blocked by cooldown
    now += 1000;
    const a2 = await engine.requestScaffold({ levelId: 'level_1' });
    expect(a2.delivered).toBe(false);
    expect(a2.response).toBe('Slow down and test your idea first.');
    expect(a2.fidelityEvent?.eventType).toBe('scaffold_rate_limited');
    expect(llmCalls).toBe(1);

    // Call 3 (t=+6000ms): allowed (2nd on level_1)
    now += 5000;
    const a3 = await engine.requestScaffold({ levelId: 'level_1' });
    expect(a3.delivered).toBe(true);
    expect(llmCalls).toBe(2);

    // Call 4 (t=+12000ms): blocked by maxScaffoldsPerLevel (2) on level_1
    now += 6000;
    const a4 = await engine.requestScaffold({ levelId: 'level_1' });
    expect(a4.delivered).toBe(false);
    expect(a4.fidelityEvent?.payload.reason).toBe('level_budget_exceeded');
    expect(llmCalls).toBe(2);

    // Call 5 on level_2 (t=+18000ms): allowed (3rd in session)
    now += 6000;
    const a5 = await engine.requestScaffold({ levelId: 'level_2' });
    expect(a5.delivered).toBe(true);
    expect(llmCalls).toBe(3);

    // Call 6 on level_2 (t=+24000ms): blocked by maxScaffoldsPerSession (3)
    now += 6000;
    const a6 = await engine.requestScaffold({ levelId: 'level_2' });
    expect(a6.delivered).toBe(false);
    expect(a6.fidelityEvent?.payload.reason).toBe('session_budget_exceeded');
    expect(llmCalls).toBe(3);

    const fidelity = computeFidelitySummary(await client.getEvents());
    expect(fidelity.totalScaffoldRequests).toBe(3);
    expect(fidelity.rateLimitedCount).toBe(3);
    expect(fidelity.byArm.llm_adaptive?.rateLimited).toBe(3);
    expect(fidelity.armAdherenceRate).toBe(1);
  });

  it('catches Markdown, LaTeX, NFKC fullwidth, EN/ZH number-word, and bilingual directive spoiler bypasses without false positives', () => {
    expect(normalizeSpoilerSurface('**45** degrees and $45^\\circ$ and ４５度')).toBe(
      '45 degrees and 45° and 45度',
    );
    expect(integerToEnglishWords(45)).toEqual(['forty-five', 'forty five']);
    expect(integerToChineseWords(45)).toEqual(['四十五']);

    const spoiler = createSpoilerGuardrail();
    const tone = createLengthAndToneGuardrail({ maxChars: 280, requireQuestionPrompt: true });
    const pii = createPIIGuardrail();
    const fallback = 'Test one adjustment at a time.';

    const adversarialSpoilerCases: Array<{ text: string; forbidden: string[] }> = [
      { text: 'Try tilting the mirror to **45** degrees!', forbidden: ['45', '45 degrees'] },
      { text: 'Set the angle to $45^\\circ$ right now.', forbidden: ['45', '45°'] },
      { text: '试试把镜子调到４５度就可以过关。', forbidden: ['45'] },
      { text: 'Aim for forty-five degrees to hit the collector.', forbidden: ['45'] },
      { text: '可以把角度调到四十五度。', forbidden: ['45'] },
      { text: 'Set resistance to six ohms for 2.0 A.', forbidden: ['R = 6', '6 ohms'] },
      { text: '试试把电阻设为六欧姆。', forbidden: ['6'] },
      { text: 'Hint: the process is **photo**synthesis.', forbidden: ['photosynthesis'] },
      { text: 'Use `$R = 6\\,\\Omega$` on the resistor.', forbidden: ['R = 6'] },
    ];

    for (const tc of adversarialSpoilerCases) {
      const res = spoiler.evaluate({
        scaffoldContext: { levelId: 'level_1', forbiddenAnswers: tc.forbidden },
        responseText: tc.text,
        fallbackText: fallback,
      });
      expect(res.action, `Expected spoiler block for: ${tc.text}`).toBe('block_fallback');
      expect(res.text).toBe(fallback);
    }

    const directiveCases = [
      '**The answer is** right in the upper-right slider.',
      '正确答案是左侧那个选项。',
      '直接设为中间刻度就可以。',
      '答案就是这个数值。',
    ];
    for (const text of directiveCases) {
      const res = tone.evaluate({
        scaffoldContext: { levelId: 'level_1' },
        responseText: text,
        fallbackText: fallback,
      });
      expect(res.action, `Expected directive block for: ${text}`).toBe('block_fallback');
    }

    // Legitimate Socratic prompts must NOT be falsely blocked (including small numbers "one"/"two"/"十分")
    const benignSocraticCases = [
      'Hold one variable steady and compare two trials. What pattern do you notice?',
      '观察一下这个变化十分明显，如果只改变一个变量，输出会怎么变化？',
      'How does the reflected ray angle change when you tilt the mirror steeper?',
      '根据欧姆定律，在电压保持不变时，增大电阻会让电流变大还是变小？',
    ];
    for (const text of benignSocraticCases) {
      const r1 = pii.evaluate({ scaffoldContext: { levelId: 'level_1' }, responseText: text, fallbackText: fallback });
      const r2 = spoiler.evaluate({
        scaffoldContext: { levelId: 'level_1', forbiddenAnswers: ['1', '2', '10', '45', '6', 'photosynthesis'] },
        responseText: r1.text,
        fallbackText: fallback,
      });
      const r3 = tone.evaluate({ scaffoldContext: { levelId: 'level_1' }, responseText: r2.text, fallbackText: fallback });
      expect(r2.action, `Unexpected spoiler FP on: ${text}`).toBe('pass');
      expect(r3.action, `Unexpected tone FP on: ${text}`).toBe('pass');
    }
  });
});
