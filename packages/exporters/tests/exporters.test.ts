import { describe, expect, it } from 'vitest';
import {
  MemoryStorageAdapter,
  OpenDGBLClient,
  SCHEMA_VERSION,
} from '@opendgbl/core';
import {
  computeLag1TransitionMatrix,
  exportENAStanzaCSV,
  exportLSASequence,
  exportOpenGameDataJSONL,
  exportSPSSWideCSV,
  exportXAPISGStatements,
  parseCSV,
} from '@opendgbl/exporters';

describe('@opendgbl/exporters unit tests', () => {
  it('computes exact Bakeman-Quera / Haberman lag-1 z-scores', () => {
    // Sequence: A B A B A B A B A B (transitions: A->B = 5, B->A = 4, total N = 9)
    // Row totals: A=5, B=4; Col totals: A=4, B=5
    // Expected(A->B) = 5*5/9 = 25/9 = 2.7778
    // Var(A->B) = (25/9)*(1 - 5/9)*(1 - 5/9) = (25/9)*(4/9)*(4/9) = 400/729
    // SD = 20/27 = 0.74074...
    // z(A->B) = (5 - 25/9) / (20/27) = (20/9) / (20/27) = +3.0000
    const matrix = computeLag1TransitionMatrix(
      [['A', 'B', 'A', 'B', 'A', 'B', 'A', 'B', 'A', 'B']],
      ['A', 'B'],
    );
    expect(matrix.totalTransitions).toBe(9);
    expect(matrix.counts.A?.B).toBe(5);
    expect(matrix.counts.B?.A).toBe(4);
    expect(matrix.zScores.A?.B).toBeCloseTo(3.0, 4);
    expect(matrix.zScores.B?.A).toBeCloseTo(3.0, 4);
    expect(matrix.zScores.A?.A).toBeCloseTo(-3.0, 4);
    expect(matrix.significantTransitions.length).toBe(4);
  });

  it('uses Iterative Proportional Fitting (IPF) for structural diagonal zeros when allowSelfTransitions is false', () => {
    // 2-code alternating sequence with structural zeros: A must go to B and B must go to A (zero stochastic association)
    const twoCode = computeLag1TransitionMatrix(
      [['A', 'B', 'A', 'B', 'A', 'B']],
      ['A', 'B'],
      { allowSelfTransitions: false },
    );
    expect(twoCode.expected.A?.A).toBe(0);
    expect(twoCode.expected.B?.B).toBe(0);
    expect(twoCode.zScores.A?.A).toBe(0);
    expect(twoCode.zScores.A?.B).toBe(0);
    expect(twoCode.significantTransitions).toHaveLength(0);

    // 3-code cyclic sequence A->B->C->A... with structural zeros:
    // Diagonal expected values must remain strictly 0, and A->B, B->C, C->A must be strongly positive
    const cyclic = computeLag1TransitionMatrix(
      [['A', 'B', 'C', 'A', 'B', 'C', 'A', 'B', 'C', 'A', 'B', 'C', 'A']],
      ['A', 'B', 'C'],
      { allowSelfTransitions: false },
    );
    expect(cyclic.expected.A?.A).toBe(0);
    expect(cyclic.expected.B?.B).toBe(0);
    expect(cyclic.expected.C?.C).toBe(0);
    expect(cyclic.zScores.A?.A).toBe(0);
    expect(cyclic.zScores.A?.B).toBeGreaterThan(1.96);
    expect(cyclic.zScores.B?.C).toBeGreaterThan(1.96);
    expect(cyclic.zScores.C?.A).toBeGreaterThan(1.96);
    expect(cyclic.significantTransitions.every((cell) => cell.given !== cell.target)).toBe(true);
  });

  it('exports SPSS wide CSV (session and level granularity), ENA binary CSV, LSA + GSEQ, OGD JSONL, and xAPI-SG', async () => {
    let ts = 1_750_000_000_000;
    const client = OpenDGBLClient.init({
      studyId: 'unit-exp',
      gameId: 'fraction-craft',
      gameVersion: '0.2.0',
      schemaVersion: SCHEMA_VERSION,
      arms: ['static_hint'],
      codingMap: {
        level_start: ['ORIENT'],
        attempt_submit: ['TRY'],
        puzzle_solved: ['SOLVE'],
      },
      storage: new MemoryStorageAdapter(),
      clock: () => {
        ts += 2000;
        return ts;
      },
    });

    await client.startSession({ subjectSeed: 'student-a', forcedArm: 'static_hint' });
    await client.logSurvey('pre', 'fractions', { score: 50, confidence: 3 });
    await client.logGameplay('level_start', {}, { levelId: 'L1', stanzaId: 'L1_S1' });
    await client.logGameplay('attempt_submit', { correct: false }, { levelId: 'L1', stanzaId: 'L1_S1' });
    await client.logGameplay('attempt_submit', { correct: true }, { levelId: 'L1', stanzaId: 'L1_S1' });
    await client.logGameplay('puzzle_solved', {}, { levelId: 'L1', stanzaId: 'L1_S1' });
    await client.logSurvey('post', 'fractions', { score: 80, confidence: 4 });
    await client.endSession();

    const records = await client.listSessionRecords();

    // SPSS session granularity
    const spss = parseCSV(exportSPSSWideCSV(records));
    expect(spss).toHaveLength(2);
    const hdr = spss[0]!;
    const row = spss[1]!;
    expect(row[hdr.indexOf('attempt_count')]).toBe('2');
    expect(row[hdr.indexOf('correct_count')]).toBe('1');
    expect(row[hdr.indexOf('accuracy_rate')]).toBe('0.5');
    expect(row[hdr.indexOf('pre_fractions')]).toBe('50');
    expect(row[hdr.indexOf('post_fractions')]).toBe('80');
    expect(row[hdr.indexOf('gain_fractions')]).toBe('30');
    expect(row[hdr.indexOf('gain_fractions_confidence')]).toBe('1');

    // SPSS level granularity
    const spssByLevel = parseCSV(exportSPSSWideCSV(records, { granularity: 'level' }));
    expect(spssByLevel[0]).toContain('level_id');
    expect(spssByLevel.length).toBeGreaterThanOrEqual(2);

    // LSA + GSEQ
    const lsa = exportLSASequence(records, { includeCategories: ['gameplay'] });
    const lsaRows = parseCSV(lsa.csv);
    expect(lsaRows[0]).toEqual([
      'subject_id',
      'arm',
      'seq_index',
      'level_id',
      'timestamp_ms',
      'elapsed_ms',
      'code',
    ]);
    expect(lsaRows).toHaveLength(5); // header + 4 gameplay events
    expect(lsa.gseqSds).toContain('Event');
    expect(lsa.gseqSds).toContain('(ORIENT SOLVE TRY)');
    expect(lsa.gseqSds).toContain('ORIENT TRY TRY SOLVE /');

    // ENA binary stanza CSV
    const enaRows = parseCSV(
      exportENAStanzaCSV(records, {
        includeCategories: ['gameplay'],
        includeStanzaId: true,
      }),
    );
    expect(enaRows[0]).toEqual([
      'arm',
      'subject_id',
      'session_id',
      'level_id',
      'stanza_id',
      'line_index',
      'timestamp_ms',
      'ORIENT',
      'SOLVE',
      'TRY',
    ]);
    // Every binary indicator cell is strictly '0' or '1'
    for (let r = 1; r < enaRows.length; r += 1) {
      for (let c = 7; c < enaRows[r]!.length; c += 1) {
        expect(['0', '1']).toContain(enaRows[r]![c]);
      }
    }

    // OpenGameData JSONL
    const ogdLines = exportOpenGameDataJSONL(records).split('\n').filter(Boolean);
    expect(ogdLines).toHaveLength(records[0]!.events.length);
    const firstOgd = JSON.parse(ogdLines[0]!) as Record<string, unknown>;
    expect(firstOgd.app_id).toBe('fraction-craft');
    expect(firstOgd.event_sequence_index).toBe(1);

    // xAPI-SG
    const statements = exportXAPISGStatements(records);
    expect(statements).toHaveLength(records[0]!.events.length);
    expect(statements[0]!.verb.id).toBe('http://adlnet.gov/expapi/verbs/initialized');
    expect(statements[0]!.actor.account.name).toMatch(/^subj_[0-9a-f]{12}$/);
    expect(statements[0]!.context.contextActivities.category[0]!.id).toBe(
      'https://w3id.org/xapi/seriousgames/v1.0',
    );
  });
});
