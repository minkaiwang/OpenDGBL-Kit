# Changelog

All notable changes to **OpenDGBL-Kit** are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.5.0] - 2026-12-27

Classroom-scale resilience, formal Draft 2020-12 JSON Schemas, psychometric/qualitative depth (LSA Benjamini–Hochberg FDR, bidirectional ICR coding bridge, ENA SVD1/2 group stats, Cronbach's $\alpha$), non-STEM narrative generality, red-team Pareto evaluation, and 50,000-event real Chrome stress verification release (zero external runtime dependencies preserved across core packages, LAN collector, adapters, and Inspector; `SCHEMA_VERSION = '0.1.0'` backward-compatible).

### Added
- **Sync Scale, Zero-Dep HTTP Transport & Cross-Tab Seq Locks (M11)**:
  - Bounded `createLocalStorageSyncStateStore(keyPrefix?, { maxTrackedIds = 10000, storage? })` with FIFO sliding-window pruning and progressive halving on `QuotaExceededError`.
  - Zero-dependency `createHttpSyncTransport` (`POST` JSON, `keepalive: true` default, `X-OpenDGBL-Token`, custom headers, `AbortController` timeout, non-throwing `{ ok, error }` results for `OfflineSyncQueue`).
  - `StudyConfig.enableCrossTabLock` (default `true`), $O(1)$ `StorageAdapter.getMaxSeq?`, module-level per-`(storage, sessionId)` async mutex + Web Locks API (`navigator.locks`) with `SecurityError` fallback.
- **LSA Benjamini–Hochberg FDR & Bidirectional ICR Qualitative Coding Bridge (M11)**:
  - Zero-dependency `twoTailedNormalPValue(z)` (`< 5e-8` error vs SciPy) and `applyBenjaminiHochbergFDR(pValues)` (15-digit exact match with SciPy); added `pValue`, `qValueFdr`, `significantFdr` on `LSATransitionCell` and `fdrAlpha`, `fdrSignificantTransitions` on `LSATransitionMatrix` (excluding IPF structural diagonal zeros from the BH test family).
  - `exportCodingWorksheetCSV` (15-column PII-scrubbed, OWASP formula-defended blind dual-coder CSV excluding `rawResponse`) and pure immutable `mergeAdjudicatedCodes` (`'merge' | 'replace'`, feeding directly into LSA/ENA).
- **Formal Draft 2020-12 JSON Schemas (M11)**:
  - Added `schemas/{session-record,anonymized-bundle-manifest,opengamedata-event}.schema.json` + `schemas/README.md`, strictly validated against live SDK outputs in Vitest.
- **Zero-Dep LAN Classroom Collector & Non-STEM Narrative Dilemma Adapter (M12)**:
  - `tools/classroom-collector/server.mjs` (+ `collector.test.mjs`, `README.md`, `pnpm run collector`): Node built-ins only, solving school computer-lab reboot-card wipes with idempotent `eventId` deduplication, `X-OpenDGBL-Token` auth, and Inspector-ready `sessions_export.json`.
  - `examples/narrative-dilemma-adapter` (`111 LOC`, *River Basin Council*): non-STEM open-ended civic/ethics role-play adapter with zero numeric `forbiddenAnswers`, EN/ZH `createNarrativeRoleAndNeutralityGuardrail()` (blocks AI role-breaks & premature moralizing), and ICR → ENA round-trip test.
- **Red-Team Pareto Harness, Inspector Lazy Caching + ICR UI & 50k Chrome Stress Test (M12)**:
  - `benchmarks/llm-redteam-eval.ts` (`pnpm run benchmark:redteam`, `--mode=offline-sim | live`): 60-case bilingual adversarial red-team & boundary suite comparing Pure Tier-1 (`100%` Precision / `0%` FPR / `75%` F1) vs Pure Tier-2 vs Hybrid Two-Tier (`100%` F1 with `30%` Tier-2 invocation savings in `offline-sim`).
  - `apps/inspector`: version-keyed lazy derived caches (`getBundle`, `getLsaResult`, `getEnaResult`, `getIntegrityReport`), LSA `p` & `BH-FDR q` columns + `FDR ≤ 0.05` pill, and **Coding Worksheet (.csv)** + **Import Coded CSV** ICR UI.
  - `benchmarks/browser-stress.mjs` (`pnpm run benchmark:browser`): real headless Google Chrome (`159.0.8154.113`, `channel: 'chrome'`) 50,000-event batch stress (`exportSPSSWideCSV` `68.1 ms`, `exportLSASequence` `192.7 ms`, `computeENAAdjacencyMatrix` `108.6 ms`, `auditDatasetIntegrity` `773.2 ms`, full `exportAnonymizedBundle` `7.42 s`), `/inspector/` ICR round-trip, and CDP 6x CPU throttle on `/demo/` (`logGameplay` p50 = `0.5 ms`, p95 = `5.4 ms`, `0` browser errors).
- **Python ENA SVD1/2, Cronbach's $\alpha$, Live R CI & Threat Model (M12)**:
  - `analysis/python/run_analysis.py`: added LSA BH-FDR cross-check (`max |Δq| = 0.0`), unit-level ENA SVD1/SVD2 projection + `llm_adaptive vs control` Welch $t$ / Mann–Whitney $U$ / Hedges' $g$, and reusable `compute_cronbach_alpha` utility.
  - `.github/workflows/ci.yml`: added JSON Schema validation, collector integration test, red-team Pareto benchmark, and live R execution (`ancova_fidelity.R` & `lsa_ena_analysis.R` via `r-lib/actions/setup-r-dependencies@v2`).
  - Bumped release manifests, `CITATION.cff`, `site/index.html`, single-file browser IIFE (`OPENDGBL_KIT_VERSION = '0.5.0'`, `102.1 kB` min / `33.6 kB` gzipped), `ai/{llms.txt,skill/SKILL.md}`, `README.md`, and `docs/PAPER_BLUEPRINT.md` (with explicit **Threat Model & Security Boundary** section).

## [0.4.0] - 2026-12-27

Production-classroom resilience, longitudinal/delayed retention RCT support, and cross-engine Unity WebGL expansion release (zero external runtime dependencies preserved across all three core packages and `SCHEMA_VERSION = '0.1.0'` backward-compatible).

### Added
- **Durable Offline Sync Queue & Browser Lifecycle Flush (M9)**:
  - `SyncStateStore` interface, `createMemorySyncStateStore()`, and safe-degrading `createLocalStorageSyncStateStore(keyPrefix?)` persisting acknowledged `eventId` sync watermarks across reloads.
  - `OfflineSyncQueue.rehydratePendingFromStorage(storage, studyId)` (idempotent reload recovery), serialized in-flight flush guard, and capped exponential-backoff retries (`syncMaxRetries`, `syncRetryBaseDelayMs`, injectable `syncSleepFn`).
  - `OpenDGBLClient.rehydrateSyncQueue()` and `OpenDGBLClient.attachBrowserLifecycleHandlers(target?)` flushing cleanly on `pagehide`, hidden `visibilitychange`, and `online` transitions with idempotent `detach()`.
- **First-Class Web Crypto SHA-256 Client Pseudonymization (M9)**:
  - `StudyConfig.pseudonymization?: 'fnv1a' | 'sha256'` (default `'fnv1a'` for backward compatibility), wiring `pseudonymizeSubjectSha256` (`subj_<16-hex>`) directly into `startSession()`, adding `assignArmAsync()`, and recording `pseudonymizationAlgorithm` in `session_start.payload`.
- **Longitudinal / Delayed Post-Test Support, Subject-Level SPSS Merge & Integrity Manifest (M9)**:
  - Extended `SurveyPhase` with `'delayed'`; added `granularity: 'subject'` in `exportSPSSWideCSV` merging multi-day sessions per subject (`session_count`, `session_ids`, summed metrics, unioned `levels_completed`, weighted rates/latency, chronologically merged `pre_*`/`mid_*`/`post_*`/`delayed_*`, and automatic `gain_*`, `retention_gain_*`, `retention_change_*`).
  - Upgraded `auditDatasetIntegrity` with `hasDelayedSurvey` in `ArmAttritionMetrics` and cross-session `subjectArmConflictCount` (`severity: 'error'`, `code: 'subject_arm_conflict'`).
  - Attached compact machine-readable `integritySummary` to `AnonymizedBundleManifest` (forwarding `codingMap` from export options so mapped codebooks are audited accurately).
- **Production-Hardened `OpenAICompatibleProvider` (M9)**:
  - Added capped exponential-backoff retries (`maxRetries: 2`, `retryBaseDelayMs: 300`) for transient HTTP `429`/`500`/`502`/`503`/`504` (honoring `Retry-After`) and network `TypeError` failures with zero retries on 4xx client errors and immediate `AbortSignal` exit.
  - Added structured array-part `choices[0].message.content` parsing and `stripReasoningTags(text)` (`stripReasoningTags: true` default) stripping closed `<think>`/`<reasoning>` blocks as well as unclosed leading/trailing reasoning tags safely.
- **Zero-Dependency Unity WebGL Bridge & Godot Host Sync (M10)**:
  - New `bridges/unity-webgl/` (`Plugins/WebGL/OpenDGBLBridge.jslib`, `Scripts/OpenDGBLBridge.cs`, `opendgbl-unity-host.js`, `README.md`) with 1-to-1 symbol parity, Editor preview fallback, SHA-256 pseudonymization, `'delayed'` survey phase, lifecycle flush, and unlinkable bundle / OpenGameData `.tsv` downloads.
  - Synced `bridges/godot-html5/opendgbl-host.js` & `README.md` with `pseudonymization: 'sha256'`, `syncStateStore`, and `attachBrowserLifecycleHandlers()`.
- **Longitudinal Inspector Workbench & Photon Lab SHA-256 Upgrade (M10)**:
  - `apps/inspector`: Added SPSS `Session-Level` vs `Subject-Level Longitudinal` granularity selector (`opendgbl_spss_subject_longitudinal.csv`), 1-click `"Include Day-14 Delayed Follow-up"` longitudinal demo checkbox, `Delayed` attrition column + `subjectArmConflictCount` indicator, and **Download Integrity Report (`.md` / `.json`)** buttons (`renderIntegrityAuditMarkdown`).
  - `examples/microgame-demo`: Enabled `pseudonymization: 'sha256'` (`subj_<16-hex>`) and clean `attachBrowserLifecycleHandlers()` / `detach()` lifecycle wiring.
- **Python & R Analysis Pack Sync & v0.4.0 Release Packaging (M10)**:
  - `analysis/python/run_analysis.py`: Added Lag-2 consecutive-duplicate-collapsed LSA analysis, Pearson $\chi^2$ arm-balance check (`scipy.stats.chisquare`), and optional `manifest.integritySummary` readout (preserving `0.000000` max $|\Delta z|$ Lag-1 parity vs SDK).
  - `analysis/r/{ancova_fidelity,lsa_ena_analysis}.R`: Added optional `delayed_*` / `retention_gain_*` longitudinal retention ANCOVA detection, Pearson $\chi^2$ balance check, and reusable `compute_lag_z(df_sub, lag_k, collapse_duplicates)`.
  - Bumped release manifests, `CITATION.cff`, `site/index.html`, single-file browser IIFE (`OPENDGBL_KIT_VERSION = '0.4.0'`, `93.6 kB` min / `30.8 kB` gzipped), `ai/{llms.txt,skill/SKILL.md}`, `README.md`, and `docs/PAPER_BLUEPRINT.md`, verified end-to-end with a real headless Chrome (`channel: 'chrome'`) same-origin `dist-site/` E2E smoke test.

## [0.3.0] - 2026-12-27

Flagship architecture and browser workbench release adding two-tier hybrid spoiler guardrails, mid-session IndexedDB failover, automated RCT data-integrity auditing, multi-lag LSA & TypeScript ENA co-occurrence parity, native SVG ENA contrast visualizations, and full Demo/Inspector/Godot v0.3.0 parity (zero external runtime dependencies preserved across all three core packages).

### Added
- **Two-Tier Hybrid Guardrails & Ordinal FP Fix (M7)**:
  - `maskOrdinalNumericReferences` in `@opendgbl/scaffold` exempts unambiguous EN/ZH instructional ordinal references (`第6步`, `图6`, `表6`, `Step 6`, `Trial #6`, `Figure 6`) with unit-boundary protection (`(?![A-Za-z0-9%°Ω度欧安伏毫微])`), eliminating false positives on STEM hints while preserving spoiler detection.
  - Extended `Guardrail.evaluate` to `GuardrailResult | Promise<GuardrailResult>` (with backward-compatible `SyncGuardrail` / `AsyncGuardrail` subtypes), added `runGuardrailPipelineAsync` (wired into `ScaffoldEngine`, short-circuiting immediately on Tier-1 blocks), and added zero-dependency Tier-2 `createSemanticJudgeGuardrail({ provider, policy: 'fail_open' | 'fail_closed', timeoutMs, systemPrompt })` enforcing strict `{ spoiler, reason }` JSON and emitting `spoiler_semantic_judge`.
- **IndexedDB Runtime Failover (M7)**:
  - `IndexedDBStorageAdapter` now gracefully fails over mid-session on `QuotaExceededError`, `AbortError`, or transaction errors across `saveSession`, `appendEvent`, `getSession`, `getEvents`, `listSessions`, and `clear`, notifying `onFallback(reason)` once and deduplicating/merging pre-failover IDB records with post-failover memory writes by `eventId` / `sessionId`.
  - Upgraded `MemoryStorageAdapter` event storage to $O(1)$ `Map` indexing (`logGameplay` p50 reduced to `0.0051 ms`).
- **Automated RCT Data Quality & Internal Validity Auditor (M7)**:
  - Zero-dependency `auditDatasetIntegrity(sessions, options?)` & `chiSquareUpperTailPValue(chiSq, df)` in `@opendgbl/exporters` auditing timeline `seq`/timestamp monotonicity, WWC overall & differential attrition across arms, Pearson $\chi^2$ arm balance, gameplay/scaffold behavior coding coverage, session-to-event cross-arm contamination, default public salt usage, and remaining PII.
- **Multi-Lag LSA, Consecutive Duplicate Collapse & TS ENA Adjacency Matrix (M7)**:
  - `exportLSASequence` & `computeLagTransitionMatrix` now support `lag: 1 | 2 | 3` and `collapseConsecutiveDuplicates: true`.
  - `computeENAAdjacencyMatrix(sessions, options?)` implements the exact Shaffer–Ruis $W=4$ moving stanza window + L2 unit-sphere normalization, per-arm node strengths, and directional pairwise arm contrasts (`0.000000` max $|\Delta w|$ across all 53 non-zero edges vs. `analysis/python/run_analysis.py` on `datasets/sample-v0.1`).
- **Updated 120-Case System Evaluation Benchmarks (M7)**:
  - **Tier-1 Deterministic Rules**: `TP=58, FP=0, TN=60, FN=2` → **Precision 100.00%, Recall 96.67%, F1 98.31%, FPR 0.00%** (honestly documenting the 2 semantic-circumlocution FNs).
  - **Tier-1 + Tier-2 Hybrid (Simulated Judge Interface)**: `TP=60, FP=0, TN=60, FN=0`, `48.33%` of requests short-circuited locally before Tier-2 (`62/120` Tier-2 invocation rate; explicitly noting ~250–800 ms real LLM judge latency trade-offs).
- **Photon Lab Micro-Game v0.3.0 Parity (M8)**:
  - Fixed dead `parameter_adjust` (`MANIPULATE`) logging via debounced (`250ms` + immediate flush on `change`/submit) slider telemetry.
  - Added PII-scrubbed multi-turn level dialogue history panel (hydrated immediately on `resumeSession`), live hint budget & cooldown HUD (`maxScaffoldsPerLevel: 4`, `maxScaffoldsPerSession: 10`, `cooldownMs: 1500`), offline balanced classroom roster code mode (`P01..P12` built-in preview + pasteable Inspector CSV), and direct same-origin `../inspector/` navigation links.
- **Local Browser Inspector v0.3.0 Workbench (M8)**:
  - Interactive LSA `Lag (1 | 2 | 3)` selector and `Collapse consecutive duplicates` toggle driving live z-scores, GSEQ `.sds` previews, and downloads.
  - New **ENA Network Contrast** tab rendering zero-dependency native SVG single-arm and diverging two-color pairwise contrast networks (`armA > armB` Teal vs. `armB > armA` Orange) plus top difference edges table.
  - New **RCT Integrity & Attrition** tab surfacing `PASS`/`WARN`/`FAIL` badge, timeline checks, WWC differential attrition table, Pearson $\chi^2$ arm balance, coding coverage, fidelity/privacy gate, and severity-sorted issues.
- **Godot 4 HTML5 Bridge & Release Sync (M8)**:
  - Updated `bridges/godot-html5/{opendgbl-host.js,OpenDGBLBridge.gd,README.md}` with `subjectSalt`, `roster`, scaffold budget/cooldown options, `rePseudonymizeOnExport`, and `downloadOpenGameDataTSV` / `download_opengamedata_tsv`.
  - Bumped release manifests, `CITATION.cff`, `site/index.html`, single-file browser IIFE (`OPENDGBL_KIT_VERSION = '0.3.0'`, `84.0 kB` min / `28.1 kB` gzipped), `ai/llms.txt`, `ai/skill/SKILL.md`, `README.md`, and `docs/PAPER_BLUEPRINT.md`, verified end-to-end with a real headless Chrome (`channel: 'chrome'`) same-origin `dist-site/` E2E smoke test.

## [0.2.0] - 2026-12-26

Research-grade hardening release addressing adversarial peer-review and real K-12 classroom deployment requirements (zero external runtime dependencies preserved across all three core packages).

### Added
- **Cryptographic Privacy & Release-Time Unlinkability (M5)**:
  - Async Web Crypto `pseudonymizeSubjectSha256(rawId, studySalt)` alongside backward-compatible sync `pseudonymizeSubject`.
  - Default-salt audit flag (`client.isUsingDefaultStudySalt()` and `session_start.payload.usingDefaultStudySalt`).
  - `exportAnonymizedBundle(..., { rePseudonymizeOnExport: 'none' | 'sequential' | 'ephemeral_hash' })` for irreversible `P001..P0N` or ephemeral random-salt remapping synchronized 100% across all export files (salt never written to `manifest`).
- **Offline Classroom Balanced Roster Codes (M5)**:
  - `generateBalancedRoster`, `parseRosterCSV`, and `StudyConfig.roster` lookup routing so completely disconnected lab computers achieve exact classroom-wide permuted block balance.
- **Multi-Turn Scaffolding, Reload Hydration & Rate Limiting (M5)**:
  - `LLMRequest.history` (`ScaffoldTurn[]`) wired into `OpenAICompatibleProvider` Chat Completions `messages`.
  - Automatic `ScaffoldEngine.hydrateFromStorage()` restoring `progressiveStepCounters`, budgets, cooldown clocks, and PII-scrubbed multi-turn history after `resumeSession()`.
  - Configurable `maxScaffoldsPerLevel`, `maxScaffoldsPerSession`, and `cooldownMs` logging `fidelity: scaffold_rate_limited` and tallied in `FidelitySummary.rateLimitedCount`.
- **Bilingual Anti-Bypass Spoiler Guardrails (M5)**:
  - `normalizeSpoilerSurface` (Unicode NFKC fullwidth→halfwidth, Markdown bold/italic/code stripping, LaTeX `$45^\circ$`/`\,`/`\Omega` stripping), 0–100 EN/ZH number-word equivalence (`integerToEnglishWords`, `integerToChineseWords`) with low-number false-positive protection, and expanded bilingual directive phrases.
- **Exporter Hardening & Interop (M5)**:
  - 5 new SPSS process columns (`error_count`, `levels_completed`, `scaffold_adopted_count`, `scaffold_adoption_rate`, `mean_scaffold_latency_ms`) and default OWASP CSV formula-injection neutralization (`escapeCSVCell`).
  - Canonical 12-column UW–Madison `ogd-core` TSV exporter (`exportOpenGameDataTSV`) and distinct custom xAPI scaffold verbs (`https://opendgbl.org/xapi/verbs/{requested,received,interrupted,fallback,applied}`).
- **System Evaluation Benchmarks (M6)**:
  - 120-case bilingual adversarial guardrail corpus (`benchmarks/guardrail-cases.ts`, 60 spoiler attacks across 6 families + 60 hard benign Socratic prompts) and latency/throughput micro-benchmarks (`benchmarks/run-benchmarks.ts`, `pnpm run benchmark`).
  - Measured synthetic benchmark results (`benchmarks/outputs/system_eval_report.md`): **TP=58, FP=1, TN=59, FN=2** (**Precision 98.31%, Recall 96.67%, F1 97.48%, FPR 1.67%**); `logGameplay` p50 **0.0095 ms** / p95 **0.0185 ms**; `runGuardrailPipeline` p50 **0.0253 ms** / p95 **0.0450 ms**; 1,120-event full anonymized bundle export **27.4 ms**.
- **Zero-Build Single-File Browser Bundle (M6)**:
  - `scripts/build-browser-bundle.mjs` (`pnpm run build:browser`) emitting `dist-browser/opendgbl-kit.global.js` (139.1 kB) and `opendgbl-kit.global.min.js` (**68.0 kB / 22.3 kB gzipped**) exposing `window.OpenDGBLKit`, verified via Node `vm` sandbox smoke test and copied into `dist-site/`.
- **Inspector Classroom Field Upgrades (M6)**:
  - `<input type="file" multiple>` deduplicated classroom batch merge (`+added / updated / duplicate skipped`), offline balanced roster CSV generator drawer, live release-time re-pseudonymization selector (`none` / `sequential` / `ephemeral_hash`), and 8th download format (`OpenGameData .tsv`).
- **Dataset, Analysis, AI Kit & CI Sync (M6)**:
  - Regenerated `datasets/sample-v0.1/` with 27-column `spss_wide.csv`, 12-column `opengamedata.tsv`, and refined xAPI verbs; updated Python analysis (`ogd_tsv_valid = true`, `scaffold_adoption_rate`), R descriptives, `ai/llms.txt`, `ai/skill/SKILL.md`, and `.github/workflows/ci.yml` (added `build:browser`, `benchmark`, and `r-syntax-check` job).

## [0.1.0] - 2026-12-26

Initial open-source release covering the full local-first SDK, browser tooling, bridges, benchmark dataset, reproducible Python/R analysis pack, and CI/Pages packaging.

### Added
- **Governance & Schema Baseline (M0)**: Repository engineering contract (`AGENTS.md`), shared project state entry (`PROJECT_STATE.md`), and MVP architecture & data schema specification (`docs/ARCHITECTURE_MVP.md`, `schemaVersion: 0.1.0`).
- **Headless Core SDK — `@opendgbl/core` (M1)**:
  - Unified strictly monotonic timeline client (`OpenDGBLClient`) uniting `session`, `gameplay`, `survey`, `scaffold`, and `fidelity` events.
  - Experimental arm router (`ArmAssigner`) supporting `deterministic_hash`, `random`, and permuted `blocked` randomization.
  - Local-first `IndexedDBStorageAdapter` (with graceful `MemoryStorageAdapter` fallback and verified `readwrite` transaction commit semantics) plus offline `OfflineSyncQueue` / `SyncTransport`.
  - Salted subject pseudonymization (`subj_<12-hex>`) and extensible built-in PII scrubber (`redactPII`, `scrubObjectPII`, `detectPII`).
- **GenAI Scaffolding & Intervention Fidelity — `@opendgbl/scaffold` (M1)**:
  - Three-arm `ScaffoldEngine` (`control` / `static_hint` / `llm_adaptive`) with versioned prompt hashing (`sha256Hex`) and progressive static hint bank.
  - Built-in guardrail pipeline (`createSpoilerGuardrail`, `createLengthAndToneGuardrail`, `createPIIGuardrail`) with deterministic static fallback (`block_fallback`) and automatic `fidelity: fallback_triggered` logging.
  - Zero-dependency `MockLLMProvider` and `OpenAICompatibleProvider` (Web `fetch`) plus `computeFidelitySummary()`.
- **Research Exporters — `@opendgbl/exporters` (M1)**:
  - `exportSPSSWideCSV` (session & level granularity, automatic `gain_*` computation), `exportLSASequence` (CSV + GSEQ `.sds` + Bakeman–Quera lag-1 $z$-scores with structural-zero IPF), `exportENAStanzaCSV` (`rENA`-ready binary stanza table), `exportOpenGameDataJSONL`, `exportXAPISGStatements`, and `exportAnonymizedBundle`.
  - Full Vitest suite including a 30-student 3-arm simulated classroom E2E test.
- **Reference Micro-Game, Local Inspector, Godot Bridge & AI-Coding Kit (M2)**:
  - `examples/microgame-demo` (*Photon Lab*): Zero-backend 3-level science inquiry game with pre/post surveys, arm switcher, offline Mock/BYO OpenAI-Compatible toggle, deliberate spoiler-leak guardrail button, and browser IndexedDB reload recovery.
  - `apps/inspector`: Local-only browser inspector & exporter reading `opendgbl_kit_v1` IndexedDB or imported JSON, built-in 15-student classroom demo generator, fidelity KPIs, PII scrub diff preview, LSA $z$-score preview, and 1-click downloads for all 7 research formats.
  - `bridges/godot-html5`: Godot 4 `JavaScriptBridge` autoload (`OpenDGBLBridge.gd`) and browser host glue (`opendgbl-host.js`).
  - `ai/llms.txt` and `ai/skill/SKILL.md`: AI-Coding-Native integration specifications.
- **Synthetic Benchmark Dataset, Python/R Analysis Pack & Second-Domain Adapter (M3)**:
  - `datasets/generate-benchmark-dataset.ts` & `datasets/sample-v0.1/`: Deterministic $N = 90$ (30/arm) **synthetic benchmark dataset** (3,378 events, `0 PII remaining`) with `DATASET_CARD.md`.
  - `analysis/python/` (`run_analysis.py`) and `analysis/r/` (`ancova_fidelity.R`, `lsa_ena_analysis.R`): Reproducible Type-II ANCOVA, partial $\eta^2$, Holm-adjusted pairwise Hedges' $g$, fidelity audit, Bakeman–Quera LSA cross-check (`max |Δz| = 0.0` vs. SDK), moving-window $W=4$ ENA contrasts, and OGD/xAPI-SG validation.
  - `examples/pharmacy-adapter`: <100 LOC clinical pharmacy serious-game adapter with direct-dosage spoiler pattern guardrails and custom MRN/patient-name PII scrubbers.
- **Release Packaging, CI/Pages & Academic Blueprint (M4)**:
  - `LICENSE` (MIT), `CITATION.cff`, `CONTRIBUTING.md`, `SECURITY.md`, npm publish metadata on `packages/{core,scaffold,exporters}/package.json`.
  - GitHub Actions CI (`.github/workflows/ci.yml`), same-origin GitHub Pages unified bundle (`.github/workflows/pages.yml`, `scripts/build-site.mjs`, `site/index.html`), and `docs/PAPER_BLUEPRINT.md`.
