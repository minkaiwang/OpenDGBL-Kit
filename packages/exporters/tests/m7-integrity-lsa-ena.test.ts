import { describe, expect, it } from 'vitest';
import type { SessionRecord, TimelineEvent } from '@opendgbl/core';
import {
  auditDatasetIntegrity,
  chiSquareUpperTailPValue,
  computeENAAdjacencyMatrix,
  computeLagTransitionMatrix,
  exportLSASequence,
  parseCSV,
} from '../src/index.js';

function makeSession(params: {
  sessionId: string;
  subjectId: string;
  arm: string;
  completed?: boolean;
  events: Array<Partial<TimelineEvent> & { seq: number; eventType: string }>;
}): SessionRecord {
  const baseTs = 1_790_000_000_000;
  return {
    session: {
      sessionId: params.sessionId,
      subjectId: params.subjectId,
      studyId: 'm7-study',
      gameId: 'optics-lab',
      gameVersion: '0.3.0',
      arm: params.arm,
      startedAtIso: '2026-04-01T10:00:00.000Z',
      ...(params.completed !== false ? { endedAtIso: '2026-04-01T10:15:00.000Z' } : {}),
    },
    events: params.events.map((ev, idx) => ({
      eventId: ev.eventId ?? `${params.sessionId}_ev_${idx + 1}`,
      sessionId: params.sessionId,
      subjectId: params.subjectId,
      arm: ev.arm ?? params.arm,
      seq: ev.seq,
      timestampMs: ev.timestampMs ?? baseTs + ev.seq * 1000,
      elapsedMs: ev.elapsedMs ?? ev.seq * 1000,
      category: ev.category ?? 'gameplay',
      eventType: ev.eventType,
      levelId: ev.levelId ?? 'level_1',
      behaviorCodes: ev.behaviorCodes,
      payload: ev.payload ?? {},
      scaffoldAudit: ev.scaffoldAudit,
    })),
  };
}

