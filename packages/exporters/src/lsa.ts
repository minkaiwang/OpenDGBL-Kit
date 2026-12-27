import type { EventCategory, SessionRecord, TimelineEvent } from '@opendgbl/core';
import { toCSV, type CSVCellValue } from './csv.js';

export interface LSAExportOptions {
  /** Optional fallback mapping from `eventType` (or `category:eventType`) to behavior codes. */
  codingMap?: Record<string, string[]>;
  /** Fall back to `event.eventType` when no behavior codes exist (defaults to `true`). */
  fallbackToEventType?: boolean;
  /** Optional category allow-list (defaults to all categories). */
  includeCategories?: readonly EventCategory[];
  /** Reset lag transitions at level boundaries instead of spanning levels (defaults to `false`). */
  groupByLevel?: boolean;
  /** Lag order `k` (`1`, `2`, `3`, ...; defaults to `1`) computing `i -> i + lag` transitions. */
  lag?: number;
  /** Collapse consecutive identical codes (`A, A, A -> A`) within each continuous stream before LSA & GSEQ export (defaults to `false`). */
  collapseConsecutiveDuplicates?: boolean;
  /** Whether identical given/target codes (`A -> A`) count as transitions (defaults to `true`). */
  allowSelfTransitions?: boolean;
  /** Two-tailed z-score significance cutoff (defaults to `1.96`, p < .05). */
  significanceZ?: number;
}

export interface LSATransitionCell {
  given: string;
  target: string;
  observed: number;
  expected: number;
  zScore: number;
  significant: boolean;
}

export interface LSATransitionMatrix {
  lag: number;
  codes: string[];
  totalTransitions: number;
  counts: Record<string, Record<string, number>>;
  expected: Record<string, Record<string, number>>;
  zScores: Record<string, Record<string, number>>;
  significantTransitions: LSATransitionCell[];
}

