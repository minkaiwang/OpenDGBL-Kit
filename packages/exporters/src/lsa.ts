import type { EventCategory, SessionRecord, TimelineEvent } from '@opendgbl/core';
import { toCSV, type CSVCellValue } from './csv.js';

export interface LSAExportOptions {
  /** Optional fallback mapping from `eventType` (or `category:eventType`) to behavior codes. */
  codingMap?: Record<string, string[]>;
  /** Fall back to `event.eventType` when no behavior codes exist (defaults to `true`). */
  fallbackToEventType?: boolean;
  /** Optional category allow-list (defaults to all categories). */
  includeCategories?: readonly EventCategory[];
  /** Reset lag-1 transitions at level boundaries instead of spanning levels (defaults to `false`). */
  groupByLevel?: boolean;
  /** Whether consecutive identical codes (`A -> A`) count as transitions (defaults to `true`). */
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
 * Computes a Lag-1 transition count matrix, expected frequencies, and
 * Bakeman-Quera / Haberman adjusted residuals (z-scores).
 */
export function computeLag1TransitionMatrix(
  sequences: readonly (readonly string[])[],
  codes: readonly string[],
  options?: { allowSelfTransitions?: boolean; significanceZ?: number },
): LSATransitionMatrix {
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
    for (let i = 0; i < seq.length - 1; i += 1) {
      const given = seq[i]!;
      const target = seq[i + 1]!;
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
    for (const given of sortedCodes) {
      const rTotal = rowTotals[given] ?? 0;
      const pRow = rTotal / totalTransitions;
      for (const target of sortedCodes) {
        const cTotal = colTotals[target] ?? 0;
        const pCol = cTotal / totalTransitions;
        const obs = counts[given]![target] ?? 0;
        const exp = (rTotal * cTotal) / totalTransitions;
        expected[given]![target] = round4(exp);

        const variance = exp * (1 - pRow) * (1 - pCol);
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
    codes: sortedCodes,
    totalTransitions,
    counts,
    expected,
    zScores,
    significantTransitions,
  };
}

/**
 * Exports Lag Sequential Analysis (LSA) sequence CSV, GSEQ-compatible `.sds` file,
 * and built-in lag-1 Bakeman-Quera adjusted residual (z-score) transition matrices.
 */
export function exportLSASequence(
  sessions: readonly SessionRecord[],
  options?: LSAExportOptions,
): LSAExportResult {
  const categorySet = options?.includeCategories ? new Set(options.includeCategories) : null;
  const groupByLevel = options?.groupByLevel ?? false;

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
      }
      lastLevel = levelId;

      for (const code of codes) {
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

  const transitionMatrix = computeLag1TransitionMatrix(allTransitionStreams, sortedCodes, {
    allowSelfTransitions: options?.allowSelfTransitions,
    significanceZ: options?.significanceZ,
  });

  const byArmTransitionMatrices: Record<string, LSATransitionMatrix> = {};
  for (const arm of sortedArms) {
    const armStreams = streamsByArm.get(arm) ?? [];
    byArmTransitionMatrices[arm] = computeLag1TransitionMatrix(armStreams, sortedCodes, {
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
