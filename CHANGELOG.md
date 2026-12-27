# Changelog

All notable changes to **OpenDGBL-Kit** are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
