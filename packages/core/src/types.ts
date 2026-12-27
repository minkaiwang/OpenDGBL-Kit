/**
 * OpenDGBL-Kit Core Data Contract (v0.1.0).
 * All public types are strictly typed with zero `any` usage.
 */

export const SCHEMA_VERSION = '0.1.0' as const;

export type SchemaVersion = typeof SCHEMA_VERSION;

export type ExperimentalArm = 'control' | 'static_hint' | 'llm_adaptive' | (string & {});

export type AssignmentStrategy = 'random' | 'deterministic_hash' | 'blocked';

export type EventCategory = 'session' | 'gameplay' | 'survey' | 'scaffold' | 'fidelity';

export type SurveyPhase = 'pre' | 'mid' | 'post' | 'delayed';

export type SubjectPseudonymizationAlgorithm = 'fnv1a' | 'sha256';

export type GuardrailAction = 'pass' | 'redact' | 'rewrite' | 'block_fallback';

export type GuardrailSeverity = 'info' | 'warn' | 'block';

export type ScaffoldTriggerType = 'learner_initiated' | 'system_adaptive' | 'scheduled_hint';

export interface GuardrailFinding {
  ruleId: string;
  severity: GuardrailSeverity;
  /** Redacted preview only; never contains raw PII. */
  matchedExcerpt?: string;
  message: string;
}

export interface ScaffoldModelParams {
  temperature?: number;
  maxTokens?: number;
  seed?: number;
}

export interface ScaffoldTokenUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

export interface ScaffoldAuditRecord {
  requestId: string;
  arm: ExperimentalArm;
  triggerType: ScaffoldTriggerType;
  /** Frozen prompt & model provenance for reproducibility. */
  promptTemplateId: string;
  promptHash: string;
  modelId: string;
  modelParams?: ScaffoldModelParams;
  /** Learner prompt & tutor output (PII-scrubbed on export). */
  learnerInput?: string;
  /** Omitted in public export bundle unless explicitly opted in. */
  rawResponse?: string;
  deliveredResponse: string;
  /** Spoiler & pedagogy guardrails. */
  guardrailAction: GuardrailAction;
  guardrailFindings: GuardrailFinding[];
  fallbackUsed: boolean;
  latencyMs: number;
  tokenUsage?: ScaffoldTokenUsage;
  /** Pedagogical compliance indicators (e.g., 1=metacognitive, 2=conceptual, 3=worked example). */
  intendedScaffoldLevel?: number;
  actualScaffoldLevel?: number;
}

export interface PIIRule {
  id: string;
  description?: string;
  replacement: string;
  pattern?: RegExp;
  redact?: (input: string) => { text: string; count: number };
}

export interface PIIRedactionHit {
  ruleId: string;
  count: number;
}

export interface PIIRedactionReport {
  totalRedactions: number;
  hits: PIIRedactionHit[];
  redactedFields: string[];
}

export type SessionMetadataValue = string | number | boolean;

export type SurveyValue = number | string | boolean;

export type SurveyScores = Record<string, SurveyValue>;

export interface SessionContext {
  sessionId: string;
  /** Always pseudonymized (`subj_...`), never a raw real name or student ID. */
  subjectId: string;
  studyId: string;
  gameId: string;
  gameVersion: string;
  arm: ExperimentalArm;
  startedAtIso: string;
  endedAtIso?: string;
  locale?: string;
  metadata?: Record<string, SessionMetadataValue>;
}

export interface TimelineEvent {
  eventId: string;
  sessionId: string;
  subjectId: string;
  arm: ExperimentalArm;
  /** Strictly increasing per session: 1, 2, 3, ... */
  seq: number;
  /** Unix epoch milliseconds. */
  timestampMs: number;
  /** Milliseconds elapsed since session start. */
  elapsedMs: number;
  category: EventCategory;
  eventType: string;
  /** Maps to ENA Conversation / task unit. */
  levelId?: string;
  /** Optional fine-grained window grouping for ENA. */
  stanzaId?: string;
  /** Explicit or auto-mapped analytical codes for LSA/ENA. */
  behaviorCodes?: string[];
  payload: Record<string, unknown>;
  /** Attached when category === 'scaffold' or 'fidelity'. */
  scaffoldAudit?: ScaffoldAuditRecord;
}

