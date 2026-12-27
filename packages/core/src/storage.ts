import type {
  SessionContext,
  SessionRecord,
  StorageAdapter,
  SyncStateStore,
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
  private readonly eventsBySession = new Map<string, Map<string, TimelineEvent>>();
  private readonly maxSeqBySession = new Map<string, number>();

  async saveSession(session: SessionContext): Promise<void> {
    this.sessions.set(session.sessionId, deepClone(session));
    if (!this.eventsBySession.has(session.sessionId)) {
      this.eventsBySession.set(session.sessionId, new Map());
    }
    if (!this.maxSeqBySession.has(session.sessionId)) {
      this.maxSeqBySession.set(session.sessionId, 0);
    }
  }

  async appendEvent(event: TimelineEvent): Promise<void> {
    let existing = this.eventsBySession.get(event.sessionId);
    if (!existing) {
      existing = new Map();
      this.eventsBySession.set(event.sessionId, existing);
    }
    existing.set(event.eventId, deepClone(event));
    const prevMax = this.maxSeqBySession.get(event.sessionId) ?? 0;
    if (event.seq > prevMax) {
      this.maxSeqBySession.set(event.sessionId, event.seq);
    }
  }

  getMaxSeq(sessionId: string): number {
    return this.maxSeqBySession.get(sessionId) ?? 0;
  }

  async getSession(sessionId: string): Promise<SessionContext | null> {
    const found = this.sessions.get(sessionId);
    return found ? deepClone(found) : null;
  }

  async getEvents(sessionId: string): Promise<TimelineEvent[]> {
    const found = this.eventsBySession.get(sessionId);
    if (!found) {
      return [];
    }
    return Array.from(found.values())
      .map((ev) => deepClone(ev))
      .sort((a, b) => a.seq - b.seq);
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
    this.maxSeqBySession.clear();
  }

  /** Serializes current state for offline persistence recovery testing or manual snapshots. */
  exportSnapshot(): SerializedStorageSnapshot {
    const sessions = Array.from(this.sessions.values()).map((s) => deepClone(s));
    const events: TimelineEvent[] = [];
    for (const eventMap of this.eventsBySession.values()) {
      const sorted = Array.from(eventMap.values()).sort((a, b) => a.seq - b.seq);
      for (const ev of sorted) {
        events.push(deepClone(ev));
      }
    }
    return { sessions, events };
  }

  /** Hydrates state from a serialized snapshot into this adapter. */
  importSnapshot(snapshot: SerializedStorageSnapshot): void {
    this.sessions.clear();
    this.eventsBySession.clear();
    this.maxSeqBySession.clear();
    for (const session of snapshot.sessions) {
      this.sessions.set(session.sessionId, deepClone(session));
      this.eventsBySession.set(session.sessionId, new Map());
      this.maxSeqBySession.set(session.sessionId, 0);
    }
    for (const event of snapshot.events) {
      let eventMap = this.eventsBySession.get(event.sessionId);
      if (!eventMap) {
        eventMap = new Map();
        this.eventsBySession.set(event.sessionId, eventMap);
      }
      eventMap.set(event.eventId, deepClone(event));
      const prevMax = this.maxSeqBySession.get(event.sessionId) ?? 0;
      if (event.seq > prevMax) {
        this.maxSeqBySession.set(event.sessionId, event.seq);
      }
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
  private openedDb: IDBDatabase | null = null;
  private usingFallback = false;
  private readonly knownCountBySession = new Map<string, number>();
  private readonly knownMaxSeqBySession = new Map<string, number>();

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

  private activateRuntimeFallback(operation: string, err: unknown): void {
    const detail = formatIdbError(err);
    const shouldNotify = !this.usingFallback;
    this.usingFallback = true;
    this.dbPromise = null;
    if (shouldNotify) {
      this.onFallback?.(
        `IndexedDB runtime failure during ${operation} (${detail}); seamlessly switching to memory fallback.`,
      );
    }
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
          this.openedDb = request.result;
          resolve(request.result);
        };
        request.onerror = () => {
          this.usingFallback = true;
          this.onFallback?.(
            `Failed to open IndexedDB (${formatIdbError(request.error)}); falling back to memory.`,
          );
          resolve(null);
        };
      } catch (err) {
        this.usingFallback = true;
        this.onFallback?.(
          `IndexedDB threw during open (${formatIdbError(err)}); falling back to memory.`,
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
    try {
      await runIdbTransaction(db, SESSIONS_STORE, 'readwrite', (store) =>
        store.put(deepClone(session)),
      );
      await this.fallback.saveSession(session);
    } catch (err) {
      this.activateRuntimeFallback('saveSession', err);
      await this.fallback.saveSession(session);
    }
  }

  async appendEvent(event: TimelineEvent): Promise<void> {
    const db = await this.openDb();
    if (!db) {
      return this.fallback.appendEvent(event);
    }
    try {
      await runIdbTransaction(db, EVENTS_STORE, 'readwrite', (store) =>
        store.put(deepClone(event)),
      );
      await this.fallback.appendEvent(event);
      const prevKnownCount = this.knownCountBySession.get(event.sessionId);
      if (prevKnownCount !== undefined) {
        this.knownCountBySession.set(event.sessionId, prevKnownCount + 1);
      }
      const prevKnownMax = this.knownMaxSeqBySession.get(event.sessionId) ?? 0;
      if (event.seq > prevKnownMax) {
        this.knownMaxSeqBySession.set(event.sessionId, event.seq);
      }
    } catch (err) {
      this.activateRuntimeFallback('appendEvent', err);
      await this.fallback.appendEvent(event);
    }
  }

  async getMaxSeq(sessionId: string): Promise<number> {
    const fallbackMax = this.fallback.getMaxSeq(sessionId);
    if (this.usingFallback) {
      return Math.max(fallbackMax, this.knownMaxSeqBySession.get(sessionId) ?? 0);
    }

    const db = await this.openDb();
    if (!db) {
      return fallbackMax;
    }

    const knownCount = this.knownCountBySession.get(sessionId);
    const knownMax = this.knownMaxSeqBySession.get(sessionId);
    if (knownCount !== undefined && knownMax !== undefined) {
      try {
        const idbCount = await runIdbTransaction<number | TimelineEvent[] | undefined>(
          db,
          EVENTS_STORE,
          'readonly',
          (store) => {
            const idx = store.index('sessionId');
            return typeof idx.count === 'function' ? idx.count(sessionId) : idx.getAll(sessionId);
          },
        );
        if (typeof idbCount === 'number' && idbCount === knownCount) {
          return Math.max(knownMax, fallbackMax);
        }
        if (Array.isArray(idbCount)) {
          let maxSeq = fallbackMax;
          for (const ev of idbCount) {
            if (ev.seq > maxSeq) {
              maxSeq = ev.seq;
            }
          }
          this.knownCountBySession.set(sessionId, idbCount.length);
          this.knownMaxSeqBySession.set(sessionId, maxSeq);
          return maxSeq;
        }
      } catch (err) {
        this.activateRuntimeFallback('getMaxSeq', err);
        return Math.max(fallbackMax, knownMax);
      }
    }

    try {
      const idbEvents = await runIdbTransaction<TimelineEvent[]>(
        db,
        EVENTS_STORE,
        'readonly',
        (store) => store.index('sessionId').getAll(sessionId),
      );
      let maxSeq = fallbackMax;
      for (const ev of idbEvents ?? []) {
        if (ev.seq > maxSeq) {
          maxSeq = ev.seq;
        }
      }
      this.knownCountBySession.set(sessionId, (idbEvents ?? []).length);
      this.knownMaxSeqBySession.set(sessionId, maxSeq);
      return maxSeq;
    } catch (err) {
      this.activateRuntimeFallback('getMaxSeq', err);
      return Math.max(fallbackMax, this.knownMaxSeqBySession.get(sessionId) ?? 0);
    }
  }

  async getSession(sessionId: string): Promise<SessionContext | null> {
    if (!this.usingFallback) {
      const db = await this.openDb();
      if (db) {
        try {
          const result = await runIdbTransaction<SessionContext | undefined>(
            db,
            SESSIONS_STORE,
            'readonly',
            (store) => store.get(sessionId),
          );
          return result ? deepClone(result) : null;
        } catch (err) {
          this.activateRuntimeFallback('getSession', err);
        }
      }
    }

    const fallbackSession = await this.fallback.getSession(sessionId);
    if (fallbackSession) {
      return fallbackSession;
    }
    if (this.openedDb) {
      try {
        const idbSession = await runIdbTransaction<SessionContext | undefined>(
          this.openedDb,
          SESSIONS_STORE,
          'readonly',
          (store) => store.get(sessionId),
        );
        return idbSession ? deepClone(idbSession) : null;
      } catch {
        return null;
      }
    }
    return null;
  }

  async getEvents(sessionId: string): Promise<TimelineEvent[]> {
    if (!this.usingFallback) {
      const db = await this.openDb();
      if (db) {
        try {
          const result = await runIdbTransaction<TimelineEvent[]>(
            db,
            EVENTS_STORE,
            'readonly',
            (store) => store.index('sessionId').getAll(sessionId),
          );
          return deepClone(result ?? []).sort((a, b) => a.seq - b.seq);
        } catch (err) {
          this.activateRuntimeFallback('getEvents', err);
        }
      }
    }

    const merged = new Map<string, TimelineEvent>();
    if (this.openedDb) {
      try {
        const idbEvents = await runIdbTransaction<TimelineEvent[]>(
          this.openedDb,
          EVENTS_STORE,
          'readonly',
          (store) => store.index('sessionId').getAll(sessionId),
        );
        for (const ev of idbEvents ?? []) {
          merged.set(ev.eventId, deepClone(ev));
        }
      } catch {
        // Pre-failover IDB is unreadable; serve seamlessly from in-memory shadow/fallback.
      }
    }

    const fallbackEvents = await this.fallback.getEvents(sessionId);
    for (const ev of fallbackEvents) {
      merged.set(ev.eventId, deepClone(ev));
    }

    return Array.from(merged.values()).sort((a, b) => a.seq - b.seq);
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
    if (!this.usingFallback) {
      const db = await this.openDb();
      if (db) {
        try {
          const result = await runIdbTransaction<SessionContext[]>(
            db,
            SESSIONS_STORE,
            'readonly',
            (store) => (studyId ? store.index('studyId').getAll(studyId) : store.getAll()),
          );
          return deepClone(result ?? []).sort((a, b) => a.startedAtIso.localeCompare(b.startedAtIso));
        } catch (err) {
          this.activateRuntimeFallback('listSessions', err);
        }
      }
    }

    const merged = new Map<string, SessionContext>();
    if (this.openedDb) {
      try {
        const idbSessions = await runIdbTransaction<SessionContext[]>(
          this.openedDb,
          SESSIONS_STORE,
          'readonly',
          (store) => (studyId ? store.index('studyId').getAll(studyId) : store.getAll()),
        );
        for (const session of idbSessions ?? []) {
          merged.set(session.sessionId, deepClone(session));
        }
      } catch {
        // Pre-failover IDB is unreadable; serve seamlessly from in-memory shadow/fallback.
      }
    }

    const fallbackSessions = await this.fallback.listSessions(studyId);
    for (const session of fallbackSessions) {
      merged.set(session.sessionId, deepClone(session));
    }

    return Array.from(merged.values()).sort((a, b) => a.startedAtIso.localeCompare(b.startedAtIso));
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
    this.knownCountBySession.clear();
    this.knownMaxSeqBySession.clear();
    await this.fallback.clear();
    const db = this.usingFallback ? this.openedDb : await this.openDb();
    if (!db) {
      this.openedDb = null;
      return;
    }
    try {
      await runIdbTransaction(db, SESSIONS_STORE, 'readwrite', (store) => store.clear());
      await runIdbTransaction(db, EVENTS_STORE, 'readwrite', (store) => store.clear());
    } catch (err) {
      this.activateRuntimeFallback('clear', err);
      this.openedDb = null;
    }
  }
}

function formatIdbError(err: unknown): string {
  if (err instanceof Error) {
    return err.name && err.name !== 'Error' && !err.message.includes(err.name)
      ? `${err.name}: ${err.message}`
      : err.message || err.name;
  }
  if (err && typeof err === 'object' && 'name' in err) {
    const name = String((err as { name: unknown }).name);
    const message = 'message' in err ? String((err as { message: unknown }).message) : '';
    return message ? `${name}: ${message}` : name;
  }
  return err ? String(err) : 'unknown error';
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
        reject(err instanceof Error ? err : new Error(formatIdbError(err)));
      }
    };

    try {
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
    } catch (err) {
      finishReject(err);
    }
  });
}

