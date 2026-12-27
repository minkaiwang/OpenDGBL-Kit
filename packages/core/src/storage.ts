import type {
  SessionContext,
  SessionRecord,
  StorageAdapter,
  SyncTransport,
  TimelineEvent,
} from './types.js';

function deepClone<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

export interface SerializedStorageSnapshot {
  sessions: SessionContext[];
  events: TimelineEvent[];
}

/**
 * In-memory storage adapter for Node/Vitest, ephemeral sessions, and fallback use.
 */
export class MemoryStorageAdapter implements StorageAdapter {
  private readonly sessions = new Map<string, SessionContext>();
  private readonly eventsBySession = new Map<string, TimelineEvent[]>();

  async saveSession(session: SessionContext): Promise<void> {
    this.sessions.set(session.sessionId, deepClone(session));
    if (!this.eventsBySession.has(session.sessionId)) {
      this.eventsBySession.set(session.sessionId, []);
    }
  }

  async appendEvent(event: TimelineEvent): Promise<void> {
    const existing = this.eventsBySession.get(event.sessionId) ?? [];
    existing.push(deepClone(event));
    existing.sort((a, b) => a.seq - b.seq);
    this.eventsBySession.set(event.sessionId, existing);
  }

  async getSession(sessionId: string): Promise<SessionContext | null> {
    const found = this.sessions.get(sessionId);
    return found ? deepClone(found) : null;
  }

  async getEvents(sessionId: string): Promise<TimelineEvent[]> {
    const found = this.eventsBySession.get(sessionId) ?? [];
    return deepClone(found).sort((a, b) => a.seq - b.seq);
  }

  async getSessionRecord(sessionId: string): Promise<SessionRecord | null> {
    const session = await this.getSession(sessionId);
    if (!session) {
      return null;
    }
    const events = await this.getEvents(sessionId);
    return { session, events };
  }

  async listSessions(studyId?: string): Promise<SessionContext[]> {
    const all = Array.from(this.sessions.values());
    const filtered = studyId ? all.filter((s) => s.studyId === studyId) : all;
    return deepClone(filtered).sort((a, b) => a.startedAtIso.localeCompare(b.startedAtIso));
  }

  async listSessionRecords(studyId?: string): Promise<SessionRecord[]> {
    const sessions = await this.listSessions(studyId);
    const records: SessionRecord[] = [];
    for (const session of sessions) {
      const events = await this.getEvents(session.sessionId);
      records.push({ session, events });
    }
    return records;
  }

  async clear(): Promise<void> {
    this.sessions.clear();
    this.eventsBySession.clear();
  }

  /** Serializes current state for offline persistence recovery testing or manual snapshots. */
  exportSnapshot(): SerializedStorageSnapshot {
    const sessions = Array.from(this.sessions.values()).map((s) => deepClone(s));
    const events: TimelineEvent[] = [];
    for (const list of this.eventsBySession.values()) {
      for (const ev of list) {
        events.push(deepClone(ev));
      }
    }
    return { sessions, events };
  }

  /** Hydrates state from a serialized snapshot into this adapter. */
  importSnapshot(snapshot: SerializedStorageSnapshot): void {
    this.sessions.clear();
    this.eventsBySession.clear();
    for (const session of snapshot.sessions) {
      this.sessions.set(session.sessionId, deepClone(session));
      this.eventsBySession.set(session.sessionId, []);
    }
    for (const event of snapshot.events) {
      const list = this.eventsBySession.get(event.sessionId) ?? [];
      list.push(deepClone(event));
      this.eventsBySession.set(event.sessionId, list);
    }
    for (const list of this.eventsBySession.values()) {
      list.sort((a, b) => a.seq - b.seq);
    }
  }
}

export interface IndexedDBStorageOptions {
  dbName?: string;
  version?: number;
  /** Optional custom IDBFactory (defaults to `globalThis.indexedDB`). */
  indexedDBFactory?: IDBFactory;
  /** Optional fallback memory adapter used when IndexedDB is unavailable. */
  fallbackAdapter?: MemoryStorageAdapter;
  onFallback?: (reason: string) => void;
}

const SESSIONS_STORE = 'sessions';
const EVENTS_STORE = 'events';

/**
 * Browser local-first IndexedDB storage adapter with automatic graceful degradation
 * to an in-memory store when `indexedDB` is unavailable (SSR, Node, restricted iframes).
 */
