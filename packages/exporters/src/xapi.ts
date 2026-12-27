import {
  deterministicUuid,
  type ScaffoldAuditRecord,
  type SessionRecord,
  type TimelineEvent,
} from '@opendgbl/core';

export interface XAPISGOptions {
  /** Base IRI used for actor account homePage and activity IDs (defaults to `'https://opendgbl.org/xapi'`). */
  activityBaseIri?: string;
  /** Include `scaffoldAudit.rawResponse` in statement context extensions (defaults to `false`). */
  includeRawResponse?: boolean;
}

export interface XAPIActor {
  objectType: 'Agent';
  account: {
    homePage: string;
    name: string;
  };
}

export interface XAPIVerb {
  id: string;
  display: Record<string, string>;
}

export interface XAPIObject {
  objectType: 'Activity';
  id: string;
  definition: {
    type: string;
    name: Record<string, string>;
  };
}

export interface XAPIResult {
  success?: boolean;
  completion?: boolean;
  score?: {
    raw?: number;
    scaled?: number;
    min?: number;
    max?: number;
  };
  response?: string;
  duration?: string;
  extensions?: Record<string, unknown>;
}

export interface XAPIContext {
  registration: string;
  contextActivities: {
    grouping: Array<{ id: string; objectType: 'Activity' }>;
    category: Array<{ id: string; objectType: 'Activity' }>;
  };
  extensions: Record<string, unknown>;
}

export interface XAPIStatement {
  id: string;
  actor: XAPIActor;
  verb: XAPIVerb;
  object: XAPIObject;
  result?: XAPIResult;
  context: XAPIContext;
  timestamp: string;
}

const XAPI_SG_PROFILE_IRI = 'https://w3id.org/xapi/seriousgames/v1.0';
const XAPI_SG_EXT_BASE = 'https://opendgbl.org/xapi/extensions';

function mapVerb(event: TimelineEvent): XAPIVerb {
  if (event.eventType === 'session_start') {
    return {
      id: 'http://adlnet.gov/expapi/verbs/initialized',
      display: { 'en-US': 'initialized' },
    };
  }
  if (event.eventType === 'session_end') {
    return {
      id: 'http://adlnet.gov/expapi/verbs/terminated',
      display: { 'en-US': 'terminated' },
    };
  }
  if (event.eventType === 'level_start') {
    return {
      id: 'https://w3id.org/xapi/seriousgames/verbs/accessed',
      display: { 'en-US': 'accessed' },
    };
  }
  if (event.eventType === 'puzzle_solved' || event.eventType === 'level_complete') {
    return {
      id: 'http://adlnet.gov/expapi/verbs/completed',
      display: { 'en-US': 'completed' },
    };
  }
  if (
    event.eventType === 'attempt' ||
    event.eventType === 'attempt_submit' ||
    event.eventType === 'answer_submit' ||
    event.eventType === 'puzzle_attempt'
  ) {
    return {
      id: 'http://adlnet.gov/expapi/verbs/attempted',
      display: { 'en-US': 'attempted' },
    };
  }
  if (event.eventType === 'scaffold_suppressed') {
    return {
      id: 'https://w3id.org/xapi/seriousgames/verbs/requested',
      display: { 'en-US': 'requested' },
    };
  }
  if (event.eventType === 'scaffold_delivered') {
    return {
      id: 'https://w3id.org/xapi/seriousgames/verbs/received',
      display: { 'en-US': 'received' },
    };
  }
  if (event.eventType === 'scaffold_blocked' || event.eventType === 'scaffold_rate_limited') {
    return {
      id: 'https://w3id.org/xapi/seriousgames/verbs/interrupted',
      display: { 'en-US': 'interrupted' },
    };
  }
  if (event.eventType === 'scaffold_fallback') {
    return {
      id: 'https://w3id.org/xapi/seriousgames/verbs/fallback',
      display: { 'en-US': 'fallback' },
    };
  }
  if (event.eventType === 'scaffold_adopted') {
    return {
      id: 'https://w3id.org/xapi/seriousgames/verbs/applied',
      display: { 'en-US': 'applied' },
    };
  }
  if (event.category === 'survey') {
    return {
      id: 'http://adlnet.gov/expapi/verbs/responded',
      display: { 'en-US': 'responded' },
    };
  }
  if (event.category === 'scaffold') {
    return {
      id: 'https://w3id.org/xapi/seriousgames/verbs/requested',
      display: { 'en-US': 'requested' },
    };
  }
  return {
    id: 'http://adlnet.gov/expapi/verbs/interacted',
    display: { 'en-US': 'interacted' },
  };
}