/**
 * Creates an in-memory `SyncStateStore` for Node, Vitest, or ephemeral sessions.
 */
export function createMemorySyncStateStore(): SyncStateStore {
  const byStudy = new Map<string, string[]>();
  return {
    loadAckedIds(studyId: string): string[] {
      return [...(byStudy.get(studyId) ?? [])];
    },
    saveAckedIds(studyId: string, eventIds: readonly string[]): void {
      byStudy.set(studyId, [...eventIds]);
    },
  };
}

export interface LocalStorageSyncStateStoreOptions {
  /**
   * Maximum number of most-recent unique acknowledged event IDs retained in storage
   * (FIFO sliding window; defaults to `10000`) to prevent exceeding browser `localStorage` quotas.
   */
  maxTrackedIds?: number;
  /** Optional explicit `Storage` backend (defaults to `globalThis.localStorage`). */
  storage?: Storage;
}

function trimRecentUniqueIds(eventIds: readonly string[], maxTrackedIds: number): string[] {
  const unique = Array.from(new Set(eventIds));
  if (unique.length <= maxTrackedIds) {
    return unique;
  }
  return unique.slice(unique.length - maxTrackedIds);
}

/**
 * Creates a bounded `localStorage`-backed `SyncStateStore` that persists acknowledged sync
 * watermarks across browser reloads using a FIFO sliding window (`maxTrackedIds`, default `10000`),
 * trimming gracefully on `QuotaExceededError` and degrading to an in-memory map when
 * `localStorage` is unavailable or restricted.
 */
