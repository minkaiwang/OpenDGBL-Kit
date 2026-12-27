import { ArmAssigner } from './assignment.js';
import { generateId } from './hash.js';
import {
  isPseudonymizedSubjectId,
  pseudonymizeSubject,
  pseudonymizeSubjectSha256,
} from './privacy.js';
import { IndexedDBStorageAdapter, OfflineSyncQueue } from './storage.js';
import type {
  BrowserLifecycleTarget,
  EventCategory,
  ExperimentalArm,
  LogEventOptions,
  ScaffoldAuditRecord,
  SessionContext,
  SessionRecord,
  StartSessionOptions,
  StorageAdapter,
  StudyConfig,
  SubjectPseudonymizationAlgorithm,
  SurveyPhase,
  SurveyScores,
  TimelineEvent,
} from './types.js';

interface WebLockManagerLike {
  request<T>(name: string, callback: () => Promise<T> | T): Promise<T>;
}

const sessionWriteQueues = new WeakMap<StorageAdapter, Map<string, Promise<void>>>();

function getWebLockManager(): WebLockManagerLike | null {
  try {
    const nav =
      typeof globalThis !== 'undefined'
        ? (globalThis as unknown as { navigator?: { locks?: WebLockManagerLike } }).navigator
        : undefined;
    if (nav?.locks && typeof nav.locks.request === 'function') {
      return nav.locks;
    }
  } catch {
    // Restricted context where accessing navigator.locks is disallowed
  }
  return null;
}

async function runWithSessionLock<T>(
  storage: StorageAdapter,
  sessionId: string,
  useWebLocks: boolean,
  task: () => Promise<T>,
): Promise<T> {
  let bySession = sessionWriteQueues.get(storage);
  if (!bySession) {
    bySession = new Map<string, Promise<void>>();
    sessionWriteQueues.set(storage, bySession);
  }

  const prev = bySession.get(sessionId) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tail = prev.then(() => current);
  bySession.set(sessionId, tail);

  await prev;

  try {
    if (useWebLocks) {
      const locks = getWebLockManager();
      if (locks) {
        let callbackEntered = false;
        try {
          return await locks.request(`opendgbl:session:${sessionId}`, async () => {
            callbackEntered = true;
            return task();
          });
        } catch (err) {
          if (callbackEntered) {
            throw err;
          }
          // Fall back cleanly to the in-process mutex if Web Locks rejected acquisition (e.g. SecurityError)
        }
      }
    }
    return await task();
  } finally {
    release();
    if (bySession.get(sessionId) === tail) {
      bySession.delete(sessionId);
    }
  }
}

/**
 * Core browser/headless SDK client for OpenDGBL-Kit.
 * Maintains a strictly monotonic unified timeline across gameplay, surveys,
 * GenAI scaffolding events, and intervention fidelity records.
 */
export class OpenDGBLClient {
  private config: StudyConfig;
  private storage: StorageAdapter;
  private assigner: ArmAssigner;
  private syncQueue: OfflineSyncQueue | null;
  private clock: () => number;
  private rng?: () => number;

  private currentSession: SessionContext | null = null;
  private sessionStartMs = 0;
  private seq = 0;
  private recordingOfflineEvent = false;
  private usingDefaultStudySalt = false;

  constructor(config: StudyConfig) {
    this.config = config;
    this.clock = config.clock ?? (() => Date.now());
    this.rng = config.rng;
    this.storage = config.storage ?? new IndexedDBStorageAdapter();
    this.usingDefaultStudySalt = !config.subjectSalt || config.subjectSalt === config.studyId;
    this.assigner = new ArmAssigner({
      studyId: config.studyId,
      arms: config.arms,
      strategy: config.assignmentStrategy,
      blockSize: config.blockSize,
      roster: config.roster,
      rng: config.rng,
    });
    this.syncQueue = this.buildSyncQueue(config);
  }

  /** Static initializer for ergonomic setup (`OpenDGBLClient.init(config)`). */
  static init(config: StudyConfig): OpenDGBLClient {
    return new OpenDGBLClient(config);
  }

