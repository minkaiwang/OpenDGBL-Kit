# OpenDGBL-Kit · MVP Architecture & Schema Specification (v0.1)

## 1. Monorepo Layout (Target)

```text
OpenDGBL-Kit/
├── AGENTS.md
├── PROJECT_STATE.md
├── package.json              # pnpm workspace root scripts
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── docs/
│   └── ARCHITECTURE_MVP.md   # this spec
├── packages/                 # M1 scope (zero runtime deps, pure TS)
│   ├── core/                 # @opendgbl/core: schema, logger, condition router, storage, PII redaction
│   ├── scaffold/             # @opendgbl/scaffold: LLM scaffolding middleware, spoiler guardrails, fidelity audit
│   └── exporters/            # @opendgbl/exporters: SPSS/R, LSA, ENA, OpenGameData, xAPI-SG, anonymized bundle
├── apps/                     # M2 scope
│   └── inspector/            # Local-only log inspector, PII audit & one-click exporter
├── examples/                 # M2–M3 scope
│   └── microgame-demo/
├── bridges/                  # M2 scope
│   └── godot-html5/
└── ai/                       # M2 scope
    └── llms.txt
```

---

## 2. Core Data Contract (`@opendgbl/core`)

All events within one play session share a **single monotonic timeline** (`seq: number`, `timestampMs: number`, `elapsedMs: number`), uniting gameplay actions, survey anchors, experimental arm state, and AI scaffolding decisions.

### 2.1 Study & Session Context
```ts
export type ExperimentalArm = 'control' | 'static_hint' | 'llm_adaptive' | (string & {});

export interface StudyConfig {
  studyId: string;
  gameId: string;
  gameVersion: string;
  schemaVersion: '0.1.0';
  arms: ExperimentalArm[];
  assignmentStrategy?: 'random' | 'deterministic_hash' | 'blocked';
  /** Optional mapping from raw eventType/action to analytical behavior codes (used by LSA & ENA) */
  codingMap?: Record<string, string[]>;
  /** Custom regex/function PII scrubbers merged with built-in scrubbers */
  piiRules?: PIIRule[];
}

export interface SessionContext {
  sessionId: string;
  /** Always pseudonymized, never raw real name or student ID */
  subjectId: string;
  studyId: string;
  gameId: string;
  gameVersion: string;
  arm: ExperimentalArm;
  startedAtIso: string;
  endedAtIso?: string;
  locale?: string;
  metadata?: Record<string, string | number | boolean>;
}
```

### 2.2 Unified Timeline Record (`TimelineEvent`)
```ts
export type EventCategory =
  | 'session'      // session_start, session_end, consent_recorded
  | 'gameplay'     // level_start, action, attempt, puzzle_solved, error, resource_view
  | 'survey'       // pretest_score, posttest_score, flow_item, cognitive_load_item
  | 'scaffold'     // scaffold_requested, scaffold_delivered, scaffold_blocked, scaffold_adopted
  | 'fidelity';    // protocol_deviation, fallback_triggered, offline_buffered

export interface TimelineEvent {
  eventId: string;
  sessionId: string;
  subjectId: string;
  arm: ExperimentalArm;
  seq: number;                 // strictly increasing 1, 2, 3...
  timestampMs: number;         // Unix epoch ms
  elapsedMs: number;           // ms since session start
  category: EventCategory;
  eventType: string;           // e.g. 'attempt_submit', 'hint_requested', 'scaffold_delivered'
  levelId?: string;            // maps to ENA Conversation / task unit
  stanzaId?: string;           // optional fine-grained window grouping for ENA
  behaviorCodes?: string[];    // explicit or auto-mapped analytical codes for LSA/ENA
  payload: Record<string, unknown>;
  /** Attached when category === 'scaffold' or 'fidelity' */
  scaffoldAudit?: ScaffoldAuditRecord;
}
```

### 2.3 Intervention Fidelity & Scaffolding Audit (`@opendgbl/scaffold`)
First-class structured audit record solving LLM-DGBL reproducibility and fidelity tracking:

