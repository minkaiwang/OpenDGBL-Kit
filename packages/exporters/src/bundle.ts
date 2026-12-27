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
import { auditDatasetIntegrity, type IntegrityStatus } from './integrity.js';
import { exportLSASequence, type LSAExportOptions, type LSAExportResult } from './lsa.js';
import { exportOpenGameDataJSONL, exportOpenGameDataTSV } from './opengamedata.js';
import { exportSPSSWideCSV, type SPSSExportOptions } from './spss.js';
import { exportXAPISGStatements, type XAPISGOptions, type XAPIStatement } from './xapi.js';

export type RePseudonymizationMode = 'none' | 'sequential' | 'ephemeral_hash';

export interface AnonymizedBundleOptions {
  /** Custom PII rules merged with OpenDGBL-Kit built-in scrubbers. */
  piiRules?: readonly PIIRule[];
  /** Opt-in to preserve `scaffoldAudit.rawResponse` (stripped by default for safety). */
  includeRawResponse?: boolean;
  /** Salt used if any non-pseudonymized `subjectId` is encountered. */
  fallbackSubjectSalt?: string;
  /**
   * Release-time unlinkable re-pseudonymization mode (defaults to `'none'` for backward compatibility):
   * - `'sequential'`: remaps unique subjects into shuffled unlinkable `P001..P00N` IDs
   * - `'ephemeral_hash'`: remaps unique subjects via a one-time in-memory random salt (never persisted)
   */
  rePseudonymizeOnExport?: RePseudonymizationMode;
  /** Prefix used when `rePseudonymizeOnExport === 'sequential'` (defaults to `'P'`). */
  rePseudonymizePrefix?: string;
  /** Optional deterministic seed for shuffling `'sequential'` IDs (defaults to Web Crypto RNG). */
  rePseudonymizeShuffleSeed?: number;
  /** Explicit ISO timestamp for deterministic bundle exports. */
  exportedAtIso?: string;
  spssOptions?: SPSSExportOptions;
  lsaOptions?: LSAExportOptions;
  enaOptions?: ENAExportOptions;
  xapiOptions?: XAPISGOptions;
}

export interface AnonymizedBundleIntegritySummary {
  overallStatus: IntegrityStatus;
  maxDifferentialAttrition: number;
  armBalanceChiSquare: number;
  armBalancePValue: number;
  uncodedEventRate: number;
  subjectArmConflictCount: number;
  issueCount: number;
}

export interface AnonymizedBundleManifest {
  schemaVersion: SchemaVersion;
  exportedAtIso: string;
  studyIds: string[];
  sessionCount: number;
  eventCount: number;
  armCounts: Record<string, number>;
  fidelitySummary: FidelitySummary;
  integritySummary: AnonymizedBundleIntegritySummary;
  piiRedactionCount: number;
  piiRedactionsByRule: Record<string, number>;
  rawResponsesStripped: number;
  rePseudonymizeMode: RePseudonymizationMode;
  reproducibilityHashes: {
    sessionsHash: string;
    spssCsvHash: string;
    lsaCsvHash: string;
    enaCsvHash: string;
    openGameDataHash: string;
    openGameDataTsvHash: string;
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
    openGameDataTsv: string;
    xapiSgStatements: XAPIStatement[];
  };
}

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function createCryptoRng(): () => number {
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    return () => {
      const buf = new Uint32Array(1);
      globalThis.crypto.getRandomValues(buf);
      return (buf[0] ?? 0) / 0x100000000;
    };
  }
  return Math.random;
}

function generateEphemeralSalt(): string {
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    let hex = '';
    for (let i = 0; i < bytes.length; i += 1) {
      hex += (bytes[i] ?? 0).toString(16).padStart(2, '0');
    }
    return hex;
  }
  return `${Date.now().toString(16)}_${Math.random().toString(16).slice(2)}_${Math.random().toString(16).slice(2)}`;
}

function buildSubjectRemap(
  baseSubjectIds: readonly string[],
  mode: RePseudonymizationMode,
  prefix: string,
  shuffleSeed?: number,
): Map<string, string> {
  const unique = Array.from(new Set(baseSubjectIds)).sort();
  const map = new Map<string, string>();

  if (mode === 'none') {
    for (const id of unique) {
      map.set(id, id);
    }
    return map;
  }

  if (mode === 'sequential') {
    const ordered = [...unique];
    const rng = shuffleSeed !== undefined ? createSeededRng(shuffleSeed) : createCryptoRng();
    // Fisher-Yates shuffle to break lexicographical hash linkage
    for (let i = ordered.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = ordered[i]!;
      ordered[i] = ordered[j]!;
      ordered[j] = tmp;
    }
    const width = Math.max(3, String(ordered.length).length);
    for (let i = 0; i < ordered.length; i += 1) {
      map.set(ordered[i]!, `${prefix}${String(i + 1).padStart(width, '0')}`);
    }
    return map;
  }

  // 'ephemeral_hash': one-time random salt generated in memory and never stored in manifest
  const ephemeralSalt = generateEphemeralSalt();
  for (const id of unique) {
    const digest = fnv1aHex(`opendgbl:ephemeral:v1:${ephemeralSalt}:${id}`);
    map.set(id, `subj_${digest.slice(0, 16)}`);
  }
  return map;
}