export function createLocalStorageSyncStateStore(
  keyPrefix = 'opendgbl_sync_acked_v1',
  options?: LocalStorageSyncStateStoreOptions,
): SyncStateStore {
  const maxTrackedIds = Math.max(1, Math.floor(options?.maxTrackedIds ?? 10_000));
  const explicitStorage = options?.storage;
  const memoryFallback = createMemorySyncStateStore();

  const getStorage = (): Storage | null => {
    if (explicitStorage) {
      return explicitStorage;
    }
    try {
      if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
        return globalThis.localStorage;
      }
    } catch {
      // Restricted iframe or disabled storage
    }
    return null;
  };

  return {
    loadAckedIds(studyId: string): string[] {
      const store = getStorage();
      if (!store) {
        return memoryFallback.loadAckedIds(studyId) as string[];
      }
      try {
        const raw = store.getItem(`${keyPrefix}:${studyId}`);
        if (!raw) {
          return [];
        }
        const parsed: unknown = JSON.parse(raw);
        if (!Array.isArray(parsed)) {
          return [];
        }
        const filtered = parsed.filter((item): item is string => typeof item === 'string');
        return trimRecentUniqueIds(filtered, maxTrackedIds);
      } catch {
        return memoryFallback.loadAckedIds(studyId) as string[];
      }
    },
    saveAckedIds(studyId: string, eventIds: readonly string[]): void {
      const bounded = trimRecentUniqueIds(eventIds, maxTrackedIds);
      void memoryFallback.saveAckedIds(studyId, bounded);
      const store = getStorage();
      if (!store) {
        return;
      }

      const key = `${keyPrefix}:${studyId}`;
      let candidate = bounded;
      while (candidate.length > 0) {
        try {
          store.setItem(key, JSON.stringify(candidate));
          return;
        } catch {
          if (candidate.length <= 1) {
            // Storage unavailable or completely full; memoryFallback already updated
            return;
          }
          const keepCount = Math.max(1, Math.floor(candidate.length / 2));
          candidate = candidate.slice(candidate.length - keepCount);
        }
      }
      try {
        store.setItem(key, '[]');
      } catch {
        // Ignore storage failures
      }
    },
  };
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

