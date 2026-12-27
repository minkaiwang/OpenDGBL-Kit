import { describe, expect, it } from 'vitest';
import {
  ArmAssigner,
  IndexedDBStorageAdapter,
  isPseudonymizedSubjectId,
  MemoryStorageAdapter,
  OpenDGBLClient,
  pseudonymizeSubject,
  redactPII,
  SCHEMA_VERSION,
  scrubObjectPII,
  detectPII,
  type SessionContext,
  type StudyConfig,
  type SyncBatchPayload,
  type SyncTransport,
  type TimelineEvent,
} from '@opendgbl/core';

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function makeFakeIdbFactory(): IDBFactory {
  const stores = new Map<string, Map<string, Record<string, unknown>>>();

  function makeRequest<T>(executor: () => T): IDBRequest<T> {
    const req = {
      result: undefined as unknown as T,
      error: null as DOMException | null,
      onsuccess: null as ((ev: Event) => void) | null,
      onerror: null as ((ev: Event) => void) | null,
    } as unknown as IDBRequest<T>;
    queueMicrotask(() => {
      try {
        (req as unknown as { result: T }).result = executor();
        req.onsuccess?.({} as Event);
      } catch (err) {
        (req as unknown as { error: DOMException }).error = err as DOMException;
        req.onerror?.({} as Event);
      }
    });
    return req;
  }

  const fakeDb = {
    objectStoreNames: {
      contains: (name: string) => stores.has(name),
    },
    createObjectStore: (name: string) => {
      if (!stores.has(name)) {
        stores.set(name, new Map());
      }
      return {
        createIndex: () => ({}),
      };
    },
    transaction: (storeName: string) => {
      const tx = {
        error: null as DOMException | null,
        oncomplete: null as ((ev: Event) => void) | null,
        onerror: null as ((ev: Event) => void) | null,
        onabort: null as ((ev: Event) => void) | null,
        objectStore: () => {
          const store = stores.get(storeName) ?? new Map<string, Record<string, unknown>>();
          stores.set(storeName, store);
          const keyField = storeName === 'sessions' ? 'sessionId' : 'eventId';
          const wrapReq = <T>(executor: () => T): IDBRequest<T> => {
            const req = makeRequest(executor);
            const origSuccess = () => {
              queueMicrotask(() => {
                tx.oncomplete?.({} as Event);
              });
            };
            queueMicrotask(() => {
              if (!req.error) {
                origSuccess();
              } else {
                tx.error = req.error;
                tx.onerror?.({} as Event);
              }
            });
            return req;
          };
          return {
            put: (value: Record<string, unknown>) =>
              wrapReq(() => {
                const key = String(value[keyField]);
                store.set(key, structuredClone(value));
                return key;
              }),
            get: (key: string) =>
              wrapReq(() => {
                const found = store.get(key);
                return found ? structuredClone(found) : undefined;
              }),
            getAll: () =>
              wrapReq(() => Array.from(store.values()).map((v) => structuredClone(v))),
            clear: () =>
              wrapReq(() => {
                store.clear();
                return undefined;
              }),
            index: (indexName: string) => ({
              getAll: (matchKey: string) =>
                wrapReq(() =>
                  Array.from(store.values())
                    .filter((v) => v[indexName] === matchKey)
                    .map((v) => structuredClone(v)),
                ),
            }),
          };
        },
      };
      return tx;
    },
  } as unknown as IDBDatabase;

  return {
    open: () => {
      const openReq = {
        result: fakeDb,
        error: null,
        onupgradeneeded: null as ((ev: IDBVersionChangeEvent) => void) | null,
        onsuccess: null as ((ev: Event) => void) | null,
        onerror: null as ((ev: Event) => void) | null,
      } as unknown as IDBOpenDBRequest;
      queueMicrotask(() => {
        openReq.onupgradeneeded?.({} as IDBVersionChangeEvent);
        openReq.onsuccess?.({} as Event);
      });
      return openReq;
    },
  } as unknown as IDBFactory;
}

