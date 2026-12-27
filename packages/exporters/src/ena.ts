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

  // Pass 1: discover codebook if not explicitly provided
  let useEventTypeFallback = false;
  let codebook: string[];

  if (options?.codebook && options.codebook.length > 0) {
    codebook = Array.from(new Set(options.codebook)).sort();
  } else {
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

    if (discovered.size === 0) {
      useEventTypeFallback = true;
      for (const record of sortedSessions) {
        for (const ev of record.events) {
          if (categorySet && !categorySet.has(ev.category)) {
            continue;
          }
          discovered.add(ev.eventType);
        }
      }
    }

    codebook = Array.from(discovered).sort();
  }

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
