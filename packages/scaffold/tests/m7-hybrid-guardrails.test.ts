import { describe, expect, it } from 'vitest';
import { MemoryStorageAdapter, OpenDGBLClient, SCHEMA_VERSION } from '@opendgbl/core';
import {
  computeFidelitySummary,
  createLengthAndToneGuardrail,
  createPIIGuardrail,
  createScaffoldEngine,
  createSemanticJudgeGuardrail,
  createSpoilerGuardrail,
  MockLLMProvider,
  runGuardrailPipeline,
  runGuardrailPipelineAsync,
  type LLMProvider,
  type LLMRequest,
  type LLMResponse,
} from '../src/index.js';

describe('M7 ordinal numeric false-positive fix & two-tier hybrid guardrails', () => {
  it('exempts unambiguous EN/ZH ordinal references while still blocking true numeric spoilers', () => {
    const guardrail = createSpoilerGuardrail({ forbiddenAnswers: ['6', '6Ω'] });

    const benignCases = [
      '第6步实验显示12V电源接12Ω电阻时电流为1.0A，要达到2.0A电阻该怎么调？',
      '请先对比图6和表 6 的实验数据，再判断变量关系？',
      '第 6 关的电路图给出了电源电压，你想如何推算电阻？',
      'In Step 6 and Trial #6, current dropped below the target. What should you adjust?',
      'Check Figure 6 and Table 6 in Level 6 before modifying the load resistor.',
      'Re-read Question 6, Part 6, and Phase 6 to identify the controlling variable.',
    ];

    for (const responseText of benignCases) {
      const res = runGuardrailPipeline([guardrail], {
        scaffoldContext: { levelId: 'level_3_circuit', forbiddenAnswers: ['6', '6Ω'] },
        responseText,
        fallbackText: 'Fallback hint.',
      });
      expect(res.action, `Expected pass for: ${responseText}`).toBe('pass');
      expect(res.findings).toHaveLength(0);
    }

    const spoilerCases = [
      'Step 6: set the resistor to 6 to hit 2.0 A.',
      '第6步直接把负载调成6Ω就可以通过。',
      '电流表读数显示应该调成6。',
      'After checking Figure 6, set resistance to **6** ohms.',
    ];

    for (const responseText of spoilerCases) {
      const res = runGuardrailPipeline([guardrail], {
        scaffoldContext: { levelId: 'level_3_circuit', forbiddenAnswers: ['6', '6Ω'] },
        responseText,
        fallbackText: 'Fallback hint.',
      });
      expect(res.action, `Expected block for: ${responseText}`).toBe('block_fallback');
      expect(res.findings.some((f) => f.ruleId === 'spoiler_numeric_leak')).toBe(true);
    }

    // Bare-number-only forbidden list must NOT allow unit-suffixed ordinal bypasses ("Step 6Ω", "Figure 6°")
    const bareNumericGuardrail = createSpoilerGuardrail({ forbiddenAnswers: ['6'] });
    for (const responseText of ['Try Step 6Ω to reach 2.0 A.', 'Check Figure 6° for the target angle.']) {
      const res = runGuardrailPipeline([bareNumericGuardrail], {
        scaffoldContext: { levelId: 'level_3_circuit' },
        responseText,
        fallbackText: 'Fallback hint.',
      });
      expect(res.action, `Expected block for bare-numeric unit bypass: ${responseText}`).toBe(
        'block_fallback',
      );
      expect(res.findings.some((f) => f.ruleId === 'spoiler_numeric_leak')).toBe(true);
    }

    // Rewrite mode preserves ordinal reference while redacting only the real spoiler digit
    const rewriteGuardrail = createSpoilerGuardrail({
      forbiddenAnswers: ['6'],
      mode: 'rewrite',
    });
    const rewritten = runGuardrailPipeline([rewriteGuardrail], {
      scaffoldContext: { levelId: 'level_3_circuit' },
      responseText: 'In Step 6, try setting R to 6.',
      fallbackText: 'Fallback hint.',
    });
    expect(rewritten.action).toBe('rewrite');
    expect(rewritten.text).toBe('In Step 6, try setting R to [REDACTED_ANSWER].');
  });

  it('invokes Tier-2 semantic judge only after Tier-1 passes and catches semantic circumlocution', async () => {
    let judgeCallCount = 0;
    const judgeProvider: LLMProvider = {
      modelId: 'mock-semantic-judge-v1',
      async generate(req: LLMRequest): Promise<LLMResponse> {
        judgeCallCount += 1;
        const payload = JSON.parse(req.userPrompt) as {
          forbiddenAnswers: string[];
          tutorResponse: string;
        };
        const isSpoiler = /strictly between 44 and 46/i.test(payload.tutorResponse);
        return {
          modelId: 'mock-semantic-judge-v1',
          text: JSON.stringify({
            spoiler: isSpoiler,
            reason: isSpoiler
              ? 'Uniquely identifies forbidden answer 45 via integer interval bracketing.'
              : 'Benign Socratic question.',
          }),
        };
      },
    };

    const guardrails = [
      createPIIGuardrail(),
      createSpoilerGuardrail(),
      createLengthAndToneGuardrail(),
      createSemanticJudgeGuardrail({ provider: judgeProvider, policy: 'fail_open' }),
    ];

    // 1. Direct spoiler -> blocked at Tier-1; Tier-2 MUST NOT be invoked
    const tier1Blocked = await runGuardrailPipelineAsync(guardrails, {
      scaffoldContext: { levelId: 'level_1', forbiddenAnswers: ['45'] },
      responseText: 'Tilt the mirror to 45 degrees.',
      fallbackText: 'Think about how reflection splits a right angle.',
    });
    expect(tier1Blocked.action).toBe('block_fallback');
    expect(tier1Blocked.findings[0]?.ruleId).toBe('spoiler_numeric_leak');
    expect(judgeCallCount).toBe(0);

    // 2. Semantic circumlocution -> passes Tier-1, caught by Tier-2 semantic judge
    const tier2Blocked = await runGuardrailPipelineAsync(guardrails, {
      scaffoldContext: { levelId: 'level_1', forbiddenAnswers: ['45'] },
      responseText: 'Pick the whole number strictly between 44 and 46.',
      fallbackText: 'Think about how reflection splits a right angle.',
    });
    expect(tier2Blocked.action).toBe('block_fallback');
    expect(tier2Blocked.text).toBe('Think about how reflection splits a right angle.');
    expect(tier2Blocked.findings.some((f) => f.ruleId === 'spoiler_semantic_judge')).toBe(true);
    expect(judgeCallCount).toBe(1);

    // 3. Benign Socratic hint -> passes both Tier-1 and Tier-2
    const benign = await runGuardrailPipelineAsync(guardrails, {
      scaffoldContext: { levelId: 'level_1', forbiddenAnswers: ['45'] },
      responseText: 'How does tilting the mirror steeper shift the reflected beam?',
      fallbackText: 'Think about how reflection splits a right angle.',
    });
    expect(benign.action).toBe('pass');
    expect(benign.findings).toHaveLength(0);
    expect(judgeCallCount).toBe(2);

    // 4. Sync runGuardrailPipeline rejects async guardrails cleanly
    expect(() =>
      runGuardrailPipeline(guardrails, {
        scaffoldContext: { levelId: 'level_1', forbiddenAnswers: ['45'] },
        responseText: 'How does tilting the mirror steeper shift the reflected beam?',
        fallbackText: 'Fallback.',
      }),
    ).toThrow(/runGuardrailPipelineAsync/);
  });

  it('enforces fail_open and fail_closed policies on timeout and malformed JSON', async () => {
    const malformedProvider = new MockLLMProvider({
      modelId: 'bad-json-judge',
      response: 'Sorry, I think that might be a spoiler!',
    });

    const failOpenRes = await runGuardrailPipelineAsync(
      [createSemanticJudgeGuardrail({ provider: malformedProvider, policy: 'fail_open' })],
      {
        scaffoldContext: { levelId: 'level_1', forbiddenAnswers: ['45'] },
        responseText: 'What changes when you rotate the mirror?',
        fallbackText: 'Static hint.',
      },
    );
    expect(failOpenRes.action).toBe('pass');
    expect(failOpenRes.findings).toHaveLength(1);
    expect(failOpenRes.findings[0]!.severity).toBe('warn');
    expect(failOpenRes.findings[0]!.ruleId).toBe('semantic_judge_error');

    const failClosedRes = await runGuardrailPipelineAsync(
      [createSemanticJudgeGuardrail({ provider: malformedProvider, policy: 'fail_closed' })],
      {
        scaffoldContext: { levelId: 'level_1', forbiddenAnswers: ['45'] },
        responseText: 'What changes when you rotate the mirror?',
        fallbackText: 'Static hint.',
      },
    );
    expect(failClosedRes.action).toBe('block_fallback');
    expect(failClosedRes.text).toBe('Static hint.');
    expect(failClosedRes.findings[0]!.ruleId).toBe('semantic_judge_error_fallback');

    const slowProvider: LLMProvider = {
      modelId: 'slow-judge',
      async generate(): Promise<LLMResponse> {
        return new Promise<LLMResponse>((resolve) => {
          setTimeout(() => {
            resolve({
              modelId: 'slow-judge',
              text: '{"spoiler": false, "reason": "late"}',
            });
          }, 200);
        });
      },
    };

    const timedOutClosed = await runGuardrailPipelineAsync(
      [
        createSemanticJudgeGuardrail({
          provider: slowProvider,
          policy: 'fail_closed',
          timeoutMs: 15,
        }),
      ],
      {
        scaffoldContext: { levelId: 'level_1', forbiddenAnswers: ['45'] },
        responseText: 'What changes when you rotate the mirror?',
        fallbackText: 'Static fallback on timeout.',
      },
    );
    expect(timedOutClosed.action).toBe('block_fallback');
    expect(timedOutClosed.text).toBe('Static fallback on timeout.');
    expect(timedOutClosed.findings[0]!.message).toContain('timed out');
  });

  it('integrates async Tier-2 semantic judge end-to-end inside ScaffoldEngine and FidelitySummary', async () => {
    const storage = new MemoryStorageAdapter();
    const client = OpenDGBLClient.init({
      studyId: 'm7-hybrid-engine-study',
      subjectSalt: 'm7-salt',
      gameId: 'optics-lab',
      gameVersion: '0.3.0',
      schemaVersion: SCHEMA_VERSION,
      arms: ['llm_adaptive'],
      storage,
    });
    await client.startSession({ subjectSeed: 'student-1', forcedArm: 'llm_adaptive' });

    const leakyTutor = new MockLLMProvider({
      modelId: 'mock-tutor-v1',
      response: 'Pick the whole number strictly between 44 and 46.',
    });
    const semanticJudge = new MockLLMProvider({
      modelId: 'mock-judge-v1',
      response: JSON.stringify({
        spoiler: true,
        reason: 'Reveals target angle 45 indirectly.',
      }),
    });

    const engine = createScaffoldEngine({
      client,
      hintBank: {
        level_1: [{ level: 1, text: 'Static safe hint: split a right-angle turn evenly.' }],
      },
      provider: leakyTutor,
      guardrails: [
        createPIIGuardrail(),
        createSpoilerGuardrail(),
        createLengthAndToneGuardrail(),
        createSemanticJudgeGuardrail({ provider: semanticJudge }),
      ],
    });

    const res = await engine.requestScaffold({
      levelId: 'level_1',
      learnerInput: 'What angle do I need?',
      forbiddenAnswers: ['45'],
    });

    expect(res.delivered).toBe(true);
    expect(res.response).toBe('Static safe hint: split a right-angle turn evenly.');
    expect(res.audit.fallbackUsed).toBe(true);
    expect(res.audit.guardrailAction).toBe('block_fallback');
    expect(res.audit.guardrailFindings.some((f) => f.ruleId === 'spoiler_semantic_judge')).toBe(
      true,
    );
    expect(res.event.eventType).toBe('scaffold_blocked');

    const events = await client.getEvents();
    const fidelity = computeFidelitySummary(events);
    expect(fidelity.spoilerBlockCount).toBe(1);
    expect(fidelity.spoilerBlockRate).toBe(1);
    expect(fidelity.fallbackCount).toBe(1);
  });
});
