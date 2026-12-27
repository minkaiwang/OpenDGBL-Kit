import { describe, expect, it } from 'vitest';
import {
  createLocalStorageSyncStateStore,
  createMemorySyncStateStore,
  MemoryStorageAdapter,
  OpenDGBLClient,
  pseudonymizeSubjectSha256,
  SCHEMA_VERSION,
  type BrowserLifecycleTarget,
  type SyncBatchPayload,
  type SyncTransport,
} from '../src/index.js';

describe('M9 durable offline sync, browser lifecycle handlers & Web Crypto SHA-256 client', () => {
  it('persists acked sync watermarks and rehydrates only unsynced events after reload without duplicates', async () => {
    const storage = new MemoryStorageAdapter();
    const syncStateStore = createMemorySyncStateStore();
    const sentEventIds: string[] = [];
    let online = true;

    const transport: SyncTransport = {
      async sendBatch(batch: SyncBatchPayload) {
        if (!online) {
          return { ok: false, error: 'Offline classroom Wi-Fi' };
        }
        for (const ev of batch.events) {
          sentEventIds.push(ev.eventId);
        }
        return { ok: true };
      },
    };

    const client1 = OpenDGBLClient.init({
      studyId: 'm9-sync-study',
      subjectSalt: 'm9-private-salt',
      gameId: 'optics-lab',
      gameVersion: '0.4.0',
      schemaVersion: SCHEMA_VERSION,
      arms: ['llm_adaptive'],
      storage,
      syncTransport: transport,
      syncStateStore,
      syncBatchSize: 10,
    });

    const session = await client1.startSession({ subjectSeed: 'student-01', forcedArm: 'llm_adaptive' });
    await client1.logGameplay('level_start', {}, { levelId: 'level_1' });

    // First flush succeeds -> session_start + level_start are acked & persisted
    const firstFlush = await client1.flushSync();
    expect(firstFlush).toEqual({ flushedCount: 2, remainingCount: 0 });
    expect(sentEventIds).toHaveLength(2);

    // Wi-Fi drops mid-session; learner logs 2 more events offline
    online = false;
    const offlineEv1 = await client1.logGameplay('parameter_adjust', { angle: 40 }, { levelId: 'level_1' });
    const offlineEv2 = await client1.logGameplay('puzzle_solved', { angle: 45 }, { levelId: 'level_1' });
    const failedFlush = await client1.flushSync();
    expect(failedFlush.flushedCount).toBe(0);
    expect(failedFlush.remainingCount).toBe(2);

    // Simulate full browser reload: fresh OpenDGBLClient reading the same storage & syncStateStore
    online = true;
    const client2 = OpenDGBLClient.init({
      studyId: 'm9-sync-study',
      subjectSalt: 'm9-private-salt',
      gameId: 'optics-lab',
      gameVersion: '0.4.0',
      schemaVersion: SCHEMA_VERSION,
      arms: ['llm_adaptive'],
      storage,
      syncTransport: transport,
      syncStateStore,
      syncBatchSize: 10,
    });

    const rehydrated = await client2.rehydrateSyncQueue();
    // Should rehydrate the 2 unsynced gameplay events (+1 offline_buffered fidelity event logged on failed flush)
    expect(rehydrated).toBeGreaterThanOrEqual(2);
    // Calling rehydrateSyncQueue again must be idempotent (0 newly queued)
    expect(await client2.rehydrateSyncQueue()).toBe(0);

    const resumed = await client2.resumeSession(session.sessionId);
    expect(resumed?.sessionId).toBe(session.sessionId);

    const secondFlush = await client2.flushSync();
    expect(secondFlush.remainingCount).toBe(0);
    expect(secondFlush.flushedCount).toBe(rehydrated);

    // Verify zero duplicate eventIds ever sent across reloads, and both offline events delivered
    expect(new Set(sentEventIds).size).toBe(sentEventIds.length);
    expect(sentEventIds).toContain(offlineEv1.eventId);
    expect(sentEventIds).toContain(offlineEv2.eventId);

    // Verify localStorage helper degrades cleanly in Node without throwing
    const lsStore = createLocalStorageSyncStateStore('m9_test_ls');
    await lsStore.saveAckedIds('s1', ['e1', 'e2', 'e1']);
    expect(await lsStore.loadAckedIds('s1')).toEqual(['e1', 'e2']);
  });

  it('retries transient sync failures with capped exponential backoff using injectable sleep', async () => {
    const storage = new MemoryStorageAdapter();
    const sleeps: number[] = [];
    let attempts = 0;

    const flakyTransport: SyncTransport = {
      async sendBatch() {
        attempts += 1;
        if (attempts < 3) {
          return { ok: false, error: `Transient 503 attempt ${attempts}` };
        }
        return { ok: true };
      },
    };

    const client = OpenDGBLClient.init({
      studyId: 'm9-retry-study',
      subjectSalt: 'm9-salt',
      gameId: 'optics-lab',
      gameVersion: '0.4.0',
      schemaVersion: SCHEMA_VERSION,
      arms: ['control'],
      storage,
      syncTransport: flakyTransport,
      syncBatchSize: 50,
      syncMaxRetries: 3,
      syncRetryBaseDelayMs: 100,
      syncSleepFn: async (ms) => {
        sleeps.push(ms);
      },
    });

    await client.startSession({ subjectSeed: 'retry-user', forcedArm: 'control' });
    const res = await client.flushSync();
    expect(res).toEqual({ flushedCount: 1, remainingCount: 0 });
    expect(attempts).toBe(3);
    expect(sleeps).toEqual([100, 200]);
  });

  it('triggers non-blocking flushSync on pagehide, hidden visibilitychange, and online events and detaches cleanly', async () => {
    const storage = new MemoryStorageAdapter();
    let batchCount = 0;

    const transport: SyncTransport = {
      async sendBatch() {
        batchCount += 1;
        return { ok: true };
      },
    };

    const client = OpenDGBLClient.init({
      studyId: 'm9-lifecycle-study',
      subjectSalt: 'm9-salt',
      gameId: 'optics-lab',
      gameVersion: '0.4.0',
      schemaVersion: SCHEMA_VERSION,
      arms: ['control'],
      storage,
      syncTransport: transport,
      syncBatchSize: 100,
    });

    const listeners = new Map<string, Set<() => void>>();
    const mockTarget: BrowserLifecycleTarget & { emit: (type: string) => void } = {
      visibilityState: 'visible',
      addEventListener(type, listener) {
        const set = listeners.get(type) ?? new Set();
        set.add(listener);
        listeners.set(type, set);
      },
      removeEventListener(type, listener) {
        listeners.get(type)?.delete(listener);
      },
      emit(type) {
        for (const fn of listeners.get(type) ?? []) {
          fn();
        }
      },
    };

    const detach = client.attachBrowserLifecycleHandlers(mockTarget);

    await client.startSession({ subjectSeed: 'lc-1', forcedArm: 'control' });
    // visibilitychange while 'visible' should NOT flush
    mockTarget.emit('visibilitychange');
    await new Promise((r) => setTimeout(r, 10));
    expect(batchCount).toBe(0);

    // visibilitychange when 'hidden' triggers flush
    mockTarget.visibilityState = 'hidden';
    mockTarget.emit('visibilitychange');
    await new Promise((r) => setTimeout(r, 10));
    expect(batchCount).toBe(1);

    // pagehide triggers flush for new event
    await client.logGameplay('level_start', {}, { levelId: 'level_1' });
    mockTarget.emit('pagehide');
    await new Promise((r) => setTimeout(r, 10));
    expect(batchCount).toBe(2);

    // online triggers flush for new event
    await client.logGameplay('puzzle_solved', {}, { levelId: 'level_1' });
    mockTarget.emit('online');
    await new Promise((r) => setTimeout(r, 10));
    expect(batchCount).toBe(3);

    // detach removes all handlers cleanly
    detach();
    await client.logGameplay('attempt_submit', { correct: true }, { levelId: 'level_1' });
    mockTarget.emit('pagehide');
    mockTarget.emit('online');
    mockTarget.emit('visibilitychange');
    await new Promise((r) => setTimeout(r, 10));
    expect(batchCount).toBe(3);

    // Calling without target in Node is a safe no-op
    const noopDetach = client.attachBrowserLifecycleHandlers();
    expect(() => noopDetach()).not.toThrow();
  });

  it('wires Web Crypto SHA-256 subject pseudonymization into startSession and assignArmAsync', async () => {
    const storage = new MemoryStorageAdapter();
    const client = OpenDGBLClient.init({
      studyId: 'm9-sha256-study',
      subjectSalt: 'private-classroom-salt-2026',
      pseudonymization: 'sha256',
      gameId: 'optics-lab',
      gameVersion: '0.4.0',
      schemaVersion: SCHEMA_VERSION,
      arms: ['control', 'static_hint', 'llm_adaptive'],
      assignmentStrategy: 'deterministic_hash',
      storage,
    });

    const expectedSubjId = await pseudonymizeSubjectSha256(
      '20260042',
      'private-classroom-salt-2026',
    );
    expect(expectedSubjId).toMatch(/^subj_[0-9a-f]{16}$/);

    const preAssignedArm = await client.assignArmAsync('20260042');
    const session = await client.startSession({ subjectSeed: '20260042' });

    expect(session.subjectId).toBe(expectedSubjId);
    expect(session.arm).toBe(preAssignedArm);

    const events = await client.getEvents(session.sessionId);
    expect(events[0]?.eventType).toBe('session_start');
    expect(events[0]?.payload['pseudonymizationAlgorithm']).toBe('sha256');
    expect(events[0]?.payload['usingDefaultStudySalt']).toBe(false);
  });
});