export interface OfflineSyncQueueOptions {
  transport: SyncTransport;
  studyId?: string;
  batchSize?: number;
  /** Persistent store tracking acknowledged `eventId` watermarks across page reloads. */
  syncStateStore?: SyncStateStore;
  /** Number of exponential-backoff retries per failed batch (defaults to `0`). */
  maxRetries?: number;
  /** Base delay in ms for exponential backoff retries (defaults to `250`). */
  retryBaseDelayMs?: number;
  /** Injectable sleep function for deterministic retry testing. */
  sleepFn?: (ms: number) => Promise<void>;
  onSyncFailure?: (error: string, bufferedCount: number) => void;
}

interface QueuedEntry {
  session: SessionContext;
  event: TimelineEvent;
}

/**
 * Durable local-first sync queue with acknowledged watermark persistence,
 * idempotent storage rehydration across reloads, serialized flush protection,
 * and configurable exponential-backoff retries.
 */
export class OfflineSyncQueue {
  private readonly transport: SyncTransport;
  private readonly studyId: string;
  private readonly batchSize: number;
  private readonly stateStore: SyncStateStore;
  private readonly maxRetries: number;
  private readonly retryBaseDelayMs: number;
  private readonly sleepFn: (ms: number) => Promise<void>;
  private readonly onSyncFailure?: (error: string, bufferedCount: number) => void;
  private readonly ackedIds = new Set<string>();
  private readonly queuedIds = new Set<string>();
  private ackLoaded = false;
  private flushInFlight: Promise<{ flushedCount: number; remainingCount: number }> | null = null;
  private queue: QueuedEntry[] = [];

