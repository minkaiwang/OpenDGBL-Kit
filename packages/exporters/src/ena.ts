import type { EventCategory, SessionRecord, TimelineEvent } from '@opendgbl/core';
import { toCSV, type CSVCellValue } from './csv.js';

export interface ENAExportOptions {
  /** Explicit ordered codebook. If omitted, discovered automatically and sorted alphabetically. */
  codebook?: readonly string[];
  /** Optional fallback mapping from `eventType` (or `category:eventType`) to behavior codes. */
  codingMap?: Record<string, string[]>;
  /** Include `stanza_id` column after `level_id` (defaults to `false`). */
  includeStanzaId?: boolean;
  /** Default value for `level_id` when an event has no `levelId` (defaults to `'session_default'`). */
  defaultLevelId?: string;
  /** Optional category filter (defaults to all categories). */
  includeCategories?: readonly EventCategory[];
  /** Keep lines that have zero active codes (defaults to `true`). */
  includeZeroCodeLines?: boolean;
}

function getExplicitOrMappedCodes(
  event: TimelineEvent,
  codingMap?: Record<string, string[]>,
): string[] {
  if (event.behaviorCodes && event.behaviorCodes.length > 0) {
    return event.behaviorCodes;
  }
  if (codingMap) {
    const byCat = codingMap[`${event.category}:${event.eventType}`];
    if (byCat && byCat.length > 0) {
      return byCat;
    }
    const byType = codingMap[event.eventType];
    if (byType && byType.length > 0) {
      return byType;
    }
  }
  return [];
}

export interface ENAAdjacencyOptions extends ENAExportOptions {
  /** Moving stanza window size (defaults to `4`, matching Shaffer & Ruis / rENA). */
  windowSize?: number;
  /** Apply L2 unit-sphere normalization per unit before averaging across arms (defaults to `true`). */
  sphereNormalize?: boolean;
  /** Maximum top pairwise difference edges per arm contrast (defaults to `10`). */
  topContrastLimit?: number;
}

export interface ENAEdgeWeight {
  source: string;
  target: string;
  weight: number;
  rawTotal: number;
}

export interface ENAArmNetwork {
  arm: string;
  unitCount: number;
  matrix: Record<string, Record<string, number>>;
  nodeStrengths: Record<string, number>;
  edges: ENAEdgeWeight[];
}

export interface ENAContrastEdge {
  source: string;
  target: string;
  weightA: number;
  weightB: number;
  /** `weightA - weightB` (positive = stronger in `armA`, negative = stronger in `armB`). */
  diff: number;
}

export interface ENAArmContrast {
  armA: string;
  armB: string;
  topDifferences: ENAContrastEdge[];
  allDifferences: ENAContrastEdge[];
}

export interface ENAUnitVector {
  arm: string;
  subjectId: string;
  l2Norm: number;
  /** Unit co-occurrence weights keyed by `${source}--${target}`. */
  weights: Record<string, number>;
}