describe('M7 RCT dataset integrity auditor', () => {
  it('computes accurate pure-TS chi-square upper-tail p-values', () => {
    expect(chiSquareUpperTailPValue(0, 2)).toBe(1);
    expect(chiSquareUpperTailPValue(3.8415, 1)).toBeCloseTo(0.05, 3);
    expect(chiSquareUpperTailPValue(5.9915, 2)).toBeCloseTo(0.05, 3);
    expect(chiSquareUpperTailPValue(13.8155, 2)).toBeCloseTo(0.001, 4);
    expect(chiSquareUpperTailPValue(7.8147, 3)).toBeCloseTo(0.05, 3);
  });

  it('passes cleanly on a balanced, complete, coded, PII-free RCT dataset', () => {
    const arms = ['control', 'static_hint', 'llm_adaptive'];
    const sessions: SessionRecord[] = [];
    for (let i = 0; i < 18; i += 1) {
      const arm = arms[i % 3]!;
      sessions.push(
        makeSession({
          sessionId: `sess_${i + 1}`,
          subjectId: `subj_${String(i + 1).padStart(12, '0')}`,
          arm,
          completed: true,
          events: [
            {
              seq: 1,
              category: 'session',
              eventType: 'session_start',
              payload: { usingDefaultStudySalt: false },
            },
            { seq: 2, category: 'survey', eventType: 'survey_pre', payload: { phase: 'pre', score: 60 } },
            { seq: 3, category: 'gameplay', eventType: 'attempt', behaviorCodes: ['HYPOTHESIS_TEST'] },
            { seq: 4, category: 'gameplay', eventType: 'solved', behaviorCodes: ['SOLVE'] },
            { seq: 5, category: 'survey', eventType: 'survey_post', payload: { phase: 'post', score: 82 } },
            { seq: 6, category: 'session', eventType: 'session_end', payload: {} },
          ],
        }),
      );
    }

    const report = auditDatasetIntegrity(sessions);
    expect(report.overallStatus).toBe('pass');
    expect(report.issues).toHaveLength(0);
    expect(report.timelineChecks.nonMonotonicSeqCount).toBe(0);
    expect(report.timelineChecks.duplicateSeqCount).toBe(0);
    expect(report.timelineChecks.seqGapCount).toBe(0);
    expect(report.timelineChecks.backwardTimestampCount).toBe(0);
    expect(report.maxDifferentialAttrition).toBe(0);
    expect(report.armBalance.chiSquare).toBe(0);
    expect(report.armBalance.pValue).toBe(1);
    expect(report.armBalance.balanced).toBe(true);
    expect(report.codingCoverage.uncodedEventRate).toBe(0);
    expect(report.fidelityAndPrivacy.protocolDeviationCount).toBe(0);
    expect(report.fidelityAndPrivacy.defaultStudySaltSessionCount).toBe(0);
    expect(report.fidelityAndPrivacy.remainingPIIHitCount).toBe(0);
  });

  it('flags timeline errors, differential attrition, arm imbalance, uncoded events, default salt, protocol deviations, and PII', () => {
    const sessions: SessionRecord[] = [];
    // 14 control (all completed) vs 3 llm_adaptive (only 1 completed) -> severe imbalance + WWC differential attrition
    for (let i = 0; i < 14; i += 1) {
      sessions.push(
        makeSession({
          sessionId: `ctrl_${i + 1}`,
          subjectId: `subj_c${String(i + 1).padStart(11, '0')}`,
          arm: 'control',
          completed: true,
          events: [
            {
              seq: 1,
              category: 'session',
              eventType: 'session_start',
              payload: { usingDefaultStudySalt: i === 0 },
            },
            // Uncoded gameplay event
            { seq: 2, category: 'gameplay', eventType: 'click' },
          ],
        }),
      );
    }

    for (let i = 0; i < 3; i += 1) {
      sessions.push(
        makeSession({
          sessionId: `llm_${i + 1}`,
          subjectId: `subj_l${String(i + 1).padStart(11, '0')}`,
          arm: 'llm_adaptive',
          completed: i === 0,
          events:
            i === 0
              ? [
                  { seq: 1, category: 'session', eventType: 'session_start', timestampMs: 5000 },
                  // Duplicate seq + backward timestamp + raw PII leak + cross-arm contamination
                  {
                    seq: 1,
                    category: 'scaffold',
                    eventType: 'scaffold_delivered',
                    timestampMs: 4000,
                    arm: 'control',
                    payload: { note: 'Contact alice@school.edu for details' },
                    scaffoldAudit: {
                      requestId: 'req_1',
                      arm: 'llm_adaptive',
                      triggerType: 'learner_initiated',
                      promptTemplateId: 'v1',
                      promptHash: 'abc',
                      modelId: 'gpt-4o-mini',
                      deliveredResponse: 'Hint delivered on wrong arm.',
                      guardrailAction: 'pass',
                      guardrailFindings: [],
                      fallbackUsed: false,
                      latencyMs: 120,
                    },
                  },
                  // Gap (skips seq 2 -> jumps to seq 4)
                  { seq: 4, category: 'gameplay', eventType: 'attempt', timestampMs: 6000 },
                ]
              : [{ seq: 1, category: 'gameplay', eventType: 'attempt' }],
        }),
      );
    }

    const report = auditDatasetIntegrity(sessions);
    expect(report.overallStatus).toBe('fail');
    expect(report.timelineChecks.duplicateSeqCount).toBe(1);
    expect(report.timelineChecks.nonMonotonicSeqCount).toBe(1);
    expect(report.timelineChecks.seqGapCount).toBeGreaterThanOrEqual(1);
    expect(report.timelineChecks.backwardTimestampCount).toBe(1);

    expect(report.attritionByArm['control']!.completionRate).toBe(1);
    expect(report.attritionByArm['llm_adaptive']!.completionRate).toBeCloseTo(1 / 3, 3);
    expect(report.maxDifferentialAttrition).toBeCloseTo(2 / 3, 3);

    expect(report.armBalance.balanced).toBe(false);
    expect(report.armBalance.pValue).toBeLessThan(0.05);
    expect(report.codingCoverage.uncodedEventRate).toBe(1);

    expect(report.fidelityAndPrivacy.defaultStudySaltSessionCount).toBe(1);
    expect(report.fidelityAndPrivacy.remainingPIIHitCount).toBeGreaterThanOrEqual(1);
    expect(report.fidelityAndPrivacy.protocolDeviationCount).toBeGreaterThanOrEqual(1);

    const codes = new Set(report.issues.map((iss) => iss.code));
    expect(codes.has('timeline_seq_violation')).toBe(true);
    expect(codes.has('timeline_backward_timestamp')).toBe(true);
    expect(codes.has('wwc_differential_attrition')).toBe(true);
    expect(codes.has('arm_imbalance')).toBe(true);
    expect(codes.has('high_uncoded_event_rate')).toBe(true);
    expect(codes.has('default_study_salt_used')).toBe(true);
    expect(codes.has('pii_remaining')).toBe(true);
    expect(codes.has('protocol_deviation')).toBe(true);
  });

  it('catches session-to-event cross-arm contamination even when ev.arm matches scaffoldAudit.arm', () => {
    const contaminated = makeSession({
      sessionId: 'sess_contam',
      subjectId: 'subj_contam00001',
      arm: 'control',
      events: [
        { seq: 1, category: 'session', eventType: 'session_start', arm: 'control' },
        {
          seq: 2,
          category: 'scaffold',
          eventType: 'scaffold_delivered',
          arm: 'llm_adaptive',
          behaviorCodes: ['SCAFFOLD_USE'],
          scaffoldAudit: {
            requestId: 'req_contam',
            arm: 'llm_adaptive',
            triggerType: 'learner_initiated',
            promptTemplateId: 'v1',
            promptHash: 'abc',
            modelId: 'gpt-4o-mini',
            deliveredResponse: 'LLM scaffold mistakenly routed inside a control session.',
            guardrailAction: 'pass',
            guardrailFindings: [],
            fallbackUsed: false,
            latencyMs: 90,
          },
        },
      ],
    });

    const report = auditDatasetIntegrity([contaminated]);
    expect(report.overallStatus).toBe('fail');
    expect(report.fidelityAndPrivacy.protocolDeviationCount).toBe(1);
    expect(report.fidelityAndPrivacy.armAdherenceRate).toBe(0);
    expect(report.issues.some((i) => i.code === 'protocol_deviation')).toBe(true);
  });
});