```ts
export type GuardrailAction = 'pass' | 'redact' | 'rewrite' | 'block_fallback';

export interface GuardrailFinding {
  ruleId: string;              // e.g. 'spoiler_exact_answer', 'spoiler_numeric_leak', 'max_length', 'pii_leak'
  severity: 'info' | 'warn' | 'block';
  matchedExcerpt?: string;     // redacted preview, never leaking PII
  message: string;
}

export interface ScaffoldAuditRecord {
  requestId: string;
  arm: ExperimentalArm;
  triggerType: 'learner_initiated' | 'system_adaptive' | 'scheduled_hint';
  /** Frozen prompt & model provenance for reproducibility */
  promptTemplateId: string;
  promptHash: string;          // SHA-256 (Web Crypto) or deterministic FNV fallback
  modelId: string;             // e.g. 'static-bank-v1', 'gpt-4o-mini-2024-07-18', 'mock-tutor'
  modelParams?: { temperature?: number; maxTokens?: number; seed?: number };
  /** Learner prompt & tutor output (PII-scrubbed on export) */
  learnerInput?: string;
  rawResponse?: string;        // omitted in public export bundle unless explicitly opted in
  deliveredResponse: string;
  /** Spoiler & pedagogy guardrails */
  guardrailAction: GuardrailAction;
  guardrailFindings: GuardrailFinding[];
  fallbackUsed: boolean;
  latencyMs: number;
  tokenUsage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
  /** Pedagogical compliance indicators */
  intendedScaffoldLevel?: number; // e.g., 1=metacognitive prompt, 2=conceptual cue, 3=worked example
  actualScaffoldLevel?: number;
}
```

---

## 3. Package Responsibilities for M1

### 3.1 `packages/core` (`@opendgbl/core`)
- **`OpenDGBLClient`**:
  - `init(config)` / `startSession({ subjectSeed?, forcedArm?, metadata? })` / `endSession()`
  - `assignArm()`: deterministic hash (reproducible across reloads), uniform random, or balanced blocked assignment.
  - `logGameplay(eventType, payload, opts?)`
  - `logSurvey(phase: 'pre' | 'mid' | 'post', instrumentId, scoresOrItems, opts?)`
  - `logScaffold(eventType, audit, payload?, opts?)`
  - `logFidelity(eventType, payload, opts?)`
  - Auto-populates `seq`, `timestampMs`, `elapsedMs`, `behaviorCodes` (via `codingMap`).
- **Storage Adapters (`StorageAdapter`)**:
  - `MemoryStorageAdapter` (for Node/Vitest & ephemeral sessions)
  - `IndexedDBStorageAdapter` (browser local-first offline store; gracefully degrades if `indexedDB` is unavailable)
  - Optional `SyncTransport` interface (fire-and-forget batch queue with offline retry buffer; no backend required to run).
- **Pseudonymization & PII Scrubber (`privacy.ts`)**:
  - Deterministic salted pseudonym generator (`pseudonymizeSubject(rawId, studySalt)` -> `subj_xxxxxxxx`).
  - Built-in PII redactor for emails, phone numbers (international + CN 11-digit mobile), CN/US-like ID patterns, and explicit self-introduction patterns (`my name is ...` / `我叫...`) + extensible custom rules, returning both redacted text and a `PIIRedactionReport`.

### 3.2 `packages/scaffold` (`@opendgbl/scaffold`)
- **`ScaffoldEngine`**:
  - Unified entry `requestScaffold(ctx: ScaffoldContext)` that routes strictly by `session.arm`:
    - `control`: logs request/suppression cleanly, returns neutral control acknowledgement (`delivered: false` or configured neutral message), ensures zero unintended AI leakage.
    - `static_hint`: pulls deterministic progressive hint from registered hint bank (`hintLevel` 1..N) with full audit record.
    - `llm_adaptive`: builds versioned prompt, computes `promptHash`, calls pluggable `LLMProvider` (ships with `MockLLMProvider` + `OpenAICompatibleProvider` using standard browser `fetch`), runs **Spoiler & Pedagogy Guardrail Pipeline**, falls back safely to static hint on timeout/network failure/blocked spoiler, and logs both `scaffold` event and `fidelity` event when fallback or violation occurs.
