import {
  redactPII,
  type EventCategory,
  type PIIRule,
  type SessionRecord,
  type TimelineEvent,
} from '@opendgbl/core';
import { parseCSV, toCSV, type CSVCellValue } from './csv.js';

export const CODING_WORKSHEET_HEADERS = [
  'session_id',
  'subject_id',
  'arm',
  'event_id',
  'seq',
  'level_id',
  'category',
  'event_type',
  'learner_input',
  'delivered_response',
  'existing_codes',
  'coder_1_codes',
  'coder_2_codes',
  'adjudicated_codes',
  'notes',
] as const;

export interface CodingWorksheetExportOptions {
  /** Event categories included in the worksheet (defaults to `['scaffold', 'gameplay']`). */
  includeCategories?: readonly EventCategory[];
  /**
   * When `true`, include only events with non-empty `learnerInput`, `deliveredResponse`,
   * or string payload text (defaults to `false`).
   */
  onlyWithText?: boolean;
  /** Optional custom PII rules merged with OpenDGBL-Kit built-in scrubbers. */
  piiRules?: readonly PIIRule[];
  /** Delimiter separating multiple codes inside a CSV cell (defaults to `';'`). */
  codeDelimiter?: string;
}

export interface MergeAdjudicatedCodesOptions {
  /** Column name containing final codes to apply (defaults to `'adjudicated_codes'`). */
  codeColumn?: string;
  /** Delimiter separating multiple codes inside a cell (defaults to `';'`). */
  codeDelimiter?: string;
  /**
   * `'merge'` appends deduplicated new codes onto existing `behaviorCodes` (default);
   * `'replace'` replaces `behaviorCodes` with the adjudicated codes for non-empty rows.
   */
  mode?: 'merge' | 'replace';
}

export interface MergeAdjudicatedCodesResult {
  sessions: SessionRecord[];
  matchedEvents: number;
  updatedEvents: number;
  unmatchedRows: number;
  addedCodes: string[];
}

const DEFAULT_WORKSHEET_CATEGORIES: readonly EventCategory[] = ['scaffold', 'gameplay'];

function deepClone<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

function extractStringPayloadText(payload: Record<string, unknown>): string {
  const parts: string[] = [];
  for (const val of Object.values(payload)) {
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed.length > 0) {
        parts.push(trimmed);
      }
    }
  }
  return parts.join(' | ');
}

function scrubText(text: string, piiRules?: readonly PIIRule[]): string {
  if (text.length === 0) {
    return '';
  }
  return redactPII(text, piiRules).text;
}

/**
 * Exports a PII-scrubbed, OWASP formula-injection-protected CSV worksheet for
 * blind dual human/AI qualitative coding and Intercoder Reliability (ICR) adjudication.
 * Never exports `scaffoldAudit.rawResponse`.
 */
export function exportCodingWorksheetCSV(
  sessions: readonly SessionRecord[],
  options?: CodingWorksheetExportOptions,
): string {
  const categories = new Set<EventCategory>(
    options?.includeCategories ?? DEFAULT_WORKSHEET_CATEGORIES,
  );
  const onlyWithText = options?.onlyWithText ?? false;
  const piiRules = options?.piiRules;
  const codeDelimiter = options?.codeDelimiter ?? ';';

  const sortedSessions = [...sessions].sort((a, b) => {
    const subjCmp = a.session.subjectId.localeCompare(b.session.subjectId);
    return subjCmp !== 0 ? subjCmp : a.session.sessionId.localeCompare(b.session.sessionId);
  });

  const rows: CSVCellValue[][] = [];

  for (const record of sortedSessions) {
    const sortedEvents = [...record.events].sort((a, b) => a.seq - b.seq);
    for (const ev of sortedEvents) {
      if (!categories.has(ev.category)) {
        continue;
      }

      const auditLearnerInput =
        typeof ev.scaffoldAudit?.learnerInput === 'string'
          ? ev.scaffoldAudit.learnerInput.trim()
          : '';
      const payloadText = ev.category === 'scaffold' ? '' : extractStringPayloadText(ev.payload);
      const rawLearnerText = auditLearnerInput.length > 0 ? auditLearnerInput : payloadText;
      const rawDeliveredText =
        typeof ev.scaffoldAudit?.deliveredResponse === 'string'
          ? ev.scaffoldAudit.deliveredResponse.trim()
          : '';

      if (onlyWithText && rawLearnerText.length === 0 && rawDeliveredText.length === 0) {
        continue;
      }

      const scrubbedLearnerInput = scrubText(rawLearnerText, piiRules);
      const scrubbedDeliveredResponse = scrubText(rawDeliveredText, piiRules);
      const existingCodes = (ev.behaviorCodes ?? []).join(codeDelimiter);

      rows.push([
        record.session.sessionId,
        record.session.subjectId,
        record.session.arm,
        ev.eventId,
        ev.seq,
        ev.levelId ?? '',
        ev.category,
        ev.eventType,
        scrubbedLearnerInput,
        scrubbedDeliveredResponse,
        existingCodes,
        '',
        '',
        '',
        '',
      ]);
    }
  }

  return toCSV(CODING_WORKSHEET_HEADERS, rows, { protectFormulaInjection: true });
}