  /** Re-initializes this client instance with a new `StudyConfig`. */
  init(config: StudyConfig): this {
    this.config = config;
    this.clock = config.clock ?? (() => Date.now());
    this.rng = config.rng;
    this.storage = config.storage ?? new IndexedDBStorageAdapter();
    this.usingDefaultStudySalt = !config.subjectSalt || config.subjectSalt === config.studyId;
    this.assigner = new ArmAssigner({
      studyId: config.studyId,
      arms: config.arms,
      strategy: config.assignmentStrategy,
      blockSize: config.blockSize,
      roster: config.roster,
      rng: config.rng,
    });
    this.syncQueue = this.buildSyncQueue(config);
    this.currentSession = null;
    this.sessionStartMs = 0;
    this.seq = 0;
    return this;
  }

  /**
   * Returns true when `StudyConfig.subjectSalt` was omitted (or equal to public `studyId`).
   * Researchers passing real school IDs should configure a private `subjectSalt` or
   * enable `rePseudonymizeOnExport` in `exportAnonymizedBundle`.
   */
  isUsingDefaultStudySalt(): boolean {
    return this.usingDefaultStudySalt;
  }

  private buildSyncQueue(config: StudyConfig): OfflineSyncQueue | null {
    if (!config.syncTransport) {
      return null;
    }
    return new OfflineSyncQueue({
      transport: config.syncTransport,
      studyId: config.studyId,
      batchSize: config.syncBatchSize,
      syncStateStore: config.syncStateStore,
      maxRetries: config.syncMaxRetries,
      retryBaseDelayMs: config.syncRetryBaseDelayMs,
      sleepFn: config.syncSleepFn,
      onSyncFailure: (error, bufferedCount) => {
        if (!this.recordingOfflineEvent && this.currentSession) {
          this.recordingOfflineEvent = true;
          void this.recordInternalEvent(
            'fidelity',
            'offline_buffered',
            { error, bufferedCount },
            undefined,
            undefined,
            false,
          ).finally(() => {
            this.recordingOfflineEvent = false;
          });
        }
      },
    });
  }

  private getPseudonymizationAlgorithm(): SubjectPseudonymizationAlgorithm {
    return this.config.pseudonymization ?? 'fnv1a';
  }

  private async resolveSubjectIdAsync(rawSeedOrId: string): Promise<string> {
    if (isPseudonymizedSubjectId(rawSeedOrId)) {
      return rawSeedOrId;
    }
    const salt = this.config.subjectSalt ?? this.config.studyId;
    if (this.getPseudonymizationAlgorithm() === 'sha256') {
      return pseudonymizeSubjectSha256(rawSeedOrId, salt);
    }
    return pseudonymizeSubject(rawSeedOrId, salt);
  }

  getConfig(): Readonly<StudyConfig> {
    return this.config;
  }

  getStorage(): StorageAdapter {
    return this.storage;
  }

  getCurrentSession(): SessionContext | null {
    return this.currentSession ? { ...this.currentSession } : null;
  }

  /**
   * Assigns an experimental arm synchronously for a subject identifier or offline roster entry code.
   * Accepts either an already-pseudonymized `subj_...` ID or a raw seed (pseudonymized via FNV-1a).
   * When `StudyConfig.pseudonymization === 'sha256'`, prefer `assignArmAsync()`.
   */
  assignArm(subjectSeedOrId: string, forcedArm?: ExperimentalArm): ExperimentalArm {
    const subjectId = isPseudonymizedSubjectId(subjectSeedOrId)
      ? subjectSeedOrId
      : pseudonymizeSubject(subjectSeedOrId, this.config.subjectSalt ?? this.config.studyId);
    return this.assigner.assign(subjectId, forcedArm, subjectSeedOrId);
  }

  /**
   * Assigns an experimental arm asynchronously while honoring `StudyConfig.pseudonymization`
   * (`'sha256'` Web Crypto or `'fnv1a'`).
   */
  async assignArmAsync(
    subjectSeedOrId: string,
    forcedArm?: ExperimentalArm,
  ): Promise<ExperimentalArm> {
    const subjectId = await this.resolveSubjectIdAsync(subjectSeedOrId);
    return this.assigner.assign(subjectId, forcedArm, subjectSeedOrId);
  }