- **Built-in Guardrails (`guardrails.ts`)**:
  - `createSpoilerGuardrail({ forbiddenAnswers, forbiddenPatterns, maxDirectAnswerOverlap })`: catches direct answer leakage (case-insensitive, punctuation-normalized, number/formula exact match) and rewrites or triggers `block_fallback`.
  - `createLengthAndToneGuardrail({ maxChars, requireQuestionPrompt? })`: checks concise Socratic guidance constraints.
  - `createPIIGuardrail()`: prevents learner PII from being echoed back or logged unsanitized.
- **`computeFidelitySummary(events)`**:
  - Produces session/study-level Intervention Fidelity metrics: arm adherence rate, guardrail trigger rate, spoiler block rate, fallback rate, mean scaffold latency, prompt/model version drift check.

### 3.3 `packages/exporters` (`@opendgbl/exporters`)
All exporters are pure functions accepting `SessionRecord[]` (`{ session: SessionContext; events: TimelineEvent[] }`) and returning deterministic strings/objects ready for browser Blob download or Node file write:
1. **`exportSPSSWideCSV(sessions, options?)`**:
   - One row per `subjectId` (or per `subjectId x levelId` when `granularity: 'level'`).
   - Columns: `subject_id, session_id, study_id, arm, duration_ms, total_events, gameplay_events, attempt_count, correct_count, accuracy_rate, scaffold_requests, scaffold_delivered, spoiler_blocks, fallback_count, fidelity_adherence_rate`, plus flattened pre/mid/post survey scores (e.g., `pre_knowledge`, `post_knowledge`, `gain_knowledge`).
2. **`exportLSASequence(sessions, options?)`**:
   - Returns `{ csv, gseqSds, transitionMatrix }`:
     - Ordered state sequence table (`subject_id, arm, seq_index, level_id, timestamp_ms, elapsed_ms, code`).
     - GSEQ-compatible `.sds` text block (`%` header + coded streams per session/arm).
     - Built-in lag-1 transition count matrix & Bakeman-Quera adjusted residual ($z$-score) calculator for immediate sanity verification!
3. **`exportENAStanzaCSV(sessions, options?)`**:
   - Standard ENA table: `Unit` columns (`arm`, `subject_id`), `Conversation` columns (`session_id`, `level_id`), `line_index`, `timestamp_ms`, followed by binary `0`/`1` columns for every code in the codebook (sorted deterministically) — directly importable into `rENA` and ENA Web Tool.
4. **`exportOpenGameDataJSONL(sessions)`**:
   - Line-delimited JSON mapped to OpenGameData core event fields (`app_id`, `app_version`, `session_id`, `user_id`, `event_name`, `timestamp`, `event_sequence_index`, `event_data`, `game_state`), preserving scaffold audit inside `event_data`.
5. **`exportXAPISGStatements(sessions)`**:
   - JSON array of xAPI Serious Games (`xAPI-SG`) compliant statements (`actor`, `verb`, `object`, `result`, `context`, `timestamp`).
6. **`exportAnonymizedBundle(sessions, options?)`**:
   - Runs mandatory PII scrub pass across all free-text fields, strips `rawResponse` by default, attaches `manifest` (`schemaVersion`, `exportedAtIso`, `sessionCount`, `armCounts`, `fidelitySummary`, `piiRedactionCount`, `reproducibilityHashes`).

---

## 4. Quality & Verification Criteria (M1)
- Strict TypeScript compilation (`tsc --noEmit`) with zero `any` leaks in public APIs.
- Comprehensive Vitest suite including an **End-to-End Simulated Classroom Experiment** ($N=30$ simulated students across 3 arms: `control`, `static_hint`, `llm_adaptive`, including deliberate spoiler-leaking mock LLM responses, offline fallback, and injected PII strings) asserting:
  - Zero PII survives `exportAnonymizedBundle`.
  - Spoiler-leaking LLM responses are intercepted (`block_fallback`) and recorded in `FidelitySummary`.
  - SPSS wide CSV, LSA CSV + GSEQ `.sds` + lag-1 $z$-score matrix, ENA binary CSV, OpenGameData JSONL, and xAPI-SG JSON all parse cleanly and satisfy structural invariants.