export class IndexedDBStorageAdapter implements StorageAdapter {
  private readonly dbName: string;
  private readonly version: number;
  private readonly idbFactory: IDBFactory | undefined;
  private readonly fallback: MemoryStorageAdapter;
  private readonly onFallback?: (reason: string) => void;
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private usingFallback = false;

  constructor(options?: IndexedDBStorageOptions) {
    this.dbName = options?.dbName ?? 'opendgbl_kit_v1';
    this.version = options?.version ?? 1;
    this.idbFactory =
      options?.indexedDBFactory ??
      (typeof globalThis !== 'undefined' && 'indexedDB' in globalThis
        ? globalThis.indexedDB
        : undefined);
    this.fallback = options?.fallbackAdapter ?? new MemoryStorageAdapter();
    this.onFallback = options?.onFallback;

    if (!this.idbFactory) {
      this.usingFallback = true;
      this.onFallback?.('indexedDB is not available in this runtime; using MemoryStorageAdapter.');
    }
  }

  /** Returns true when operating on the in-memory fallback instead of IndexedDB. */
  isUsingFallback(): boolean {
    return this.usingFallback;
  }

  private async openDb(): Promise<IDBDatabase | null> {
    if (this.usingFallback || !this.idbFactory) {
      return null;
    }
    if (this.dbPromise) {
      return this.dbPromise;
    }

    const factory = this.idbFactory;
    this.dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const request = factory.open(this.dbName, this.version);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(SESSIONS_STORE)) {
            const sessionStore = db.createObjectStore(SESSIONS_STORE, { keyPath: 'sessionId' });
            sessionStore.createIndex('studyId', 'studyId', { unique: false });
          }
          if (!db.objectStoreNames.contains(EVENTS_STORE)) {
            const eventStore = db.createObjectStore(EVENTS_STORE, { keyPath: 'eventId' });
            eventStore.createIndex('sessionId', 'sessionId', { unique: false });
          }
        };
        request.onsuccess = () => {
          resolve(request.result);
        };
        request.onerror = () => {
          this.usingFallback = true;
          this.onFallback?.(
            `Failed to open IndexedDB (${request.error?.message ?? 'unknown error'}); falling back to memory.`,
          );
          resolve(null);
        };
      } catch (err) {
        this.usingFallback = true;
        this.onFallback?.(
          `IndexedDB threw during open (${err instanceof Error ? err.message : String(err)}); falling back to memory.`,
        );
        resolve(null);
      }
    });

    return this.dbPromise;
  }

  async saveSession(session: SessionContext): Promise<void> {
    const db = await this.openDb();
    if (!db) {
      return this.fallback.saveSession(session);
    }
    await runIdbTransaction(db, SESSIONS_STORE, 'readwrite', (store) =>
      store.put(deepClone(session)),
    );
  }

  async appendEvent(event: TimelineEvent): Promise<void> {
    const db = await this.openDb();
    if (!db) {
      return this.fallback.appendEvent(event);
    }
    await runIdbTransaction(db, EVENTS_STORE, 'readwrite', (store) =>
      store.put(deepClone(event)),
    );
  }

  async getSession(sessionId: string): Promise<SessionContext | null> {
    const db = await this.openDb();
    if (!db) {
      return this.fallback.getSession(sessionId);
    }
    const result = await runIdbTransaction<SessionContext | undefined>(
      db,
      SESSIONS_STORE,
      'readonly',
      (store) => store.get(sessionId),
    );
    return result ? deepClone(result) : null;
  }

  async getEvents(sessionId: string): Promise<TimelineEvent[]> {
    const db = await this.openDb();
    if (!db) {
      return this.fallback.getEvents(sessionId);
    }
    const result = await runIdbTransaction<TimelineEvent[]>(
      db,
      EVENTS_STORE,
      'readonly',
      (store) => store.index('sessionId').getAll(sessionId),
    );
    return deepClone(result ?? []).sort((a, b) => a.seq - b.seq);
  }

  async getSessionRecord(sessionId: string): Promise<SessionRecord | null> {
    const session = await this.getSession(sessionId);
    if (!session) {
      return null;
    }
    const events = await this.getEvents(sessionId);
    return { session, events };
  }

  async listSessions(studyId?: string): Promise<SessionContext[]> {
    const db = await this.openDb();
    if (!db) {
      return this.fallback.listSessions(studyId);
    }
    const result = await runIdbTransaction<SessionContext[]>(
      db,
      SESSIONS_STORE,
      'readonly',
      (store) => (studyId ? store.index('studyId').getAll(studyId) : store.getAll()),
    );
    return deepClone(result ?? []).sort((a, b) => a.startedAtIso.localeCompare(b.startedAtIso));
  }

  async listSessionRecords(studyId?: string): Promise<SessionRecord[]> {
    const sessions = await this.listSessions(studyId);
    const records: SessionRecord[] = [];
    for (const session of sessions) {
      const events = await this.getEvents(session.sessionId);
      records.push({ session, events });
    }
    return records;
  }

  async clear(): Promise<void> {
    const db = await this.openDb();
    if (!db) {
      return this.fallback.clear();
    }
    await runIdbTransaction(db, SESSIONS_STORE, 'readwrite', (store) => store.clear());
    await runIdbTransaction(db, EVENTS_STORE, 'readwrite', (store) => store.clear());
  }
}