/**
 * Produces a publication-ready, PII-scrubbed research dataset bundle containing:
 * - Sanitized `SessionRecord[]` (pseudonymized or unlinkably re-pseudonymized subjects,
 *   stripped `rawResponse` by default, zero PII),
 * - A complete `manifest` with `fidelitySummary`, redaction counts, and reproducibility hashes,
 * - All six standardized research exports (SPSS/R, LSA+GSEQ+z-scores, ENA, OpenGameData JSONL,
 *   OpenGameData canonical `.tsv`, and xAPI-SG).
 */
export function exportAnonymizedBundle(
  sessions: readonly SessionRecord[],
  options?: AnonymizedBundleOptions,
): AnonymizedBundle {
  const includeRawResponse = options?.includeRawResponse ?? false;
  const piiRules = options?.piiRules;
  const fallbackSalt = options?.fallbackSubjectSalt ?? 'opendgbl_bundle_salt';
  const rePseudonymizeMode = options?.rePseudonymizeOnExport ?? 'none';
  const rePseudonymizePrefix = options?.rePseudonymizePrefix ?? 'P';

  const sortedInput = [...sessions].sort((a, b) => {
    const subjCmp = a.session.subjectId.localeCompare(b.session.subjectId);
    return subjCmp !== 0 ? subjCmp : a.session.sessionId.localeCompare(b.session.sessionId);
  });

  // Pass 1: ensure every input subjectId is pseudonymized, then compute optional release-time remap
  const normalizedBaseIds = sortedInput.map((record) =>
    isPseudonymizedSubjectId(record.session.subjectId)
      ? record.session.subjectId
      : pseudonymizeSubject(record.session.subjectId, record.session.studyId || fallbackSalt),
  );
  const subjectRemap = buildSubjectRemap(
    normalizedBaseIds,
    rePseudonymizeMode,
    rePseudonymizePrefix,
    options?.rePseudonymizeShuffleSeed,
  );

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
  const studyIdSet = new Set<string>();
  const armCounts: Record<string, number> = {};

  for (let idx = 0; idx < sortedInput.length; idx += 1) {
    const record = sortedInput[idx]!;
    const baseSubjectId = normalizedBaseIds[idx]!;
    const finalSubjectId = subjectRemap.get(baseSubjectId) ?? baseSubjectId;

    const scrubbedMeta = record.session.metadata
      ? scrubObjectPII(record.session.metadata, { customRules: piiRules })
      : null;
    if (scrubbedMeta) {
      recordHits(scrubbedMeta.report.hits);
    }

    const sanitizedSession = {
      ...record.session,
      subjectId: finalSubjectId,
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
        subjectId: finalSubjectId,
        payload: scrubbedPayload.value,
        ...(sanitizedAudit !== undefined ? { scaffoldAudit: sanitizedAudit } : {}),
      };

      sanitizedEvents.push(sanitizedEvent);
    }

    sanitizedSessions.push({
      session: sanitizedSession,
      events: sanitizedEvents,
    });
  }

  // Re-sort sessions by final subjectId so sequential/ephemeral order does not leak original order
  sanitizedSessions.sort((a, b) => {
    const subjCmp = a.session.subjectId.localeCompare(b.session.subjectId);
    return subjCmp !== 0 ? subjCmp : a.session.sessionId.localeCompare(b.session.sessionId);
  });

  const allSanitizedEvents = sanitizedSessions.flatMap((rec) => rec.events);

  const fidelitySummary = computeFidelitySummary(allSanitizedEvents);
  const integrityCodingMap = options?.lsaOptions?.codingMap ?? options?.enaOptions?.codingMap;
  const integrityReport = auditDatasetIntegrity(sanitizedSessions, {
    piiRules,
    ...(integrityCodingMap ? { codingMap: integrityCodingMap } : {}),
  });
  const integritySummary: AnonymizedBundleIntegritySummary = {
    overallStatus: integrityReport.overallStatus,
    maxDifferentialAttrition: integrityReport.maxDifferentialAttrition,
    armBalanceChiSquare: integrityReport.armBalance.chiSquare,
    armBalancePValue: integrityReport.armBalance.pValue,
    uncodedEventRate: integrityReport.codingCoverage.uncodedEventRate,
    subjectArmConflictCount: integrityReport.fidelityAndPrivacy.subjectArmConflictCount,
    issueCount: integrityReport.issues.length,
  };
  const spssWideCsv = exportSPSSWideCSV(sanitizedSessions, options?.spssOptions);
  const lsa = exportLSASequence(sanitizedSessions, options?.lsaOptions);
  const enaStanzaCsv = exportENAStanzaCSV(sanitizedSessions, options?.enaOptions);
  const openGameDataJsonl = exportOpenGameDataJSONL(sanitizedSessions, {
    includeRawResponse,
  });
  const openGameDataTsv = exportOpenGameDataTSV(sanitizedSessions, {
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
    integritySummary,
    piiRedactionCount,
    piiRedactionsByRule: sortedRuleCounts,
    rawResponsesStripped,
    rePseudonymizeMode,
    reproducibilityHashes: {
      sessionsHash: fnv1aHex(JSON.stringify(sanitizedSessions)),
      spssCsvHash: fnv1aHex(spssWideCsv),
      lsaCsvHash: fnv1aHex(lsa.csv),
      enaCsvHash: fnv1aHex(enaStanzaCsv),
      openGameDataHash: fnv1aHex(openGameDataJsonl),
      openGameDataTsvHash: fnv1aHex(openGameDataTsv),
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
      openGameDataTsv,
      xapiSgStatements,
    },
  };
}
