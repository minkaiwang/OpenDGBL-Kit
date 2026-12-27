import type { ScaffoldAuditRecord, SessionRecord } from '@opendgbl/core';

export interface OpenGameDataExportOptions {
  /** Include `scaffoldAudit.rawResponse` inside `event_data` (defaults to `false`). */
  includeRawResponse?: boolean;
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

/**
 * Exports sessions as OpenGameData-compatible newline-delimited JSON (JSONL),
 * preserving GenAI scaffolding audit records inside `event_data.scaffold_audit`.
 */
export function exportOpenGameDataJSONL(
  sessions: readonly SessionRecord[],
  options?: OpenGameDataExportOptions,
): string {
  const includeRawResponse = options?.includeRawResponse ?? false;

  const sortedSessions = [...sessions].sort((a, b) => {
    const subjCmp = a.session.subjectId.localeCompare(b.session.subjectId);
    return subjCmp !== 0 ? subjCmp : a.session.sessionId.localeCompare(b.session.sessionId);
  });

  const lines: string[] = [];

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

      const ogdEvent: OpenGameDataEvent = {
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
      };

      lines.push(JSON.stringify(ogdEvent));
    }
  }

  return lines.join('\n');
}
