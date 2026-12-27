import { describe, expect, it } from 'vitest';
import {
  MemoryStorageAdapter,
  OpenDGBLClient,
  SCHEMA_VERSION,
  type SessionRecord,
} from '@opendgbl/core';
import { createScaffoldEngine, MockLLMProvider } from '@opendgbl/scaffold';
import {
  auditDatasetIntegrity,
  exportAnonymizedBundle,
  exportSPSSWideCSV,
  parseCSV,
} from '../src/index.js';

describe('M9 longitudinal/delayed post-test SPSS, subject arm conflict audit & manifest integritySummary', () => {
  it('merges multi-session longitudinal subjects with delayed post-test retention_gain & retention_change', async () => {
    const storage = new MemoryStorageAdapter();
    let now = 1_800_000_000_000;
    const client = OpenDGBLClient.init({
      studyId: 'm9-longitudinal-study',
      subjectSalt: 'm9-private-salt',
      pseudonymization: 'sha256',
      gameId: 'photon-lab',
      gameVersion: '0.4.0',
      schemaVersion: SCHEMA_VERSION,
      arms: ['control', 'llm_adaptive'],
      assignmentStrategy: 'deterministic_hash',
      codingMap: {
        attempt_submit: ['HYPOTHESIS_TEST'],
        error: ['ERROR_FEEDBACK'],
        puzzle_solved: ['SOLVE'],
        scaffold_delivered: ['SCAFFOLD_USE'],
        scaffold_adopted: ['SCAFFOLD_ADOPT'],
      },
      storage,
      clock: () => {
        now += 1000;
        return now;
      },
    });

    const engine = createScaffoldEngine({
      client,
      hintBank: { level_1: [{ level: 1, text: 'Static hint.' }] },
      provider: new MockLLMProvider({
        modelId: 'mock-longitudinal-v1',
        response: 'What happens when you tilt the mirror steeper?',
        simulatedLatencyMs: 0,
      }),
    });

    // Day 1 Session (Intervention + pre/post) for learner-A (llm_adaptive)
    const s1 = await client.startSession({
      subjectSeed: 'learner-A',
      forcedArm: 'llm_adaptive',
      sessionId: 'sess_day1_A',
      metadata: { school: 'ZJU-Lab' },
    });
    await client.logSurvey('pre', 'knowledge', 50);
    await client.logGameplay('attempt_submit', { correct: false }, { levelId: 'level_1' });
    await client.logGameplay('error', {}, { levelId: 'level_1' });
    const scaf = await engine.requestScaffold({
      levelId: 'level_1',
      learnerInput: 'Why did it miss?',
      forbiddenAnswers: ['45'],
    });
    await engine.recordScaffoldAdoption(scaf.audit.requestId, true, { levelId: 'level_1' });
    await client.logGameplay('attempt_submit', { correct: true }, { levelId: 'level_1' });
    await client.logGameplay('puzzle_solved', {}, { levelId: 'level_1' });
    await client.logSurvey('post', 'knowledge', 86);
    await client.endSession();

    // Day 14 Follow-up Session (Delayed Retention Test + Level 2) for same learner-A
    now += 14 * 24 * 60 * 60 * 1000;
    const s2 = await client.startSession({
      subjectSeed: 'learner-A',
      forcedArm: 'llm_adaptive',
      sessionId: 'sess_day14_A',
    });
    expect(s2.subjectId).toBe(s1.subjectId);
    await client.logGameplay('attempt_submit', { correct: true }, { levelId: 'level_2' });
    await client.logGameplay('puzzle_solved', {}, { levelId: 'level_2' });
    await client.logSurvey('delayed', 'knowledge', 80);
    await client.endSession();

    // Control learner-B with pre/post/delayed in single session + follow-up
    await client.startSession({
      subjectSeed: 'learner-B',
      forcedArm: 'control',
      sessionId: 'sess_day1_B',
    });
    await client.logSurvey('pre', 'knowledge', 52);
    await client.logGameplay('attempt_submit', { correct: true }, { levelId: 'level_1' });
    await client.logGameplay('puzzle_solved', {}, { levelId: 'level_1' });
    await client.logSurvey('post', 'knowledge', 64);
    await client.endSession();

    await client.startSession({
      subjectSeed: 'learner-B',
      forcedArm: 'control',
      sessionId: 'sess_day14_B',
    });
    await client.logSurvey('delayed', 'knowledge', 58);
    await client.endSession();

    const records = await storage.listSessionRecords('m9-longitudinal-study');
    expect(records).toHaveLength(4);

    // Subject-level longitudinal SPSS export merges 4 sessions -> 2 subject rows
    const subjectCsv = exportSPSSWideCSV(records, {
      granularity: 'subject',
      includeMetadata: true,
    });
    const table = parseCSV(subjectCsv);
    const headers = table[0]!;
    const dataRows = table.slice(1);
    expect(dataRows).toHaveLength(2);

    const col = (row: string[], name: string): string => row[headers.indexOf(name)]!;
    const rowA = dataRows.find((r) => col(r, 'subject_id') === s1.subjectId)!;
    expect(col(rowA, 'session_count')).toBe('2');
    expect(col(rowA, 'session_ids')).toBe('sess_day1_A;sess_day14_A');
    expect(col(rowA, 'arm')).toBe('llm_adaptive');
    expect(col(rowA, 'attempt_count')).toBe('3');
    expect(col(rowA, 'correct_count')).toBe('2');
    expect(Number(col(rowA, 'accuracy_rate'))).toBeCloseTo(2 / 3, 4);
    expect(col(rowA, 'error_count')).toBe('1');
    expect(col(rowA, 'levels_completed')).toBe('2');
    expect(col(rowA, 'scaffold_requests')).toBe('1');
    expect(col(rowA, 'scaffold_adopted_count')).toBe('1');
    expect(col(rowA, 'scaffold_adoption_rate')).toBe('1');
    expect(col(rowA, 'pre_knowledge')).toBe('50');
    expect(col(rowA, 'post_knowledge')).toBe('86');
    expect(col(rowA, 'delayed_knowledge')).toBe('80');
    expect(col(rowA, 'gain_knowledge')).toBe('36');
    expect(col(rowA, 'retention_gain_knowledge')).toBe('30');
    expect(col(rowA, 'retention_change_knowledge')).toBe('-6');
    expect(col(rowA, 'meta_school')).toBe('ZJU-Lab');

    // Audit integrity tracks hasDelayedSurvey and populates manifest.integritySummary
    const audit = auditDatasetIntegrity(records);
    expect(audit.overallStatus).toBe('pass');
    expect(audit.attritionByArm['llm_adaptive']!.hasDelayedSurvey).toBe(1);
    expect(audit.attritionByArm['control']!.hasDelayedSurvey).toBe(1);
    expect(audit.fidelityAndPrivacy.subjectArmConflictCount).toBe(0);

    const bundle = exportAnonymizedBundle(records);
    expect(bundle.manifest.integritySummary).toEqual({
      overallStatus: 'pass',
      maxDifferentialAttrition: 0,
      armBalanceChiSquare: 0,
      armBalancePValue: 1,
      uncodedEventRate: 0,
      subjectArmConflictCount: 0,
      issueCount: 0,
    });
  });

  it('flags cross-session subject_arm_conflict as error in auditDatasetIntegrity and bundle manifest', () => {
    const makeRec = (sessionId: string, arm: string): SessionRecord => ({
      session: {
        sessionId,
        subjectId: 'subj_abcdef0123456789',
        studyId: 'conflict-study',
        gameId: 'photon-lab',
        gameVersion: '0.4.0',
        arm,
        startedAtIso:
          sessionId === 's1' ? '2026-04-01T08:00:00.000Z' : '2026-04-08T08:00:00.000Z',
        endedAtIso:
          sessionId === 's1' ? '2026-04-01T08:15:00.000Z' : '2026-04-08T08:15:00.000Z',
      },
      events: [
        {
          eventId: `${sessionId}_e1`,
          sessionId,
          subjectId: 'subj_abcdef0123456789',
          arm,
          seq: 1,
          timestampMs: 1000,
          elapsedMs: 0,
          category: 'gameplay',
          eventType: 'puzzle_solved',
          levelId: 'level_1',
          behaviorCodes: ['SOLVE'],
          payload: {},
        },
      ],
    });

    const conflicting = [makeRec('s1', 'control'), makeRec('s2', 'llm_adaptive')];
    const report = auditDatasetIntegrity(conflicting);
    expect(report.overallStatus).toBe('fail');
    expect(report.fidelityAndPrivacy.subjectArmConflictCount).toBe(1);
    expect(report.issues.some((i) => i.code === 'subject_arm_conflict' && i.severity === 'error')).toBe(
      true,
    );

    const bundle = exportAnonymizedBundle(conflicting);
    expect(bundle.manifest.integritySummary.overallStatus).toBe('fail');
    expect(bundle.manifest.integritySummary.subjectArmConflictCount).toBe(1);
    expect(bundle.manifest.integritySummary.issueCount).toBeGreaterThanOrEqual(1);
  });

  it('preserves exact backward-compatible session-level SPSS columns when no delayed surveys exist', () => {
    const rec: SessionRecord = {
      session: {
        sessionId: 'sess_legacy',
        subjectId: 'subj_112233445566',
        studyId: 'legacy-study',
        gameId: 'photon-lab',
        gameVersion: '0.3.0',
        arm: 'control',
        startedAtIso: '2026-04-01T08:00:00.000Z',
        endedAtIso: '2026-04-01T08:10:00.000Z',
      },
      events: [
        {
          eventId: 'e1',
          sessionId: 'sess_legacy',
          subjectId: 'subj_112233445566',
          arm: 'control',
          seq: 1,
          timestampMs: 1000,
          elapsedMs: 0,
          category: 'survey',
          eventType: 'pre_knowledge',
          payload: { phase: 'pre', instrumentId: 'knowledge', values: { score: 40 } },
        },
        {
          eventId: 'e2',
          sessionId: 'sess_legacy',
          subjectId: 'subj_112233445566',
          arm: 'control',
          seq: 2,
          timestampMs: 2000,
          elapsedMs: 1000,
          category: 'survey',
          eventType: 'post_knowledge',
          payload: { phase: 'post', instrumentId: 'knowledge', values: { score: 75 } },
        },
      ],
    };

    const csv = exportSPSSWideCSV([rec]);
    const headers = parseCSV(csv)[0]!;
    expect(headers).toContain('session_id');
    expect(headers).not.toContain('session_count');
    expect(headers).toContain('pre_knowledge');
    expect(headers).toContain('post_knowledge');
    expect(headers).toContain('gain_knowledge');
    expect(headers.some((h) => h.startsWith('delayed_') || h.startsWith('retention_'))).toBe(false);
  });

  it('forwards lsaOptions.codingMap to bundle manifest integritySummary so coded maps are not falsely flagged uncoded', () => {
    const rec: SessionRecord = {
      session: {
        sessionId: 'sess_cmap',
        subjectId: 'subj_998877665544',
        studyId: 'cmap-study',
        gameId: 'photon-lab',
        gameVersion: '0.4.0',
        arm: 'control',
        startedAtIso: '2026-04-01T08:00:00.000Z',
        endedAtIso: '2026-04-01T08:05:00.000Z',
      },
      events: [
        {
          eventId: 'e_cm_1',
          sessionId: 'sess_cmap',
          subjectId: 'subj_998877665544',
          arm: 'control',
          seq: 1,
          timestampMs: 1000,
          elapsedMs: 0,
          category: 'gameplay',
          eventType: 'attempt_submit',
          levelId: 'level_1',
          payload: { correct: true },
        },
      ],
    };

    const bundle = exportAnonymizedBundle([rec], {
      lsaOptions: { codingMap: { attempt_submit: ['HYPOTHESIS_TEST'] } },
    });
    expect(bundle.manifest.integritySummary.uncodedEventRate).toBe(0);
    expect(bundle.manifest.integritySummary.overallStatus).toBe('pass');
  });
});