export interface ENAAdjacencyResult {
  codes: string[];
  windowSize: number;
  sphereNormalize: boolean;
  totalUnits: number;
  overall: {
    matrix: Record<string, Record<string, number>>;
    nodeStrengths: Record<string, number>;
    edges: ENAEdgeWeight[];
  };
  byArm: Record<string, ENAArmNetwork>;
  contrasts: Record<string, ENAArmContrast>;
  unitVectors: ENAUnitVector[];
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function resolveENACodebook(
  sortedSessions: readonly SessionRecord[],
  options?: ENAExportOptions,
): { codebook: string[]; useEventTypeFallback: boolean } {
  const categorySet = options?.includeCategories ? new Set(options.includeCategories) : null;
  if (options?.codebook && options.codebook.length > 0) {
    return {
      codebook: Array.from(new Set(options.codebook)).sort(),
      useEventTypeFallback: false,
    };
  }

  const discovered = new Set<string>();
  for (const record of sortedSessions) {
    for (const ev of record.events) {
      if (categorySet && !categorySet.has(ev.category)) {
        continue;
      }
      for (const code of getExplicitOrMappedCodes(ev, options?.codingMap)) {
        discovered.add(code);
      }
    }
  }

  if (discovered.size > 0) {
    return { codebook: Array.from(discovered).sort(), useEventTypeFallback: false };
  }

  for (const record of sortedSessions) {
    for (const ev of record.events) {
      if (categorySet && !categorySet.has(ev.category)) {
        continue;
      }
      discovered.add(ev.eventType);
    }
  }
  return { codebook: Array.from(discovered).sort(), useEventTypeFallback: true };
}

function buildNetworkSummary(
  codes: readonly string[],
  pairs: readonly (readonly [number, number])[],
  meanPairWeights: readonly number[],
  rawPairTotals: readonly number[],
): {
  matrix: Record<string, Record<string, number>>;
  nodeStrengths: Record<string, number>;
  edges: ENAEdgeWeight[];
} {
  const matrix: Record<string, Record<string, number>> = {};
  const rawNodeSums: Record<string, number> = {};
  for (const c of codes) {
    matrix[c] = {};
    rawNodeSums[c] = 0;
    for (const other of codes) {
      matrix[c]![other] = 0;
    }
  }

  const edges: ENAEdgeWeight[] = [];
  for (let p = 0; p < pairs.length; p += 1) {
    const [i, j] = pairs[p]!;
    const source = codes[i]!;
    const target = codes[j]!;
    const unrounded = meanPairWeights[p] ?? 0;
    const weight = round4(unrounded);
    matrix[source]![target] = weight;
    matrix[target]![source] = weight;
    rawNodeSums[source] = (rawNodeSums[source] ?? 0) + unrounded;
    rawNodeSums[target] = (rawNodeSums[target] ?? 0) + unrounded;
    edges.push({
      source,
      target,
      weight,
      rawTotal: rawPairTotals[p] ?? 0,
    });
  }

  const nodeStrengths: Record<string, number> = {};
  for (const c of codes) {
    nodeStrengths[c] = round4(rawNodeSums[c] ?? 0);
  }

  edges.sort((a, b) => {
    const diff = b.weight - a.weight;
    if (Math.abs(diff) > 1e-12) {
      return diff;
    }
    const srcCmp = a.source.localeCompare(b.source);
    return srcCmp !== 0 ? srcCmp : a.target.localeCompare(b.target);
  });

  return { matrix, nodeStrengths, edges };
}

/**
 * Computes Epistemic Network Analysis (ENA) co-occurrence adjacency matrices directly in
 * TypeScript using the Shaffer & Ruis (2017) moving stanza window (`windowSize = 4`)
 * and L2 unit-sphere normalization, matching `rENA` and `analysis/python/run_analysis.py`.
 * Returns per-arm mean adjacency matrices, node strengths, and pairwise arm contrast edges.
 */
export function computeENAAdjacencyMatrix(
  sessions: readonly SessionRecord[],
  options?: ENAAdjacencyOptions,
): ENAAdjacencyResult {
  const windowSize = options?.windowSize ?? 4;
  if (!Number.isInteger(windowSize) || windowSize < 1) {
    throw new RangeError(`ENA windowSize must be a positive integer (>= 1); received ${windowSize}.`);
  }
  const sphereNormalize = options?.sphereNormalize ?? true;
  const topContrastLimit = Math.max(1, options?.topContrastLimit ?? 10);
  const defaultLevelId = options?.defaultLevelId ?? 'session_default';
  const includeZeroCodeLines = options?.includeZeroCodeLines ?? true;
  const categorySet = options?.includeCategories ? new Set(options.includeCategories) : null;

  const sortedSessions = [...sessions].sort((a, b) => {
    const subjCmp = a.session.subjectId.localeCompare(b.session.subjectId);
    return subjCmp !== 0 ? subjCmp : a.session.sessionId.localeCompare(b.session.sessionId);
  });

  const { codebook, useEventTypeFallback } = resolveENACodebook(sortedSessions, options);
  const k = codebook.length;
  const pairs: Array<[number, number]> = [];
  for (let i = 0; i < k; i += 1) {
    for (let j = i + 1; j < k; j += 1) {
      pairs.push([i, j]);
    }
  }
  const pairCount = pairs.length;

  // Group stanza lines by Conversation (arm, subjectId, sessionId, levelId)
  // while registering every Unit (arm, subjectId).
  const unitRawMap = new Map<string, { arm: string; subjectId: string; raw: number[] }>();
  const conversations = new Map<string, { unitKey: string; lines: number[][] }>();

  for (const record of sortedSessions) {
    const arm = String(record.session.arm);
    const subjectId = record.session.subjectId;
    const unitKey = `${arm}\0${subjectId}`;
    if (!unitRawMap.has(unitKey)) {
      unitRawMap.set(unitKey, {
        arm,
        subjectId,
        raw: new Array<number>(pairCount).fill(0),
      });
    }

    const sortedEvents = [...record.events].sort((a, b) => a.seq - b.seq);
    for (const ev of sortedEvents) {
      if (categorySet && !categorySet.has(ev.category)) {
        continue;
      }
      const eventCodes = useEventTypeFallback
        ? [ev.eventType]
        : getExplicitOrMappedCodes(ev, options?.codingMap);
      const codeSet = new Set(eventCodes);
      if (!includeZeroCodeLines && !codebook.some((c) => codeSet.has(c))) {
        continue;
      }

      const levelId = ev.levelId ?? defaultLevelId;
      const convKey = `${unitKey}\0${record.session.sessionId}\0${levelId}`;
      let conv = conversations.get(convKey);
      if (!conv) {
        conv = { unitKey, lines: [] };
        conversations.set(convKey, conv);
      }
      conv.lines.push(codebook.map((c) => (codeSet.has(c) ? 1 : 0)));
    }
  }

  // Accumulate moving stanza window co-occurrences per Unit
  for (const conv of conversations.values()) {
    const unit = unitRawMap.get(conv.unitKey)!;
    const { lines } = conv;
    for (let idx = 0; idx < lines.length; idx += 1) {
      const cur = lines[idx]!;
      const start = Math.max(0, idx - windowSize + 1);
      const windowUnion = new Array<number>(k).fill(0);
      for (let w = start; w <= idx; w += 1) {
        const wLine = lines[w]!;
        for (let c = 0; c < k; c += 1) {
          if (wLine[c] === 1) {
            windowUnion[c] = 1;
          }
        }
      }
      for (let p = 0; p < pairCount; p += 1) {
        const [a, b] = pairs[p]!;
        if ((cur[a] === 1 && windowUnion[b] === 1) || (cur[b] === 1 && windowUnion[a] === 1)) {
          unit.raw[p] = (unit.raw[p] ?? 0) + 1;
        }
      }
    }
  }

  // Unit-level L2 sphere normalization + overall & per-arm aggregation
  const sortedUnits = Array.from(unitRawMap.values()).sort((a, b) => {
    const armCmp = a.arm.localeCompare(b.arm);
    return armCmp !== 0 ? armCmp : a.subjectId.localeCompare(b.subjectId);
  });

  const overallSum = new Array<number>(pairCount).fill(0);
  const overallRaw = new Array<number>(pairCount).fill(0);
  const armAccum = new Map<string, { unitCount: number; weightSum: number[]; rawSum: number[] }>();
  const unitVectors: ENAUnitVector[] = [];

  for (const unit of sortedUnits) {
    let sqSum = 0;
    for (let p = 0; p < pairCount; p += 1) {
      const v = unit.raw[p] ?? 0;
      sqSum += v * v;
    }
    const l2Norm = Math.sqrt(sqSum);
    const normVec = new Array<number>(pairCount).fill(0);
    const weightRecord: Record<string, number> = {};

    for (let p = 0; p < pairCount; p += 1) {
      const rawVal = unit.raw[p] ?? 0;
      const val = sphereNormalize && l2Norm > 0 ? rawVal / l2Norm : rawVal;
      normVec[p] = val;
      overallSum[p] = (overallSum[p] ?? 0) + val;
      overallRaw[p] = (overallRaw[p] ?? 0) + rawVal;
      const [i, j] = pairs[p]!;
      weightRecord[`${codebook[i]!}--${codebook[j]!}`] = round4(val);
    }

    unitVectors.push({
      arm: unit.arm,
      subjectId: unit.subjectId,
      l2Norm: round4(l2Norm),
      weights: weightRecord,
    });

    const acc = armAccum.get(unit.arm) ?? {
      unitCount: 0,
      weightSum: new Array<number>(pairCount).fill(0),
      rawSum: new Array<number>(pairCount).fill(0),
    };
    acc.unitCount += 1;
    for (let p = 0; p < pairCount; p += 1) {
      acc.weightSum[p] = (acc.weightSum[p] ?? 0) + normVec[p]!;
      acc.rawSum[p] = (acc.rawSum[p] ?? 0) + unit.raw[p]!;
    }
    armAccum.set(unit.arm, acc);
  }

  const totalUnits = sortedUnits.length;
  const overallMeans = overallSum.map((s) => (totalUnits > 0 ? s / totalUnits : 0));
  const overall = buildNetworkSummary(codebook, pairs, overallMeans, overallRaw);

  const sortedArms = Array.from(armAccum.keys()).sort();
  const byArm: Record<string, ENAArmNetwork> = {};
  const rawArmMeans = new Map<string, number[]>();

  for (const arm of sortedArms) {
    const acc = armAccum.get(arm)!;
    const means = acc.weightSum.map((s) => (acc.unitCount > 0 ? s / acc.unitCount : 0));
    rawArmMeans.set(arm, means);
    const summary = buildNetworkSummary(codebook, pairs, means, acc.rawSum);
    byArm[arm] = {
      arm,
      unitCount: acc.unitCount,
      ...summary,
    };
  }

  // Pairwise arm contrasts (armA - armB)
  const contrasts: Record<string, ENAArmContrast> = {};
  for (let aIdx = 0; aIdx < sortedArms.length; aIdx += 1) {
    for (let bIdx = aIdx + 1; bIdx < sortedArms.length; bIdx += 1) {
      const armA = sortedArms[aIdx]!;
      const armB = sortedArms[bIdx]!;
      const meansA = rawArmMeans.get(armA)!;
      const meansB = rawArmMeans.get(armB)!;
      const diffs: ENAContrastEdge[] = [];

      for (let p = 0; p < pairCount; p += 1) {
        const [i, j] = pairs[p]!;
        const wA = meansA[p] ?? 0;
        const wB = meansB[p] ?? 0;
        diffs.push({
          source: codebook[i]!,
          target: codebook[j]!,
          weightA: round4(wA),
          weightB: round4(wB),
          diff: round4(wA - wB),
        });
      }

      diffs.sort((x, y) => {
        const mag = Math.abs(y.diff) - Math.abs(x.diff);
        if (Math.abs(mag) > 1e-12) {
          return mag;
        }
        const srcCmp = x.source.localeCompare(y.source);
        return srcCmp !== 0 ? srcCmp : x.target.localeCompare(y.target);
      });

      contrasts[`${armA}_vs_${armB}`] = {
        armA,
        armB,
        topDifferences: diffs.slice(0, topContrastLimit),
        allDifferences: diffs,
      };
    }
  }

  return {
    codes: codebook,
    windowSize,
    sphereNormalize,
    totalUnits,
    overall,
    byArm,
    contrasts,
    unitVectors,
  };
}

/**
 * Exports a binary-coded ENA stanza CSV table directly importable into `rENA` and the ENA Web Tool.
 * Unit columns: `arm`, `subject_id`; Conversation columns: `session_id`, `level_id`;
 * followed by `line_index`, `timestamp_ms`, and deterministic binary `0`/`1` code columns.
 */
export function exportENAStanzaCSV(
  sessions: readonly SessionRecord[],
  options?: ENAExportOptions,
): string {
  const defaultLevelId = options?.defaultLevelId ?? 'session_default';
  const includeStanzaId = options?.includeStanzaId ?? false;
  const includeZeroCodeLines = options?.includeZeroCodeLines ?? true;
  const categorySet = options?.includeCategories ? new Set(options.includeCategories) : null;

  const sortedSessions = [...sessions].sort((a, b) => {
    const subjCmp = a.session.subjectId.localeCompare(b.session.subjectId);
    return subjCmp !== 0 ? subjCmp : a.session.sessionId.localeCompare(b.session.sessionId);
  });

  const { codebook, useEventTypeFallback } = resolveENACodebook(sortedSessions, options);

  const headers: string[] = [
    'arm',
    'subject_id',
    'session_id',
    'level_id',
    ...(includeStanzaId ? ['stanza_id'] : []),
    'line_index',
    'timestamp_ms',
    ...codebook,
  ];

  const rows: CSVCellValue[][] = [];

  for (const record of sortedSessions) {
    const sortedEvents = [...record.events].sort((a, b) => a.seq - b.seq);
    let lineIndex = 0;

    for (const ev of sortedEvents) {
      if (categorySet && !categorySet.has(ev.category)) {
        continue;
      }
      const eventCodes = useEventTypeFallback
        ? [ev.eventType]
        : getExplicitOrMappedCodes(ev, options?.codingMap);

      const codeSet = new Set(eventCodes);
      if (!includeZeroCodeLines && !codebook.some((code) => codeSet.has(code))) {
        continue;
      }

      lineIndex += 1;
      const levelId = ev.levelId ?? defaultLevelId;
      const binaryIndicators = codebook.map((code) => (codeSet.has(code) ? 1 : 0));

      rows.push([
        record.session.arm,
        record.session.subjectId,
        record.session.sessionId,
        levelId,
        ...(includeStanzaId ? [ev.stanzaId ?? `${levelId}_stanza`] : []),
        lineIndex,
        ev.timestampMs,
        ...binaryIndicators,
      ]);
    }
  }

  return toCSV(headers, rows);
}