  /**
   * Starts a new play session, persists it locally, and records the `session_start` timeline event.
   */
  async startSession(options?: StartSessionOptions): Promise<SessionContext> {
    const nowMs = this.clock();
    const rawSeed = options?.subjectSeed ?? generateId('seed', this.rng);
    const pseudonymizationAlgorithm = this.getPseudonymizationAlgorithm();
    const subjectId = await this.resolveSubjectIdAsync(rawSeed);

    const arm = this.assigner.assign(subjectId, options?.forcedArm, rawSeed);
    const sessionId = options?.sessionId ?? generateId('sess', this.rng);

    const session: SessionContext = {
      sessionId,
      subjectId,
      studyId: this.config.studyId,
      gameId: this.config.gameId,
      gameVersion: this.config.gameVersion,
      arm,
      startedAtIso: new Date(nowMs).toISOString(),
      ...(options?.locale !== undefined ? { locale: options.locale } : {}),
      ...(options?.metadata !== undefined ? { metadata: { ...options.metadata } } : {}),
    };

    this.currentSession = session;
    this.sessionStartMs = nowMs;
    this.seq = 0;

    await this.storage.saveSession(session);
    await this.recordInternalEvent('session', 'session_start', {
      schemaVersion: this.config.schemaVersion,
      arm,
      forcedArm: options?.forcedArm !== undefined,
      usingDefaultStudySalt: this.usingDefaultStudySalt,
      pseudonymizationAlgorithm,
    });

    return { ...session };
  }

  /**
   * Resumes a persisted session from local storage after an offline reload or interruption,
   * restoring the monotonic `seq` counter and session start clock.
   */
  async resumeSession(sessionId: string): Promise<SessionContext | null> {
    const record = await this.storage.getSessionRecord(sessionId);
    if (!record) {
      return null;
    }
    this.currentSession = { ...record.session };
    const parsedStart = Date.parse(record.session.startedAtIso);
    this.sessionStartMs = Number.isNaN(parsedStart) ? this.clock() : parsedStart;
    this.seq = record.events.reduce((maxSeq, ev) => Math.max(maxSeq, ev.seq), 0);
    return { ...this.currentSession };
  }

  /**
   * Ends the active session, records `session_end`, persists `endedAtIso`, and flushes any pending sync queue.
   */
  async endSession(payload: Record<string, unknown> = {}): Promise<SessionContext> {
    const session = this.requireActiveSession();
    const nowMs = this.clock();
    const endedSession: SessionContext = {
      ...session,
      endedAtIso: new Date(nowMs).toISOString(),
    };
    this.currentSession = endedSession;
    await this.storage.saveSession(endedSession);
    await this.recordInternalEvent(
      'session',
      'session_end',
      {
        ...payload,
        durationMs: Math.max(0, nowMs - this.sessionStartMs),
      },
      { timestampMs: nowMs },
    );
    if (this.syncQueue) {
      await this.syncQueue.flush();
    }
    return { ...endedSession };
  }

  /** Logs a gameplay action/state event on the unified timeline. */
  async logGameplay(
    eventType: string,
    payload: Record<string, unknown> = {},
    opts?: LogEventOptions,
  ): Promise<TimelineEvent> {
    return this.recordInternalEvent('gameplay', eventType, payload, opts);
  }

  /**
   * Logs a pre-, mid-, or post-test survey or psychometric instrument measurement.
   * Accepts either a single numeric score or a key-value map of subscales/items.
   */
  async logSurvey(
    phase: SurveyPhase,
    instrumentId: string,
    scoresOrItems: number | SurveyScores,
    opts?: LogEventOptions,
  ): Promise<TimelineEvent> {
    const values: SurveyScores =
      typeof scoresOrItems === 'number' ? { score: scoresOrItems } : { ...scoresOrItems };
    return this.recordInternalEvent(
      'survey',
      `${phase}_${instrumentId}`,
      {
        phase,
        instrumentId,
        values,
      },
      opts,
    );
  }