  constructor(options: OfflineSyncQueueOptions) {
    this.transport = options.transport;
    this.studyId = options.studyId ?? 'default';
    this.batchSize = Math.max(1, options.batchSize ?? 10);
    this.stateStore = options.syncStateStore ?? createMemorySyncStateStore();
    this.maxRetries = Math.max(0, Math.floor(options.maxRetries ?? 0));
    this.retryBaseDelayMs = Math.max(0, options.retryBaseDelayMs ?? 250);
    this.sleepFn = options.sleepFn ?? defaultSleep;
    this.onSyncFailure = options.onSyncFailure;
  }

  enqueue(session: SessionContext, event: TimelineEvent): void {
    if (this.ackedIds.has(event.eventId) || this.queuedIds.has(event.eventId)) {
      return;
    }
    this.queuedIds.add(event.eventId);
    this.queue.push({ session: deepClone(session), event: deepClone(event) });
  }

  getPendingCount(): number {
    return this.queue.length;
  }

  getPendingEvents(): TimelineEvent[] {
    return this.queue.map((entry) => deepClone(entry.event));
  }

  getAckedCount(): number {
    return this.ackedIds.size;
  }

  isAcked(eventId: string): boolean {
    return this.ackedIds.has(eventId);
  }

  private async ensureAckLoaded(studyIdOverride?: string): Promise<void> {
    const targetStudyId = studyIdOverride ?? this.studyId;
    if (this.ackLoaded && targetStudyId === this.studyId) {
      return;
    }
    try {
      const loaded = await this.stateStore.loadAckedIds(targetStudyId);
      for (const id of loaded) {
        this.ackedIds.add(id);
      }
    } catch {
      // Ignore state store read failures and rely on in-memory set
    }
    this.ackLoaded = true;
  }

