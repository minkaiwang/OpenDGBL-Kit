import { detectPII, type PIIRule, type SessionRecord, type TimelineEvent } from '@opendgbl/core';
import { computeFidelitySummary } from '@opendgbl/scaffold';

export type IntegrityStatus = 'pass' | 'warn' | 'fail';

export type IntegrityIssueSeverity = 'info' | 'warn' | 'error';

export interface DatasetIntegrityIssue {
  severity: IntegrityIssueSeverity;
  code: string;
  message: string;
}

export interface TimelineIntegrityChecks {
  totalSessions: number;
  totalEvents: number;
  nonMonotonicSeqCount: number;
  duplicateSeqCount: number;
  seqGapCount: number;
  backwardTimestampCount: number;
  sessionsWithTimelineIssues: number;
}

export interface ArmAttritionMetrics {
  arm: string;
  started: number;
  completed: number;
  hasPreSurvey: number;
  hasPostSurvey: number;
  hasDelayedSurvey: number;
  completionRate: number;
  attritionRate: number;
}

export interface ArmBalanceReport {
  countsByArm: Record<string, number>;
  armCount: number;
  totalSessions: number;
  expectedPerArm: number;
  chiSquare: number;
  df: number;
  pValue: number;
  balanced: boolean;
}

export interface CodingCoverageReport {
  totalAnalyzableEvents: number;
  codedEvents: number;
  uncodedEvents: number;
  uncodedEventRate: number;
}

export interface FidelityAndPrivacyChecks {
  protocolDeviationCount: number;
  armAdherenceRate: number;
  subjectArmConflictCount: number;
  defaultStudySaltSessionCount: number;
  remainingPIIHitCount: number;
  remainingPIIRules: string[];
}

export interface DatasetIntegrityReport {
  overallStatus: IntegrityStatus;
  timelineChecks: TimelineIntegrityChecks;
  attritionByArm: Record<string, ArmAttritionMetrics>;
  overallAttritionRate: number;
  maxDifferentialAttrition: number;
  armBalance: ArmBalanceReport;
  codingCoverage: CodingCoverageReport;
  fidelityAndPrivacy: FidelityAndPrivacyChecks;
  issues: DatasetIntegrityIssue[];
}

export interface DatasetIntegrityOptions {
  /** WWC-inspired differential attrition warning cutoff across arms (defaults to `0.15`). */
  differentialAttritionThreshold?: number;
  /** Overall attrition warning cutoff across the study (defaults to `0.25`). */
  overallAttritionThreshold?: number;
  /** Chi-square uniformity p-value cutoff for arm balance warning (defaults to `0.05`). */
  armBalanceAlpha?: number;
  /** Uncoded rate warning threshold across gameplay/scaffold events (defaults to `0.20`). */
  uncodedEventRateWarnThreshold?: number;
  /** Optional fallback coding map evaluated alongside explicit `behaviorCodes`. */
  codingMap?: Record<string, string[]>;
  /** Optional custom PII rules forwarded to `detectPII`. */
  piiRules?: readonly PIIRule[];
  /** Optional static model IDs forwarded to `computeFidelitySummary`. */
  staticModelIds?: readonly string[];
}

const LANCZOS_COEFFS = [
  0.99999999999980993,
  676.5203681218851,
  -1259.1392167224028,
  771.32342877765313,
  -176.61502916214059,
  12.507343278686905,
  -0.13857109526572012,
  9.9843695780195716e-6,
  1.5056327351493116e-7,
] as const;

function logGamma(z: number): number {
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const shifted = z - 1;
  let x = LANCZOS_COEFFS[0];
  for (let i = 1; i < LANCZOS_COEFFS.length; i += 1) {
    x += LANCZOS_COEFFS[i]! / (shifted + i);
  }
  const t = shifted + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (shifted + 0.5) * Math.log(t) - t + Math.log(x);
}

