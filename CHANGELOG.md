# Changelog

All notable changes to **OpenDGBL-Kit** are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
