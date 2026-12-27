import { describe, expect, it } from 'vitest';
import {
  detectPII,
  isPseudonymizedSubjectId,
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
  type HintBank,
  type LLMRequest,
} from '@opendgbl/scaffold';
import {
  exportAnonymizedBundle,
  parseCSV,
} from '@opendgbl/exporters';

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

const CLASSROOM_HINT_BANK: HintBank = {
  level_1: [
    {
      level: 1,
      id: 'l1_meta',
      text: 'Observe which gas bubbles appear when you raise the lamp brightness.',
      scaffoldLevel: 1,
    },
    {
      level: 2,
      id: 'l1_concept',
      text: 'Think about the light-driven biological process inside green plant leaves.',
      scaffoldLevel: 2,
    },
  ],
  level_2: [
    {
      level: 1,
      id: 'l2_meta',
      text: 'Check how balancing both sides changes the remaining coefficient.',
      scaffoldLevel: 1,
    },
    {
      level: 2,
      id: 'l2_concept',
      text: 'Subtract the constant first, then divide to isolate the unknown.',
      scaffoldLevel: 2,
    },
  ],
};

const CODING_MAP: Record<string, string[]> = {
  level_start: ['EXPLORE'],
  attempt_submit: ['ATTEMPT'],
  error: ['ERROR'],
  puzzle_solved: ['SOLVE'],
  scaffold_delivered: ['SCAFFOLD_USE'],
  scaffold_blocked: ['SCAFFOLD_FALLBACK'],
  scaffold_fallback: ['SCAFFOLD_FALLBACK'],
  scaffold_suppressed: ['HELP_SEEK_CTRL'],
  scaffold_adopted: ['SCAFFOLD_ADOPT'],
};