function parseCodeList(raw: string, delimiter: string): string[] {
  if (raw.trim().length === 0) {
    return [];
  }
  const parts = delimiter.length > 0 ? raw.split(delimiter) : [raw];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    const cleaned = part.trim();
    if (cleaned.length > 0 && !seen.has(cleaned)) {
      seen.add(cleaned);
      out.push(cleaned);
    }
  }
  return out;
}

/**
 * Pure function that merges adjudicated qualitative codes from a coded ICR CSV worksheet
 * back into deep-cloned `SessionRecord[]` (without mutating input sessions), ready to pass
 * directly into `exportLSASequence`, `exportENAStanzaCSV`, `computeENAAdjacencyMatrix`, and
 * `exportAnonymizedBundle`.
 */
export function mergeAdjudicatedCodes(
  sessions: readonly SessionRecord[],
  worksheetCsv: string,
  options?: MergeAdjudicatedCodesOptions,
): MergeAdjudicatedCodesResult {
  const codeColumn = (options?.codeColumn ?? 'adjudicated_codes').trim().toLowerCase();
  const codeDelimiter = options?.codeDelimiter ?? ';';
  const mode = options?.mode ?? 'merge';

  const clonedSessions = deepClone(Array.from(sessions));
  const parsedRows = parseCSV(worksheetCsv);

  if (parsedRows.length <= 1) {
    return {
      sessions: clonedSessions,
      matchedEvents: 0,
      updatedEvents: 0,
      unmatchedRows: 0,
      addedCodes: [],
    };
  }

  const headerRow = parsedRows[0]!.map((col, idx) =>
    (idx === 0 ? col.replace(/^\uFEFF/, '') : col).trim().toLowerCase(),
  );

  const sessionIdIdx = headerRow.indexOf('session_id');
  const eventIdIdx = headerRow.indexOf('event_id');
  const codeColIdx = headerRow.indexOf(codeColumn);

  if (eventIdIdx === -1) {
    throw new Error('Coding worksheet CSV is missing required "event_id" column.');
  }
  if (codeColIdx === -1) {
    throw new Error(`Coding worksheet CSV is missing target code column "${options?.codeColumn ?? 'adjudicated_codes'}".`);
  }

  const bySessionAndEvent = new Map<string, TimelineEvent>();
  const byUniqueEventId = new Map<string, TimelineEvent | null>();

  for (const record of clonedSessions) {
    for (const ev of record.events) {
      bySessionAndEvent.set(`${record.session.sessionId}\0${ev.eventId}`, ev);
      if (byUniqueEventId.has(ev.eventId)) {
        byUniqueEventId.set(ev.eventId, null);
      } else {
        byUniqueEventId.set(ev.eventId, ev);
      }
    }
  }

  let matchedEvents = 0;
  let updatedEvents = 0;
  let unmatchedRows = 0;
  const addedCodesSet = new Set<string>();

  for (let r = 1; r < parsedRows.length; r += 1) {
    const row = parsedRows[r]!;
    if (row.every((cell) => cell.trim().length === 0)) {
      continue;
    }

    const rowEventId = (row[eventIdIdx] ?? '').trim();
    const rowSessionId = sessionIdIdx >= 0 ? (row[sessionIdIdx] ?? '').trim() : '';

    if (rowEventId.length === 0) {
      unmatchedRows += 1;
      continue;
    }

    let targetEvent: TimelineEvent | undefined;
    if (rowSessionId.length > 0) {
      targetEvent = bySessionAndEvent.get(`${rowSessionId}\0${rowEventId}`);
    } else {
      const uniqueMatch = byUniqueEventId.get(rowEventId);
      if (uniqueMatch) {
        targetEvent = uniqueMatch;
      }
    }

    if (!targetEvent) {
      unmatchedRows += 1;
      continue;
    }

    matchedEvents += 1;
    const incomingCodes = parseCodeList(row[codeColIdx] ?? '', codeDelimiter);
    if (incomingCodes.length === 0) {
      continue;
    }

    const prevCodes = targetEvent.behaviorCodes ?? [];
    if (mode === 'replace') {
      const changed =
        prevCodes.length !== incomingCodes.length ||
        prevCodes.some((code, idx) => code !== incomingCodes[idx]);
      if (changed) {
        const prevSet = new Set(prevCodes);
        targetEvent.behaviorCodes = [...incomingCodes];
        updatedEvents += 1;
        for (const code of incomingCodes) {
          if (!prevSet.has(code)) {
            addedCodesSet.add(code);
          }
        }
      }
    } else {
      const nextCodes = [...prevCodes];
      const existingSet = new Set(prevCodes);
      let changed = false;
      for (const code of incomingCodes) {
        if (!existingSet.has(code)) {
          existingSet.add(code);
          nextCodes.push(code);
          addedCodesSet.add(code);
          changed = true;
        }
      }
      if (changed) {
        targetEvent.behaviorCodes = nextCodes;
        updatedEvents += 1;
      }
    }
  }

  return {
    sessions: clonedSessions,
    matchedEvents,
    updatedEvents,
    unmatchedRows,
    addedCodes: Array.from(addedCodesSet).sort(),
  };
}
