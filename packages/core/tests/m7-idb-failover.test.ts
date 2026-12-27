import { describe, expect, it } from 'vitest';
import {
  IndexedDBStorageAdapter,
  OpenDGBLClient,
  SCHEMA_VERSION,
  type SessionContext,
  type TimelineEvent,
} from '../src/index.js';

interface FakeIDBControls {
  sessions: Map<string, SessionContext>;
  events: Map<string, TimelineEvent>;
  failWriteOnCount?: number;
  writeError?: Error;
  failAllReads?: boolean;
  readError?: Error;
  writeCount: number;
}

function createFakeIDBFactory(controls: FakeIDBControls): IDBFactory {
  const fakeDb = {
    objectStoreNames: {
      contains: () => true,
    },
    createObjectStore: () => ({
      createIndex: () => undefined,
    }),
    transaction: (storeName: string, mode: IDBTransactionMode) => {
      const tx: {
        error: Error | null;
        oncomplete: (() => void) | null;
        onerror: (() => void) | null;
        onabort: (() => void) | null;
        objectStore: (name: string) => unknown;
      } = {
        error: null,
        oncomplete: null,
        onerror: null,
        onabort: null,
        objectStore: (name: string) => {
          const scheduleRequest = (
            exec: () => { ok: true; value: unknown } | { ok: false; err: Error; abort?: boolean },
          ) => {
            const req: {
              result: unknown;
              error: Error | null;
              onsuccess: (() => void) | null;
              onerror: (() => void) | null;
            } = {
              result: undefined,
              error: null,
              onsuccess: null,
              onerror: null,
            };

            queueMicrotask(() => {
              const outcome = exec();
              if (outcome.ok) {
                req.result = outcome.value;
                req.onsuccess?.();
                tx.oncomplete?.();
              } else {
                req.error = outcome.err;
                tx.error = outcome.err;
                if (outcome.abort) {
                  tx.onabort?.();
                } else {
                  req.onerror?.();
                  tx.onerror?.();
                }
              }
            });

            return req as unknown as IDBRequest;
          };

          const checkWriteFailure = (): Error | null => {
            if (mode !== 'readwrite') {
              return null;
            }
            controls.writeCount += 1;
            if (
              controls.failWriteOnCount !== undefined &&
              controls.writeCount >= controls.failWriteOnCount
            ) {
              return (
                controls.writeError ??
                new DOMException('Storage quota exceeded.', 'QuotaExceededError')
              );
            }
            return null;
          };

          const checkReadFailure = (): Error | null => {
            if (controls.failAllReads) {
              return (
                controls.readError ??
                new DOMException('Transaction aborted unexpectedly.', 'AbortError')
              );
            }
            return null;
          };

          return {
            put: (value: unknown) =>
              scheduleRequest(() => {
                const err = checkWriteFailure();
                if (err) {
                  return { ok: false, err, abort: err.name === 'AbortError' };
                }
                if (name === 'sessions') {
                  const s = value as SessionContext;
                  controls.sessions.set(s.sessionId, structuredClone(s));
                } else if (name === 'events') {
                  const e = value as TimelineEvent;
                  controls.events.set(e.eventId, structuredClone(e));
                }
                return { ok: true, value: undefined };
              }),
            get: (key: string) =>
              scheduleRequest(() => {
                const err = checkReadFailure();
                if (err) {
                  return { ok: false, err };
                }
                if (name === 'sessions') {
                  return { ok: true, value: controls.sessions.get(key) };
                }
                return { ok: true, value: controls.events.get(key) };
              }),
            getAll: () =>
              scheduleRequest(() => {
                const err = checkReadFailure();
                if (err) {
                  return { ok: false, err };
                }
                if (name === 'sessions') {
                  return { ok: true, value: Array.from(controls.sessions.values()) };
                }
                return { ok: true, value: Array.from(controls.events.values()) };
              }),
            clear: () =>
              scheduleRequest(() => {
                const err = checkWriteFailure();
                if (err) {
                  return { ok: false, err };
                }
                if (name === 'sessions') {
                  controls.sessions.clear();
                } else {
                  controls.events.clear();
                }
                return { ok: true, value: undefined };
              }),
            index: (indexName: string) => ({
              getAll: (key: string) =>
                scheduleRequest(() => {
                  const err = checkReadFailure();
                  if (err) {
                    return { ok: false, err };
                  }
                  if (name === 'sessions' && indexName === 'studyId') {
                    return {
                      ok: true,
                      value: Array.from(controls.sessions.values()).filter(
                        (s) => s.studyId === key,
                      ),
                    };
                  }
                  if (name === 'events' && indexName === 'sessionId') {
                    return {
                      ok: true,
                      value: Array.from(controls.events.values()).filter(
                        (e) => e.sessionId === key,
                      ),
                    };
                  }
                  return { ok: true, value: [] };
                }),
            }),
          };
        },
      };

      void storeName;
      return tx as unknown as IDBTransaction;
    },
  };

  return {
    open: () => {
      const openReq: {
        result: unknown;
        error: Error | null;
        onupgradeneeded: (() => void) | null;
        onsuccess: (() => void) | null;
        onerror: (() => void) | null;
      } = {
        result: fakeDb,
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
      };
      queueMicrotask(() => {
        openReq.onupgradeneeded?.();
        openReq.onsuccess?.();
      });
      return openReq as unknown as IDBOpenDBRequest;
    },
  } as unknown as IDBFactory;
}

