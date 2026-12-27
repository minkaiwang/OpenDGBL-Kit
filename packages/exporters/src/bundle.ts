import {
  fnv1aHex,
  isPseudonymizedSubjectId,
  pseudonymizeSubject,
  SCHEMA_VERSION,
  scrubObjectPII,
  type PIIRule,
  type ScaffoldAuditRecord,
  type SchemaVersion,
  type SessionRecord,
  type TimelineEvent,
} from '@opendgbl/core';
import { computeFidelitySummary, type FidelitySummary } from '@opendgbl/scaffold';
import { exportENAStanzaCSV, type ENAExportOptions } from './ena.js';
import { exportLSASequence, type LSAExportOptions, type LSAExportResult } from './lsa.js';
import { exportOpenGameDataJSONL } from './opengamedata.js';
import { exportSPSSWideCSV, type SPSSExportOptions } from './spss.js';
import { exportXAPISGStatements, type XAPISGOptions, type XAPIStatement } from './xapi.js';

export interface AnonymizedBundleOptions {
  /** Custom PII rules merged with OpenDGBL-Kit built-in scrubbers. */
  piiRules?: readonly PIIRule[];
  /** Opt-in to preserve `scaffoldAudit.rawResponse` (stripped by default for safety). */
  includeRawResponse?: boolean;
  /** Salt used if any non-pseudonymized `subjectId` is encountered. */
  fallbackSubjectSalt?: string;
  /** Explicit ISO timestamp for deterministic bundle exports. */
  exportedAtIso?: string;
  spssOptions?: SPSSExportOptions;
  lsaOptions?: LSAExportOptions;
  enaOptions?: ENAExportOptions;
  xapiOptions?: XAPISGOptions;
}

export interface AnonymizedBundleManifest {
  schemaVersion: SchemaVersion;
  exportedAtIso: string;
  studyIds: string[];
  sessionCount: number;
  eventCount: number;
  armCounts: Record<string, number>;
  fidelitySummary: FidelitySummary;
  piiRedactionCount: number;
  piiRedactionsByRule: Record<string, number>;
  rawResponsesStripped: number;
  reproducibilityHashes: {
    sessionsHash: string;
    spssCsvHash: string;
    lsaCsvHash: string;
    enaCsvHash: string;
    openGameDataHash: string;
    xapiHash: string;
  };
}

export interface AnonymizedBundle {
  manifest: AnonymizedBundleManifest;
  sessions: SessionRecord[];
  exports: {
    spssWideCsv: string;
    lsa: LSAExportResult;
    enaStanzaCsv: string;
    openGameDataJsonl: string;
    xapiSgStatements: XAPIStatement[];
  };
}

/**
 * Produces a publication-ready, PII-scrubbed research dataset bundle containing:
 * - Sanitized `SessionRecord[]` (pseudonymized subjects, stripped `rawResponse` by default, zero PII),
 * - A complete `manifest` with `fidelitySummary`, redaction counts, and reproducibility hashes,
 * - All five standardized research exports (SPSS/R, LSA+GSEQ+z-scores, ENA, OpenGameData JSONL, xAPI-SG).
 */
