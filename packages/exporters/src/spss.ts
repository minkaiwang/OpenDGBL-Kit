import type { SessionRecord, SurveyPhase, TimelineEvent } from '@opendgbl/core';
import { computeFidelitySummary } from '@opendgbl/scaffold';
import { toCSV, type CSVCellValue } from './csv.js';

export interface SPSSExportOptions {
  /**
   * Row granularity:
   * - `'session'` (default): one row per session
   * - `'level'`: one row per `subjectId x levelId`
   * - `'subject'`: one longitudinal row per `subjectId` merging all sessions chronologically
   */
  granularity?: 'session' | 'level' | 'subject';
  /** Gameplay eventTypes counted as learner attempts. */
  attemptEventTypes?: readonly string[];
  /** Custom predicate to determine whether an attempt event was solved correctly. */
  correctCheck?: (event: TimelineEvent) => boolean;
  /** Custom predicate to count explicit error events (defaults to `error`/`adverse_event` or failed attempts). */
  errorCheck?: (event: TimelineEvent) => boolean;
  /** Include scalar `session.metadata` keys as `meta_<key>` columns (defaults to false). */
  includeMetadata?: boolean;
}

const DEFAULT_ATTEMPT_EVENT_TYPES = new Set([
  'attempt',
  'attempt_submit',
  'answer_submit',
  'puzzle_attempt',
]);

const PHASE_ORDER: Record<SurveyPhase, number> = {
  pre: 0,
  mid: 1,
  post: 2,
  delayed: 3,
};

function sanitizeColumnName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function defaultIsAttempt(event: TimelineEvent, attemptTypes: ReadonlySet<string>): boolean {
  if (event.category !== 'gameplay') {
    return false;
  }
  return (
    attemptTypes.has(event.eventType) ||
    typeof event.payload.correct === 'boolean' ||
    typeof event.payload.isCorrect === 'boolean'
  );
}

function defaultIsCorrect(event: TimelineEvent): boolean {
  return (
    event.payload.correct === true ||
    event.payload.isCorrect === true ||
    event.eventType === 'puzzle_solved'
  );
}

interface ExtractedSurveyColumn {
  columnName: string;
  instrumentKey: string;
  phase: SurveyPhase;
  value: number | string | boolean;
}

function parseSurveyPhase(rawPhase: unknown, eventType: string): SurveyPhase {
  if (
    rawPhase === 'pre' ||
    rawPhase === 'mid' ||
    rawPhase === 'post' ||
    rawPhase === 'delayed'
  ) {
    return rawPhase;
  }
  if (eventType.startsWith('pre_') || eventType === 'survey_pre') {
    return 'pre';
  }
  if (eventType.startsWith('mid_') || eventType === 'survey_mid') {
    return 'mid';
  }
  if (eventType.startsWith('delayed_') || eventType === 'survey_delayed') {
    return 'delayed';
  }
  return 'post';
}

function extractSurveyValues(events: readonly TimelineEvent[]): Map<string, ExtractedSurveyColumn> {
  const result = new Map<string, ExtractedSurveyColumn>();

  for (const ev of events) {
    if (ev.category !== 'survey') {
      continue;
    }
    const phase = parseSurveyPhase(ev.payload.phase, ev.eventType);

    const rawInstrument =
      typeof ev.payload.instrumentId === 'string' && ev.payload.instrumentId.length > 0
        ? ev.payload.instrumentId
        : ev.eventType.replace(/^(pre|mid|post|delayed)_/, '');
    const instrument = sanitizeColumnName(rawInstrument) || 'survey';

    const rawValues = ev.payload.values;
    if (rawValues && typeof rawValues === 'object' && !Array.isArray(rawValues)) {
      const entries = Object.entries(rawValues as Record<string, unknown>);
      for (const [key, val] of entries) {
        if (typeof val !== 'number' && typeof val !== 'string' && typeof val !== 'boolean') {
          continue;
        }
        const normKey = sanitizeColumnName(key);
        const isPrimary = normKey === 'score' || normKey === 'total';
        const instrumentKey = isPrimary ? instrument : `${instrument}_${normKey}`;
        const columnName = `${phase}_${instrumentKey}`;
        result.set(columnName, { columnName, instrumentKey, phase, value: val });
      }
    } else if (typeof ev.payload.score === 'number') {
      const columnName = `${phase}_${instrument}`;
      result.set(columnName, {
        columnName,
        instrumentKey: instrument,
        phase,
        value: ev.payload.score,
      });
    }
  }

  return result;
}

