import { describe, expect, it } from 'vitest';
import { detectPII, MemoryStorageAdapter, parseRosterCSV } from '@opendgbl/core';
import { exportAnonymizedBundle, parseCSV } from '@opendgbl/exporters';
import {
  buildClassroomRoster,
  generateClassroomDemoSessions,
  mergeSessionRecords,
  parseImportedSessionsJson,
} from '../src/demo-data.js';

describe('@opendgbl/inspector demo generator, classroom batch merge, roster & re-pseudonymization', () => {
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

    // Existing DB has s1 (complete) and an incomplete/truncated version of s2
    const truncatedS2 = {
      session: { ...s2.session, endedAtIso: undefined },
      events: s2.events.slice(0, 3),
    };
    const existing = [s1, truncatedS2];

    // Incoming batch from multiple classroom devices has duplicate s1, complete s2, and new s3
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
});