export function exportAnonymizedBundle(
  sessions: readonly SessionRecord[],
  options?: AnonymizedBundleOptions,
): AnonymizedBundle {
  const includeRawResponse = options?.includeRawResponse ?? false;
  const piiRules = options?.piiRules;
  const fallbackSalt = options?.fallbackSubjectSalt ?? 'opendgbl_bundle_salt';

  const sortedInput = [...sessions].sort((a, b) => {
    const subjCmp = a.session.subjectId.localeCompare(b.session.subjectId);
    return subjCmp !== 0 ? subjCmp : a.session.sessionId.localeCompare(b.session.sessionId);
  });

  let piiRedactionCount = 0;
  let rawResponsesStripped = 0;
  const redactionsByRule = new Map<string, number>();

  const recordHits = (hits: ReadonlyArray<{ ruleId: string; count: number }>): void => {
    for (const hit of hits) {
      piiRedactionCount += hit.count;
      redactionsByRule.set(hit.ruleId, (redactionsByRule.get(hit.ruleId) ?? 0) + hit.count);
    }
  };

  const sanitizedSessions: SessionRecord[] = [];
  const allSanitizedEvents: TimelineEvent[] = [];
  const studyIdSet = new Set<string>();
  const armCounts: Record<string, number> = {};

  for (const record of sortedInput) {
    const safeSubjectId = isPseudonymizedSubjectId(record.session.subjectId)
      ? record.session.subjectId
      : pseudonymizeSubject(record.session.subjectId, record.session.studyId || fallbackSalt);

    const scrubbedMeta = record.session.metadata
      ? scrubObjectPII(record.session.metadata, { customRules: piiRules })
      : null;
    if (scrubbedMeta) {
      recordHits(scrubbedMeta.report.hits);
    }

    const sanitizedSession = {
      ...record.session,
      subjectId: safeSubjectId,
      ...(scrubbedMeta ? { metadata: scrubbedMeta.value } : {}),
    };

    studyIdSet.add(sanitizedSession.studyId);
    const armKey = String(sanitizedSession.arm);
    armCounts[armKey] = (armCounts[armKey] ?? 0) + 1;

    const sortedEvents = [...record.events].sort((a, b) => a.seq - b.seq);
    const sanitizedEvents: TimelineEvent[] = [];

    for (const ev of sortedEvents) {
      const scrubbedPayload = scrubObjectPII(ev.payload, { customRules: piiRules });
      recordHits(scrubbedPayload.report.hits);

      let sanitizedAudit: ScaffoldAuditRecord | undefined;
      if (ev.scaffoldAudit) {
        let auditInput: ScaffoldAuditRecord;
        if (!includeRawResponse && ev.scaffoldAudit.rawResponse !== undefined) {
          rawResponsesStripped += 1;
          const { rawResponse: _stripped, ...withoutRaw } = ev.scaffoldAudit;
          auditInput = withoutRaw;
        } else {
          auditInput = { ...ev.scaffoldAudit };
        }
        const scrubbedAudit = scrubObjectPII(auditInput, { customRules: piiRules });
        recordHits(scrubbedAudit.report.hits);
        sanitizedAudit = scrubbedAudit.value;
      }

      const sanitizedEvent: TimelineEvent = {
        ...ev,
        subjectId: safeSubjectId,
        payload: scrubbedPayload.value,
        ...(sanitizedAudit !== undefined ? { scaffoldAudit: sanitizedAudit } : {}),
      };

      sanitizedEvents.push(sanitizedEvent);
      allSanitizedEvents.push(sanitizedEvent);
    }

    sanitizedSessions.push({
      session: sanitizedSession,
      events: sanitizedEvents,
    });
  }

  const fidelitySummary = computeFidelitySummary(allSanitizedEvents);
  const spssWideCsv = exportSPSSWideCSV(sanitizedSessions, options?.spssOptions);
  const lsa = exportLSASequence(sanitizedSessions, options?.lsaOptions);
  const enaStanzaCsv = exportENAStanzaCSV(sanitizedSessions, options?.enaOptions);
  const openGameDataJsonl = exportOpenGameDataJSONL(sanitizedSessions, {
    includeRawResponse,
  });
  const xapiSgStatements = exportXAPISGStatements(sanitizedSessions, {
    ...options?.xapiOptions,
    includeRawResponse,
  });

  const sortedArmCounts: Record<string, number> = {};
  for (const key of Object.keys(armCounts).sort()) {
    sortedArmCounts[key] = armCounts[key]!;
  }

  const sortedRuleCounts: Record<string, number> = {};
  for (const [ruleId, count] of Array.from(redactionsByRule.entries()).sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    sortedRuleCounts[ruleId] = count;
  }

  const manifest: AnonymizedBundleManifest = {
    schemaVersion: SCHEMA_VERSION,
    exportedAtIso: options?.exportedAtIso ?? new Date().toISOString(),
    studyIds: Array.from(studyIdSet).sort(),
    sessionCount: sanitizedSessions.length,
    eventCount: allSanitizedEvents.length,
    armCounts: sortedArmCounts,
    fidelitySummary,
    piiRedactionCount,
    piiRedactionsByRule: sortedRuleCounts,
    rawResponsesStripped,
    reproducibilityHashes: {
      sessionsHash: fnv1aHex(JSON.stringify(sanitizedSessions)),
      spssCsvHash: fnv1aHex(spssWideCsv),
      lsaCsvHash: fnv1aHex(lsa.csv),
      enaCsvHash: fnv1aHex(enaStanzaCsv),
      openGameDataHash: fnv1aHex(openGameDataJsonl),
      xapiHash: fnv1aHex(JSON.stringify(xapiSgStatements)),
    },
  };

  return {
    manifest,
    sessions: sanitizedSessions,
    exports: {
      spssWideCsv,
      lsa,
      enaStanzaCsv,
      openGameDataJsonl,
      xapiSgStatements,
    },
  };
}
