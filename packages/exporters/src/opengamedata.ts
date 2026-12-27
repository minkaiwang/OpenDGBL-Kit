import { SCHEMA_VERSION, type ScaffoldAuditRecord, type SessionRecord } from '@opendgbl/core';

export interface OpenGameDataExportOptions {
  /** Include `scaffoldAudit.rawResponse` inside `event_data` (defaults to `false`). */
  includeRawResponse?: boolean;
  /** Schema/log version written to `log_version` column in TSV export (defaults to `'0.1.0'`). */
  logVersion?: string;
  /** UTC offset string written to `offset` column in TSV export (defaults to `'+00:00'`). */
  utcOffset?: string;
}

export interface OpenGameDataEvent {
  app_id: string;
  app_version: string;
  session_id: string;
  user_id: string;
  event_name: string;
  timestamp: string;
  event_sequence_index: number;
  event_data: Record<string, unknown>;
  game_state: {
    study_id: string;
    arm: string;
    level_id: string | null;
    stanza_id: string | null;
    elapsed_ms: number;
  };
}

export const OPENGAMEDATA_TSV_HEADERS = [
  'session_id',
  'app_id',
  'app_version',
  'log_version',
  'user_id',
  'timestamp',
  'client_time',
  'offset',
  'event_name',
  'event_sequence_index',
  'event_data',
  'game_state',
] as const;

function sanitizeAuditForExport(
  audit: ScaffoldAuditRecord,
  includeRawResponse: boolean,
): ScaffoldAuditRecord {
  if (includeRawResponse) {
    return { ...audit };
  }
  const { rawResponse: _omitted, ...rest } = audit;
  return rest;
}

function sanitizeTsvCell(value: string | number): string {
  return String(value).replace(/[\t\r\n]+/g, ' ');
}

function buildSortedOgdRecords(
  sessions: readonly SessionRecord[],
  includeRawResponse: boolean,
): Array<{ event: OpenGameDataEvent; timestampMs: number }> {
  const sortedSessions = [...sessions].sort((a, b) => {
    const subjCmp = a.session.subjectId.localeCompare(b.session.subjectId);
    return subjCmp !== 0 ? subjCmp : a.session.sessionId.localeCompare(b.session.sessionId);
  });

  const out: Array<{ event: OpenGameDataEvent; timestampMs: number }> = [];

  for (const record of sortedSessions) {
    const sortedEvents = [...record.events].sort((a, b) => a.seq - b.seq);
    for (const ev of sortedEvents) {
      const eventData: Record<string, unknown> = {
        ...ev.payload,
        category: ev.category,
        ...(ev.behaviorCodes !== undefined ? { behavior_codes: [...ev.behaviorCodes] } : {}),
        ...(ev.scaffoldAudit !== undefined
          ? {
              scaffold_audit: sanitizeAuditForExport(ev.scaffoldAudit, includeRawResponse),
            }
          : {}),
      };

      out.push({
        timestampMs: ev.timestampMs,
        event: {
          app_id: record.session.gameId,
          app_version: record.session.gameVersion,
          session_id: record.session.sessionId,
          user_id: record.session.subjectId,
          event_name: ev.eventType,
          timestamp: new Date(ev.timestampMs).toISOString(),
          event_sequence_index: ev.seq,
          event_data: eventData,
          game_state: {
            study_id: record.session.studyId,
            arm: String(ev.arm),
            level_id: ev.levelId ?? null,
            stanza_id: ev.stanzaId ?? null,
            elapsed_ms: ev.elapsedMs,
          },
        },
      });
    }
  }

  return out;
}

/**
 * Exports sessions as OpenGameData-compatible newline-delimited JSON (JSONL),
 * preserving GenAI scaffolding audit records inside `event_data.scaffold_audit`.
 */
export function exportOpenGameDataJSONL(
  sessions: readonly SessionRecord[],
  options?: OpenGameDataExportOptions,
): string {
  const includeRawResponse = options?.includeRawResponse ?? false;
  const rows = buildSortedOgdRecords(sessions, includeRawResponse);
  return rows.map((r) => JSON.stringify(r.event)).join('\n');
}

/**
 * Exports sessions as UW-Madison `ogd-core` canonical tab-separated values (`.tsv`),
 * with 12 standard columns (`session_id`, `app_id`, `app_version`, `log_version`,
 * `user_id`, `timestamp`, `client_time`, `offset`, `event_name`, `event_sequence_index`,
 * `event_data`, `game_state`).
 */
export function exportOpenGameDataTSV(
  sessions: readonly SessionRecord[],
  options?: OpenGameDataExportOptions,
): string {
  const includeRawResponse = options?.includeRawResponse ?? false;
  const logVersion = options?.logVersion ?? SCHEMA_VERSION;
  const utcOffset = options?.utcOffset ?? '+00:00';

  const rows = buildSortedOgdRecords(sessions, includeRawResponse);
  const lines: string[] = [OPENGAMEDATA_TSV_HEADERS.join('\t')];

  for (const { event, timestampMs } of rows) {
    lines.push(
      [
        sanitizeTsvCell(event.session_id),
        sanitizeTsvCell(event.app_id),
        sanitizeTsvCell(event.app_version),
        sanitizeTsvCell(logVersion),
        sanitizeTsvCell(event.user_id),
        sanitizeTsvCell(event.timestamp),
        sanitizeTsvCell(timestampMs),
        sanitizeTsvCell(utcOffset),
        sanitizeTsvCell(event.event_name),
        sanitizeTsvCell(event.event_sequence_index),
        sanitizeTsvCell(JSON.stringify(event.event_data)),
        sanitizeTsvCell(JSON.stringify(event.game_state)),
      ].join('\t'),
    );
  }

  return lines.join('\n');
}