function mapActivityType(event: TimelineEvent): string {
  if (event.category === 'session') {
    return 'https://w3id.org/xapi/seriousgames/activity-types/serious-game';
  }
  if (event.category === 'survey') {
    return 'http://adlnet.gov/expapi/activities/assessment';
  }
  if (event.category === 'scaffold' || event.category === 'fidelity') {
    return 'http://adlnet.gov/expapi/activities/interaction';
  }
  if (event.levelId) {
    return 'https://w3id.org/xapi/seriousgames/activity-types/level';
  }
  return 'https://w3id.org/xapi/seriousgames/activity-types/item';
}

function formatIsoDurationMs(durationMs: number): string {
  const seconds = Math.max(0, durationMs) / 1000;
  return `PT${Number(seconds.toFixed(3))}S`;
}

function buildResult(event: TimelineEvent): XAPIResult | undefined {
  const result: XAPIResult = {};
  let hasField = false;

  if (typeof event.payload.correct === 'boolean') {
    result.success = event.payload.correct;
    hasField = true;
  } else if (typeof event.payload.isCorrect === 'boolean') {
    result.success = event.payload.isCorrect;
    hasField = true;
  } else if (event.eventType === 'scaffold_adopted' && typeof event.payload.adopted === 'boolean') {
    result.success = event.payload.adopted;
    hasField = true;
  } else if (
    event.eventType === 'scaffold_blocked' ||
    event.eventType === 'scaffold_fallback' ||
    event.eventType === 'scaffold_rate_limited'
  ) {
    result.success = false;
    hasField = true;
  }

  if (
    event.eventType === 'puzzle_solved' ||
    event.eventType === 'level_complete' ||
    event.eventType === 'case_resolved' ||
    event.eventType === 'session_end' ||
    event.eventType === 'scaffold_delivered'
  ) {
    result.completion = true;
    hasField = true;
  } else if (event.eventType === 'scaffold_suppressed') {
    result.completion = false;
    hasField = true;
  }

  if (typeof event.payload.score === 'number') {
    result.score = { raw: event.payload.score };
    hasField = true;
  } else if (
    event.category === 'survey' &&
    event.payload.values &&
    typeof event.payload.values === 'object' &&
    !Array.isArray(event.payload.values)
  ) {
    const vals = event.payload.values as Record<string, unknown>;
    const raw =
      typeof vals.score === 'number'
        ? vals.score
        : typeof vals.total === 'number'
          ? vals.total
          : undefined;
    if (raw !== undefined) {
      result.score = { raw };
      hasField = true;
    }
  }

  if (event.scaffoldAudit) {
    result.response = event.scaffoldAudit.deliveredResponse;
    hasField = true;
  }

  if (typeof event.payload.durationMs === 'number') {
    result.duration = formatIsoDurationMs(event.payload.durationMs);
    hasField = true;
  }

  const resultExtensions: Record<string, unknown> = {};
  if (Object.keys(event.payload).length > 0) {
    resultExtensions[`${XAPI_SG_EXT_BASE}/payload`] = { ...event.payload };
  }
  if (event.eventType === 'scaffold_suppressed') {
    resultExtensions[`${XAPI_SG_EXT_BASE}/suppressed`] = true;
  }
  if (event.eventType === 'scaffold_blocked' || event.eventType === 'scaffold_fallback') {
    resultExtensions[`${XAPI_SG_EXT_BASE}/fallbackUsed`] = true;
  }
  if (event.eventType === 'scaffold_rate_limited') {
    resultExtensions[`${XAPI_SG_EXT_BASE}/rateLimited`] = true;
  }
  if (Object.keys(resultExtensions).length > 0) {
    result.extensions = resultExtensions;
    hasField = true;
  }

  return hasField ? result : undefined;
}