describe('M7 multi-lag LSA & consecutive duplicate collapse', () => {
  it('supports lag=2 and lag=3 transitions alongside consecutive duplicate collapsing', () => {
    const rec = makeSession({
      sessionId: 'sess_lsa',
      subjectId: 'subj_lsa_0000001',
      arm: 'llm_adaptive',
      events: [
        { seq: 1, eventType: 'e1', behaviorCodes: ['MANIPULATE'] },
        { seq: 2, eventType: 'e2', behaviorCodes: ['MANIPULATE'] },
        { seq: 3, eventType: 'e3', behaviorCodes: ['MANIPULATE'] },
        { seq: 4, eventType: 'e4', behaviorCodes: ['ERROR'] },
        { seq: 5, eventType: 'e5', behaviorCodes: ['SCAFFOLD'] },
        { seq: 6, eventType: 'e6', behaviorCodes: ['SCAFFOLD'] },
        { seq: 7, eventType: 'e7', behaviorCodes: ['SOLVE'] },
      ],
    });

    // Without collapsing: 7 rows (+1 header), 6 lag-1 transitions
    const rawLag1 = exportLSASequence([rec]);
    expect(parseCSV(rawLag1.csv).slice(1)).toHaveLength(7);
    expect(rawLag1.transitionMatrix.lag).toBe(1);
    expect(rawLag1.transitionMatrix.totalTransitions).toBe(6);
    expect(rawLag1.transitionMatrix.counts['MANIPULATE']!['MANIPULATE']).toBe(2);

    // With collapseConsecutiveDuplicates: MANIPULATE -> ERROR -> SCAFFOLD -> SOLVE (4 rows)
    const collapsedLag1 = exportLSASequence([rec], {
      collapseConsecutiveDuplicates: true,
      lag: 1,
    });
    const collapsedRows = parseCSV(collapsedLag1.csv).slice(1);
    expect(collapsedRows.map((r) => r[6])).toEqual(['MANIPULATE', 'ERROR', 'SCAFFOLD', 'SOLVE']);
    expect(collapsedLag1.gseqSds).toContain('MANIPULATE ERROR SCAFFOLD SOLVE /');
    expect(collapsedLag1.transitionMatrix.totalTransitions).toBe(3);
    expect(collapsedLag1.transitionMatrix.counts['MANIPULATE']!['ERROR']).toBe(1);
    expect(collapsedLag1.transitionMatrix.counts['ERROR']!['SCAFFOLD']).toBe(1);
    expect(collapsedLag1.transitionMatrix.counts['SCAFFOLD']!['SOLVE']).toBe(1);

    // Lag-2 on collapsed sequence: MANIPULATE -> SCAFFOLD, ERROR -> SOLVE (2 transitions)
    const collapsedLag2 = exportLSASequence([rec], {
      collapseConsecutiveDuplicates: true,
      lag: 2,
    });
    expect(collapsedLag2.transitionMatrix.lag).toBe(2);
    expect(collapsedLag2.transitionMatrix.totalTransitions).toBe(2);
    expect(collapsedLag2.transitionMatrix.counts['MANIPULATE']!['SCAFFOLD']).toBe(1);
    expect(collapsedLag2.transitionMatrix.counts['ERROR']!['SOLVE']).toBe(1);

    // Lag-3 on collapsed sequence: MANIPULATE -> SOLVE (1 transition)
    const collapsedLag3 = exportLSASequence([rec], {
      collapseConsecutiveDuplicates: true,
      lag: 3,
    });
    expect(collapsedLag3.transitionMatrix.lag).toBe(3);
    expect(collapsedLag3.transitionMatrix.totalTransitions).toBe(1);
    expect(collapsedLag3.transitionMatrix.counts['MANIPULATE']!['SOLVE']).toBe(1);

    // Direct computeLagTransitionMatrix with lag=2 & allowSelfTransitions=false
    const directLag2 = computeLagTransitionMatrix(
      [['A', 'B', 'A', 'C']],
      ['A', 'B', 'C'],
      { lag: 2, allowSelfTransitions: false },
    );
    // Pairs at lag=2: (A->A) skipped, (B->C) kept
    expect(directLag2.totalTransitions).toBe(1);
    expect(directLag2.counts['A']!['A']).toBe(0);
    expect(directLag2.counts['B']!['C']).toBe(1);
  });
});