function runIdbTransaction<T = unknown>(
  db: IDBDatabase,
  storeName: string,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    let hasResult = false;
    let capturedResult: T;

    const finishResolve = (value: T): void => {
      if (!settled) {
        settled = true;
        resolve(value);
      }
    };

    const finishReject = (err: unknown): void => {
      if (!settled) {
        settled = true;
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    };

    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const request = operation(store);

    request.onsuccess = () => {
      hasResult = true;
      capturedResult = request.result as T;
      if (mode === 'readonly') {
        finishResolve(capturedResult);
      }
    };

    request.onerror = () => {
      finishReject(request.error ?? new Error(`IndexedDB operation failed on ${storeName}.`));
    };

    tx.oncomplete = () => {
      finishResolve(hasResult ? capturedResult : (request.result as T));
    };

    tx.onerror = () => {
      finishReject(tx.error ?? new Error(`IndexedDB transaction error on ${storeName}.`));
    };

    tx.onabort = () => {
      finishReject(tx.error ?? new Error(`IndexedDB transaction aborted on ${storeName}.`));
    };
  });
}

export interface OfflineSyncQueueOptions {
  transport: SyncTransport;
  batchSize?: number;
  onSyncFailure?: (error: string, bufferedCount: number) => void;
}

interface QueuedEntry {
  session: SessionContext;
  event: TimelineEvent;
}

/**
 * Local-first fire-and-forget sync queue with offline retry buffering.
 */
export class OfflineSyncQueue {
  private readonly transport: SyncTransport;
  private readonly batchSize: number;
  private readonly onSyncFailure?: (error: string, bufferedCount: number) => void;
  private queue: QueuedEntry[] = [];

  constructor(options: OfflineSyncQueueOptions) {
    this.transport = options.transport;
    this.batchSize = Math.max(1, options.batchSize ?? 10);
    this.onSyncFailure = options.onSyncFailure;
  }

  enqueue(session: SessionContext, event: TimelineEvent): void {
    this.queue.push({ session: deepClone(session), event: deepClone(event) });
  }

  getPendingCount(): number {
    return this.queue.length;
  }

  getPendingEvents(): TimelineEvent[] {
    return this.queue.map((entry) => deepClone(entry.event));
  }

  async maybeFlush(): Promise<{ flushedCount: number; remainingCount: number }> {
    if (this.queue.length < this.batchSize) {
      return { flushedCount: 0, remainingCount: this.queue.length };
    }
    return this.flush();
  }

  async flush(): Promise<{ flushedCount: number; remainingCount: number }> {
    if (this.queue.length === 0) {
      return { flushedCount: 0, remainingCount: 0 };
    }

    let flushedCount = 0;

    // Group contiguous entries by sessionId in batches
    while (this.queue.length > 0) {
      const first = this.queue[0]!;
      const batchEvents: TimelineEvent[] = [];
      let count = 0;
      while (
        count < this.queue.length &&
        batchEvents.length < this.batchSize &&
        this.queue[count]!.session.sessionId === first.session.sessionId
      ) {
        batchEvents.push(this.queue[count]!.event);
        count += 1;
      }

      try {
        const res = await this.transport.sendBatch({
          session: first.session,
          events: batchEvents,
        });
        if (!res.ok) {
          this.onSyncFailure?.(res.error ?? 'Sync transport returned ok=false', this.queue.length);
          break;
        }
        this.queue.splice(0, batchEvents.length);
        flushedCount += batchEvents.length;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        this.onSyncFailure?.(message, this.queue.length);
        break;
      }
    }

    return { flushedCount, remainingCount: this.queue.length };
  }
}