export interface LSAExportResult {
  csv: string;
  gseqSds: string;
  transitionMatrix: LSATransitionMatrix;
  byArmTransitionMatrices: Record<string, LSATransitionMatrix>;
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function sanitizeGseqToken(token: string): string {
  const cleaned = token.replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
  if (cleaned.length === 0) {
    return 'CODE';
  }
  return /^[0-9]/.test(cleaned) ? `C_${cleaned}` : cleaned;
}

function resolveEventCodes(
  event: TimelineEvent,
  options?: LSAExportOptions,
): string[] {
  if (event.behaviorCodes && event.behaviorCodes.length > 0) {
    return event.behaviorCodes;
  }
  const map = options?.codingMap;
  if (map) {
    const byCat = map[`${event.category}:${event.eventType}`];
    if (byCat && byCat.length > 0) {
      return byCat;
    }
    const byType = map[event.eventType];
    if (byType && byType.length > 0) {
      return byType;
    }
  }
  if (options?.fallbackToEventType !== false) {
    return [event.eventType];
  }
  return [];
}

/**
 * Computes a Lag-k (`lag >= 1`, e.g. 1, 2, or 3) transition count matrix, expected
 * frequencies (with IPF quasi-independence structural diagonal zeros when
 * `allowSelfTransitions === false`), and Bakeman-Quera / Haberman adjusted residuals (z-scores).
 */
export function computeLagTransitionMatrix(
  sequences: readonly (readonly string[])[],
  codes: readonly string[],
  options?: { lag?: number; allowSelfTransitions?: boolean; significanceZ?: number },
): LSATransitionMatrix {
  const lag = options?.lag ?? 1;
  if (!Number.isInteger(lag) || lag < 1) {
    throw new RangeError(`LSA lag must be a positive integer (>= 1); received ${lag}.`);
  }
  const allowSelf = options?.allowSelfTransitions ?? true;
  const sigThreshold = options?.significanceZ ?? 1.96;
  const sortedCodes = [...codes].sort();

  const counts: Record<string, Record<string, number>> = {};
  const expected: Record<string, Record<string, number>> = {};
  const zScores: Record<string, Record<string, number>> = {};
  const rowTotals: Record<string, number> = {};
  const colTotals: Record<string, number> = {};

  for (const r of sortedCodes) {
    counts[r] = {};
    expected[r] = {};
    zScores[r] = {};
    rowTotals[r] = 0;
    colTotals[r] = 0;
    for (const c of sortedCodes) {
      counts[r]![c] = 0;
      expected[r]![c] = 0;
      zScores[r]![c] = 0;
    }
  }

  let totalTransitions = 0;
  for (const seq of sequences) {
    for (let i = 0; i < seq.length - lag; i += 1) {
      const given = seq[i]!;
      const target = seq[i + lag]!;
      if (!allowSelf && given === target) {
        continue;
      }
      if (counts[given]?.[target] === undefined) {
        continue;
      }
      counts[given]![target] = (counts[given]![target] ?? 0) + 1;
      rowTotals[given] = (rowTotals[given] ?? 0) + 1;
      colTotals[target] = (colTotals[target] ?? 0) + 1;
      totalTransitions += 1;
    }
  }

  const significantTransitions: LSATransitionCell[] = [];

  if (totalTransitions > 0) {
    // Compute expected frequencies:
    // - allowSelf === true: standard independence E_ij = (R_i * C_j) / N
    // - allowSelf === false: Iterative Proportional Fitting (IPF) for structural diagonal zeros
    //   (Bakeman & Quera, 2011; GSEQ quasi-independence model)
    const rawExpected: Record<string, Record<string, number>> = {};
    for (const given of sortedCodes) {
      rawExpected[given] = {};
      for (const target of sortedCodes) {
        if (!allowSelf && given === target) {
          rawExpected[given]![target] = 0;
        } else if (allowSelf) {
          rawExpected[given]![target] =
            ((rowTotals[given] ?? 0) * (colTotals[target] ?? 0)) / totalTransitions;
        } else {
          rawExpected[given]![target] =
            (rowTotals[given] ?? 0) > 0 && (colTotals[target] ?? 0) > 0 ? 1 : 0;
        }
      }
    }

    if (!allowSelf && sortedCodes.length >= 2) {
      const MAX_IPF_ITERS = 200;
      const TOLERANCE = 1e-9;
      for (let iter = 0; iter < MAX_IPF_ITERS; iter += 1) {
        let maxDiff = 0;
        for (const r of sortedCodes) {
          const rTarget = rowTotals[r] ?? 0;
          let rSum = 0;
          for (const c of sortedCodes) {
            rSum += rawExpected[r]![c] ?? 0;
          }
          if (rSum > 0) {
            const factor = rTarget / rSum;
            for (const c of sortedCodes) {
              rawExpected[r]![c] = (rawExpected[r]![c] ?? 0) * factor;
            }
          }
        }
        for (const c of sortedCodes) {
          const cTarget = colTotals[c] ?? 0;
          let cSum = 0;
          for (const r of sortedCodes) {
            cSum += rawExpected[r]![c] ?? 0;
          }
          if (cSum > 0) {
            const factor = cTarget / cSum;
            for (const r of sortedCodes) {
              rawExpected[r]![c] = (rawExpected[r]![c] ?? 0) * factor;
            }
          }
        }
        for (const r of sortedCodes) {
          let rSum = 0;
          for (const c of sortedCodes) {
            rSum += rawExpected[r]![c] ?? 0;
          }
          maxDiff = Math.max(maxDiff, Math.abs(rSum - (rowTotals[r] ?? 0)));
        }
        if (maxDiff < TOLERANCE) {
          break;
        }
      }
    }

    for (const given of sortedCodes) {
      const rTotal = rowTotals[given] ?? 0;
      for (const target of sortedCodes) {
        if (!allowSelf && given === target) {
          expected[given]![target] = 0;
          zScores[given]![target] = 0;
          continue;
        }
        const cTotal = colTotals[target] ?? 0;
        const obs = counts[given]![target] ?? 0;
        const exp = rawExpected[given]![target] ?? 0;
        expected[given]![target] = round4(exp);

        // Reduces identically to exp * (1 - R_i/N) * (1 - C_j/N) under standard independence,
        // and remains valid under IPF structural-zero quasi-independence.
        const pColGivenRow = rTotal > 0 ? exp / rTotal : 0;
        const pRowGivenCol = cTotal > 0 ? exp / cTotal : 0;
        const variance = exp * (1 - pColGivenRow) * (1 - pRowGivenCol);
        const z = variance > 1e-12 ? (obs - exp) / Math.sqrt(variance) : 0;
        const roundedZ = round4(z);
        zScores[given]![target] = roundedZ;

        if (Math.abs(roundedZ) >= sigThreshold) {
          significantTransitions.push({
            given,
            target,
            observed: obs,
            expected: round4(exp),
            zScore: roundedZ,
            significant: true,
          });
        }
      }
    }
  }

  significantTransitions.sort((a, b) => Math.abs(b.zScore) - Math.abs(a.zScore));

  return {
    lag,
    codes: sortedCodes,
    totalTransitions,
    counts,
    expected,
    zScores,
    significantTransitions,
  };
}

/**
 * Computes a Lag-1 transition count matrix, expected frequencies, and
 * Bakeman-Quera / Haberman adjusted residuals (z-scores).
 */
export function computeLag1TransitionMatrix(
  sequences: readonly (readonly string[])[],
  codes: readonly string[],
  options?: { allowSelfTransitions?: boolean; significanceZ?: number },
): LSATransitionMatrix {
  return computeLagTransitionMatrix(sequences, codes, { ...options, lag: 1 });
}

/**
 * Exports Lag Sequential Analysis (LSA) sequence CSV, GSEQ-compatible `.sds` file,
 * and built-in lag-k (default lag-1) Bakeman-Quera adjusted residual (z-score)
 * transition matrices with optional consecutive duplicate collapsing.
 */
export function exportLSASequence(
  sessions: readonly SessionRecord[],
  options?: LSAExportOptions,
): LSAExportResult {
  const lag = options?.lag ?? 1;
  if (!Number.isInteger(lag) || lag < 1) {
    throw new RangeError(`LSA lag must be a positive integer (>= 1); received ${lag}.`);
  }
  const categorySet = options?.includeCategories ? new Set(options.includeCategories) : null;
  const groupByLevel = options?.groupByLevel ?? false;
  const collapseDuplicates = options?.collapseConsecutiveDuplicates ?? false;

  const sortedSessions = [...sessions].sort((a, b) => {
    const subjCmp = a.session.subjectId.localeCompare(b.session.subjectId);
    return subjCmp !== 0 ? subjCmp : a.session.sessionId.localeCompare(b.session.sessionId);
  });

  const csvHeaders = [
    'subject_id',
    'arm',
    'seq_index',
    'level_id',
    'timestamp_ms',
    'elapsed_ms',
    'code',
  ];
  const csvRows: CSVCellValue[][] = [];

  const allCodes = new Set<string>();
  const allArms = new Set<string>();
  const allTransitionStreams: string[][] = [];
  const streamsByArm = new Map<string, string[][]>();
  const gseqSessionStreams: Array<{ subjectId: string; arm: string; codes: string[] }> = [];

  for (const record of sortedSessions) {
    const sortedEvents = [...record.events].sort((a, b) => a.seq - b.seq);
    const sessionCodes: string[] = [];
    const sessionSubstreams: string[][] = [];
    let currentStream: string[] = [];
    let lastLevel: string | undefined;
    let lastEmittedCode: string | null = null;
    let seqIndex = 0;

    allArms.add(String(record.session.arm));

    for (const ev of sortedEvents) {
      if (categorySet && !categorySet.has(ev.category)) {
        continue;
      }
      const codes = resolveEventCodes(ev, options);
      if (codes.length === 0) {
        continue;
      }

      const levelId = ev.levelId ?? '';
      if (groupByLevel && lastLevel !== undefined && levelId !== lastLevel && currentStream.length > 0) {
        sessionSubstreams.push(currentStream);
        currentStream = [];
        lastEmittedCode = null;
      }
      lastLevel = levelId;

      for (const code of codes) {
        if (collapseDuplicates && code === lastEmittedCode) {
          continue;
        }
        lastEmittedCode = code;
        seqIndex += 1;
        allCodes.add(code);
        sessionCodes.push(code);
        currentStream.push(code);
        csvRows.push([
          record.session.subjectId,
          record.session.arm,
          seqIndex,
          levelId,
          ev.timestampMs,
          ev.elapsedMs,
          code,
        ]);
      }
    }

    if (currentStream.length > 0) {
      sessionSubstreams.push(currentStream);
    }

    if (sessionCodes.length > 0) {
      gseqSessionStreams.push({
        subjectId: record.session.subjectId,
        arm: String(record.session.arm),
        codes: sessionCodes,
      });
    }

    const armList = streamsByArm.get(String(record.session.arm)) ?? [];
    for (const stream of sessionSubstreams) {
      allTransitionStreams.push(stream);
      armList.push(stream);
    }
    streamsByArm.set(String(record.session.arm), armList);
  }

  const sortedCodes = Array.from(allCodes).sort();
  const sortedArms = Array.from(allArms).sort();

  const transitionMatrix = computeLagTransitionMatrix(allTransitionStreams, sortedCodes, {
    lag,
    allowSelfTransitions: options?.allowSelfTransitions,
    significanceZ: options?.significanceZ,
  });

  const byArmTransitionMatrices: Record<string, LSATransitionMatrix> = {};
  for (const arm of sortedArms) {
    const armStreams = streamsByArm.get(arm) ?? [];
    byArmTransitionMatrices[arm] = computeLagTransitionMatrix(armStreams, sortedCodes, {
      lag,
      allowSelfTransitions: options?.allowSelfTransitions,
      significanceZ: options?.significanceZ,
    });
  }

  // Build GSEQ .sds block
  const gseqLines: string[] = [
    '% OpenDGBL-Kit GSEQ Event Sequential Data (.sds)',
    'Event',
    `(${sortedCodes.map(sanitizeGseqToken).join(' ')})`,
  ];
  if (sortedArms.length > 0) {
    gseqLines.push(`*arm = ${sortedArms.map(sanitizeGseqToken).join(' ')} ;`);
  }
  for (const stream of gseqSessionStreams) {
    const coded = stream.codes.map(sanitizeGseqToken).join(' ');
    gseqLines.push(
      `<${sanitizeGseqToken(stream.subjectId)}, ${sanitizeGseqToken(stream.arm)}> ${coded} /`,
    );
  }

  return {
    csv: toCSV(csvHeaders, csvRows),
    gseqSds: gseqLines.join('\n'),
    transitionMatrix,
    byArmTransitionMatrices,
  };
}
