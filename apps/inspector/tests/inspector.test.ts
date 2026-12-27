import { describe, expect, it } from 'vitest';
import { detectPII, MemoryStorageAdapter } from '@opendgbl/core';
import { exportAnonymizedBundle } from '@opendgbl/exporters';
import {
  generateClassroomDemoSessions,
  parseImportedSessionsJson,
} from '../src/demo-data.js';

describe('@opendgbl/inspector demo generator & importer', () => {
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
});
