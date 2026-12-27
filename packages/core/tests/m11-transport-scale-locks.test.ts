import { describe, expect, it } from 'vitest';
import {
  createHttpSyncTransport,
  createLocalStorageSyncStateStore,
  MemoryStorageAdapter,
  OfflineSyncQueue,
  OpenDGBLClient,
  SCHEMA_VERSION,
  type FetchLike,
  type SyncBatchPayload,
} from '../src/index.js';

function createMockWebStorage(maxChars?: number): Storage & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      if (maxChars !== undefined && value.length > maxChars) {
        const err = new Error('Simulated localStorage QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      store.set(key, value);
    },
  };
}

describe('M11 bounded sync watermarks, zero-dep HTTP sync transport & concurrent seq locks', () => {
  it('bounds createLocalStorageSyncStateStore via FIFO sliding window and trims gracefully on QuotaExceededError', () => {
    const mockStorage = createMockWebStorage();
    const boundedStore = createLocalStorageSyncStateStore('m11_ack_test', {
      maxTrackedIds: 5,
      storage: mockStorage,
    });

    // Save 8 IDs with duplicates -> retains only the 5 most-recent unique IDs in FIFO order
    boundedStore.saveAckedIds('study-a', [
      'evt_1',
      'evt_2',
      'evt_3',
      'evt_4',
      'evt_2',
      'evt_5',
      'evt_6',
      'evt_7',
    ]);
    expect(boundedStore.loadAckedIds('study-a')).toEqual([
      'evt_3',
      'evt_4',
      'evt_5',
      'evt_6',
      'evt_7',
    ]);

    // QuotaExceededError simulation: tight character cap forces progressive halving to keep newest IDs
    const tightStorage = createMockWebStorage(45);
    const quotaStore = createLocalStorageSyncStateStore('m11_quota_test', {
      maxTrackedIds: 20,
      storage: tightStorage,
    });
    const ids = Array.from({ length: 12 }, (_, i) => `evt_${String(i + 1).padStart(2, '0')}`);
    expect(() => quotaStore.saveAckedIds('study-q', ids)).not.toThrow();

    const persisted = quotaStore.loadAckedIds('study-q') as string[];
    expect(persisted.length).toBeGreaterThan(0);
    expect(persisted.length).toBeLessThan(ids.length);
    // Must retain the tail (newest event IDs)
    expect(persisted[persisted.length - 1]).toBe('evt_12');
  });

  it('delivers batches via createHttpSyncTransport with keepalive & token headers and handles failures safely', async () => {
    const captured: Array<{ url: string; init?: RequestInit; body?: SyncBatchPayload }> = [];

    const okFetch: FetchLike = async (url, init) => {
      captured.push({
        url,
        init,
        body: init?.body ? (JSON.parse(String(init.body)) as SyncBatchPayload) : undefined,
      });
      return new Response(JSON.stringify({ accepted: true }), { status: 202 });
    };

    const transport = createHttpSyncTransport({
      endpoint: 'http://192.168.1.20:8787/api/v1/ingest',
      classroomToken: 'room-402-secret',
      headers: { 'X-Custom-Lab': 'zju-pilot' },
      fetchFn: okFetch,
    });

    const storage = new MemoryStorageAdapter();
    const client = OpenDGBLClient.init({
      studyId: 'm11-http-study',
      subjectSalt: 'm11-private-salt',
      gameId: 'photon-lab',
      gameVersion: '0.5.0',
      schemaVersion: SCHEMA_VERSION,
      arms: ['control'],
      storage,
      syncTransport: transport,
      syncBatchSize: 10,
    });

    await client.startSession({ subjectSeed: 'learner-01', forcedArm: 'control' });
    await client.logGameplay('level_start', {}, { levelId: 'L1' });
    const flushRes = await client.flushSync();

    expect(flushRes).toEqual({ flushedCount: 2, remainingCount: 0 });
    expect(captured).toHaveLength(1);
    expect(captured[0]!.url).toBe('http://192.168.1.20:8787/api/v1/ingest');
    expect(captured[0]!.init?.method).toBe('POST');
    expect(captured[0]!.init?.keepalive).toBe(true);
    const headers = captured[0]!.init?.headers as Record<string, string>;
    expect(headers['Content-Type']).toBe('application/json');
    expect(headers['X-OpenDGBL-Token']).toBe('room-402-secret');
    expect(headers['X-Custom-Lab']).toBe('zju-pilot');
    expect(captured[0]!.body?.events).toHaveLength(2);

    // Non-2xx returns { ok: false, error: 'HTTP <status>: ...' } without throwing
    const errorTransport = createHttpSyncTransport({
      endpoint: 'http://192.168.1.20:8787/api/v1/ingest',
      fetchFn: async () => new Response('Invalid classroom token', { status: 401 }),
    });
    const sessionRecord = await client.getSessionRecord();
    const errRes = await errorTransport.sendBatch({
      session: sessionRecord!.session,
      events: sessionRecord!.events,
    });
    expect(errRes.ok).toBe(false);
    expect(errRes.error).toContain('HTTP 401: Invalid classroom token');

    // Network TypeError returns { ok: false } cleanly and integrates with OfflineSyncQueue retries
    let attempts = 0;
    const flakyHttp = createHttpSyncTransport({
      endpoint: 'http://192.168.1.20:8787/api/v1/ingest',
      fetchFn: async () => {
        attempts += 1;
        if (attempts === 1) {
          throw new TypeError('Failed to fetch');
        }
        return new Response('OK', { status: 200 });
      },
    });
    const queue = new OfflineSyncQueue({
      transport: flakyHttp,
      studyId: 'm11-http-study',
      maxRetries: 2,
      retryBaseDelayMs: 1,
      sleepFn: async () => undefined,
    });
    queue.enqueue(sessionRecord!.session, sessionRecord!.events[0]!);
    const retryFlush = await queue.flush();
    expect(retryFlush).toEqual({ flushedCount: 1, remainingCount: 0 });
    expect(attempts).toBe(2);

    // Timeout aborts cleanly and resolves to { ok: false, error: 'HTTP timeout...' }
    const slowTransport = createHttpSyncTransport({
      endpoint: 'http://192.168.1.20:8787/api/v1/ingest',
      timeoutMs: 15,
      fetchFn: (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const abortErr = new Error('The operation was aborted');
            abortErr.name = 'AbortError';
            reject(abortErr);
          });
        }),
    });
    const timeoutRes = await slowTransport.sendBatch({
      session: sessionRecord!.session,
      events: sessionRecord!.events,
    });
    expect(timeoutRes.ok).toBe(false);
    expect(timeoutRes.error).toContain('HTTP timeout after 15ms');
  });

  it('guarantees strictly monotonic zero-duplicate seq under concurrent Promise.all and shared multi-client writes', async () => {
    const sharedStorage = new MemoryStorageAdapter();

    // 1. Concurrent Promise.all on a single client
    const clientA = OpenDGBLClient.init({
      studyId: 'm11-concurrency',
      subjectSalt: 'm11-salt',
      gameId: 'photon-lab',
      gameVersion: '0.5.0',
      schemaVersion: SCHEMA_VERSION,
      arms: ['llm_adaptive'],
      storage: sharedStorage,
    });

    const session = await clientA.startSession({
      subjectSeed: 'multi-tab-learner',
      forcedArm: 'llm_adaptive',
    });

    const concurrentA = await Promise.all(
      Array.from({ length: 12 }, (_, idx) =>
        clientA.logGameplay('parameter_adjust', { step: idx }, { levelId: 'L1' }),
      ),
    );
    const seqsA = concurrentA.map((ev) => ev.seq);
    expect(new Set(seqsA).size).toBe(12);
    expect([...seqsA].sort((a, b) => a - b)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);

    // 2. Simulated second browser tab resuming the exact same sessionId over shared storage
    const clientB = OpenDGBLClient.init({
      studyId: 'm11-concurrency',
      subjectSalt: 'm11-salt',
      gameId: 'photon-lab',
      gameVersion: '0.5.0',
      schemaVersion: SCHEMA_VERSION,
      arms: ['llm_adaptive'],
      storage: sharedStorage,
    });
    await clientB.resumeSession(session.sessionId);

    // Interleaved concurrent writes from both simulated tabs
    const interleaved = await Promise.all([
      clientA.logGameplay('tab_a_evt', { n: 1 }, { levelId: 'L1' }),
      clientB.logGameplay('tab_b_evt', { n: 1 }, { levelId: 'L1' }),
      clientA.logGameplay('tab_a_evt', { n: 2 }, { levelId: 'L1' }),
      clientB.logGameplay('tab_b_evt', { n: 2 }, { levelId: 'L1' }),
      clientA.logGameplay('tab_a_evt', { n: 3 }, { levelId: 'L1' }),
      clientB.logGameplay('tab_b_evt', { n: 3 }, { levelId: 'L1' }),
    ]);

    const interleavedSeqs = interleaved.map((ev) => ev.seq).sort((a, b) => a - b);
    expect(interleavedSeqs).toEqual([14, 15, 16, 17, 18, 19]);

    const allEvents = await sharedStorage.getEvents(session.sessionId);
    expect(allEvents.map((ev) => ev.seq)).toEqual(
      Array.from({ length: 19 }, (_, idx) => idx + 1),
    );
  });

  it('uses navigator.locks when available and falls back safely if Web Locks rejects acquisition', async () => {
    const lockNames: string[] = [];
    let rejectLock = false;
    const origNavDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        locks: {
          async request<T>(name: string, cb: () => Promise<T> | T): Promise<T> {
            lockNames.push(name);
            if (rejectLock) {
              const secErr = new Error('SecurityError: opaque origin');
              secErr.name = 'SecurityError';
              throw secErr;
            }
            return await cb();
          },
        },
      },
    });

    try {
      const storage = new MemoryStorageAdapter();
      const client = OpenDGBLClient.init({
        studyId: 'm11-weblock-study',
        subjectSalt: 'm11-salt',
        gameId: 'photon-lab',
        gameVersion: '0.5.0',
        schemaVersion: SCHEMA_VERSION,
        arms: ['control'],
        storage,
      });

      const session = await client.startSession({ subjectSeed: 'wl-1', forcedArm: 'control' });
      const ev2 = await client.logGameplay('level_start', {}, { levelId: 'L1' });
      expect(ev2.seq).toBe(2);
      expect(lockNames).toContain(`opendgbl:session:${session.sessionId}`);

      // Simulate opaque-origin SecurityError from navigator.locks -> must fall back without failing
      rejectLock = true;
      const ev3 = await client.logGameplay('puzzle_solved', {}, { levelId: 'L1' });
      expect(ev3.seq).toBe(3);
    } finally {
      if (origNavDescriptor) {
        Object.defineProperty(globalThis, 'navigator', origNavDescriptor);
      } else {
        delete (globalThis as { navigator?: unknown }).navigator;
      }
    }
  });
});