  /** Logs an AI/static/control scaffolding event with its structured audit record. */
  async logScaffold(
    eventType: string,
    audit: ScaffoldAuditRecord,
    payload: Record<string, unknown> = {},
    opts?: LogEventOptions,
  ): Promise<TimelineEvent> {
    return this.recordInternalEvent('scaffold', eventType, payload, opts, audit);
  }

  /** Logs an intervention fidelity event (fallback, protocol deviation, offline buffering). */
  async logFidelity(
    eventType: string,
    payload: Record<string, unknown> = {},
    opts?: LogEventOptions & { scaffoldAudit?: ScaffoldAuditRecord },
  ): Promise<TimelineEvent> {
    return this.recordInternalEvent('fidelity', eventType, payload, opts, opts?.scaffoldAudit);
  }

  async getEvents(sessionId?: string): Promise<TimelineEvent[]> {
    const targetId = sessionId ?? this.currentSession?.sessionId;
    if (!targetId) {
      return [];
    }
    return this.storage.getEvents(targetId);
  }

  async getSessionRecord(sessionId?: string): Promise<SessionRecord | null> {
    const targetId = sessionId ?? this.currentSession?.sessionId;
    if (!targetId) {
      return null;
    }
    return this.storage.getSessionRecord(targetId);
  }

  async listSessionRecords(): Promise<SessionRecord[]> {
    return this.storage.listSessionRecords(this.config.studyId);
  }

  async flushSync(): Promise<{ flushedCount: number; remainingCount: number }> {
    if (!this.syncQueue) {
      return { flushedCount: 0, remainingCount: 0 };
    }
    return this.syncQueue.flush();
  }

  /**
   * Rehydrates unsynced local storage events into the offline sync queue while skipping
   * event IDs already persisted as acknowledged in `syncStateStore`.
   */
  async rehydrateSyncQueue(): Promise<number> {
    if (!this.syncQueue) {
      return 0;
    }
    return this.syncQueue.rehydratePendingFromStorage(this.storage, this.config.studyId);
  }

  /**
   * Attaches browser lifecycle handlers (`pagehide`, `visibilitychange` when `hidden`,
   * and `online`) to trigger non-blocking `flushSync()` calls. Safe no-op in non-DOM
   * environments unless a custom `target` is supplied. Returns an idempotent `detach()` cleanup.
   */
  attachBrowserLifecycleHandlers(target?: BrowserLifecycleTarget): () => void {
    const triggerFlush = (): void => {
      void this.flushSync().catch(() => undefined);
    };

    if (target) {
      const onPageHide = (): void => triggerFlush();
      const onOnline = (): void => triggerFlush();
      const onVisibilityChange = (): void => {
        if (target.visibilityState === 'hidden') {
          triggerFlush();
        }
      };

      target.addEventListener('pagehide', onPageHide);
      target.addEventListener('visibilitychange', onVisibilityChange);
      target.addEventListener('online', onOnline);

      let detached = false;
      return () => {
        if (detached) {
          return;
        }
        detached = true;
        target.removeEventListener('pagehide', onPageHide);
        target.removeEventListener('visibilitychange', onVisibilityChange);
        target.removeEventListener('online', onOnline);
      };
    }

    const cleanups: Array<() => void> = [];
    const globalObj =
      typeof globalThis !== 'undefined'
        ? (globalThis as unknown as {
            window?: BrowserLifecycleTarget;
            document?: BrowserLifecycleTarget;
          })
        : undefined;

    const win = globalObj?.window;
    if (win && typeof win.addEventListener === 'function' && typeof win.removeEventListener === 'function') {
      const onPageHide = (): void => triggerFlush();
      const onOnline = (): void => triggerFlush();
      win.addEventListener('pagehide', onPageHide);
      win.addEventListener('online', onOnline);
      cleanups.push(() => {
        win.removeEventListener('pagehide', onPageHide);
        win.removeEventListener('online', onOnline);
      });
    }

    const doc = globalObj?.document;
    if (doc && typeof doc.addEventListener === 'function' && typeof doc.removeEventListener === 'function') {
      const onVisibilityChange = (): void => {
        if (doc.visibilityState === 'hidden') {
          triggerFlush();
        }
      };
      doc.addEventListener('visibilitychange', onVisibilityChange);
      cleanups.push(() => {
        doc.removeEventListener('visibilitychange', onVisibilityChange);
      });
    }

    let detached = false;
    return () => {
      if (detached) {
        return;
      }
      detached = true;
      for (const fn of cleanups) {
        fn();
      }
    };
  }

