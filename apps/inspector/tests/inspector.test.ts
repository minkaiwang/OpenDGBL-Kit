import { describe, expect, it } from 'vitest';
import { detectPII, MemoryStorageAdapter, parseRosterCSV } from '@opendgbl/core';
import {
  auditDatasetIntegrity,
  computeENAAdjacencyMatrix,
  exportAnonymizedBundle,
  exportCodingWorksheetCSV,
  exportLSASequence,
  mergeAdjudicatedCodes,
  parseCSV,
} from '@opendgbl/exporters';
import {
  buildClassroomRoster,
  generateClassroomDemoSessions,
  mergeSessionRecords,
  parseImportedSessionsJson,
} from '../src/demo-data.js';
import {
  normalizeLSALag,
  renderENAContrastSvg,
  renderENANetworkSvg,
  renderIntegrityAuditMarkdown,
  renderIntegrityAuditView,
  resolveENAArmContrast,
} from '../src/views.js';

describe('@opendgbl/inspector demo generator, classroom batch merge, roster, ENA SVG, RCT audit & LSA', () => {
  it('generates 15 balanced 3-arm classroom sessions with spoiler blocks and scrubbable PII', async () => {
    const storage = new MemoryStorageAdapter();
    const sessions = await generateClassroomDemoSessions(storage, 15);
    expect(sessions).toHaveLength(15);

    const bundle = exportAnonymizedBundle(sessions);
    expect(bundle.manifest.armCounts).toEqual({
      control: 5,
      llm_adaptive: 5,
      static_hint: 5,
    });
    expect(bundle.manifest.fidelitySummary.spoilerBlockCount).toBeGreaterThanOrEqual(2);
    expect(bundle.manifest.fidelitySummary.fallbackCount).toBeGreaterThanOrEqual(3);
    expect(bundle.manifest.piiRedactionCount).toBeGreaterThan(0);
    expect(detectPII(bundle.sessions).totalRedactions).toBe(0);
  });

  it('parses single SessionRecord, SessionRecord[], and AnonymizedBundle JSON formats', async () => {
    const storage = new MemoryStorageAdapter();
    const sessions = await generateClassroomDemoSessions(storage, 3);
    const bundle = exportAnonymizedBundle(sessions);

    expect(parseImportedSessionsJson(JSON.stringify(bundle))).toHaveLength(3);
    expect(parseImportedSessionsJson(JSON.stringify(sessions))).toHaveLength(3);
    expect(parseImportedSessionsJson(JSON.stringify(sessions[0]))).toHaveLength(1);
    expect(() => parseImportedSessionsJson(JSON.stringify({ invalid: true }))).toThrow();
  });

  it('deduplicates and merges multi-file classroom imports by sessionId (added/updated/skipped)', async () => {
    const storage = new MemoryStorageAdapter();
    const sessions = await generateClassroomDemoSessions(storage, 3);
    const [s1, s2, s3] = [sessions[0]!, sessions[1]!, sessions[2]!];

    const truncatedS2 = {
      session: { ...s2.session, endedAtIso: undefined },
      events: s2.events.slice(0, 3),
    };
    const existing = [s1, truncatedS2];

    const incoming = [s1, s2, s3];
    const res = mergeSessionRecords(existing, incoming);

    expect(res.added).toBe(1);
    expect(res.updated).toBe(1);
    expect(res.skipped).toBe(1);
    expect(res.merged).toHaveLength(3);
    expect(res.toPersist).toHaveLength(2);
    const mergedS2 = res.merged.find((r) => r.session.sessionId === s2.session.sessionId)!;
    expect(mergedS2.events.length).toBe(s2.events.length);
    expect(mergedS2.session.endedAtIso).toBeDefined();
  });

  it('generates balanced offline classroom roster CSV and supports unlinkable sequential export with OGD TSV', async () => {
    const roster = buildClassroomRoster({
      studyId: 'classroom-40',
      count: 39,
      codePrefix: 'C',
    });
    expect(roster.entries).toHaveLength(39);
    const parsed = parseRosterCSV(roster.toCSV());
    const armCounts: Record<string, number> = {};
    for (const arm of Object.values(parsed)) {
      armCounts[arm] = (armCounts[arm] ?? 0) + 1;
    }
    expect(armCounts).toEqual({ control: 13, static_hint: 13, llm_adaptive: 13 });

    const storage = new MemoryStorageAdapter();
    const sessions = await generateClassroomDemoSessions(storage, 6);
    const seqBundle = exportAnonymizedBundle(sessions, {
      rePseudonymizeOnExport: 'sequential',
      rePseudonymizeShuffleSeed: 7,
    });
    const spssIds = new Set(parseCSV(seqBundle.exports.spssWideCsv).slice(1).map((r) => r[0]!));
    expect(spssIds).toEqual(new Set(['P001', 'P002', 'P003', 'P004', 'P005', 'P006']));
    expect(seqBundle.exports.openGameDataTsv.split('\n')[0]).toContain('log_version\tuser_id');
    expect(seqBundle.exports.openGameDataTsv).toContain('\tP001\t');
  });

  it('renders pure native SVG single-arm and pairwise contrast ENA networks with directional polarity', async () => {
    const storage = new MemoryStorageAdapter();
    const sessions = await generateClassroomDemoSessions(storage, 15);
    const ena = computeENAAdjacencyMatrix(sessions, {
      includeCategories: ['gameplay', 'scaffold'],
      windowSize: 4,
    });

    const singleSvg = renderENANetworkSvg(ena.byArm['llm_adaptive']!, ena.codes);
    expect(singleSvg).toContain('data-testid="ena-single-svg"');
    expect(singleSvg).toContain('<circle');
    expect(singleSvg).toContain('<line');
    expect(singleSvg).toContain('SCAFFOLD_USE');

    const contrastForward = resolveENAArmContrast(ena, 'llm_adaptive', 'control');
    const contrastReverse = resolveENAArmContrast(ena, 'control', 'llm_adaptive');
    expect(contrastForward).not.toBeNull();
    expect(contrastReverse).not.toBeNull();
    // Flipping arm order strictly negates edge diffs
    expect(contrastForward!.topDifferences[0]!.diff).toBeCloseTo(
      -contrastReverse!.topDifferences[0]!.diff,
      4,
    );

    const contrastSvg = renderENAContrastSvg(contrastForward!, ena.codes, ena.byArm);
    expect(contrastSvg).toContain('data-testid="ena-contrast-svg"');
    expect(contrastSvg).toContain('<circle');
    expect(contrastSvg).toContain('<line');
    expect(contrastSvg).toContain('#0f766e');
  });

  it('renders RCT integrity audit HTML with status badge, chi-square balance, attrition table, and issues', async () => {
    const storage = new MemoryStorageAdapter();
    const sessions = await generateClassroomDemoSessions(storage, 15);

    // Raw local demo sessions intentionally contain synthetic PII -> status should be FAIL with pii_remaining
    const rawReport = auditDatasetIntegrity(sessions);
    const rawHtml = renderIntegrityAuditView(rawReport);
    expect(rawReport.overallStatus).toBe('fail');
    expect(rawHtml).toContain('RCT INTEGRITY: FAIL');
    expect(rawHtml).toContain('pii_remaining');
    expect(rawHtml).toContain('χ²(2) = 0.00');

    // Scrubbed bundle sessions should pass cleanly
    const cleanBundle = exportAnonymizedBundle(sessions);
    const cleanReport = auditDatasetIntegrity(cleanBundle.sessions);
    const cleanHtml = renderIntegrityAuditView(cleanReport);
    expect(cleanReport.overallStatus).toBe('pass');
    expect(cleanHtml).toContain('RCT INTEGRITY: PASS');
    expect(cleanHtml).toContain('Zero timeline, attrition');
  });

  it('supports interactive LSA lag (1|2|3) and consecutive duplicate collapse helpers', async () => {
    expect(normalizeLSALag(1)).toBe(1);
    expect(normalizeLSALag(2)).toBe(2);
    expect(normalizeLSALag(3)).toBe(3);
    expect(normalizeLSALag(99)).toBe(1);

    const storage = new MemoryStorageAdapter();
    const sessions = await generateClassroomDemoSessions(storage, 6);

    const lag1 = exportLSASequence(sessions, {
      includeCategories: ['gameplay', 'scaffold'],
      lag: 1,
      collapseConsecutiveDuplicates: false,
    });
    const lag2Collapsed = exportLSASequence(sessions, {
      includeCategories: ['gameplay', 'scaffold'],
      lag: 2,
      collapseConsecutiveDuplicates: true,
    });

    expect(lag1.transitionMatrix.lag).toBe(1);
    expect(lag2Collapsed.transitionMatrix.lag).toBe(2);
    expect(lag2Collapsed.transitionMatrix.totalTransitions).toBeLessThan(
      lag1.transitionMatrix.totalTransitions,
    );
    expect(lag2Collapsed.gseqSds).toContain('Event');
  });

  it('supports Day-14 longitudinal demo generation, Subject-Level SPSS retention export, and Integrity Markdown/JSON reports', async () => {
    const storage = new MemoryStorageAdapter();
    const sessions = await generateClassroomDemoSessions(storage, 6, {
      includeDelayedFollowUp: true,
    });
    expect(sessions).toHaveLength(12);

    const bundle = exportAnonymizedBundle(sessions, {
      spssOptions: { granularity: 'subject' },
    });
    const table = parseCSV(bundle.exports.spssWideCsv);
    const headers = table[0]!;
    const rows = table.slice(1);
    expect(rows).toHaveLength(6);
    expect(headers).toContain('session_count');
    expect(headers).toContain('delayed_optics_knowledge');
    expect(headers).toContain('retention_gain_optics_knowledge');
    expect(headers).toContain('retention_change_optics_knowledge');

    const countCol = headers.indexOf('session_count');
    for (const row of rows) {
      expect(row[countCol]).toBe('2');
    }

    const cleanAudit = auditDatasetIntegrity(bundle.sessions);
    expect(cleanAudit.overallStatus).toBe('pass');
    expect(cleanAudit.attritionByArm['llm_adaptive']!.hasDelayedSurvey).toBe(2);
    expect(cleanAudit.fidelityAndPrivacy.subjectArmConflictCount).toBe(0);

    const auditHtml = renderIntegrityAuditView(cleanAudit);
    expect(auditHtml).toContain('<th>Delayed</th>');
    expect(auditHtml).toContain('armConflicts=0');
    expect(auditHtml).toContain('btn-dl-integrity-md');
    expect(auditHtml).toContain('btn-dl-integrity-json');

    const auditMd = renderIntegrityAuditMarkdown(cleanAudit);
    expect(auditMd).toContain('# OpenDGBL-Kit RCT Data Quality & Internal Validity Audit Report');
    expect(auditMd).toContain('**PASS**');
    expect(auditMd).toContain('subjectArmConflicts=0');
    expect(auditMd).toContain('| Arm | Started | Completed | Pre | Post | Delayed |');
  });

  it('supports ICR qualitative coding worksheet round-trip and LSA BH-FDR metrics', async () => {
    const storage = new MemoryStorageAdapter();
    const sessions = await generateClassroomDemoSessions(storage, 6);

    const worksheet = exportCodingWorksheetCSV(sessions);
    const parsed = parseCSV(worksheet);
    const headers = parsed[0]!;
    const adjudIdx = headers.indexOf('adjudicated_codes');
    expect(adjudIdx).toBeGreaterThan(-1);
    expect(worksheet).not.toContain('lab.ta@zju.edu.cn');

    // Adjudicate first two rows with a new qualitative inquiry code
    const modifiedRows = parsed.map((row, idx) => {
      if (idx === 1 || idx === 2) {
        const next = [...row];
        next[adjudIdx] = 'QUAL_METACOG_PLAN';
        return next;
      }
      return row;
    });
    const codedCsv = modifiedRows
      .map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(','))
      .join('\n');

    const merged = mergeAdjudicatedCodes(sessions, codedCsv, { mode: 'merge' });
    expect(merged.updatedEvents).toBe(2);
    expect(merged.addedCodes).toEqual(['QUAL_METACOG_PLAN']);

    const lsa = exportLSASequence(merged.sessions, { includeCategories: ['gameplay', 'scaffold'] });
    expect(lsa.transitionMatrix.codes).toContain('QUAL_METACOG_PLAN');
    expect(lsa.transitionMatrix.fdrAlpha).toBe(0.05);
    expect(lsa.transitionMatrix.fdrSignificantTransitions.length).toBeGreaterThan(0);
    for (const cell of lsa.transitionMatrix.significantTransitions) {
      expect(cell.qValueFdr).toBeGreaterThanOrEqual(cell.pValue);
      expect(cell.significantFdr).toBe(cell.qValueFdr <= 0.05);
    }
  });
});