describe('M7 IndexedDBStorageAdapter runtime failover', () => {
  it('gracefully fails over to memory on mid-session QuotaExceededError without losing events', async () => {
    const controls: FakeIDBControls = {
      sessions: new Map(),
      events: new Map(),
      // Write #1 = saveSession, Write #2 = session_start event, Write #3 = 1st gameplay event
      // Fail starting on Write #4 (2nd gameplay event)
      failWriteOnCount: 4,
      writeError: new DOMException('Quota exceeded on classroom Chromebook.', 'QuotaExceededError'),
      writeCount: 0,
    };
    const fallbackReasons: string[] = [];

    const storage = new IndexedDBStorageAdapter({
      dbName: 'm7_quota_failover_test',
      indexedDBFactory: createFakeIDBFactory(controls),
      onFallback: (reason) => fallbackReasons.push(reason),
    });

    let now = 1_790_000_000_000;
    const client = OpenDGBLClient.init({
      studyId: 'm7-failover-study',
      subjectSalt: 'm7-private-salt',
      gameId: 'optics-lab',
      gameVersion: '0.3.0',
      schemaVersion: SCHEMA_VERSION,
      arms: ['llm_adaptive'],
      storage,
      clock: () => {
        now += 500;
        return now;
      },
    });

    const session = await client.startSession({ subjectSeed: 'learner-01', forcedArm: 'llm_adaptive' });
    expect(storage.isUsingFallback()).toBe(false);

    // Write #3 succeeds in IDB
    await client.logGameplay('level_start', { trial: 1 }, { levelId: 'level_1' });
    expect(storage.isUsingFallback()).toBe(false);

    // Write #4 triggers QuotaExceededError -> seamless failover, must not throw
    await client.logGameplay('parameter_adjust', { angle: 40 }, { levelId: 'level_1' });
    expect(storage.isUsingFallback()).toBe(true);
    expect(fallbackReasons).toHaveLength(1);
    expect(fallbackReasons[0]).toContain('QuotaExceededError');

    // Subsequent writes and endSession also succeed seamlessly without spamming onFallback
    await client.logGameplay('puzzle_solved', { angle: 45 }, { levelId: 'level_1' });
    const ended = await client.endSession();
    expect(ended.endedAtIso).toBeTruthy();
    expect(fallbackReasons).toHaveLength(1);

    // Read back all events -> complete, deduplicated, strictly ordered by seq
    const events = await storage.getEvents(session.sessionId);
    expect(events.map((e) => e.eventType)).toEqual([
      'session_start',
      'level_start',
      'parameter_adjust',
      'puzzle_solved',
      'session_end',
    ]);
    expect(events.map((e) => e.seq)).toEqual([1, 2, 3, 4, 5]);

    const records = await storage.listSessionRecords('m7-failover-study');
    expect(records).toHaveLength(1);
    expect(records[0]!.session.endedAtIso).toBe(ended.endedAtIso);
    expect(records[0]!.events).toHaveLength(5);
  });

  it('merges pre-existing IDB records from prior loads with post-failover memory writes deduplicated by eventId/sessionId', async () => {
    const preSession: SessionContext = {
      sessionId: 'sess_preloaded',
      subjectId: 'subj_abcdef012345',
      studyId: 'm7-merge-study',
      gameId: 'optics-lab',
      gameVersion: '0.3.0',
      arm: 'static_hint',
      startedAtIso: '2026-04-01T08:00:00.000Z',
    };
    const preEvent: TimelineEvent = {
      eventId: 'evt_pre_1',
      sessionId: preSession.sessionId,
      subjectId: preSession.subjectId,
      arm: preSession.arm,
      seq: 1,
      timestampMs: 1_790_000_000_000,
      elapsedMs: 0,
      category: 'session',
      eventType: 'session_start',
      payload: {},
    };

    const controls: FakeIDBControls = {
      sessions: new Map([[preSession.sessionId, preSession]]),
      events: new Map([[preEvent.eventId, preEvent]]),
      // Fail immediately on the first write (AbortError) while reads remain readable
      failWriteOnCount: 1,
      writeError: new DOMException('Transaction aborted by storage quota.', 'AbortError'),
      writeCount: 0,
    };

    const storage = new IndexedDBStorageAdapter({
      dbName: 'm7_merge_failover_test',
      indexedDBFactory: createFakeIDBFactory(controls),
    });

    // Fresh adapter instance has empty fallback; append new event #2 + duplicate of #1 -> triggers AbortError failover
    const newEvent: TimelineEvent = {
      eventId: 'evt_post_2',
      sessionId: preSession.sessionId,
      subjectId: preSession.subjectId,
      arm: preSession.arm,
      seq: 2,
      timestampMs: 1_790_000_001_000,
      elapsedMs: 1000,
      category: 'gameplay',
      eventType: 'puzzle_solved',
      levelId: 'level_1',
      payload: { score: 100 },
    };

    await storage.appendEvent(newEvent);
    expect(storage.isUsingFallback()).toBe(true);

    // Update session with endedAtIso after failover
    await storage.saveSession({
      ...preSession,
      endedAtIso: '2026-04-01T08:05:00.000Z',
    });

    // Reads must merge pre-existing IDB event #1 + post-failover memory event #2 without duplicates
    const mergedEvents = await storage.getEvents(preSession.sessionId);
    expect(mergedEvents.map((e) => e.eventId)).toEqual(['evt_pre_1', 'evt_post_2']);
    expect(mergedEvents.map((e) => e.seq)).toEqual([1, 2]);

    const mergedSessions = await storage.listSessions('m7-merge-study');
    expect(mergedSessions).toHaveLength(1);
    expect(mergedSessions[0]!.endedAtIso).toBe('2026-04-01T08:05:00.000Z');
  });

  it('survives complete IDB read/write failure via in-memory shadow after failover', async () => {
    const controls: FakeIDBControls = {
      sessions: new Map(),
      events: new Map(),
      writeCount: 0,
    };

    const storage = new IndexedDBStorageAdapter({
      dbName: 'm7_total_idb_loss_test',
      indexedDBFactory: createFakeIDBFactory(controls),
    });

    const session: SessionContext = {
      sessionId: 'sess_shadow',
      subjectId: 'subj_1234567890ab',
      studyId: 'm7-shadow-study',
      gameId: 'optics-lab',
      gameVersion: '0.3.0',
      arm: 'control',
      startedAtIso: '2026-04-01T09:00:00.000Z',
    };
    const ev1: TimelineEvent = {
      eventId: 'evt_shadow_1',
      sessionId: session.sessionId,
      subjectId: session.subjectId,
      arm: session.arm,
      seq: 1,
      timestampMs: 1000,
      elapsedMs: 0,
      category: 'gameplay',
      eventType: 'level_start',
      payload: {},
    };

    await storage.saveSession(session);
    await storage.appendEvent(ev1);

    // Now break BOTH reads and writes completely
    controls.failAllReads = true;
    controls.failWriteOnCount = 1;

    const ev2: TimelineEvent = { ...ev1, eventId: 'evt_shadow_2', seq: 2, timestampMs: 2000 };
    await storage.appendEvent(ev2);
    expect(storage.isUsingFallback()).toBe(true);

    const events = await storage.getEvents(session.sessionId);
    expect(events.map((e) => e.eventId)).toEqual(['evt_shadow_1', 'evt_shadow_2']);

    const sessions = await storage.listSessions('m7-shadow-study');
    expect(sessions).toHaveLength(1);
    expect(sessions[0]!.sessionId).toBe('sess_shadow');
  });
});