function computeSessionDurationMs(record: SessionRecord): number {
  const startMs = Date.parse(record.session.startedAtIso);
  const endMs = record.session.endedAtIso ? Date.parse(record.session.endedAtIso) : Number.NaN;
  if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs >= startMs) {
    return endMs - startMs;
  }
  if (record.events.length === 0) {
    return 0;
  }
  let maxElapsed = 0;
  for (const ev of record.events) {
    if (ev.elapsedMs > maxElapsed) {
      maxElapsed = ev.elapsedMs;
    }
  }
  return maxElapsed;
}

function computeLevelDurationMs(events: readonly TimelineEvent[]): number {
  if (events.length === 0) {
    return 0;
  }
  let minTs = events[0]!.timestampMs;
  let maxTs = events[0]!.timestampMs;
  for (const ev of events) {
    if (ev.timestampMs < minTs) {
      minTs = ev.timestampMs;
    }
    if (ev.timestampMs > maxTs) {
      maxTs = ev.timestampMs;
    }
  }
  return Math.max(0, maxTs - minTs);
}

function computeSliceErrorCount(
  gameplayEvents: readonly TimelineEvent[],
  attemptsLength: number,
  correctCount: number,
  errorCheck?: (event: TimelineEvent) => boolean,
): number {
  if (errorCheck) {
    return gameplayEvents.filter((e) => errorCheck(e)).length;
  }
  const explicitErrors = gameplayEvents.filter(
    (e) => e.eventType === 'error' || e.eventType === 'adverse_event',
  ).length;
  return explicitErrors > 0 ? explicitErrors : Math.max(0, attemptsLength - correctCount);
}

function buildSurveyCellsFromMap(
  orderedSurveyColumns: readonly string[],
  surveyMap: ReadonlyMap<string, ExtractedSurveyColumn>,
): CSVCellValue[] {
  return orderedSurveyColumns.map((col) => {
    if (col.startsWith('gain_')) {
      const instrumentKey = col.slice('gain_'.length);
      const pre = surveyMap.get(`pre_${instrumentKey}`)?.value;
      const post = surveyMap.get(`post_${instrumentKey}`)?.value;
      if (typeof pre === 'number' && typeof post === 'number') {
        return round4(post - pre);
      }
      return '';
    }
    if (col.startsWith('retention_gain_')) {
      const instrumentKey = col.slice('retention_gain_'.length);
      const pre = surveyMap.get(`pre_${instrumentKey}`)?.value;
      const delayed = surveyMap.get(`delayed_${instrumentKey}`)?.value;
      if (typeof pre === 'number' && typeof delayed === 'number') {
        return round4(delayed - pre);
      }
      return '';
    }
    if (col.startsWith('retention_change_')) {
      const instrumentKey = col.slice('retention_change_'.length);
      const post = surveyMap.get(`post_${instrumentKey}`)?.value;
      const delayed = surveyMap.get(`delayed_${instrumentKey}`)?.value;
      if (typeof post === 'number' && typeof delayed === 'number') {
        return round4(delayed - post);
      }
      return '';
    }
    return surveyMap.get(col)?.value ?? '';
  });
}

/**
 * Exports a wide-format CSV directly importable into SPSS, jamovi, JASP, or R (`read.csv`).
 * Includes gameplay accuracy, scaffolding/fidelity metrics, and flattened
 * `pre`/`mid`/`post`/`delayed` survey columns with automatic `gain_*`,
 * `retention_gain_*` (`delayed - pre`), and `retention_change_*` (`delayed - post`) scores.
 * Supports `'session'` (default), `'level'`, and longitudinal `'subject'` granularities.
 */