  getPendingSyncCount(): number {
    return this.syncQueue?.getPendingCount() ?? 0;
  }

  private requireActiveSession(): SessionContext {
    if (!this.currentSession) {
      throw new Error('No active OpenDGBL session. Call startSession() or resumeSession() first.');
    }
    return this.currentSession;
  }

  private resolveBehaviorCodes(
    category: EventCategory,
    eventType: string,
    explicit?: string[],
  ): string[] | undefined {
    const map = this.config.codingMap;
    const mappedByCategory = map?.[`${category}:${eventType}`] ?? [];
    const mappedByType = map?.[eventType] ?? [];
    const combined = [...(explicit ?? []), ...mappedByCategory, ...mappedByType];
    if (combined.length === 0) {
      return undefined;
    }
    const deduped: string[] = [];
    for (const code of combined) {
      if (!deduped.includes(code)) {
        deduped.push(code);
      }
    }
    return deduped;
  }

  private async recordInternalEvent(
    category: EventCategory,
    eventType: string,
    payload: Record<string, unknown>,
    opts?: LogEventOptions,
    scaffoldAudit?: ScaffoldAuditRecord,
    enqueueSync = true,
  ): Promise<TimelineEvent> {
    const session = this.requireActiveSession();
    const enableCrossTabLock = this.config.enableCrossTabLock ?? true;

    const event = await runWithSessionLock(
      this.storage,
      session.sessionId,
      enableCrossTabLock,
      async () => {
        if (enableCrossTabLock) {
          const maxPersistedSeq =
            typeof this.storage.getMaxSeq === 'function'
              ? await this.storage.getMaxSeq(session.sessionId)
              : (await this.storage.getEvents(session.sessionId)).reduce(
                  (maxSeq, ev) => Math.max(maxSeq, ev.seq),
                  0,
                );
          if (maxPersistedSeq > this.seq) {
            this.seq = maxPersistedSeq;
          }
        }

        const timestampMs = opts?.timestampMs ?? this.clock();
        const elapsedMs = Math.max(0, timestampMs - this.sessionStartMs);
        this.seq += 1;

        const behaviorCodes = this.resolveBehaviorCodes(category, eventType, opts?.behaviorCodes);

        const createdEvent: TimelineEvent = {
          eventId: generateId('evt', this.rng),
          sessionId: session.sessionId,
          subjectId: session.subjectId,
          arm: session.arm,
          seq: this.seq,
          timestampMs,
          elapsedMs,
          category,
          eventType,
          ...(opts?.levelId !== undefined ? { levelId: opts.levelId } : {}),
          ...(opts?.stanzaId !== undefined ? { stanzaId: opts.stanzaId } : {}),
          ...(behaviorCodes !== undefined ? { behaviorCodes } : {}),
          payload: { ...payload },
          ...(scaffoldAudit !== undefined ? { scaffoldAudit } : {}),
        };

        await this.storage.appendEvent(createdEvent);
        return createdEvent;
      },
    );

    if (enqueueSync && this.syncQueue) {
      this.syncQueue.enqueue(session, event);
      await this.syncQueue.maybeFlush();
    }

    return event;
  }
}

/** Convenience factory matching `OpenDGBLClient.init(config)`. */
export function createOpenDGBLClient(config: StudyConfig): OpenDGBLClient {
  return OpenDGBLClient.init(config);
}