function regularizedGammaPSeries(a: number, x: number): number {
  const gln = logGamma(a);
  let ap = a;
  let sum = 1 / a;
  let del = sum;
  for (let n = 1; n <= 200; n += 1) {
    ap += 1;
    del *= x / ap;
    sum += del;
    if (Math.abs(del) < Math.abs(sum) * 1e-12) {
      break;
    }
  }
  return sum * Math.exp(-x + a * Math.log(x) - gln);
}

function regularizedGammaQCF(a: number, x: number): number {
  const gln = logGamma(a);
  const fpMin = 1e-300;
  let b = x + 1 - a;
  let c = 1 / fpMin;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i <= 200; i += 1) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < fpMin) {
      d = fpMin;
    }
    c = b + an / c;
    if (Math.abs(c) < fpMin) {
      c = fpMin;
    }
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-12) {
      break;
    }
  }
  return Math.exp(-x + a * Math.log(x) - gln) * h;
}

/**
 * Pure TypeScript zero-dependency upper-tail chi-square p-value Q(df/2, chiSquare/2).
 */
export function chiSquareUpperTailPValue(chiSquare: number, df: number): number {
  if (!Number.isFinite(chiSquare) || !Number.isFinite(df) || df <= 0 || chiSquare <= 0) {
    return 1;
  }
  const a = df / 2;
  const x = chiSquare / 2;
  const raw = x < a + 1 ? 1 - regularizedGammaPSeries(a, x) : regularizedGammaQCF(a, x);
  return Math.min(1, Math.max(0, raw));
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function round6(value: number): number {
  return Math.round(value * 1000000) / 1000000;
}

function isEventCoded(event: TimelineEvent, codingMap?: Record<string, string[]>): boolean {
  if (event.behaviorCodes && event.behaviorCodes.length > 0) {
    return true;
  }
  if (!codingMap) {
    return false;
  }
  const byCat = codingMap[`${event.category}:${event.eventType}`];
  if (byCat && byCat.length > 0) {
    return true;
  }
  const byType = codingMap[event.eventType];
  return Boolean(byType && byType.length > 0);
}

/**
 * Automated RCT Data Quality & Internal Validity Auditor.
 * Checks timeline monotonicity & clock integrity, WWC-style overall & differential
 * attrition across arms, Pearson chi-square arm balance, gameplay/scaffold behavior
 * coding coverage, cross-arm protocol deviations, default public study salt usage,
 * and remaining PII hits.
 */
export function auditDatasetIntegrity(
  sessions: readonly SessionRecord[],
  options?: DatasetIntegrityOptions,
): DatasetIntegrityReport {
  const diffAttritionThreshold = options?.differentialAttritionThreshold ?? 0.15;
  const overallAttritionThreshold = options?.overallAttritionThreshold ?? 0.25;
  const armBalanceAlpha = options?.armBalanceAlpha ?? 0.05;
  const uncodedWarnThreshold = options?.uncodedEventRateWarnThreshold ?? 0.2;

  const issues: DatasetIntegrityIssue[] = [];

  if (sessions.length === 0) {
    issues.push({
      severity: 'info',
      code: 'empty_dataset',
      message: 'No sessions present in dataset to audit.',
    });
  }

  let totalEvents = 0;
  let nonMonotonicSeqCount = 0;
  let duplicateSeqCount = 0;
  let seqGapCount = 0;
  let backwardTimestampCount = 0;
  let sessionsWithTimelineIssues = 0;

  let totalAnalyzableEvents = 0;
  let codedEvents = 0;
  let defaultStudySaltSessionCount = 0;
  let totalCompleted = 0;
  let sessionArmMismatchDeviations = 0;

  const allEvents: TimelineEvent[] = [];
  const armsBySubject = new Map<string, Set<string>>();
  const armAccum = new Map<
    string,
    {
      started: number;
      completed: number;
      hasPreSurvey: number;
      hasPostSurvey: number;
      hasDelayedSurvey: number;
    }
  >();

  for (const record of sessions) {
    const armKey = String(record.session.arm);
    const subjArms = armsBySubject.get(record.session.subjectId) ?? new Set<string>();
    subjArms.add(armKey);
    armsBySubject.set(record.session.subjectId, subjArms);

    const armStats = armAccum.get(armKey) ?? {
      started: 0,
      completed: 0,
      hasPreSurvey: 0,
      hasPostSurvey: 0,
      hasDelayedSurvey: 0,
    };
    armStats.started += 1;

    const isCompleted =
      typeof record.session.endedAtIso === 'string' &&
      record.session.endedAtIso.trim().length > 0;
    if (isCompleted) {
      armStats.completed += 1;
      totalCompleted += 1;
    }

    let hasPre = false;
    let hasPost = false;
    let hasDelayed = false;
    let usedDefaultSalt = false;
    let sessionHasTimelineIssue = false;

    const seenSeq = new Set<number>();
    const rawEvents = record.events;
    totalEvents += rawEvents.length;

    for (let i = 0; i < rawEvents.length; i += 1) {
      const ev = rawEvents[i]!;
      allEvents.push(ev);

      if (i > 0 && ev.seq <= rawEvents[i - 1]!.seq) {
        nonMonotonicSeqCount += 1;
        sessionHasTimelineIssue = true;
      }
      if (seenSeq.has(ev.seq)) {
        duplicateSeqCount += 1;
        sessionHasTimelineIssue = true;
      } else {
        seenSeq.add(ev.seq);
      }

      if (ev.category === 'survey') {
        const phase = ev.payload['phase'];
        if (ev.eventType === 'survey_pre' || ev.eventType.startsWith('pre_') || phase === 'pre') {
          hasPre = true;
        }
        if (
          ev.eventType === 'survey_post' ||
          ev.eventType.startsWith('post_') ||
          phase === 'post'
        ) {
          hasPost = true;
        }
        if (
          ev.eventType === 'survey_delayed' ||
          ev.eventType.startsWith('delayed_') ||
          phase === 'delayed'
        ) {
          hasDelayed = true;
        }
      }

      if (
        ev.category === 'session' &&
        ev.eventType === 'session_start' &&
        ev.payload['usingDefaultStudySalt'] === true
      ) {
        usedDefaultSalt = true;
      }

      if (ev.arm !== record.session.arm) {
        const alreadyCountedByAuditMismatch =
          ev.category === 'scaffold' &&
          ev.scaffoldAudit !== undefined &&
          ev.scaffoldAudit.arm !== ev.arm;
        if (!alreadyCountedByAuditMismatch) {
          sessionArmMismatchDeviations += 1;
        }
      }

      if (ev.category === 'gameplay' || ev.category === 'scaffold') {
        totalAnalyzableEvents += 1;
        if (isEventCoded(ev, options?.codingMap)) {
          codedEvents += 1;
        }
      }
    }

    if (seenSeq.size > 0) {
      const sortedUniqueSeq = Array.from(seenSeq).sort((a, b) => a - b);
      if (sortedUniqueSeq[0]! > 1) {
        seqGapCount += 1;
        sessionHasTimelineIssue = true;
      }
      for (let i = 1; i < sortedUniqueSeq.length; i += 1) {
        if (sortedUniqueSeq[i]! - sortedUniqueSeq[i - 1]! > 1) {
          seqGapCount += 1;
          sessionHasTimelineIssue = true;
        }
      }
    }

    const seqSortedEvents = [...rawEvents].sort((a, b) => a.seq - b.seq);
    for (let i = 1; i < seqSortedEvents.length; i += 1) {
      if (seqSortedEvents[i]!.timestampMs < seqSortedEvents[i - 1]!.timestampMs) {
        backwardTimestampCount += 1;
        sessionHasTimelineIssue = true;
      }
    }

    if (sessionHasTimelineIssue) {
      sessionsWithTimelineIssues += 1;
    }
    if (hasPre) {
      armStats.hasPreSurvey += 1;
    }
    if (hasPost) {
      armStats.hasPostSurvey += 1;
    }
    if (hasDelayed) {
      armStats.hasDelayedSurvey += 1;
    }
    if (usedDefaultSalt) {
      defaultStudySaltSessionCount += 1;
    }

    armAccum.set(armKey, armStats);
  }

  // Timeline issues
  if (nonMonotonicSeqCount > 0 || duplicateSeqCount > 0) {
    issues.push({
      severity: 'error',
      code: 'timeline_seq_violation',
      message: `Detected ${nonMonotonicSeqCount} non-monotonic seq transition(s) and ${duplicateSeqCount} duplicate seq number(s) across ${sessionsWithTimelineIssues} session(s).`,
    });
  }
  if (seqGapCount > 0) {
    issues.push({
      severity: 'warn',
      code: 'timeline_seq_gap',
      message: `Detected ${seqGapCount} sequence numbering gap(s), which may indicate dropped or missing events.`,
    });
  }
  if (backwardTimestampCount > 0) {
    issues.push({
      severity: 'warn',
      code: 'timeline_backward_timestamp',
      message: `Detected ${backwardTimestampCount} backward timestamp regression(s) along sequence order.`,
    });
  }

  // Attrition by arm
  const sortedArms = Array.from(armAccum.keys()).sort();
  const attritionByArm: Record<string, ArmAttritionMetrics> = {};
  const completionRates: number[] = [];
  const countsByArm: Record<string, number> = {};

  for (const arm of sortedArms) {
    const stats = armAccum.get(arm)!;
    const completionRate = stats.started === 0 ? 0 : round4(stats.completed / stats.started);
    const attritionRate = round4(1 - completionRate);
    attritionByArm[arm] = {
      arm,
      started: stats.started,
      completed: stats.completed,
      hasPreSurvey: stats.hasPreSurvey,
      hasPostSurvey: stats.hasPostSurvey,
      hasDelayedSurvey: stats.hasDelayedSurvey,
      completionRate,
      attritionRate,
    };
    countsByArm[arm] = stats.started;
    completionRates.push(completionRate);
  }

  const overallAttritionRate =
    sessions.length === 0 ? 0 : round4(1 - totalCompleted / sessions.length);
  const maxDifferentialAttrition =
    completionRates.length >= 2
      ? round4(Math.max(...completionRates) - Math.min(...completionRates))
      : 0;

  if (maxDifferentialAttrition > diffAttritionThreshold) {
    issues.push({
      severity: 'warn',
      code: 'wwc_differential_attrition',
      message: `Differential completion rate across arms is ${(maxDifferentialAttrition * 100).toFixed(1)}% (threshold ${(diffAttritionThreshold * 100).toFixed(1)}%), threatening RCT internal validity (WWC attrition standard).`,
    });
  }
  if (sessions.length > 0 && overallAttritionRate > overallAttritionThreshold) {
    issues.push({
      severity: 'warn',
      code: 'high_overall_attrition',
      message: `Overall session attrition rate is ${(overallAttritionRate * 100).toFixed(1)}% (threshold ${(overallAttritionThreshold * 100).toFixed(1)}%).`,
    });
  }

  // Arm balance chi-square uniformity test
  const armCount = sortedArms.length;
  const totalSessions = sessions.length;
  const expectedPerArm = armCount > 0 ? totalSessions / armCount : 0;
  let chiSquare = 0;
  const df = Math.max(0, armCount - 1);

  if (armCount >= 2 && expectedPerArm > 0) {
    for (const arm of sortedArms) {
      const observed = countsByArm[arm] ?? 0;
      const diff = observed - expectedPerArm;
      chiSquare += (diff * diff) / expectedPerArm;
    }
  }

  const roundedChiSquare = round4(chiSquare);
  const pValue =
    armCount >= 2 && totalSessions > 0 ? round6(chiSquareUpperTailPValue(chiSquare, df)) : 1;
  const balanced = armCount < 2 || totalSessions === 0 || pValue >= armBalanceAlpha;

  if (!balanced) {
    issues.push({
      severity: 'warn',
      code: 'arm_imbalance',
      message: `Experimental arm allocation deviates significantly from uniformity (chi2(${df}) = ${roundedChiSquare}, p = ${pValue}).`,
    });
  }

  // Coding coverage
  const uncodedEvents = totalAnalyzableEvents - codedEvents;
  const uncodedEventRate =
    totalAnalyzableEvents === 0 ? 0 : round4(uncodedEvents / totalAnalyzableEvents);

  if (totalAnalyzableEvents > 0 && uncodedEventRate > uncodedWarnThreshold) {
    issues.push({
      severity: 'warn',
      code: 'high_uncoded_event_rate',
      message: `${uncodedEvents} of ${totalAnalyzableEvents} gameplay/scaffold events (${(uncodedEventRate * 100).toFixed(1)}%) lack behaviorCodes for LSA/ENA analysis.`,
    });
  }

  // Fidelity and privacy checks
  const fidelity = computeFidelitySummary(allEvents, {
    staticModelIds: options?.staticModelIds,
  });
  const totalProtocolDeviations = fidelity.protocolDeviationCount + sessionArmMismatchDeviations;
  const adherenceDenominator = Math.max(fidelity.totalScaffoldRequests, totalProtocolDeviations);
  const armAdherenceRate =
    adherenceDenominator === 0
      ? 1
      : round4(Math.max(0, (adherenceDenominator - totalProtocolDeviations) / adherenceDenominator));
  const piiReport = detectPII(sessions, options?.piiRules);
  const remainingPIIRules = piiReport.hits.map((h) => h.ruleId).sort();

  const conflictedSubjects: string[] = [];
  for (const [subj, armSet] of armsBySubject.entries()) {
    if (armSet.size > 1) {
      conflictedSubjects.push(subj);
    }
  }
  conflictedSubjects.sort();
  const subjectArmConflictCount = conflictedSubjects.length;

  if (totalProtocolDeviations > 0) {
    issues.push({
      severity: 'error',
      code: 'protocol_deviation',
      message: `Detected ${totalProtocolDeviations} cross-arm or protocol deviation event(s) (arm adherence ${(armAdherenceRate * 100).toFixed(1)}%).`,
    });
  }
  if (subjectArmConflictCount > 0) {
    issues.push({
      severity: 'error',
      code: 'subject_arm_conflict',
      message: `Detected ${subjectArmConflictCount} subject(s) assigned to conflicting experimental arms across longitudinal sessions (${conflictedSubjects.slice(0, 5).join(', ')}).`,
    });
  }
  if (piiReport.totalRedactions > 0) {
    issues.push({
      severity: 'error',
      code: 'pii_remaining',
      message: `Detected ${piiReport.totalRedactions} unredacted PII hit(s) (${remainingPIIRules.join(', ')}); run exportAnonymizedBundle() before sharing.`,
    });
  }
  if (defaultStudySaltSessionCount > 0) {
    issues.push({
      severity: 'warn',
      code: 'default_study_salt_used',
      message: `${defaultStudySaltSessionCount} session(s) used the public studyId as fallback pseudonymization salt; supply a private subjectSalt or re-pseudonymize on export.`,
    });
  }

  const overallStatus: IntegrityStatus = issues.some((i) => i.severity === 'error')
    ? 'fail'
    : issues.some((i) => i.severity === 'warn')
      ? 'warn'
      : 'pass';

  return {
    overallStatus,
    timelineChecks: {
      totalSessions,
      totalEvents,
      nonMonotonicSeqCount,
      duplicateSeqCount,
      seqGapCount,
      backwardTimestampCount,
      sessionsWithTimelineIssues,
    },
    attritionByArm,
    overallAttritionRate,
    maxDifferentialAttrition,
    armBalance: {
      countsByArm,
      armCount,
      totalSessions,
      expectedPerArm: round4(expectedPerArm),
      chiSquare: roundedChiSquare,
      df,
      pValue,
      balanced,
    },
    codingCoverage: {
      totalAnalyzableEvents,
      codedEvents,
      uncodedEvents,
      uncodedEventRate,
    },
    fidelityAndPrivacy: {
      protocolDeviationCount: totalProtocolDeviations,
      armAdherenceRate,
      subjectArmConflictCount,
      defaultStudySaltSessionCount,
      remainingPIIHitCount: piiReport.totalRedactions,
      remainingPIIRules,
    },
    issues,
  };
}