export function exportSPSSWideCSV(
  sessions: readonly SessionRecord[],
  options?: SPSSExportOptions,
): string {
  const granularity = options?.granularity ?? 'session';
  const attemptTypes = options?.attemptEventTypes
    ? new Set(options.attemptEventTypes)
    : DEFAULT_ATTEMPT_EVENT_TYPES;
  const correctCheck = options?.correctCheck ?? defaultIsCorrect;
  const includeMetadata = options?.includeMetadata ?? false;

  const sortedSessions = [...sessions].sort((a, b) => {
    const subjCmp = a.session.subjectId.localeCompare(b.session.subjectId);
    if (subjCmp !== 0) {
      return subjCmp;
    }
    if (granularity === 'subject') {
      const startCmp = a.session.startedAtIso.localeCompare(b.session.startedAtIso);
      if (startCmp !== 0) {
        return startCmp;
      }
    }
    return a.session.sessionId.localeCompare(b.session.sessionId);
  });

  // Discover all survey columns & gain/retention pairs across the dataset
  const surveyMeta = new Map<string, { instrumentKey: string; order: number }>();
  const numericPhasesByInstrument = new Map<string, Set<SurveyPhase>>();
  const surveyMapsBySession = new Map<string, Map<string, ExtractedSurveyColumn>>();
  const metadataKeys = new Set<string>();

  for (const record of sortedSessions) {
    const sortedEvents = [...record.events].sort((a, b) => a.seq - b.seq);
    const surveyMap = extractSurveyValues(sortedEvents);
    surveyMapsBySession.set(record.session.sessionId, surveyMap);

    for (const item of surveyMap.values()) {
      surveyMeta.set(item.columnName, {
        instrumentKey: item.instrumentKey,
        order: PHASE_ORDER[item.phase],
      });
      if (typeof item.value === 'number') {
        const phases = numericPhasesByInstrument.get(item.instrumentKey) ?? new Set<SurveyPhase>();
        phases.add(item.phase);
        numericPhasesByInstrument.set(item.instrumentKey, phases);
      }
    }

    if (includeMetadata && record.session.metadata) {
      for (const key of Object.keys(record.session.metadata)) {
        metadataKeys.add(key);
      }
    }
  }

  for (const [instrumentKey, phases] of numericPhasesByInstrument.entries()) {
    if (phases.has('pre') && phases.has('post')) {
      surveyMeta.set(`gain_${instrumentKey}`, { instrumentKey, order: 4 });
    }
    if (phases.has('pre') && phases.has('delayed')) {
      surveyMeta.set(`retention_gain_${instrumentKey}`, { instrumentKey, order: 5 });
    }
    if (phases.has('post') && phases.has('delayed')) {
      surveyMeta.set(`retention_change_${instrumentKey}`, { instrumentKey, order: 6 });
    }
  }

  const orderedSurveyColumns = Array.from(surveyMeta.entries())
    .sort(([colA, metaA], [colB, metaB]) => {
      const instCmp = metaA.instrumentKey.localeCompare(metaB.instrumentKey);
      if (instCmp !== 0) {
        return instCmp;
      }
      if (metaA.order !== metaB.order) {
        return metaA.order - metaB.order;
      }
      return colA.localeCompare(colB);
    })
    .map(([col]) => col);

  const orderedMetaKeys = Array.from(metadataKeys).sort();

  const headers: string[] = [
    'subject_id',
    ...(granularity === 'subject' ? ['session_count', 'session_ids'] : ['session_id']),
    'study_id',
    'arm',
    ...(granularity === 'level' ? ['level_id'] : []),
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
    'error_count',
    'levels_completed',
    'scaffold_adopted_count',
    'scaffold_adoption_rate',
    'mean_scaffold_latency_ms',
    ...orderedSurveyColumns,
    ...orderedMetaKeys.map((k) => `meta_${sanitizeColumnName(k)}`),
  ];

  const rows: CSVCellValue[][] = [];

  if (granularity === 'subject') {
    const bySubject = new Map<string, SessionRecord[]>();
    for (const record of sortedSessions) {
      const list = bySubject.get(record.session.subjectId) ?? [];
      list.push(record);
      bySubject.set(record.session.subjectId, list);
    }

    for (const [subjectId, subjectSessions] of bySubject.entries()) {
      const chronologicalSessions = [...subjectSessions].sort((a, b) => {
        const startCmp = a.session.startedAtIso.localeCompare(b.session.startedAtIso);
        return startCmp !== 0 ? startCmp : a.session.sessionId.localeCompare(b.session.sessionId);
      });

      const combinedEvents: TimelineEvent[] = [];
      let totalDurationMs = 0;
      let totalErrorCount = 0;
      const completedLevels = new Set<string>();
      const studyIds: string[] = [];
      const arms: string[] = [];
      const mergedMetadata: Record<string, CSVCellValue> = {};

      for (const rec of chronologicalSessions) {
        totalDurationMs += computeSessionDurationMs(rec);
        if (!studyIds.includes(rec.session.studyId)) {
          studyIds.push(rec.session.studyId);
        }
        const armVal = String(rec.session.arm);
        if (!arms.includes(armVal)) {
          arms.push(armVal);
        }
        if (includeMetadata && rec.session.metadata) {
          for (const [k, v] of Object.entries(rec.session.metadata)) {
            mergedMetadata[k] = v;
          }
        }

        const recEvents = [...rec.events].sort((a, b) => a.seq - b.seq);
        const recGameplay = recEvents.filter((e) => e.category === 'gameplay');
        const recAttempts = recGameplay.filter((e) => defaultIsAttempt(e, attemptTypes));
        const recCorrect = recAttempts.filter((e) => correctCheck(e)).length;
        totalErrorCount += computeSliceErrorCount(
          recGameplay,
          recAttempts.length,
          recCorrect,
          options?.errorCheck,
        );

        for (const ev of recGameplay) {
          if (
            ev.eventType === 'puzzle_solved' ||
            ev.eventType === 'level_complete' ||
            ev.eventType === 'case_resolved'
          ) {
            completedLevels.add(ev.levelId ?? 'session_default');
          }
        }

        combinedEvents.push(...recEvents);
      }

      const gameplayEvents = combinedEvents.filter((e) => e.category === 'gameplay');
      const attempts = gameplayEvents.filter((e) => defaultIsAttempt(e, attemptTypes));
      const correctCount = attempts.filter((e) => correctCheck(e)).length;
      const accuracyRate = attempts.length > 0 ? round4(correctCount / attempts.length) : '';
      const fidelity = computeFidelitySummary(combinedEvents);
      const scaffoldAdoptedCount = combinedEvents.filter(
        (e) => e.eventType === 'scaffold_adopted' && e.payload.adopted === true,
      ).length;
      const scaffoldAdoptionRate =
        fidelity.deliveredCount > 0 ? round4(scaffoldAdoptedCount / fidelity.deliveredCount) : '';
      const meanScaffoldLatencyMs =
        fidelity.totalScaffoldRequests > 0 ? fidelity.meanLatencyMs : '';

      const mergedSurveyMap = extractSurveyValues(combinedEvents);
      const surveyCells = buildSurveyCellsFromMap(orderedSurveyColumns, mergedSurveyMap);
      const metaCells = orderedMetaKeys.map((k) => mergedMetadata[k] ?? '');

      rows.push([
        subjectId,
        chronologicalSessions.length,
        chronologicalSessions.map((r) => r.session.sessionId).join(';'),
        studyIds.join(';'),
        arms.length === 1 ? arms[0]! : [...arms].sort().join(';'),
        totalDurationMs,
        combinedEvents.length,
        gameplayEvents.length,
        attempts.length,
        correctCount,
        accuracyRate,
        fidelity.totalScaffoldRequests,
        fidelity.deliveredCount,
        fidelity.spoilerBlockCount,
        fidelity.fallbackCount,
        fidelity.armAdherenceRate,
        totalErrorCount,
        completedLevels.size,
        scaffoldAdoptedCount,
        scaffoldAdoptionRate,
        meanScaffoldLatencyMs,
        ...surveyCells,
        ...metaCells,
      ]);
    }

    return toCSV(headers, rows);
  }

  for (const record of sortedSessions) {
    const sortedEvents = [...record.events].sort((a, b) => a.seq - b.seq);
    const surveyMap = surveyMapsBySession.get(record.session.sessionId) ?? new Map();
    const surveyCells = buildSurveyCellsFromMap(orderedSurveyColumns, surveyMap);
    const metaCells = orderedMetaKeys.map((k) => record.session.metadata?.[k] ?? '');

    const buildMetricsRow = (
      sliceEvents: readonly TimelineEvent[],
      durationMs: number,
      levelId?: string,
    ): CSVCellValue[] => {
      const gameplayEvents = sliceEvents.filter((e) => e.category === 'gameplay');
      const attempts = gameplayEvents.filter((e) => defaultIsAttempt(e, attemptTypes));
      const correctCount = attempts.filter((e) => correctCheck(e)).length;
      const accuracyRate = attempts.length > 0 ? round4(correctCount / attempts.length) : '';
      const fidelity = computeFidelitySummary(sliceEvents);
      const errorCount = computeSliceErrorCount(
        gameplayEvents,
        attempts.length,
        correctCount,
        options?.errorCheck,
      );

      const completedLevels = new Set<string>();
      for (const ev of gameplayEvents) {
        if (
          ev.eventType === 'puzzle_solved' ||
          ev.eventType === 'level_complete' ||
          ev.eventType === 'case_resolved'
        ) {
          completedLevels.add(ev.levelId ?? 'session_default');
        }
      }
      const levelsCompleted = completedLevels.size;

      const scaffoldAdoptedCount = sliceEvents.filter(
        (e) => e.eventType === 'scaffold_adopted' && e.payload.adopted === true,
      ).length;
      const scaffoldAdoptionRate =
        fidelity.deliveredCount > 0 ? round4(scaffoldAdoptedCount / fidelity.deliveredCount) : '';
      const meanScaffoldLatencyMs =
        fidelity.totalScaffoldRequests > 0 ? fidelity.meanLatencyMs : '';

      return [
        record.session.subjectId,
        record.session.sessionId,
        record.session.studyId,
        record.session.arm,
        ...(granularity === 'level' ? [levelId ?? 'session_default'] : []),
        durationMs,
        sliceEvents.length,
        gameplayEvents.length,
        attempts.length,
        correctCount,
        accuracyRate,
        fidelity.totalScaffoldRequests,
        fidelity.deliveredCount,
        fidelity.spoilerBlockCount,
        fidelity.fallbackCount,
        fidelity.armAdherenceRate,
        errorCount,
        levelsCompleted,
        scaffoldAdoptedCount,
        scaffoldAdoptionRate,
        meanScaffoldLatencyMs,
        ...surveyCells,
        ...metaCells,
      ];
    };

    if (granularity === 'session') {
      rows.push(buildMetricsRow(sortedEvents, computeSessionDurationMs(record)));
    } else {
      const byLevel = new Map<string, TimelineEvent[]>();
      for (const ev of sortedEvents) {
        const lvl = ev.levelId ?? 'session_default';
        const list = byLevel.get(lvl) ?? [];
        list.push(ev);
        byLevel.set(lvl, list);
      }
      const levelKeys = Array.from(byLevel.keys()).sort();
      if (levelKeys.length === 0) {
        rows.push(buildMetricsRow([], 0, 'session_default'));
      } else {
        for (const lvl of levelKeys) {
          const lvlEvents = byLevel.get(lvl) ?? [];
          rows.push(buildMetricsRow(lvlEvents, computeLevelDurationMs(lvlEvents), lvl));
        }
      }
    }
  }

  return toCSV(headers, rows);
}