function sanitizeAudit(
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
 * Exports sessions as an array of xAPI Serious Games (`xAPI-SG`) compliant statements.
 */
export function exportXAPISGStatements(
  sessions: readonly SessionRecord[],
  options?: XAPISGOptions,
): XAPIStatement[] {
  const baseIri = (options?.activityBaseIri ?? 'https://opendgbl.org/xapi').replace(/\/+$/, '');
  const includeRawResponse = options?.includeRawResponse ?? false;

  const sortedSessions = [...sessions].sort((a, b) => {
    const subjCmp = a.session.subjectId.localeCompare(b.session.subjectId);
    return subjCmp !== 0 ? subjCmp : a.session.sessionId.localeCompare(b.session.sessionId);
  });

  const statements: XAPIStatement[] = [];

  for (const record of sortedSessions) {
    const registration = deterministicUuid(`session:${record.session.sessionId}`);
    const sortedEvents = [...record.events].sort((a, b) => a.seq - b.seq);

    for (const ev of sortedEvents) {
      const levelSegment = ev.levelId ? encodeURIComponent(ev.levelId) : 'root';
      const objectId = `${baseIri}/games/${encodeURIComponent(record.session.gameId)}/levels/${levelSegment}/${encodeURIComponent(ev.eventType)}`;

      const extensions: Record<string, unknown> = {
        [`${XAPI_SG_EXT_BASE}/arm`]: ev.arm,
        [`${XAPI_SG_EXT_BASE}/seq`]: ev.seq,
        [`${XAPI_SG_EXT_BASE}/elapsedMs`]: ev.elapsedMs,
        [`${XAPI_SG_EXT_BASE}/category`]: ev.category,
        [`${XAPI_SG_EXT_BASE}/gameVersion`]: record.session.gameVersion,
      };
      if (ev.stanzaId !== undefined) {
        extensions[`${XAPI_SG_EXT_BASE}/stanzaId`] = ev.stanzaId;
      }
      if (ev.behaviorCodes !== undefined) {
        extensions[`${XAPI_SG_EXT_BASE}/behaviorCodes`] = [...ev.behaviorCodes];
      }
      if (ev.scaffoldAudit !== undefined) {
        extensions[`${XAPI_SG_EXT_BASE}/scaffoldAudit`] = sanitizeAudit(
          ev.scaffoldAudit,
          includeRawResponse,
        );
      }

      const result = buildResult(ev);

      statements.push({
        id: deterministicUuid(`event:${record.session.sessionId}:${ev.eventId}`),
        actor: {
          objectType: 'Agent',
          account: {
            homePage: baseIri,
            name: record.session.subjectId,
          },
        },
        verb: mapVerb(ev),
        object: {
          objectType: 'Activity',
          id: objectId,
          definition: {
            type: mapActivityType(ev),
            name: {
              'en-US': ev.levelId ? `${record.session.gameId} / ${ev.levelId} / ${ev.eventType}` : `${record.session.gameId} / ${ev.eventType}`,
            },
          },
        },
        ...(result !== undefined ? { result } : {}),
        context: {
          registration,
          contextActivities: {
            grouping: [
              {
                id: `${baseIri}/studies/${encodeURIComponent(record.session.studyId)}`,
                objectType: 'Activity',
              },
            ],
            category: [
              {
                id: XAPI_SG_PROFILE_IRI,
                objectType: 'Activity',
              },
            ],
          },
          extensions,
        },
        timestamp: new Date(ev.timestampMs).toISOString(),
      });
    }
  }

  return statements;
}

/**
 * Convenience wrapper serializing `exportXAPISGStatements` to formatted JSON.
 */
export function exportXAPISGJSON(
  sessions: readonly SessionRecord[],
  options?: XAPISGOptions,
): string {
  return JSON.stringify(exportXAPISGStatements(sessions, options), null, 2);
}