describe('M7 TypeScript ENA co-occurrence adjacency matrix (Shaffer-Ruis window + L2 normalization)', () => {
  it('matches exact hand-calculated and Python/rENA moving stanza window (W=4) L2 normalized weights', () => {
    // Arm 1 (control): sequence [A, B, C, A] -> raw co-occurrences at W=4:
    //   A-B = 2, A-C = 2, B-C = 1; L2 norm = sqrt(4 + 4 + 1) = 3
    //   Normalized: A-B = 2/3 (0.6667), A-C = 2/3 (0.6667), B-C = 1/3 (0.3333)
    const ctrlSession = makeSession({
      sessionId: 'sess_ctrl_1',
      subjectId: 'subj_ctrl_00001',
      arm: 'control',
      events: [
        { seq: 1, eventType: 'e1', levelId: 'level_1', behaviorCodes: ['A'] },
        { seq: 2, eventType: 'e2', levelId: 'level_1', behaviorCodes: ['B'] },
        { seq: 3, eventType: 'e3', levelId: 'level_1', behaviorCodes: ['C'] },
        { seq: 4, eventType: 'e4', levelId: 'level_1', behaviorCodes: ['A'] },
      ],
    });

    // Arm 2 (llm_adaptive): sequence [B, C, B, C] -> only B-C co-occurs (raw = 3), L2 norm = 3
    //   Normalized: A-B = 0, A-C = 0, B-C = 1.0000
    const llmSession = makeSession({
      sessionId: 'sess_llm_1',
      subjectId: 'subj_llm_000001',
      arm: 'llm_adaptive',
      events: [
        { seq: 1, eventType: 'e1', levelId: 'level_1', behaviorCodes: ['B'] },
        { seq: 2, eventType: 'e2', levelId: 'level_1', behaviorCodes: ['C'] },
        { seq: 3, eventType: 'e3', levelId: 'level_1', behaviorCodes: ['B'] },
        { seq: 4, eventType: 'e4', levelId: 'level_1', behaviorCodes: ['C'] },
      ],
    });

    const ena = computeENAAdjacencyMatrix([ctrlSession, llmSession], { windowSize: 4 });
    expect(ena.codes).toEqual(['A', 'B', 'C']);
    expect(ena.windowSize).toBe(4);
    expect(ena.totalUnits).toBe(2);

    const ctrlNet = ena.byArm['control']!;
    expect(ctrlNet.matrix['A']!['B']).toBeCloseTo(2 / 3, 4);
    expect(ctrlNet.matrix['B']!['A']).toBeCloseTo(2 / 3, 4);
    expect(ctrlNet.matrix['A']!['C']).toBeCloseTo(2 / 3, 4);
    expect(ctrlNet.matrix['B']!['C']).toBeCloseTo(1 / 3, 4);
    expect(ctrlNet.nodeStrengths['A']).toBeCloseTo(4 / 3, 4);
    expect(ctrlNet.nodeStrengths['B']).toBeCloseTo(1, 4);
    expect(ctrlNet.nodeStrengths['C']).toBeCloseTo(1, 4);

    const llmNet = ena.byArm['llm_adaptive']!;
    expect(llmNet.matrix['B']!['C']).toBe(1);
    expect(llmNet.matrix['A']!['B']).toBe(0);
    expect(llmNet.matrix['A']!['C']).toBe(0);
    expect(llmNet.nodeStrengths['B']).toBe(1);
    expect(llmNet.nodeStrengths['C']).toBe(1);

    // Pairwise arm contrast: control vs llm_adaptive
    const contrast = ena.contrasts['control_vs_llm_adaptive']!;
    expect(contrast.armA).toBe('control');
    expect(contrast.armB).toBe('llm_adaptive');
    // All three diffs have magnitude 2/3: A-B (+0.6667), A-C (+0.6667), B-C (-0.6667)
    const bcDiff = contrast.allDifferences.find((e) => e.source === 'B' && e.target === 'C')!;
    expect(bcDiff.diff).toBeCloseTo(-2 / 3, 4);
    const abDiff = contrast.allDifferences.find((e) => e.source === 'A' && e.target === 'B')!;
    expect(abDiff.diff).toBeCloseTo(2 / 3, 4);

    // Verify smaller moving window (W=2) respects window boundary (A drops out before C)
    const enaW2 = computeENAAdjacencyMatrix([ctrlSession], { windowSize: 2 });
    const expectedInvSqrt3 = 1 / Math.sqrt(3);
    expect(enaW2.byArm['control']!.matrix['A']!['B']).toBeCloseTo(expectedInvSqrt3, 4);
    expect(enaW2.byArm['control']!.matrix['A']!['C']).toBeCloseTo(expectedInvSqrt3, 4);
    expect(enaW2.byArm['control']!.matrix['B']!['C']).toBeCloseTo(expectedInvSqrt3, 4);
  });

  it('isolates moving stanza windows across distinct level_id conversations', () => {
    const rec = makeSession({
      sessionId: 'sess_two_levels',
      subjectId: 'subj_lvl_000001',
      arm: 'control',
      events: [
        { seq: 1, eventType: 'e1', levelId: 'level_1', behaviorCodes: ['A'] },
        { seq: 2, eventType: 'e2', levelId: 'level_2', behaviorCodes: ['B'] },
      ],
    });

    const ena = computeENAAdjacencyMatrix([rec], { windowSize: 4 });
    // A and B occur in different Conversations (level_1 vs level_2), so zero co-occurrence
    expect(ena.byArm['control']!.matrix['A']!['B']).toBe(0);
    expect(ena.unitVectors[0]!.l2Norm).toBe(0);
  });
});
