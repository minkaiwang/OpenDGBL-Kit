export {
  SCHEMA_VERSION,
  type AssignmentStrategy,
  type BrowserLifecycleTarget,
  type EventCategory,
  type ExperimentalArm,
  type GuardrailAction,
  type GuardrailFinding,
  type GuardrailSeverity,
  type LogEventOptions,
  type PIIRedactionHit,
  type PIIRedactionReport,
  type PIIRule,
  type ScaffoldAuditRecord,
  type ScaffoldModelParams,
  type ScaffoldTokenUsage,
  type ScaffoldTriggerType,
  type SchemaVersion,
  type SessionContext,
  type SessionMetadataValue,
  type SessionRecord,
  type StartSessionOptions,
  type StorageAdapter,
  type StudyConfig,
  type SubjectPseudonymizationAlgorithm,
  type SurveyPhase,
  type SurveyScores,
  type SurveyValue,
  type SyncBatchPayload,
  type SyncBatchResult,
  type SyncStateStore,
  type SyncTransport,
  type TimelineEvent,
} from './types.js';

export {
  deterministicUuid,
  fnv1a32,
  fnv1aHex,
  generateId,
  sha256Hex,
} from './hash.js';

export {
  BUILTIN_PII_RULES,
  detectPII,
  isPseudonymizedSubjectId,
  pseudonymizeSubject,
  pseudonymizeSubjectSha256,
  redactPII,
  scrubObjectPII,
  type RedactPIIResult,
  type ScrubObjectOptions,
} from './privacy.js';

export {
  ArmAssigner,
  assignArmDeterministic,
  generateBalancedRoster,
  parseRosterCSV,
  type ArmAssignerOptions,
  type BalancedRoster,
  type GenerateBalancedRosterOptions,
  type RosterEntry,
} from './assignment.js';

export {
  createLocalStorageSyncStateStore,
  createMemorySyncStateStore,
  IndexedDBStorageAdapter,
  MemoryStorageAdapter,
  OfflineSyncQueue,
  type IndexedDBStorageOptions,
  type LocalStorageSyncStateStoreOptions,
  type OfflineSyncQueueOptions,
  type SerializedStorageSnapshot,
} from './storage.js';

export {
  createHttpSyncTransport,
  type FetchLike,
  type HttpSyncTransportOptions,
} from './transport.js';

export { createOpenDGBLClient, OpenDGBLClient } from './client.js';