export interface SessionRecord {
  session: SessionContext;
  events: TimelineEvent[];
}

export interface LogEventOptions {
  levelId?: string;
  stanzaId?: string;
  behaviorCodes?: string[];
  timestampMs?: number;
}

export interface StartSessionOptions {
  /** Raw learner identifier or seed; always pseudonymized before storage. */
  subjectSeed?: string;
  /** Optional explicit arm override (e.g., for testing or protocol override). */
  forcedArm?: ExperimentalArm;
  /** Optional explicit session ID. */
  sessionId?: string;
  locale?: string;
  metadata?: Record<string, SessionMetadataValue>;
}

export interface StorageAdapter {
  saveSession(session: SessionContext): Promise<void>;
  appendEvent(event: TimelineEvent): Promise<void>;
  getSession(sessionId: string): Promise<SessionContext | null>;
  getEvents(sessionId: string): Promise<TimelineEvent[]>;
  getSessionRecord(sessionId: string): Promise<SessionRecord | null>;
  listSessions(studyId?: string): Promise<SessionContext[]>;
  listSessionRecords(studyId?: string): Promise<SessionRecord[]>;
  /** Optional O(1) fast-path returning the highest persisted `seq` for a session. */
  getMaxSeq?(sessionId: string): Promise<number> | number;
  clear?(): Promise<void>;
}

export interface SyncBatchPayload {
  session: SessionContext;
  events: TimelineEvent[];
}

export interface SyncBatchResult {
  ok: boolean;
  error?: string;
}

export interface SyncTransport {
  sendBatch(batch: SyncBatchPayload): Promise<SyncBatchResult>;
}

export interface SyncStateStore {
  loadAckedIds(studyId: string): Promise<string[]> | string[];
  saveAckedIds(studyId: string, eventIds: readonly string[]): Promise<void> | void;
}

export interface BrowserLifecycleTarget {
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
  visibilityState?: string;
}

export interface StudyConfig {
  studyId: string;
  gameId: string;
  gameVersion: string;
  schemaVersion: SchemaVersion;
  arms: ExperimentalArm[];
  assignmentStrategy?: AssignmentStrategy;
  /** Salt for deterministic subject pseudonymization (defaults to `studyId`). */
  subjectSalt?: string;
  /** Subject pseudonymization algorithm (`'fnv1a'` default for backward compatibility, or Web Crypto `'sha256'`). */
  pseudonymization?: SubjectPseudonymizationAlgorithm;
  /** Block size for `'blocked'` randomization (defaults to `arms.length`). */
  blockSize?: number;
  /** Optional pre-generated offline roster mapping entry codes (subjectSeed) directly to arms. */
  roster?: Record<string, ExperimentalArm>;
  /** Optional mapping from raw eventType (or `category:eventType`) to analytical behavior codes. */
  codingMap?: Record<string, string[]>;
  /** Custom regex/function PII scrubbers merged with built-in scrubbers. */
  piiRules?: PIIRule[];
  /** Storage adapter (defaults to IndexedDBStorageAdapter with automatic memory fallback). */
  storage?: StorageAdapter;
  /** Optional fire-and-forget batch sync transport with offline retry buffer. */
  syncTransport?: SyncTransport;
  /** Number of events per automatic sync batch (defaults to 10). */
  syncBatchSize?: number;
  /** Optional persistent watermark store recording acknowledged event IDs across reloads. */
  syncStateStore?: SyncStateStore;
  /** Optional exponential-backoff retry attempts per batch on sync failure (defaults to 0). */
  syncMaxRetries?: number;
  /** Base delay in ms for sync exponential backoff retries (defaults to 250). */
  syncRetryBaseDelayMs?: number;
  /** Injectable sleep function for deterministic sync retry testing. */
  syncSleepFn?: (ms: number) => Promise<void>;
  /**
   * Serialize per-session `seq` assignment using an in-process mutex plus Web Locks API
   * (`navigator.locks`) when available and reconcile `seq` against shared storage (defaults to `true`).
   */
  enableCrossTabLock?: boolean;
  /** Injectable clock (returns Unix epoch ms) for deterministic testing. */
  clock?: () => number;
  /** Injectable PRNG returning values in [0, 1) for deterministic testing. */
  rng?: () => number;
}