  private async persistAckedIds(studyIdOverride?: string): Promise<void> {
    const targetStudyId = studyIdOverride ?? this.studyId;
    try {
      await this.stateStore.saveAckedIds(targetStudyId, Array.from(this.ackedIds));
    } catch {
      // Ignore state store write failures
    }
  }

  /**
   * Scans persisted local storage for a study and enqueues all unsynced events
   * not already present in the persisted acknowledged watermark store (idempotent).
   */
  async rehydratePendingFromStorage(
    storage: StorageAdapter,
    studyId = this.studyId,
  ): Promise<number> {
    await this.ensureAckLoaded(studyId);
    const records = await storage.listSessionRecords(studyId);
    const sortedRecords = [...records].sort((a, b) =>
      a.session.startedAtIso.localeCompare(b.session.startedAtIso),
    );

    let rehydratedCount = 0;
    for (const record of sortedRecords) {
      const sortedEvents = [...record.events].sort((a, b) => a.seq - b.seq);
      for (const ev of sortedEvents) {
        if (this.ackedIds.has(ev.eventId) || this.queuedIds.has(ev.eventId)) {
          continue;
        }
        this.enqueue(record.session, ev);
        rehydratedCount += 1;
      }
    }

    return rehydratedCount;
  }

  async maybeFlush(): Promise<{ flushedCount: number; remainingCount: number }> {
    if (this.queue.length < this.batchSize) {
      return { flushedCount: 0, remainingCount: this.queue.length };
    }
    return this.flush();
  }

  async flush(): Promise<{ flushedCount: number; remainingCount: number }> {
    if (this.flushInFlight) {
      return this.flushInFlight;
    }
    this.flushInFlight = this.runFlushLoop().finally(() => {
      this.flushInFlight = null;
    });
    return this.flushInFlight;
  }

  private async runFlushLoop(): Promise<{ flushedCount: number; remainingCount: number }> {
    await this.ensureAckLoaded();

    // Prune any queued items already acknowledged in persistent store
    if (this.ackedIds.size > 0 && this.queue.length > 0) {
      this.queue = this.queue.filter((entry) => {
        if (this.ackedIds.has(entry.event.eventId)) {
          this.queuedIds.delete(entry.event.eventId);
          return false;
        }
        return true;
      });
    }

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

      let delivered = false;
      let lastError = 'Sync transport returned ok=false';

      for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
        try {
          const res = await this.transport.sendBatch({
            session: first.session,
            events: batchEvents,
          });
          if (res.ok) {
            delivered = true;
            break;
          }
          lastError = res.error ?? 'Sync transport returned ok=false';
        } catch (err) {
          lastError = err instanceof Error ? err.message : String(err);
        }

        if (attempt < this.maxRetries) {
          const delayMs = Math.min(30_000, this.retryBaseDelayMs * Math.pow(2, attempt));
          if (delayMs > 0) {
            await this.sleepFn(delayMs);
          }
        }
      }

      if (!delivered) {
        this.onSyncFailure?.(lastError, this.queue.length);
        break;
      }

      this.queue.splice(0, batchEvents.length);
      for (const ev of batchEvents) {
        this.queuedIds.delete(ev.eventId);
        this.ackedIds.add(ev.eventId);
      }
      await this.persistAckedIds(first.session.studyId || this.studyId);
      flushedCount += batchEvents.length;
    }

    return { flushedCount, remainingCount: this.queue.length };
  }
}