describe('@opendgbl/core', () => {
  it('pseudonymizes subject IDs deterministically without leaking raw identifiers', () => {
    const p1 = pseudonymizeSubject('zhang.wei@zju.edu.cn', 'study-2026');
    const p2 = pseudonymizeSubject('zhang.wei@zju.edu.cn', 'study-2026');
    const p3 = pseudonymizeSubject('zhang.wei@zju.edu.cn', 'study-other');

    expect(p1).toBe(p2);
    expect(p1).not.toBe(p3);
    expect(isPseudonymizedSubjectId(p1)).toBe(true);
    expect(p1).not.toContain('zhang');
    expect(p1).not.toContain('zju');
  });

  it('redacts emails, phones, national/student IDs, EN/ZH self-intros, and custom rules', () => {
    const sample =
      'Hi, my name is Alice Chen and my email is alice.chen@school.edu. Phone: 13812345678 or (415) 555-0199. ID 33010620040512123X, SSN 123-45-6789, 学号：202400188, 我叫王小明，卡住了。Token SECRET-999.';
    const { text, report } = redactPII(sample, [
      {
        id: 'custom_secret',
        replacement: '[REDACTED_SECRET]',
        pattern: /SECRET-\d+/g,
      },
    ]);

    expect(text).not.toContain('Alice Chen');
    expect(text).not.toContain('alice.chen@school.edu');
    expect(text).not.toContain('13812345678');
    expect(text).not.toContain('415');
    expect(text).not.toContain('33010620040512123X');
    expect(text).not.toContain('123-45-6789');
    expect(text).not.toContain('202400188');
    expect(text).not.toContain('王小明');
    expect(text).not.toContain('SECRET-999');
    expect(report.totalRedactions).toBeGreaterThanOrEqual(9);

    // Ensure benign learning sentences are NOT falsely redacted
    const benign = 'I am stuck on level 2 and我是新手，请问这个公式怎么理解？';
    const benignRes = redactPII(benign);
    expect(benignRes.report.totalRedactions).toBe(0);
    expect(benignRes.text).toBe(benign);
  });

  it('scrubs nested objects while preserving technical IDs and detects zero remaining PII', () => {
    const obj = {
      sessionId: 'sess_1234567890abcdef',
      subjectId: 'subj_abcdef012345',
      nested: {
        learnerNote: 'Contact me at bob@example.com or 13900001111',
        list: ['My name is John Doe, help!'],
      },
    };
    const { value, report } = scrubObjectPII(obj);
    expect(value.sessionId).toBe(obj.sessionId);
    expect(value.subjectId).toBe(obj.subjectId);
    expect(report.totalRedactions).toBe(3);
    expect(detectPII(value).totalRedactions).toBe(0);
  });

  it('supports deterministic_hash and balanced blocked arm randomization', () => {
    const arms = ['control', 'static_hint', 'llm_adaptive'] as const;

    const det1 = new ArmAssigner({ studyId: 's1', arms, strategy: 'deterministic_hash' });
    const det2 = new ArmAssigner({ studyId: 's1', arms, strategy: 'deterministic_hash' });
    for (let i = 0; i < 20; i += 1) {
      const sid = pseudonymizeSubject(`student_${i}`, 's1');
      expect(det1.assign(sid)).toBe(det2.assign(sid));
    }

    const blocked = new ArmAssigner({
      studyId: 's1',
      arms,
      strategy: 'blocked',
      rng: createSeededRng(42),
    });
    const counts: Record<string, number> = { control: 0, static_hint: 0, llm_adaptive: 0 };
    for (let i = 0; i < 30; i += 1) {
      const arm = blocked.assign(`subj_${String(i).padStart(12, '0')}`);
      counts[arm] = (counts[arm] ?? 0) + 1;
    }
    expect(counts.control).toBe(10);
    expect(counts.static_hint).toBe(10);
    expect(counts.llm_adaptive).toBe(10);
  });

  it('maintains a strictly monotonic unified timeline and recovers cleanly after offline reload', async () => {
    let now = 1_700_000_000_000;
    const storage = new MemoryStorageAdapter();
    const config: StudyConfig = {
      studyId: 'chem-study',
      gameId: 'molecule-lab',
      gameVersion: '1.2.0',
      schemaVersion: SCHEMA_VERSION,
      arms: ['control', 'static_hint', 'llm_adaptive'],
      assignmentStrategy: 'deterministic_hash',
      codingMap: {
        attempt_submit: ['HYPOTHESIS_TEST'],
        'gameplay:error': ['ERROR_OBSERVE'],
      },
      storage,
      clock: () => {
        now += 1000;
        return now;
      },
      rng: createSeededRng(7),
    };

    const client = OpenDGBLClient.init(config);
    const session = await client.startSession({ subjectSeed: 'raw-student-001' });
    expect(isPseudonymizedSubjectId(session.subjectId)).toBe(true);

    await client.logSurvey('pre', 'knowledge', 40);
    const attemptEv = await client.logGameplay(
      'attempt_submit',
      { answer: 'H2O', correct: false },
      { levelId: 'lvl_1', behaviorCodes: ['EXPLORE'] },
    );
    expect(attemptEv.behaviorCodes).toEqual(['EXPLORE', 'HYPOTHESIS_TEST']);

    // Simulate reload: serialize snapshot, rehydrate fresh storage & client, resumeSession
    const snapshotJson = JSON.stringify(storage.exportSnapshot());
    const recoveredStorage = new MemoryStorageAdapter();
    recoveredStorage.importSnapshot(JSON.parse(snapshotJson));

    const recoveredClient = OpenDGBLClient.init({ ...config, storage: recoveredStorage });
    const resumed = await recoveredClient.resumeSession(session.sessionId);
    expect(resumed?.sessionId).toBe(session.sessionId);

    await recoveredClient.logGameplay('error', { reason: 'valence_mismatch' }, { levelId: 'lvl_1' });
    await recoveredClient.logSurvey('post', 'knowledge', 85);
    await recoveredClient.endSession({ completed: true });

    const events = await recoveredClient.getEvents();
    expect(events.map((e) => e.seq)).toEqual([1, 2, 3, 4, 5, 6]);
    for (let i = 1; i < events.length; i += 1) {
      expect(events[i]!.elapsedMs).toBeGreaterThanOrEqual(events[i - 1]!.elapsedMs);
    }
    expect(events[3]!.behaviorCodes).toEqual(['ERROR_OBSERVE']);
  });

  it('gracefully falls back when indexedDB is missing and persists when IDBFactory is supplied', async () => {
    const reasons: string[] = [];
    const fallbackAdapter = new IndexedDBStorageAdapter({
      indexedDBFactory: undefined,
      onFallback: (r) => reasons.push(r),
    });
    expect(fallbackAdapter.isUsingFallback()).toBe(true);
    expect(reasons.length).toBe(1);

    const idbAdapter = new IndexedDBStorageAdapter({
      dbName: 'test_opendgbl_db',
      indexedDBFactory: makeFakeIdbFactory(),
    });
    expect(idbAdapter.isUsingFallback()).toBe(false);

    const session: SessionContext = {
      sessionId: 'sess_idb_1',
      subjectId: 'subj_000000000001',
      studyId: 'study_idb',
      gameId: 'game_idb',
      gameVersion: '0.1.0',
      arm: 'static_hint',
      startedAtIso: new Date(1_700_000_000_000).toISOString(),
    };
    const ev: TimelineEvent = {
      eventId: 'evt_1',
      sessionId: session.sessionId,
      subjectId: session.subjectId,
      arm: session.arm,
      seq: 1,
      timestampMs: 1_700_000_001_000,
      elapsedMs: 1000,
      category: 'gameplay',
      eventType: 'level_start',
      payload: {},
    };

    await idbAdapter.saveSession(session);
    await idbAdapter.appendEvent(ev);

    const loaded = await idbAdapter.getSessionRecord(session.sessionId);
    expect(loaded?.session.subjectId).toBe(session.subjectId);
    expect(loaded?.events).toHaveLength(1);
    expect(loaded?.events[0]?.eventType).toBe('level_start');
  });

  it('buffers sync events offline on network failure and flushes when connectivity returns', async () => {
    let online = false;
    const deliveredBatches: SyncBatchPayload[] = [];
    const transport: SyncTransport = {
      async sendBatch(batch) {
        if (!online) {
          return { ok: false, error: 'network_offline' };
        }
        deliveredBatches.push(batch);
        return { ok: true };
      },
    };

    const client = OpenDGBLClient.init({
      studyId: 'sync-study',
      gameId: 'sync-game',
      gameVersion: '1.0.0',
      schemaVersion: SCHEMA_VERSION,
      arms: ['control'],
      storage: new MemoryStorageAdapter(),
      syncTransport: transport,
      syncBatchSize: 2,
    });

    await client.startSession({ subjectSeed: 'learner-sync' });
    await client.logGameplay('level_start', { level: 1 });
    expect(client.getPendingSyncCount()).toBeGreaterThanOrEqual(2);

    online = true;
    const flushRes = await client.flushSync();
    expect(flushRes.remainingCount).toBe(0);
    expect(flushRes.flushedCount).toBeGreaterThanOrEqual(2);
    expect(deliveredBatches.length).toBeGreaterThanOrEqual(1);

    const events = await client.getEvents();
    expect(events.some((e) => e.category === 'fidelity' && e.eventType === 'offline_buffered')).toBe(
      true,
    );
  });
});