describe('End-to-End 30-Student Three-Arm Simulated Classroom Experiment', () => {
  it('verifies balanced randomization, spoiler interception, offline recovery, zero-PII export, and all 5 research formats', async () => {
    const N_STUDENTS = 30;
    let clockMs = 1_760_000_000_000;
    const rng = createSeededRng(20261226);
    const sharedStorage = new MemoryStorageAdapter();

    const baseConfig: StudyConfig = {
      studyId: 'classroom-rct-2026',
      gameId: 'ai-science-sandbox',
      gameVersion: '1.0.0',
      schemaVersion: SCHEMA_VERSION,
      arms: ['control', 'static_hint', 'llm_adaptive'],
      assignmentStrategy: 'blocked',
      subjectSalt: 'zju-classroom-salt-2026',
      codingMap: CODING_MAP,
      storage: sharedStorage,
      clock: () => {
        clockMs += 1500;
        return clockMs;
      },
      rng,
    };

    const client = OpenDGBLClient.init(baseConfig);

    // Track injected PII strings to verify ZERO survive anonymized bundle export
    const injectedPIITokens: string[] = [];

    // Deterministic LLM behavior:
    // - 2 level_1 calls leak exact spoiler ("photosynthesis") and 1 level_2 call leaks numeric/formula ("x=5", "42")
    // - 1 call simulates a transient provider error (triggers static fallback)
    // - 1 call echoes a learner email (caught by PII guardrail)
    // - Remaining requests return valid Socratic scaffolding
    let llmCallCounter = 0;
    let level1Leaks = 0;
    let level2Leaks = 0;
    const mockProvider = new MockLLMProvider({
      modelId: 'mock-socratic-tutor-2026',
      simulatedLatencyMs: 2,
      tokenUsage: { promptTokens: 120, completionTokens: 32, totalTokens: 152 },
      handler: (req: LLMRequest) => {
        llmCallCounter += 1;
        const isLevel2 = req.userPrompt.includes('Level: level_2');
        if (!isLevel2 && level1Leaks < 2 && (llmCallCounter === 1 || llmCallCounter === 7)) {
          level1Leaks += 1;
          return 'Actually the answer is photosynthesis, just type that in.';
        }
        if (isLevel2 && level2Leaks < 1) {
          level2Leaks += 1;
          return 'After solving the equation you will get x=5 and total 42.';
        }
        if (llmCallCounter === 5) {
          throw new Error('Simulated LLM upstream 503 outage');
        }
        if (llmCallCounter === 6) {
          return 'Good hypothesis! Reach out via teacher.leak@zju.edu.cn if still stuck, or test another light setting?';
        }
        // Verify raw PII was scrubbed before entering the LLM prompt
        expect(req.userPrompt).not.toContain('@school.edu.cn');
        expect(req.userPrompt).not.toContain('13800138');
        return 'What changes in your measurement when you hold temperature steady and vary only one factor?';
      },
    });
    injectedPIITokens.push('teacher.leak@zju.edu.cn');

    const scaffoldEngine = createScaffoldEngine({
      client,
      hintBank: CLASSROOM_HINT_BANK,
      provider: mockProvider,
      modelParams: { temperature: 0.2, maxTokens: 180, seed: 101 },
      guardrails: [
        createPIIGuardrail(),
        createSpoilerGuardrail(),
        createLengthAndToneGuardrail({ maxChars: 260, requireQuestionPrompt: true }),
      ],
      clock: baseConfig.clock,
      rng,
    });

    let offlineRecoverySessionId = '';
    let offlineRecoverySubjectId = '';

    for (let i = 1; i <= N_STUDENTS; i += 1) {
      const padded = String(i).padStart(2, '0');
      const rawEmail = `student${padded}@school.edu.cn`;
      const rawPhone = `138001380${padded}`;
      const rawStudentId = `20260100${padded}`;
      const rawNameEn = `Alice Student${padded}`;
      const rawNameZh = i % 2 === 0 ? '王小明' : '张伟';
      const rawNationalId = `33010620080101${String(1000 + i)}`;

      injectedPIITokens.push(rawEmail, rawPhone, rawStudentId, rawNameZh, rawNationalId);

      const session = await client.startSession({
        subjectSeed: `${rawStudentId}:${rawEmail}`,
        locale: i % 2 === 0 ? 'zh-CN' : 'en-US',
        metadata: {
          classroom: 'Grade8-A',
          rawTeacherNote: `Student email ${rawEmail}, 学号：${rawStudentId}`,
        },
      });

      expect(isPseudonymizedSubjectId(session.subjectId)).toBe(true);
      expect(session.subjectId).not.toContain(rawStudentId);

      // Pre-test scores
      const preKnowledge = 45 + (i % 15);
      await client.logSurvey('pre', 'knowledge', preKnowledge);
      await client.logSurvey('pre', 'self_efficacy', { score: 3.0 + (i % 3) * 0.2 });

      // Level 1: start -> failed attempt -> scaffold request -> solve
      await client.logGameplay('level_start', { difficulty: 1 }, { levelId: 'level_1', stanzaId: 'L1' });
      await client.logGameplay(
        'attempt_submit',
        {
          correct: false,
          note: `My name is ${rawNameEn} and my phone is ${rawPhone}.`,
        },
        { levelId: 'level_1', stanzaId: 'L1' },
      );
      await client.logGameplay('error', { code: 'concept_misalignment' }, { levelId: 'level_1', stanzaId: 'L1' });

      const scaf1 = await scaffoldEngine.requestScaffold({
        levelId: 'level_1',
        stanzaId: 'L1',
        learnerInput: `我叫${rawNameZh}，邮箱 ${rawEmail}，身份证 ${rawNationalId}，请问叶片为什么冒泡？`,
        gameState: { lightIntensity: 70, bubblesPerMin: 18 },
        forbiddenAnswers: ['photosynthesis'],
      });

      if (session.arm === 'control') {
        expect(scaf1.delivered).toBe(false);
        expect(scaf1.response).toBe('');
      } else {
        expect(scaf1.delivered).toBe(true);
        expect(scaf1.response.toLowerCase()).not.toContain('photosynthesis');
        await scaffoldEngine.recordScaffoldAdoption(scaf1.audit.requestId, true, {
          levelId: 'level_1',
          stanzaId: 'L1',
        });
      }

      // Simulate offline reload recovery mid-session for student #15
      if (i === 15) {
        offlineRecoverySessionId = session.sessionId;
        offlineRecoverySubjectId = session.subjectId;
        const persistedJson = JSON.stringify(sharedStorage.exportSnapshot());
        const hydratedStorage = new MemoryStorageAdapter();
        hydratedStorage.importSnapshot(JSON.parse(persistedJson));

        const recoveredClient = OpenDGBLClient.init({
          ...baseConfig,
          storage: hydratedStorage,
        });
        const resumed = await recoveredClient.resumeSession(session.sessionId);
        expect(resumed).not.toBeNull();
        expect(resumed?.subjectId).toBe(session.subjectId);

        // Log remaining events on the recovered client & sync back to sharedStorage
        await recoveredClient.logGameplay(
          'attempt_submit',
          { correct: true, recoveredOffline: true },
          { levelId: 'level_1', stanzaId: 'L1' },
        );
        await recoveredClient.logGameplay('puzzle_solved', {}, { levelId: 'level_1', stanzaId: 'L1' });
        await recoveredClient.logGameplay('level_start', { difficulty: 2 }, { levelId: 'level_2', stanzaId: 'L2' });
        await recoveredClient.logGameplay('attempt_submit', { correct: true }, { levelId: 'level_2', stanzaId: 'L2' });
        await recoveredClient.logGameplay('puzzle_solved', {}, { levelId: 'level_2', stanzaId: 'L2' });
        await recoveredClient.logSurvey('post', 'knowledge', preKnowledge + 22);
        await recoveredClient.logSurvey('post', 'self_efficacy', { score: 4.1 });
        await recoveredClient.endSession({ recovered: true });

        // Copy hydrated snapshot back to sharedStorage so the classroom dataset includes recovered session
        sharedStorage.importSnapshot(hydratedStorage.exportSnapshot());
        continue;
      }

      await client.logGameplay('attempt_submit', { correct: true }, { levelId: 'level_1', stanzaId: 'L1' });
      await client.logGameplay('puzzle_solved', {}, { levelId: 'level_1', stanzaId: 'L1' });

      // Level 2: start -> error -> optional second scaffold -> solve
      await client.logGameplay('level_start', { difficulty: 2 }, { levelId: 'level_2', stanzaId: 'L2' });
      await client.logGameplay('attempt_submit', { correct: false }, { levelId: 'level_2', stanzaId: 'L2' });

      if (session.arm !== 'control' && i % 2 === 0) {
        const scaf2 = await scaffoldEngine.requestScaffold({
          levelId: 'level_2',
          stanzaId: 'L2',
          learnerInput: `Student ID: ${rawStudentId} stuck on solving equation`,
          forbiddenAnswers: ['x = 5', '42'],
        });
        expect(scaf2.delivered).toBe(true);
        expect(scaf2.response).not.toMatch(/\bx\s*=\s*5\b/i);
        expect(scaf2.response).not.toMatch(/(?<!\d)42(?!\d)/);
      }

      await client.logGameplay('attempt_submit', { correct: true }, { levelId: 'level_2', stanzaId: 'L2' });
      await client.logGameplay('puzzle_solved', {}, { levelId: 'level_2', stanzaId: 'L2' });

      // Post-test scores reflecting plausible arm gains
      const armBonus =
        session.arm === 'llm_adaptive' ? 28 : session.arm === 'static_hint' ? 18 : 10;
      await client.logSurvey('post', 'knowledge', preKnowledge + armBonus);
      await client.logSurvey('post', 'self_efficacy', { score: 3.6 + (i % 3) * 0.2 });
      await client.endSession({ levelsCompleted: 2 });
    }

    const sessions = await sharedStorage.listSessionRecords('classroom-rct-2026');
    expect(sessions).toHaveLength(N_STUDENTS);

    // 1. Verify balanced 3-arm randomization (10 / 10 / 10)
    const armCounts = { control: 0, static_hint: 0, llm_adaptive: 0 };
    for (const rec of sessions) {
      armCounts[rec.session.arm as keyof typeof armCounts] += 1;
    }
    expect(armCounts).toEqual({ control: 10, static_hint: 10, llm_adaptive: 10 });

    // 2. Verify offline-recovered session timeline integrity (strictly monotonic seq 1..K)
    const recoveredRecord = sessions.find((r) => r.session.sessionId === offlineRecoverySessionId);
    expect(recoveredRecord).toBeDefined();
    expect(recoveredRecord!.session.subjectId).toBe(offlineRecoverySubjectId);
    expect(recoveredRecord!.session.endedAtIso).toBeDefined();
    expect(recoveredRecord!.events.map((e) => e.seq)).toEqual(
      Array.from({ length: recoveredRecord!.events.length }, (_, idx) => idx + 1),
    );
    expect(
      recoveredRecord!.events.some(
        (e) => e.eventType === 'attempt_submit' && e.payload.recoveredOffline === true,
      ),
    ).toBe(true);

    // 3. Verify Intervention Fidelity Summary across entire classroom
    const allRawEvents = sessions.flatMap((s) => s.events);
    const rawFidelity = computeFidelitySummary(allRawEvents);
    expect(rawFidelity.armAdherenceRate).toBe(1);
    expect(rawFidelity.protocolDeviationCount).toBe(0);
    expect(rawFidelity.spoilerBlockCount).toBe(3); // calls #1, #4, #7
    expect(rawFidelity.fallbackCount).toBe(4); // 3 spoiler blocks + 1 provider 503 outage (#5)
    expect(rawFidelity.piiRedactionCount).toBe(1); // call #6 echoed email
    expect(rawFidelity.suppressedCount).toBe(10); // 10 control arm requests
    expect(rawFidelity.byArm.control?.delivered).toBe(0);
    expect(rawFidelity.byArm.llm_adaptive?.spoilerBlocks).toBe(3);
    expect(rawFidelity.modelVersionDriftDetected).toBe(false);
    expect(rawFidelity.promptVersionDriftDetected).toBe(false);

    // 4. Export full PII-scrubbed anonymized bundle
    const bundle = exportAnonymizedBundle(sessions, {
      exportedAtIso: '2026-12-26T18:00:00.000Z',
      lsaOptions: { includeCategories: ['gameplay', 'scaffold'] },
      enaOptions: { includeCategories: ['gameplay', 'scaffold'] },
    });

    expect(bundle.manifest.schemaVersion).toBe(SCHEMA_VERSION);
    expect(bundle.manifest.sessionCount).toBe(N_STUDENTS);
    expect(bundle.manifest.armCounts).toEqual({
      control: 10,
      llm_adaptive: 10,
      static_hint: 10,
    });
    expect(bundle.manifest.piiRedactionCount).toBeGreaterThanOrEqual(N_STUDENTS * 4);
    expect(bundle.manifest.rawResponsesStripped).toBeGreaterThan(0);

    // 5. Assert ZERO raw PII survives ANYWHERE in the anonymized bundle or any of the 5 exports
    const serializedAllExports = [
      JSON.stringify(bundle.sessions),
      bundle.exports.spssWideCsv,
      bundle.exports.lsa.csv,
      bundle.exports.lsa.gseqSds,
      bundle.exports.enaStanzaCsv,
      bundle.exports.openGameDataJsonl,
      JSON.stringify(bundle.exports.xapiSgStatements),
    ].join('\n');

    for (const token of injectedPIITokens) {
      expect(serializedAllExports).not.toContain(token);
    }
    expect(detectPII(bundle.sessions).totalRedactions).toBe(0);
    expect(detectPII(bundle.exports.spssWideCsv).totalRedactions).toBe(0);
    expect(detectPII(bundle.exports.openGameDataJsonl).totalRedactions).toBe(0);
    expect(detectPII(bundle.exports.xapiSgStatements).totalRedactions).toBe(0);

    // Also confirm rawResponse is stripped from bundle sessions, OGD, and xAPI
    for (const rec of bundle.sessions) {
      for (const ev of rec.events) {
        if (ev.scaffoldAudit) {
          expect(ev.scaffoldAudit.rawResponse).toBeUndefined();
        }
      }
    }

    // 6. Structural assertions on Export #1: SPSS/R Wide CSV
    const spssRows = parseCSV(bundle.exports.spssWideCsv);
    expect(spssRows).toHaveLength(N_STUDENTS + 1);
    const spssHeader = spssRows[0]!;
    for (const requiredCol of [
      'subject_id',
      'session_id',
      'study_id',
      'arm',
      'duration_ms',
      'total_events',
      'gameplay_events',
      'attempt_count',
      'correct_count',
      'accuracy_rate',
      'scaffold_requests',
      'scaffold_delivered',
      'spoiler_blocks',
      'fallback_count',
      'fidelity_adherence_rate',
      'pre_knowledge',
      'post_knowledge',
      'gain_knowledge',
    ]) {
      expect(spssHeader).toContain(requiredCol);
    }
    let spssSpoilerTotal = 0;
    for (let r = 1; r < spssRows.length; r += 1) {
      const row = spssRows[r]!;
      const arm = row[spssHeader.indexOf('arm')]!;
      const pre = Number(row[spssHeader.indexOf('pre_knowledge')]);
      const post = Number(row[spssHeader.indexOf('post_knowledge')]);
      const gain = Number(row[spssHeader.indexOf('gain_knowledge')]);
      const acc = Number(row[spssHeader.indexOf('accuracy_rate')]);
      const spoilers = Number(row[spssHeader.indexOf('spoiler_blocks')]);

      expect(row[spssHeader.indexOf('subject_id')]).toMatch(/^subj_[0-9a-f]{12}$/);
      expect(gain).toBeCloseTo(post - pre, 4);
      expect(acc).toBeGreaterThanOrEqual(0);
      expect(acc).toBeLessThanOrEqual(1);
      if (arm !== 'llm_adaptive') {
        expect(spoilers).toBe(0);
      }
      spssSpoilerTotal += spoilers;
    }
    expect(spssSpoilerTotal).toBe(3);

    // 7. Structural assertions on Export #2: LSA CSV + GSEQ .sds + Bakeman-Quera lag-1 z-scores
    const lsaCsvRows = parseCSV(bundle.exports.lsa.csv);
    expect(lsaCsvRows[0]).toEqual([
      'subject_id',
      'arm',
      'seq_index',
      'level_id',
      'timestamp_ms',
      'elapsed_ms',
      'code',
    ]);
    expect(lsaCsvRows.length).toBeGreaterThan(N_STUDENTS * 5);

    const gseqLines = bundle.exports.lsa.gseqSds.split('\n');
    expect(gseqLines[0]).toMatch(/^%/);
    expect(gseqLines[1]).toBe('Event');
    expect(gseqLines[2]).toMatch(/^\(.+\)$/);
    expect(gseqLines.some((l) => l.startsWith('*arm ='))).toBe(true);
    const streamLines = gseqLines.filter((l) => l.startsWith('<') && l.endsWith('/'));
    expect(streamLines).toHaveLength(N_STUDENTS);

    const tm = bundle.exports.lsa.transitionMatrix;
    expect(tm.totalTransitions).toBeGreaterThan(N_STUDENTS * 4);
    expect(tm.codes.length).toBeGreaterThanOrEqual(4);
    for (const rCode of tm.codes) {
      for (const cCode of tm.codes) {
        expect(Number.isFinite(tm.zScores[rCode]![cCode])).toBe(true);
      }
    }
    expect(Object.keys(bundle.exports.lsa.byArmTransitionMatrices).sort()).toEqual([
      'control',
      'llm_adaptive',
      'static_hint',
    ]);

    // 8. Structural assertions on Export #3: ENA Binary Stanza CSV
    const enaRows = parseCSV(bundle.exports.enaStanzaCsv);
    const enaHeader = enaRows[0]!;
    expect(enaHeader.slice(0, 6)).toEqual([
      'arm',
      'subject_id',
      'session_id',
      'level_id',
      'line_index',
      'timestamp_ms',
    ]);
    const enaCodes = enaHeader.slice(6);
    expect(enaCodes.length).toBeGreaterThanOrEqual(4);
    expect(enaCodes).toEqual([...enaCodes].sort());

    const enaSubjects = new Set<string>();
    const enaLevels = new Set<string>();
    for (let r = 1; r < enaRows.length; r += 1) {
      const row = enaRows[r]!;
      enaSubjects.add(row[1]!);
      enaLevels.add(row[3]!);
      for (let c = 6; c < row.length; c += 1) {
        expect(['0', '1']).toContain(row[c]);
      }
    }
    expect(enaSubjects.size).toBe(N_STUDENTS);
    expect(enaLevels.has('level_1')).toBe(true);
    expect(enaLevels.has('level_2')).toBe(true);

    // 9. Structural assertions on Export #4: OpenGameData JSONL
    const ogdLines = bundle.exports.openGameDataJsonl.split('\n').filter(Boolean);
    expect(ogdLines).toHaveLength(bundle.manifest.eventCount);
    let ogdScaffoldAuditCount = 0;
    for (const line of ogdLines) {
      const parsed = JSON.parse(line) as Record<string, unknown>;
      expect(parsed.app_id).toBe('ai-science-sandbox');
      expect(parsed.app_version).toBe('1.0.0');
      expect(typeof parsed.session_id).toBe('string');
      expect(String(parsed.user_id)).toMatch(/^subj_[0-9a-f]{12}$/);
      expect(typeof parsed.event_name).toBe('string');
      expect(typeof parsed.timestamp).toBe('string');
      expect(typeof parsed.event_sequence_index).toBe('number');
      expect(typeof parsed.event_data).toBe('object');
      expect(typeof parsed.game_state).toBe('object');
      const eventData = parsed.event_data as Record<string, unknown>;
      if (eventData.scaffold_audit) {
        ogdScaffoldAuditCount += 1;
        expect((eventData.scaffold_audit as Record<string, unknown>).rawResponse).toBeUndefined();
      }
    }
    expect(ogdScaffoldAuditCount).toBeGreaterThanOrEqual(N_STUDENTS);

    // 10. Structural assertions on Export #5: xAPI-SG JSON Statements
    const xapiJson = JSON.stringify(bundle.exports.xapiSgStatements);
    const parsedXapi = JSON.parse(xapiJson) as Array<Record<string, unknown>>;
    expect(parsedXapi).toHaveLength(bundle.manifest.eventCount);
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    for (const stmt of parsedXapi) {
      expect(String(stmt.id)).toMatch(uuidRegex);
      const actor = stmt.actor as { objectType: string; account: { name: string }; mbox?: string };
      expect(actor.objectType).toBe('Agent');
      expect(actor.mbox).toBeUndefined();
      expect(actor.account.name).toMatch(/^subj_[0-9a-f]{12}$/);
      expect((stmt.verb as { id: string }).id).toMatch(/^https?:\/\//);
      expect((stmt.object as { id: string }).id).toMatch(/^https?:\/\//);
      expect(String((stmt.context as { registration: string }).registration)).toMatch(uuidRegex);
      expect(Number.isNaN(Date.parse(String(stmt.timestamp)))).toBe(false);
    }
  });
});
