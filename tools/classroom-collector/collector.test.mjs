import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  createHttpSyncTransport,
  MemoryStorageAdapter,
  OfflineSyncQueue,
  OpenDGBLClient,
  SCHEMA_VERSION,
} from '../../packages/core/dist/index.js';
import { createCollectorServer } from './server.mjs';

test('LAN Classroom Collector ingests OpenDGBL batches idempotently and enforces X-OpenDGBL-Token', async () => {
  const outDir = mkdtempSync(join(tmpdir(), 'opendgbl-collector-test-'));
  const token = 'lab-room-305-secret';
  const collector = createCollectorServer({
    host: '127.0.0.1',
    port: 0,
    outDir,
    token,
  });

  try {
    const info = await collector.start();
    const baseUrl = `http://127.0.0.1:${info.port}`;

    // 1. Health endpoint works without auth token
    const healthRes = await fetch(`${baseUrl}/api/v1/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.deepEqual(healthJson, { ok: true, sessions: 0, events: 0 });

    // 2. Missing / wrong token rejected with 401 on ingest & export
    const unauthExport = await fetch(`${baseUrl}/api/v1/export`);
    assert.equal(unauthExport.status, 401);

    const badIngest = await fetch(`${baseUrl}/api/v1/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-OpenDGBL-Token': 'wrong-token' },
      body: JSON.stringify({ session: { sessionId: 's1' }, events: [] }),
    });
    assert.equal(badIngest.status, 401);

    // 3. End-to-end OpenDGBLClient + createHttpSyncTransport + OfflineSyncQueue
    const transport = createHttpSyncTransport({
      endpoint: `${baseUrl}/api/v1/ingest`,
      classroomToken: token,
      keepalive: true,
    });

    const storage = new MemoryStorageAdapter();
    const client = OpenDGBLClient.init({
      studyId: 'lan-classroom-pilot',
      subjectSalt: 'lan-private-salt',
      pseudonymization: 'sha256',
      gameId: 'photon-lab',
      gameVersion: '0.5.0',
      schemaVersion: SCHEMA_VERSION,
      arms: ['control', 'static_hint', 'llm_adaptive'],
      storage,
      syncTransport: transport,
      syncBatchSize: 10,
    });

    const session = await client.startSession({
      subjectSeed: 'seat-07',
      forcedArm: 'llm_adaptive',
    });
    await client.logGameplay('level_start', {}, { levelId: 'L1' });
    await client.logGameplay('parameter_adjust', { angle: 45 }, { levelId: 'L1' });
    await client.endSession({ completedLevels: 1 });

    // Verify health count reflects all 4 events across 1 session
    const healthAfter = await (await fetch(`${baseUrl}/api/v1/health`)).json();
    assert.deepEqual(healthAfter, { ok: true, sessions: 1, events: 4 });

    // 4. Duplicate retry idempotency via OfflineSyncQueue
    const localRecord = await client.getSessionRecord(session.sessionId);
    assert.ok(localRecord);
    const dupQueue = new OfflineSyncQueue({
      transport,
      studyId: 'lan-classroom-pilot',
      batchSize: 10,
    });
    for (const ev of localRecord.events) {
      dupQueue.enqueue(localRecord.session, ev);
    }
    const dupFlush = await dupQueue.flush();
    assert.equal(dupFlush.flushedCount, 4);
    assert.equal(dupFlush.remainingCount, 0);

    // 5. GET /api/v1/export returns deduplicated Inspector-ready SessionRecord[]
    const exportRes = await fetch(`${baseUrl}/api/v1/export`, {
      headers: { 'X-OpenDGBL-Token': token },
    });
    assert.equal(exportRes.status, 200);
    const exported = await exportRes.json();
    assert.equal(exported.length, 1);
    assert.equal(exported[0].session.sessionId, session.sessionId);
    assert.equal(exported[0].events.length, 4);
    assert.deepEqual(
      exported[0].events.map((e) => e.seq),
      [1, 2, 3, 4],
    );

    // Verify disk persistence (per-session file + merged sessions_export.json)
    assert.equal(existsSync(info.mergedExportPath), true);
    const diskMerged = JSON.parse(readFileSync(info.mergedExportPath, 'utf8'));
    assert.equal(diskMerged.length, 1);
    assert.equal(diskMerged[0].events.length, 4);
  } finally {
    await collector.close();
    rmSync(outDir, { recursive: true, force: true });
  }
});
