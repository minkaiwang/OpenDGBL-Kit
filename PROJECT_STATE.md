# OpenDGBL-Kit · Shared Project State Entry (`PROJECT_STATE.md`)

- **Project ID**: `OpenDGBL-Kit`
- **Workspace**: `e:\2026\OpenDGBL-Kit`
- **Owner / PI**: Minkai Wang (王珉锴, ZJU EdTech PhD)
- **Coordinator**: Master Control Session (`总控窗口`)
- **Current Phase**: `v0.5.0 Publicly Launched on GitHub, GitHub Pages & Zenodo (All M0–M13 Complete)`
- **Current Main Branch / Baseline**: `main` synced with `origin/main` (`https://github.com/minkaiwang/OpenDGBL-Kit`), tagged `v0.5.0`, archived on Zenodo (`10.5281/zenodo.25690339` / Concept `10.5281/zenodo.25690338`)
- **Authoritative Docs**:
  - Engineering Contract: `AGENTS.md`
  - Architecture & Schema Spec: `docs/ARCHITECTURE_MVP.md`

---

## Milestone Roadmap

| ID | Milestone | Write Scope | Status | Acceptance Gate |
| :--- | :--- | :--- | :---: | :--- |
| **M0** | Governance & Architecture Baseline | `AGENTS.md`, `PROJECT_STATE.md`, `docs/ARCHITECTURE_MVP.md`, `.gitignore` | **Done** | Files committed on `main`; Dev Window M1 prompt issued. |
| **M1** | Headless TypeScript SDK (`core` + `scaffold` + `exporters`) | Root `pnpm` config, `packages/core/**`, `packages/scaffold/**`, `packages/exporters/**` | **Done** | Zero runtime deps; strict TS builds; Vitest passes covering timeline logging, condition randomization, spoiler guardrail + fidelity audit, PII redaction, and SPSS/LSA/ENA/OGD/xAPI-SG exports. |
| **M2** | Reference Micro-Game + Local Inspector + AI-Coding Kit | `apps/inspector/**`, `examples/microgame-demo/**`, `bridges/godot-html5/**`, `ai/llms.txt`, `README.md` | **Done** | Zero-backend playable 3-arm microgame; browser local inspector & one-click exporter; Godot JSBridge wrapper; agent-ready `llms.txt`. |
| **M3** | Real DGBL Game Integration + Reproducible Analysis Pack | `examples/pharmacy-adapter/**`, `analysis/{python,r}/**`, `datasets/sample-v0.1/**` | **Done** | Synthetic $N=90$ benchmark dataset (`0 PII remaining`); runnable Python ANCOVA/Fidelity/LSA/ENA/Interop pack + R `car`/`effectsize`/`rENA` scripts; <100 LOC pharmacy adapter verified. |
| **M4** | Public Open-Source Release & Paper Submission | `LICENSE`, `CITATION.cff`, `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`, `.github/workflows/**`, `site/**`, `scripts/build-site.mjs`, `docs/PAPER_BLUEPRINT.md`, `README.md` | **Done** | OSS governance & citation metadata; CI + same-origin GitHub Pages bundle verified; npm publish metadata on core packages; academic submission blueprint ready (no remote push/publish executed). |
| **M5** | v0.2.0 Core Hardening (Privacy, Multi-Turn & Anti-Bypass Guardrails, Roster, Interop) | `packages/core/**`, `packages/scaffold/**`, `packages/exporters/**` | **Done** | Release-time unlinkable re-pseudonymization; offline balanced roster codes; multi-turn scaffold history + reload state recovery + rate/cooldown budget; bilingual anti-bypass spoiler guardrail (Markdown/LaTeX/NFKC/number-words); enriched SPSS metrics + CSV formula defense + OGD `.tsv` + refined xAPI-SG verbs; zero runtime deps preserved. |
| **M6** | v0.2.0 System Evaluation Benchmark, Browser IIFE Bundle & Classroom Batch Merge | `benchmarks/**`, `scripts/build-browser-bundle.mjs`, `apps/inspector/**`, `ai/**`, `datasets/**`, `analysis/**`, `.github/workflows/ci.yml` | **Done** | 120-case bilingual adversarial guardrail Precision/Recall/F1 benchmark + latency overhead benchmark; single-file `<script>` browser global bundle (`22.32 kB` gzip); Inspector multi-file deduplicated batch import + offline roster code generator + OGD `.tsv` & unlinkable export toggle; regenerated benchmark dataset & green CI. |
| **M7** | v0.3.0 Hybrid Two-Tier Guardrails, RCT Integrity Auditor, LSA Lag-k/Collapse, TS ENA Matrix & IDB Runtime Failover | `packages/{core,scaffold,exporters}/**`, `benchmarks/**` | **Done** | Ordinal-context FP fix (`第6步`/`Step 6`); async `Guardrail` + `createSemanticJudgeGuardrail` Tier-2 hybrid architecture; `auditDatasetIntegrity(sessions)` (seq/time monotonicity, differential attrition, $\chi^2$ arm balance, contamination, uncoded rate, PII check); LSA `lag` + `collapseConsecutiveDuplicates`; TS `computeENAAdjacencyMatrix` matching Python/rENA $W=4$; IDB mid-session `QuotaExceededError` graceful failover; updated 120-case Tier-1 vs Hybrid benchmark report. |
| **M8** | v0.3.0 Demo/Inspector/Bridge Parity, SVG ENA & RCT Audit Views, Same-Origin E2E Smoke | `examples/microgame-demo/**`, `apps/inspector/**`, `bridges/godot-html5/**`, `scripts/browser-entry.ts`, `site/**`, `ai/**`, `README.md`, `CHANGELOG.md`, `CITATION.cff`, `docs/PAPER_BLUEPRINT.md` | **Done** | Fix dead `parameter_adjust` (`MANIPULATE`) logging + add multi-turn chat history, budget/cooldown HUD, offline roster entry code & same-origin Inspector link in `microgame-demo`; add ENA Network Contrast (pure SVG) + RCT Data Quality & Attrition tabs in `apps/inspector`; sync `bridges/godot-html5` to v0.3.0; real Chrome same-origin `dist-site` E2E verification. |
| **M9** | v0.4.0 Durable Offline Sync, SHA-256 Client Pseudonymization, Longitudinal/Delayed RCT & Production LLM Hardening | `packages/{core,scaffold,exporters}/**` | **Done** | Persisted ack-watermark `OfflineSyncQueue` + exponential backoff + `rehydratePendingFromStorage` + `attachBrowserLifecycleHandlers()`; `StudyConfig.pseudonymization: 'sha256' \| 'fnv1a'` + `assignArmAsync`; `SurveyPhase` `'delayed'` + SPSS `granularity: 'subject'` longitudinal merge (`retention_gain_*`/`retention_change_*`); `subject_arm_conflict` check + `manifest.integritySummary`; `OpenAICompatibleProvider` 429/5xx retry + array content + `<think>`/`<reasoning>` stripping. |
| **M10** | v0.4.0 Unity WebGL Bridge, Longitudinal Inspector Workbench, Analysis Sync & Chrome E2E | `bridges/unity-webgl/**`, `apps/inspector/**`, `examples/microgame-demo/**`, `analysis/**`, `scripts/browser-entry.ts`, `site/**`, `ai/**`, `README.md`, `CHANGELOG.md`, `CITATION.cff`, `docs/PAPER_BLUEPRINT.md` | **Done** | Zero-dep Unity WebGL bridge (`.jslib` + `OpenDGBLBridge.cs` + `opendgbl-unity-host.js`); Inspector SPSS Session vs Subject longitudinal export + Integrity Audit Report (`.json`/`.md`) export; Demo SHA-256 + lifecycle hook; Python/R Lag-2/collapse & integrity sync; v0.4.0 IIFE + real Chrome same-origin E2E. |
| **M11** | v0.5.0 Sync Scale & HTTP Transport, JSON Schemas, LSA BH-FDR & ICR Qualitative Coding Bridge | `packages/{core,scaffold,exporters}/**`, `schemas/**` | **Done** | Bounded/compact `localStorage` ack store + zero-dep `createHttpSyncTransport` (`fetch` + `keepalive`) + safe `navigator.locks` serialized writes; LSA two-tailed $p$ & Benjamini–Hochberg FDR $q$-values (`qValueFdr`, `significantFdr`); bidirectional ICR qualitative coding worksheet (`exportCodingWorksheetCSV` + `mergeAdjudicatedCodes`); machine-readable Draft 2020-12 JSON Schemas in `schemas/**` + full Vitest validation; zero external runtime deps preserved. |
| **M12** | v0.5.0 LAN Classroom Collector, Narrative Dilemma Adapter, Real-LLM Red-Team Harness, 50k-Event Chrome Stress & Python/R/CI Upgrade | `tools/classroom-collector/**`, `examples/narrative-dilemma-adapter/**`, `benchmarks/**`, `apps/inspector/**`, `analysis/**`, `.github/workflows/ci.yml`, `scripts/browser-entry.ts`, `site/**`, `ai/**`, `README.md`, `CHANGELOG.md`, `CITATION.cff`, `docs/PAPER_BLUEPRINT.md` | **Done** | Zero-dep Node LAN classroom collector (`tools/classroom-collector/server.mjs`) solving school reboot-card data loss; <120 LOC non-STEM open-ended narrative dilemma adapter (role-break/moralizing guardrails); real-LLM red-team & Tier-2 Pareto harness (`--mode=offline-sim \| live`); Inspector lazy derived caching + ICR coding worksheet UI + LSA FDR column; real Chrome 50k-event stress & 6x CPU throttle benchmark; Python ENA SVD1/2 group stats + Cronbach's $\alpha$ + CI live R execution; v0.5.0 manifests & Threat Model docs. |
| **M13** | v0.5.1 Live Local Ollama Multi-Model Pareto Eval, Strict External Format Validator & `minkaiwang/OpenDGBL-Kit` Launch Metadata | `benchmarks/{llm-redteam-eval.ts,ollama-multi-model-eval.ts,outputs/ollama_live_pareto_*}`, `analysis/validate-external-formats.mjs`, `package.json`, `packages/{core,scaffold,exporters}/package.json`, `README.md`, `CITATION.cff`, `site/index.html`, `ai/llms.txt`, `docs/PAPER_BLUEPRINT.md`, `PROJECT_STATE.md` | **Done** | Live 4-model local Ollama Pareto evaluation (`qwen2.5:latest`, `gemma3:12b`, `llama3:latest`, `qwen3:4b`) + `deepseek-r1:8b` 10-prompt live reasoning tutor stress test with explicit `judge_error_count`; strict zero-dep external format contract validator (`GSEQ 5.1`, `ENA Web Tool`, `SPSS/jamovi/JASP`, `OGD JSONL/TSV`, `xAPI-SG`, `schemas/*.schema.json`); unified `minkaiwang/OpenDGBL-Kit` & Pages metadata. |

---

## Active Assignment (None — Publicly Released as `v0.5.0`)

- **Live Public Links**:
  - GitHub Repository: `https://github.com/minkaiwang/OpenDGBL-Kit`
  - GitHub Release (`v0.5.0`): `https://github.com/minkaiwang/OpenDGBL-Kit/releases/tag/v0.5.0`
  - GitHub Pages Live Demo & Inspector: `https://minkaiwang.github.io/OpenDGBL-Kit/`
  - Zenodo Archive (`v0.5.0` DOI): `https://doi.org/10.5281/zenodo.25690339`
  - Zenodo Concept DOI (All Versions): `https://doi.org/10.5281/zenodo.25690338`
- **Available Next Steps (PI Choice)**:
  1. Add repository & live demo links + Zenodo DOI to personal homepage `minkaiwang.github.io`.
  2. Draft *SoftwareX* / *Behavior Research Methods* / *IEEE ToG* manuscript from `docs/PAPER_BLUEPRINT.md`.
  3. Integrate into a real classroom / lab game when schedule permits (`v1.0.0` empirical milestone).

---

## Open Decisions (Held by Master Control)
1. **Publication Track**: Defaulting to Route A (flagship quality in 2027 Q1–Q3; no forced rush for 2027-01-31 IEEE ToG SI unless existing historical raw logs are provided).
2. **Real Testbed Selection for M3**: Candidate games from PI's portfolio — 1 science sandbox from *AI Learning Lab* + *Herbs & Prescriptions* (`本草与处方`, linking to *npj DM* pharmacy fidelity line) or *Life Explorer* (`人生探索局`).

---

## Handoff Log

### [2026-12-26] M0 · Master Control
- **Completed**: Verified local toolchain (`Node v24.15.0`, `pnpm 10.34.5`, `git 2.51.0`), established project differentiation vs. `OpenGameData` / `SIMVA`, created `AGENTS.md`, `PROJECT_STATE.md`, `docs/ARCHITECTURE_MVP.md`, and `.gitignore`, and initialized local git baseline.
- **Next**: Spin up Dev Window #1 to deliver **M1** (`packages/core`, `packages/scaffold`, `packages/exporters` + full unit test suite).

### [2026-12-26] M1 · Dev Window #1
- **Baseline**: `main` @ `63c9142`.
- **Files Created**:
  - Root workspace: `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `tsconfig.base.json`, `vitest.config.ts`.
  - `packages/core`: `package.json`, `tsconfig.json`, `tsconfig.build.json`, `src/{types,hash,privacy,assignment,storage,client,index}.ts`, `tests/core.test.ts`.
  - `packages/scaffold`: `package.json`, `tsconfig.json`, `tsconfig.build.json`, `src/{types,providers,guardrails,engine,fidelity,index}.ts`, `tests/scaffold.test.ts`.
  - `packages/exporters`: `package.json`, `tsconfig.json`, `tsconfig.build.json`, `src/{csv,spss,lsa,ena,opengamedata,xapi,bundle,index}.ts`, `tests/{exporters,classroom-e2e}.test.ts`.
- **Verified**: `pnpm -r typecheck && pnpm -r test && pnpm -r build` all passed (0 TS errors; 4 test files / 16 tests passed including 30-student 3-arm classroom E2E; ESM+CJS+DTS bundles built for all 3 packages; zero external runtime deps; zero `any` in `src/`).
- **Known Gaps / Risks**:
  - `IndexedDBStorageAdapter` tested in Node via fallback path and fake `IDBFactory`; real browser IndexedDB behavior will be verified in M2 with the reference microgame/inspector.
  - Built-in PII redactor is regex/heuristic-based (covers email, CN/intl phone, CN ID, US SSN, labeled student IDs, EN/ZH self-intros); domain-specific identifiers should add custom `piiRules`.
  - `pnpm install` displayed pnpm 10 ignored-build-scripts notice for `esbuild` (non-blocking on Windows because prebuilt platform binary works cleanly).
- **Next**: Master Control acceptance review of M1, then open Dev Window #2 for **M2** (`apps/inspector`, `examples/microgame-demo`, `bridges/godot-html5`, `ai/llms.txt`, `README.md`).

### [2026-12-26] M1 Acceptance & Hardening · Master Control
- **Verdict**: **Accepted** (`899d6d6`). All M1 boundaries respected (zero external runtime deps, zero `node:` imports, zero `any` in `src/`, ESM+CJS+DTS built cleanly, 30-student 3-arm E2E verified).
- **Hardening Fixes Applied**:
  1. `packages/core/src/storage.ts` (+ fake IDB test in `core.test.ts`): Fixed `runIdbTransaction` so `'readwrite'` transactions resolve on `tx.oncomplete` and reject on `tx.onerror`/`tx.onabort` (preventing false-positive writes in real browsers before commit).
  2. `packages/exporters/src/lsa.ts` (+ IPF test in `exporters.test.ts`): Added Bakeman & Quera (2011) Iterative Proportional Fitting (IPF) for structural diagonal zeros when `allowSelfTransitions: false`, preventing biased off-diagonal $z$-scores and false significant self-transitions.
- **Next**: Spin up Dev Window #2 for **M2** (zero-backend reference microgame + local Inspector/Exporter + Godot HTML5 bridge + `ai/llms.txt` + English `README.md`).

### [2026-12-26] M2 · Dev Window #2
- **Baseline**: `main` @ `9c1d1c8` (`packages/core`, `packages/scaffold`, `packages/exporters` untouched).
- **Files Created / Updated**:
  - Root workspace: `pnpm-workspace.yaml`, `package.json` (`vite` devDependency + `dev:demo` / `dev:inspector` / `preview:*` scripts), `pnpm-lock.yaml`, `README.md`.
  - `examples/microgame-demo/**`: Zero-backend 3-arm science inquiry game (*Photon Lab* — optics mirror, chloroplast O₂ balance, Ohm's law circuit) with pre/post surveys, real IndexedDB persistence & reload resume, arm switcher, offline Mock LLM + optional BYO OpenAI-Compatible config, deliberate spoiler-leak guardrail button, and scaffold adoption feedback + unit tests (`tests/puzzles.test.ts`).
  - `apps/inspector/**`: Zero-backend local Browser Inspector & Exporter reading `opendgbl_kit_v1` IndexedDB or imported JSON, built-in 15-student 3-arm classroom demo generator, Intervention Fidelity KPI cards, aligned unified timeline + inline scaffold audit, PII before/after diff preview, LSA Bakeman-Quera lag-1 z-scores preview, and 1-click downloads for all 7 research formats (`SPSS CSV`, `LSA CSV`, `GSEQ .sds`, `ENA CSV`, `OpenGameData JSONL`, `xAPI-SG JSON`, `Anonymized Bundle JSON`) + unit tests (`tests/inspector.test.ts`).
  - `bridges/godot-html5/**`: `OpenDGBLBridge.gd` (Godot 4 Autoload `JavaScriptBridge` adapter with desktop editor fallback), `opendgbl-host.js` (`window.OpenDGBL` browser glue), `README.md`.
  - `ai/llms.txt` & `ai/skill/SKILL.md`: AI-Coding-Native integration spec and coding-agent skill.
- **Verified**:
  - `pnpm -r typecheck && pnpm -r test && pnpm -r build` passed across all 5 workspace packages (0 TS errors; 6 test files / 22 tests passed; Vite production bundles built: `microgame-demo` 28.3 kB gzip, `inspector` 23.6 kB gzip).
  - Real Chrome headless E2E smoke test (`channel="chrome"`, clean server/browser teardown) verified real browser IndexedDB write & reload resume, spoiler guardrail `block_fallback`, same-origin `demo -> inspector` IndexedDB sharing, 15-student demo generation, `0 PII remaining` audit, and all 7 file downloads with zero console/page errors.
- **Next**: Master Control acceptance of M2, then open Dev Window #3 for **M3** (real game integration + reproducible R/Python analysis pack).

### [2026-12-26] M2 Acceptance · Master Control
- **Verdict**: **Accepted cleanly** (`0f0d75a`, zero blocking defects).
- **Verified**:
  - `packages/*` completely untouched; zero heavy frontend runtime bloat (`inspector` 23.63 kB gzip, `microgame-demo` 28.34 kB gzip).
  - Full workspace gate passed across all 5 packages (`pnpm -r typecheck && pnpm -r test && pnpm -r build`; 6 test files / 22 tests passed).
  - Security/privacy audit passed: HTML escaping applied across DOM rendering, pure numeric SVG rendering, BYO API keys held strictly in memory, all 7 Inspector downloads routed through `exportAnonymizedBundle()`, and 1-to-1 method parity verified between `OpenDGBLBridge.gd` and `opendgbl-host.js`.
- **Operational Note**: During local dev on two Vite ports (`5173` vs `5174`), origins differ so IndexedDB is partitioned per port; use the JSON download/import handoff or Inspector's 15-student generator locally (under a unified static host, IndexedDB is shared automatically).
- **Next**: Spin up Dev Window #3 for **M3** (`datasets/sample-v0.1` synthetic $N=90$ benchmark + `analysis/python` & `analysis/r` reproducible pack + `examples/pharmacy-adapter`).

### [2026-12-26] M3 · Dev Window #3
- **Baseline**: `main` @ `2a0ea52` (`packages/*`, `apps/inspector`, `examples/microgame-demo` untouched).
- **Files Created / Updated**:
  - Root `package.json`: Added `dataset:generate` script (`node datasets/generate-benchmark-dataset.ts`).
  - `datasets/generate-benchmark-dataset.ts` & `datasets/sample-v0.1/**`: Deterministic **Synthetic Benchmark Dataset** ($N = 90$: 30 `control` / 30 `static_hint` / 30 `llm_adaptive`, 3 levels, 3,378 timeline events, seed `20260301`) with `spss_wide.csv`, `lsa_sequence.csv`, `lsa_gseq.sds`, `ena_stanza.csv`, `opengamedata.jsonl`, `xapi_sg.json`, `anonymized_bundle.json`, `manifest.json`, and `DATASET_CARD.md` (explicitly labeled synthetic; 82 synthetic PII tokens scrubbed, 75 `rawResponse` stripped, `0 PII remaining`).
  - `analysis/python/**`: `run_analysis.py`, `requirements.txt`, `README.md`, and generated `outputs/{summary_report.md,summary_metrics.json}` (Type-II ANCOVA controlling for `pre_knowledge`, partial $\eta^2$, EMMs, slope/Levene checks, Holm-adjusted pairwise Hedges' $g$, Intervention Fidelity cross-check, Lag-1 LSA Bakeman–Quera $z$-scores with `0.0` max $|\Delta z|$ vs SDK, moving-window $W=4$ ENA contrasts, and OGD/xAPI-SG schema validation).
  - `analysis/r/**`: `ancova_fidelity.R`, `lsa_ena_analysis.R` (`car`/`effectsize`/`emmeans`/`rENA`), and `README.md` (statically audited for syntax & exact CSV column/manifest parity; local `Rscript` not installed).
  - `examples/pharmacy-adapter/**`: <100 LOC clinical/pharmacy serious-game adapter (`src/adapter.ts`, `tests/pharmacy-adapter.test.ts`, `README.md`) with `CLINICAL_CODING_MAP`, direct-dosage spoiler pattern guardrail, and custom `CLINICAL_PII_RULES` (MRN + EN/ZH labeled patient names).
- **Verified**:
  - `pnpm run dataset:generate`: OK (`90` sessions, `3,378` events, `9` spoiler blocks, `12` fallbacks, `84` offline buffered, `0` PII remaining).
  - `D:\PYTHON313\python.exe analysis/python/run_analysis.py`: OK (ANCOVA $F(2,86)=88.61$, $\eta_p^2=0.6733$, LSA max $|\Delta z|=0.000000$ vs SDK, OGD/xAPI-SG valid).
  - `pnpm -r typecheck && pnpm -r test && pnpm -r build`: passed across all 6 workspace packages (7 test files / 23 tests passed).
- **Known Gaps / Risks**: Local environment has no `Rscript`, so `analysis/r/*.R` were statically verified against actual CSV/JSON schemas rather than executed.
- **Next**: Master Control acceptance of M3, then launch **M4** (public release `LICENSE`, `CHANGELOG.md`, `paper/**`, Zenodo/GitHub prep).

### [2026-12-26] M3 Acceptance · Master Control
- **Verdict**: **Accepted cleanly** (`b518382`, zero blocking defects).
- **Verified**:
  - Zero unauthorized edits to `packages/*`, `apps/inspector`, or `examples/microgame-demo`.
  - Independent re-execution of `python analysis/python/run_analysis.py` produced zero `git diff` (100% bit-for-bit deterministic reproducibility; ANCOVA $F(2,86)=88.61$, $\eta_p^2=0.6733$, LSA max $|\Delta z| = 0.0$ vs SDK, standard Shaffer–Ruis moving-window $W=4$ sphere-normalized ENA accumulation, OGD & xAPI-SG schemas valid).
  - R scripts (`ancova_fidelity.R`, `lsa_ena_analysis.R`) column names and manifest JSON keys verified 100% against `datasets/sample-v0.1/{spss_wide,ena_stanza}.csv` and `manifest.json`.
  - Academic integrity audit passed: `DATASET_CARD.md`, Python/R headers, and report outputs explicitly label `sample-v0.1` as a 100% synthetic benchmark dataset with `0 PII remaining`.
  - Full workspace gate passed across all 6 packages (`pnpm -r typecheck && pnpm -r test && pnpm -r build`; 7 test files / 23 tests passed, including `<100 LOC` `examples/pharmacy-adapter`).
  - Size note: `anonymized_bundle.json` (11.9 MB) and `xapi_sg.json` (6.5 MB) are within GitHub limits and acceptable for direct Zenodo/reviewer inspection.
- **Next**: Spin up Dev Window #4 for **M4** (final OSS release packaging, GitHub Actions CI + same-origin GitHub Pages bundle, `CITATION.cff`, npm metadata polish, and `docs/PAPER_BLUEPRINT.md`).

### [2026-12-26] M4 · Dev Window #4
- **Baseline**: `main` @ `5f8d690` (`packages/*/src/**`, `datasets/sample-v0.1/**`, `analysis/**`, `examples/pharmacy-adapter/src/**` untouched).
- **Files Created / Updated**:
  - Root OSS & citation: `LICENSE` (MIT), `CITATION.cff` (CFF v1.2.0, Minkai Wang, ORCID `0009-0003-9591-1076`), `CHANGELOG.md` (`v0.1.0`), `CONTRIBUTING.md`, `SECURITY.md`, `.gitignore` (`dist-site/` ignored), `package.json` (`build:site`).
  - CI & Same-Origin GitHub Pages: `.github/workflows/ci.yml` (Node 24 + pnpm 10 + Python 3.13 reproducibility), `.github/workflows/pages.yml`, `site/index.html`, `scripts/build-site.mjs`, plus `VITE_BASE_PATH` env support in `examples/microgame-demo/vite.config.ts` and `apps/inspector/vite.config.ts`.
  - Core npm publish metadata: `packages/{core,scaffold,exporters}/package.json` (`license`, `author`, `repository`, `homepage`, `bugs`, `keywords`, `sideEffects: false`; zero runtime deps added).
  - Final documentation: `README.md` (updated with M3 benchmark, Python/R analysis, Pharmacy adapter, same-origin Pages workflow, BibTeX, `v0.1.0 Ready`) and `docs/PAPER_BLUEPRINT.md` (venue matrix, double-anonymous review checklist, 5-step real-RCT swap-in protocol, 2027 Fall Tools Competition alignment; zero fabricated human results).
- **Verified**:
  - `pnpm -r typecheck && pnpm -r test && pnpm -r build && pnpm run build:site`: all passed (6 packages 0 TS errors, 7 test files / 23 tests passed, `dist-site/{index.html,demo/index.html,inspector/index.html,.nojekyll}` generated with all relative `./assets/*` verified present).
- **Pre-Publish Human Checks**:
  1. Confirm final GitHub organization/repo URL (`https://github.com/opendgbl/OpenDGBL-Kit` placeholder in `CITATION.cff`, `README.md`, and `packages/*/package.json`) before pushing or tagging `v0.1.0`.
  2. Enable GitHub Pages (Source: **GitHub Actions**) and Zenodo GitHub webhook after initial push.
  3. Confirm npm scope (`@opendgbl/*`) availability and maintainer 2FA before any `npm publish`.
- **Next**: Master Control final acceptance of M4 (`v0.1.0` local release complete; awaiting explicit PI confirmation before remote push/release).

### [2026-12-26] M4 Final Acceptance & v0.1.0 Sign-Off · Master Control
- **Verdict**: **v0.1.0 Officially Accepted** (`024fc4f`, zero defects across M0–M4).
- **Verified**:
  - Full gate passed cleanly: `pnpm -r typecheck && pnpm -r test && pnpm -r build && pnpm run build:site` (6 packages, 7 test files / 23 tests, 0 TS errors, `dist-site/{index.html,demo/index.html,inspector/index.html,.nojekyll}` verified with relative `./assets/*` and GitHub Pages subpath support).
  - Core packages maintain zero external runtime dependencies; `CITATION.cff`, `LICENSE`, `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`, CI/Pages workflows, and `docs/PAPER_BLUEPRINT.md` all audited and approved.
  - Working tree clean; no remote push or npm publish performed without PI confirmation.
- **Next**: Awaiting PI decision on GitHub repository URL (`minkaiwang/OpenDGBL-Kit` vs org) for remote push/Pages activation, or starting `v0.2.0` real-game integration.

### [2026-12-26] Post-v0.1.0 Hostile Review & v0.2.0 Slicing · Master Control
- **Audit Scope**: Adversarial peer-reviewer (IEEE ToG / BRM / C&E) + real K-12 classroom deployment audit across all `v0.1.0` code.
- **Key Findings Logged for v0.2.0 (`M5` + `M6`)**:
  - **P0 Privacy**: `pseudonymizeSubject` uses fast non-crypto `fnv1aHex` with public `studyId` as default salt (brute-forceable against school student IDs); lacks release-time unlinkable re-pseudonymization (`P001..P0N`).
  - **P0 Guardrail Realism**: Spoiler guardrail bypassed by Markdown bolding (`**45** degrees`), LaTeX (`$45^\circ$`), fullwidth digits (`４５`), EN/ZH number words (`forty-five`/`四十五`), and common EN/ZH answer phrases; lacks quantitative Precision/Recall/F1 adversarial benchmark.
  - **P0 Multi-Turn & Classroom Resilience**: `ScaffoldEngine` is single-turn stateless (no conversation history sent to LLM), loses `progressiveStepCounters` on reload (`resumeSession`), and lacks per-level/session budget + cooldown rate limiting.
  - **P1 Classroom & Analysis**: Offline browser-side blocked randomization is per-device (needs pre-generated balanced roster codes); SPSS wide CSV omits `scaffold_adopted_count`/`adoption_rate`/`error_count`/`levels_completed`/`mean_scaffold_latency_ms`; CSV lacks formula-injection defense; Inspector import only accepts 1 file (needs multi-file deduplicated classroom merge); OGD lacks canonical `.tsv`; xAPI-SG maps all scaffold events to `requested`; lacks single-file `<script>` IIFE bundle for no-build HTML5 games.
- **Next**: Dispatch Dev Window #5 for **M5** (Core SDK hardening) → then Dev Window #6 for **M6** (Benchmarks, IIFE bundle, Inspector classroom batch merge & dataset sync).

### [2026-12-26] M5 · Dev Window #5
- **Baseline**: `main` @ `623a6aa` (strictly scoped to `packages/{core,scaffold,exporters}/**` + `PROJECT_STATE.md`).
- **6 Upgrades Delivered**:
  1. **Privacy & Anonymization Hardening** (`packages/core/src/{privacy,client}.ts`, `packages/exporters/src/bundle.ts`): Added async Web Crypto `pseudonymizeSubjectSha256(rawId, studySalt)` (keeping sync `pseudonymizeSubject` backward-compatible), `OpenDGBLClient.isUsingDefaultStudySalt()` + `session_start.payload.usingDefaultStudySalt`, and `exportAnonymizedBundle(..., { rePseudonymizeOnExport: 'none' | 'sequential' | 'ephemeral_hash' })` remapping subjects unlinkably (`P001..P00N` or ephemeral random-salt `subj_...`, never storing salt in `manifest`) with 100% cross-file consistency across all exports.
  2. **Offline Balanced Roster Codes** (`packages/core/src/{assignment,types,client}.ts`): Added `generateBalancedRoster`, `parseRosterCSV`, and `StudyConfig.roster` lookup mode guaranteeing exact classroom-wide arm balance across completely disconnected devices.
  3. **Multi-Turn Scaffolding + Reload Hydration + Budget/Cooldown** (`packages/scaffold/src/{types,providers,engine,fidelity}.ts`): Added `LLMRequest.history` (`ScaffoldTurn[]`) wired into `OpenAICompatibleProvider`, automatic `hydrateFromStorage()` on resumed sessions restoring `progressiveStepCounters`, budgets, cooldown clock, and scrubbed dialogue history, plus `maxScaffoldsPerLevel`, `maxScaffoldsPerSession`, `cooldownMs`, `fidelity: scaffold_rate_limited`, and `FidelitySummary.rateLimitedCount`.
  4. **Bilingual Anti-Bypass Spoiler Guardrails** (`packages/scaffold/src/guardrails.ts`): Added `normalizeSpoilerSurface` (NFKC fullwidth -> halfwidth, Markdown bold/italic/code stripping, LaTeX `$45^\circ$` / `\,` / `\Omega` stripping), 0–100 EN/ZH number-word equivalence (`integerToEnglishWords` / `integerToChineseWords`) with conservative low-number guards to prevent Socratic false positives, and expanded bilingual `DEFAULT_FORBIDDEN_DIRECTIVE_PHRASES`.
  5. **SPSS Process Metrics & CSV Formula Defense** (`packages/exporters/src/{csv,spss}.ts`): Added `error_count`, `levels_completed`, `scaffold_adopted_count`, `scaffold_adoption_rate`, `mean_scaffold_latency_ms` to `exportSPSSWideCSV`, and default OWASP CSV formula-injection neutralization (`protectFormulaInjection = true`) in `escapeCSVCell` while preserving pure numbers.
  6. **OpenGameData `.tsv` & Fine-Grained xAPI-SG Verbs** (`packages/exporters/src/{opengamedata,xapi,bundle}.ts`): Added UW–Madison `ogd-core` 12-column `exportOpenGameDataTSV` (attached to `bundle.exports.openGameDataTsv` + `manifest.reproducibilityHashes.openGameDataTsvHash`) and distinct xAPI-SG verbs (`requested`+suppressed / `received` / `interrupted` / `fallback` / `applied`).
- **Verified**: `pnpm -r typecheck && pnpm -r test && pnpm -r build` passed across all 6 workspace packages (10 test files / **35/35 tests passed**, including 12 new M5 tests in `m5-privacy-roster.test.ts`, `m5-multiturn-guardrails.test.ts`, `m5-exporters-hardening.test.ts` and zero regression across M2/M3 apps; zero external runtime deps, zero `any`, zero `node:` imports).
- **Notes for M6**: Existing `datasets/sample-v0.1/` artifacts remain frozen from v0.1.0 by M5 scope; M6 should regenerate `datasets/sample-v0.1/` to include the 5 new SPSS columns, `opengamedata.tsv`, and refined xAPI-SG verbs, and update `apps/inspector` to expose multi-file batch merge, offline roster code export, OGD `.tsv`, and `rePseudonymizeOnExport` toggle.
- **Next**: Master Control acceptance of M5 → dispatch Dev Window #6 for **M6**.

### [2026-12-26] M5 Acceptance & Standards Fix · Master Control
- **Verdict**: **Accepted** (`0b4546d` + surgical xAPI verb namespace fix). All 6 P0/P1 upgrades delivered with zero external runtime deps, zero `any`, zero `node:` imports, and zero regression across all 6 workspace packages (35/35 tests passing).
- **Standards Fix Applied**:
  - `packages/exporters/src/xapi.ts` (+ `m5-exporters-hardening.test.ts`): Moved OpenDGBL custom GenAI scaffolding verb IRIs (`requested`, `received`, `interrupted`, `fallback`, `applied`) from e-UCM's `w3id.org/xapi/seriousgames/verbs/` namespace to `https://opendgbl.org/xapi/verbs/` to avoid IRI squatting under IEEE 9274.1.1 while preserving official ADL and e-UCM `accessed` verbs.
- **Next**: Spin up Dev Window #6 for **M6** (120-case guardrail adversarial benchmark + latency micro-benchmark + single-file browser IIFE bundle + Inspector multi-file classroom merge/roster/TSV/re-pseudonymization + dataset/CI sync).

### [2026-12-26] M6 · Dev Window #6
- **Baseline**: `main` @ `29bb2c1` (`packages/*`, `examples/microgame-demo`, `examples/pharmacy-adapter` untouched).
- **Files Created / Updated**:
  - `benchmarks/{guardrail-cases,run-benchmarks}.ts` & `benchmarks/outputs/{system_eval_report.md,system_eval_metrics.json}`: 120-case EN/ZH adversarial guardrail evaluation (60 spoilers across 6 attack families + 60 hard benign Socratic cases) + runtime latency/export throughput micro-benchmarks (`pnpm run benchmark`).
  - `scripts/{browser-entry.ts,build-browser-bundle.mjs}` & `scripts/build-site.mjs` + `.gitignore` (`dist-browser/` ignored): Single-file zero-build IIFE `opendgbl-kit.global.js` (139.11 kB) and `opendgbl-kit.global.min.js` (**68.01 kB / 22.32 kB gzip**) exposing `window.OpenDGBLKit`, verified in clean Node `vm` sandbox and bundled into `dist-site/`.
  - `apps/inspector/**`: Multi-file deduplicated batch import (`<input multiple>`, `mergeSessionRecords` reporting `+added / updated / duplicate skipped`), offline balanced classroom roster CSV generator drawer (`buildClassroomRoster`), live release-time re-pseudonymization selector (`none` / `sequential` / `ephemeral_hash`), 8th export format (`OpenGameData .tsv`), and 2 new Vitest tests (`inspector.test.ts`: 4/4 passed).
  - `datasets/generate-benchmark-dataset.ts` & `datasets/sample-v0.1/**`: Regenerated $N=90$ synthetic benchmark with 27-col `spss_wide.csv`, 12-col `opengamedata.tsv`, refined xAPI verbs, `0 PII remaining`, and updated `DATASET_CARD.md`.
  - `analysis/python/run_analysis.py` (+ `outputs/**`) & `analysis/r/ancova_fidelity.R`: Added 12-col `opengamedata.tsv` schema validation and `scaffold_adoption_rate` / process metrics reporting.
  - `ai/{llms.txt,skill/SKILL.md}`, `.github/workflows/ci.yml` (added `build:browser`, `benchmark`, `r-syntax-check`), `CHANGELOG.md` (`v0.2.0`), `README.md`, and `docs/PAPER_BLUEPRINT.md` (Section 5 system evaluation summary).
- **Verified**:
  - `pnpm -r typecheck && pnpm -r test && pnpm -r build`: 6/6 packages 0 TS errors, 10 test files / **37/37 tests passed**.
  - `pnpm run build:browser && pnpm run build:site`: IIFE sandbox smoke test PASSED (`22.32 kB` gzip) and unified `dist-site/` built cleanly.
  - `pnpm run benchmark`: **TP=58, FP=1, TN=59, FN=2** (**Precision 98.31%, Recall 96.67%, F1 97.48%, FPR 1.67%**); `logGameplay` p50 `0.0094 ms` / p95 `0.0134 ms`; `runGuardrailPipeline` p50 `0.0257 ms` / p95 `0.0471 ms`; 1,120-event full bundle `27.58 ms`.
  - `pnpm run dataset:generate && D:\PYTHON313\python.exe analysis/python/run_analysis.py`: OK (`ogd_valid = true`, `ogd_tsv_valid = true`, `xapi_valid = true`, `lsa_max_abs_z_diff_vs_sdk = 0.0`, `0 PII remaining`).
- **Next**: Master Control final `v0.2.0` acceptance review (no remote push or npm publish executed).

### [2026-12-26] M6 Final Acceptance & v0.2.0 Sign-Off · Master Control
- **Verdict**: **v0.2.0 Officially Accepted** (`a9df4d5` + manifest version sync to `0.2.0`).
- **Verified**:
  - Full gate passed independently: `pnpm -r typecheck && pnpm -r test && pnpm -r build && pnpm run build:browser && pnpm run build:site && pnpm run benchmark && python analysis/python/run_analysis.py` (6/6 packages, 10 test files / **37/37 tests passed**, `22.32 kB` gzip single-file IIFE sandbox verified, Python ANCOVA/LSA/ENA/OGD-JSONL/OGD-TSV/xAPI all valid with `0.0` LSA $|\Delta z|$ vs SDK).
  - Adversarial benchmark integrity confirmed: 120 realistic EN/ZH cases honestly document deterministic boundaries (`TP=58, FP=1, TN=59, FN=2`; Precision `98.31%`, Recall `96.67%`, F1 `97.48%`, FPR `1.67%`, naming both semantic circumlocution FNs and the `"第6步"` FP explicitly).
  - Release version hygiene fixed: synced `0.2.0` across root `package.json`, `packages/{core,scaffold,exporters}/package.json`, `CITATION.cff`, and `site/index.html` (while keeping backward-compatible data contract `SCHEMA_VERSION = '0.1.0'`).
- **Next**: Ready for PI's next step (public GitHub push/Pages/Zenodo, real-game integration `v0.3.0`, or manuscript drafting).

### [2026-12-26] Post-v0.2.0 Second-Pass Deep Critique & v0.3.0 Plan · Master Control
- **Findings Logged for v0.3.0 (`M7` + `M8`)**:
  1. **Guardrail Architecture & FP Bug**: `Guardrail.evaluate` is sync-only (blocks plugging in async Tier-2 semantic LLM-Judge guardrails to catch circumlocution spoilers like `"between 44 and 46"`); numeric spoiler regex lacks EN/ZH ordinal context exclusions (`"第6步"`, `"Step 6"`, `"Level 6"`), causing real STEM false positive `NEG-NUM-06`.
  2. **Missing RCT Data Quality Auditor**: Lacks a zero-dependency `auditDatasetIntegrity(sessions)` checking monotonic `seq`/timestamps, differential attrition across arms, $\chi^2$ randomization balance, uncoded event loss rate, cross-arm contamination, default-salt risk, and zero-PII gate.
  3. **LSA/ENA Depth**: `exportLSASequence` lacks configurable `lag` (Lag-1/2/3) and `collapseConsecutiveDuplicates` (critical for noisy continuous slider actions); `@opendgbl/exporters` lacks a JS/TS `computeENAAdjacencyMatrix` matching Python/rENA $W=4$ sphere normalization for live browser previews.
  4. **IDB Mid-Session Failover**: `IndexedDBStorageAdapter` handles `openDb()` fallback but throws uncaught on mid-session `QuotaExceededError`/`AbortError` during `appendEvent`/`saveSession`.
  5. **Frontend & Bridge Parity Bugs**: `examples/microgame-demo` declares `parameter_adjust: ['MANIPULATE']` in `CODING_MAP` but never calls `logGameplay('parameter_adjust', ...)` (dead code!), and has not yet surfaced M5 multi-turn history, budget/cooldown HUD, offline roster entry codes, or same-origin Inspector link; `bridges/godot-html5/opendgbl-host.js` lacks M5 options; `apps/inspector` lacks ENA SVG network contrast & RCT Integrity tabs.
- **Next**: Dispatch Dev Window #7 for **M7** (Core v0.3.0 + Hybrid Guardrail Benchmark) → then Dev Window #8 for **M8** (Microgame/Inspector/Godot parity + Chrome same-origin E2E).

### [2026-12-27] M7 · Dev Window #7
- **Baseline**: `main` @ `7d96956` (strictly scoped to `packages/{core,scaffold,exporters}/**`, `benchmarks/**`, and `PROJECT_STATE.md`; zero edits to `apps/`, `examples/`, `bridges/`, `datasets/`, `analysis/`).
- **5 Upgrades Delivered**:
  1. **Two-Tier Hybrid Guardrails + Ordinal Numeric FP Fix** (`packages/scaffold/src/{types,guardrails,engine,index}.ts`, `tests/m7-hybrid-guardrails.test.ts`): Added `maskOrdinalNumericReferences` exempting EN/ZH non-answer ordinals (`第6步`, `图6`, `表6`, `Step 6`, `Trial #6`, `Figure 6`) while preserving real spoiler detection; extended `Guardrail.evaluate` to `GuardrailResult | Promise<GuardrailResult>` (with backward-compatible `SyncGuardrail` / `AsyncGuardrail` subtypes); added `runGuardrailPipelineAsync` (wired into `ScaffoldEngine`, short-circuiting on Tier-1 blocks) and zero-dep Tier-2 `createSemanticJudgeGuardrail({ provider, policy: 'fail_open' | 'fail_closed', timeoutMs, systemPrompt })` enforcing strict `{ spoiler, reason }` JSON and emitting `spoiler_semantic_judge`.
  2. **IndexedDB Runtime Failover** (`packages/core/src/storage.ts`, `tests/m7-idb-failover.test.ts`): Added shadow write mirroring + mid-session `try/catch` failover across `saveSession` / `appendEvent` / `getSession` / `getEvents` / `listSessions` / `clear` on `QuotaExceededError` / `AbortError` / transaction failures, invoking `onFallback(reason)` once and merging pre-failover IDB records with post-failover memory writes deduplicated by `eventId` / `sessionId`; also upgraded `MemoryStorageAdapter` event indexing to $O(1)$ `Map`.
  3. **RCT Data Quality & Internal Validity Auditor** (`packages/exporters/src/integrity.ts`, `src/index.ts`, `tests/m7-integrity-lsa-ena.test.ts`): Added zero-dep `auditDatasetIntegrity(sessions, options?)` returning `overallStatus` (`pass`/`warn`/`fail`), `timelineChecks` (non-monotonic/duplicate/gap `seq`, backward timestamps), `attritionByArm` + `maxDifferentialAttrition` (WWC 15% warning), `armBalance` (pure-TS Pearson $\chi^2$ + Lanczos/incomplete-Gamma `chiSquareUpperTailPValue`), `codingCoverage`, `fidelityAndPrivacy` (`protocolDeviationCount`, `defaultStudySaltSessionCount`, `remainingPIIHitCount`), and structured `issues`.
  4. **Multi-Lag LSA + Duplicate Collapse & TS ENA Adjacency Matrix** (`packages/exporters/src/{lsa,ena,index}.ts`, `tests/m7-integrity-lsa-ena.test.ts`): Added `lag` (`1 | 2 | 3`, `computeLagTransitionMatrix`) and `collapseConsecutiveDuplicates` to `exportLSASequence`; added `computeENAAdjacencyMatrix(sessions, options?)` implementing exact Shaffer–Ruis $W=4$ moving stanza window + L2 unit-sphere normalization, per-arm node strengths, and pairwise arm contrast edges (`0.000000` max $|\Delta w|$ across all 53 non-zero edges vs `analysis/python/outputs/summary_metrics.json` on `datasets/sample-v0.1`).
  5. **120-Case System Evaluation Benchmark Upgrade** (`benchmarks/run-benchmarks.ts`, `benchmarks/outputs/{system_eval_report.md,system_eval_metrics.json}`): Unchanged 120-case `benchmarks/guardrail-cases.ts` evaluated under both **Tier-1 Only** (`TP=58, FP=0, TN=60, FN=2` -> **Precision 100.00%, Recall 96.67%, F1 98.31%, FPR 0.00%**, keeping 2 honest semantic-circumlocution FNs) and **Tier-1 + Tier-2 Hybrid (Simulated Judge)** (`TP=60, FP=0, TN=60, FN=0`, `62/120 = 51.67%` Tier-2 invocation rate -> `48.33%` short-circuited locally, explicitly caveating ~250–800 ms real LLM judge latency).
- **Verified**:
  - `pnpm -r typecheck && pnpm -r test && pnpm -r build`: passed across all 6 workspace packages (13 test files / **50/50 tests passed**, +3 files / +13 new M7 tests, zero regressions in `inspector`, `microgame-demo`, `pharmacy-adapter`; zero external runtime deps, zero `any`, zero `node:` imports).
  - `pnpm run benchmark`: `logGameplay` p50 `0.0051 ms` / p95 `0.0134 ms`; Tier-1 guardrail p50 `0.0347 ms` / p95 `0.0796 ms`; Hybrid simulated guardrail p50 `0.0435 ms` / p95 `0.1050 ms`; 1,120-event `computeENAAdjacencyMatrix` `2.578 ms`, `auditDatasetIntegrity` `6.244 ms`, full bundle `38.313 ms`.
- **Next**: Master Control acceptance of M7 → dispatch Dev Window #8 for **M8** (`microgame-demo`, `apps/inspector` ENA SVG + RCT Audit views, `bridges/godot-html5`, same-origin Chrome E2E).

### [2026-12-27] M7 Acceptance & Edge-Case Hardening · Master Control
- **Verdict**: **Accepted** (`cbf9e0a` + surgical Master Control hardening). All 5 M7 core upgrades strictly respected write scope (`benchmarks/guardrail-cases.ts` untouched, zero external runtime deps, zero `node:` imports, zero `any` in `src/`).
- **Independent Numerical & Statistical Cross-Verification**:
  - `computeENAAdjacencyMatrix` vs `analysis/python/outputs/summary_metrics.json` on `datasets/sample-v0.1`: **53/53 non-zero edges matched with `maxDiff = 0.0`**.
  - `chiSquareUpperTailPValue` vs Python `scipy.stats.chi2.sf` across 7 `(chi2, df)` test points (`df=1..16`): **15-digit floating-point agreement**.
  - `auditDatasetIntegrity(sample-v0.1)`: `overallStatus = 'pass'`, 0 issues, 0 PII remaining.
- **Surgical Hardening Fixes Applied**:
  1. `packages/scaffold/src/guardrails.ts` (+ `tests/m7-hybrid-guardrails.test.ts`): Hardened `EN_ORDINAL_REFERENCE_REGEX` with negative lookahead `(?![A-Za-z0-9%°Ω度欧安伏毫微])` so non-ASCII unit-suffixed strings like `"Step 6Ω"` or `"Figure 6°"` cannot exploit `\b` to bypass bare-numeric `forbiddenAnswers: ['6']`.
  2. `packages/exporters/src/integrity.ts` (+ `tests/m7-integrity-lsa-ena.test.ts`): Added session-to-event arm consistency check (`ev.arm !== record.session.arm`) so cross-arm contamination inside a session is caught even when `ev.arm === ev.scaffoldAudit.arm`.
- **Next**: Dispatch Dev Window #8 for **M8** (`microgame-demo`, `apps/inspector`, `bridges/godot-html5`, `scripts/browser-entry.ts`, `v0.3.0` docs/manifests, and real Chrome same-origin `dist-site/` E2E smoke test).

### [2026-12-27] M8 · Dev Window #8
- **Baseline**: `main` @ `7c75dab` (strictly within M8 write scope; zero edits to `packages/*/src/**`, `datasets/sample-v0.1/**`, or `benchmarks/guardrail-cases.ts`; zero external runtime dependencies added).
- **5 Deliverables Completed**:
  1. **`examples/microgame-demo` v0.3.0 Parity** (`src/{session-helpers,main,puzzles}.ts`, `src/styles.css`, `index.html`, `tests/puzzles.test.ts`):
     - Fixed dead `parameter_adjust` (`MANIPULATE`) logging via `createDebouncedParameterLogger` (`250ms` debounce on `input` + immediate flush on `change`/submit/scaffold/next-level + live in-place timeline DOM patch preserving slider focus).
     - Added PII-scrubbed multi-turn level dialogue history panel (`scaffoldEngine.getHistory(level.id)`) with immediate `hydrateFromStorage()` on `resumeSession()`.
     - Added live hint budget & cooldown HUD (`maxScaffoldsPerLevel: 4`, `maxScaffoldsPerSession: 10`, `cooldownMs: 1500`) and rate-limit status pill.
     - Added **Offline Classroom Roster Code** setup mode (`DEFAULT_DEMO_ROSTER` `P01..P12` exact 4/4/4 balance + pasteable Inspector CSV) wired into `StudyConfig.roster`, alongside the existing quick-demo arm selector.
     - Added same-origin `../inspector/` navigation links on topbar & summary screen + inline SVG favicon (+2 new Vitest tests -> 5/5 passed).
  2. **`apps/inspector` ENA SVG, RCT Integrity & Multi-Lag LSA** (`src/{views,main}.ts`, `src/styles.css`, `index.html`, `tests/inspector.test.ts`):
     - Added interactive LSA `Lag (1 | 2 | 3)` buttons and `Collapse consecutive duplicates` toggle driving live transition z-scores, GSEQ `.sds` preview, and `.csv`/`.sds` downloads.
     - Added **Tab 4: ENA Network Contrast** rendering zero-dependency native SVG single-arm epistemic network + diverging two-color pairwise contrast network (`armA > armB` Teal vs. `armB > armA` Orange) + top difference edges table (`resolveENAArmContrast`).
     - Added **Tab 5: RCT Integrity & Attrition** rendering `auditDatasetIntegrity` (`PASS`/`WARN`/`FAIL` badge, timeline monotonicity/timestamp checks, WWC differential attrition table, Pearson $\chi^2$ arm balance, coding coverage, fidelity/privacy gate, and severity-sorted issues) + inline SVG favicon (+3 new Vitest tests -> 7/7 passed).
  3. **`bridges/godot-html5` v0.3.0 Parity** (`opendgbl-host.js`, `OpenDGBLBridge.gd`, `README.md`):
     - Forwarded `subjectSalt`, `roster`, `maxHistoryTurns`, `maxScaffoldsPerLevel`, `maxScaffoldsPerSession`, `cooldownMs`, `rateLimitMessage`, auto `hydrateFromStorage()` on `resumeSession`, `rePseudonymizeOnExport` in `downloadAnonymizedBundle` / `download_anonymized_bundle`, and added `downloadOpenGameDataTSV` / `download_opengamedata_tsv`.
  4. **Single-File Browser IIFE, Same-Origin Site, AI Kit & `v0.3.0` Manifests**:
     - Bumped `OPENDGBL_KIT_VERSION` to `'0.3.0'` (`scripts/browser-entry.ts`) and `0.2.0` -> `0.3.0` across root `package.json`, `packages/{core,scaffold,exporters}/package.json`, `CITATION.cff`, `site/index.html` (with inline SVG favicon), `ai/llms.txt`, `ai/skill/SKILL.md`, `README.md`, `CHANGELOG.md`, and `docs/PAPER_BLUEPRINT.md`.
  5. **Real Chrome Same-Origin `dist-site/` E2E Smoke Test (`channel: 'chrome'`)**:
     - Served `dist-site/` on an ephemeral localhost port; verified landing `v0.3.0` badge, roster mode preview (`Code P01 → static_hint`), `parameter_adjust`/`MANIPULATE` slider logging, normal scaffold + `3/4` budget HUD + `2 msgs` multi-turn history, real page reload -> `resumeSession()` restoring `2 msgs` hydrated history, spoiler leak -> `guardrail: block_fallback` (`3 msgs`), same-origin `/demo/` → `../inspector/` auto-loading IndexedDB session (`1 / 8` containing `MANIPULATE`), 15-student classroom demo (`16 / 265`), LSA `Lag-1 (152)` → `Lag-2 + Collapse (125)`, ENA single SVG (`9 circles, 22 lines`) & contrast SVG (`9 circles, 27 lines`), RCT Integrity tab (`RCT INTEGRITY: FAIL`, `χ²(2) = 0.13, p = 0.9394`), **0 `console.error`**, **0 `pageerror`**; browser & HTTP server cleanly closed and temporary E2E script removed.
- **Verified**:
  - `pnpm -r typecheck && pnpm -r test && pnpm -r build`: 6/6 packages 0 TS errors, **13 test files / 56/56 tests passed** (+5 new M8 tests).
  - `pnpm run build:browser && pnpm run build:site`:
    - `dist-browser/opendgbl-kit.global.js`: `173.97 kB`; `opendgbl-kit.global.min.js`: **`83.97 kB` min / `28.10 kB` gzipped**; clean Node `vm` check verified `OPENDGBL_KIT_VERSION === '0.3.0'` and all M7 exports (`createSemanticJudgeGuardrail`, `auditDatasetIntegrity`, `computeENAAdjacencyMatrix`, `computeLagTransitionMatrix`, `exportOpenGameDataTSV`).
    - Vite bundles: `microgame-demo` `113.99 kB` (`36.00 kB` gzip) JS; `inspector` `121.55 kB` (`37.84 kB` gzip) JS; unified `dist-site/` built cleanly.
- **Notes**: Local commit only (no remote push or npm publish); `examples/microgame-demo` and `apps/inspector` remain lightweight pure TS + native SVG with zero charting/UI framework dependencies.
- **Next**: Master Control final acceptance of M8 & `v0.3.0` sign-off.

### [2026-12-27] M8 Final Acceptance & v0.3.0 Sign-Off · Master Control
- **Verdict**: **v0.3.0 Officially Accepted** (`1ab3632` + surgical slider-release dedup hardening). All M8 boundaries respected (`packages/*/src/**`, `datasets/sample-v0.1/**`, and `benchmarks/guardrail-cases.ts` untouched; zero external runtime deps across all packages; zero charting/UI library bloat).
- **Verified**:
  - Full workspace gate passed independently: `pnpm -r typecheck && pnpm -r test && pnpm -r build && pnpm run build:browser && pnpm run build:site` (6/6 packages, 13 test files / **56/56 tests passed**, 0 TS errors).
  - Single-file browser IIFE (`dist-browser/opendgbl-kit.global.min.js`: `83.97 kB` min / **`28.10 kB` gzipped**) independently verified in clean Node `vm` sandbox: `OPENDGBL_KIT_VERSION === '0.3.0'` with zero missing M7/M8 exports (`createSemanticJudgeGuardrail`, `runGuardrailPipelineAsync`, `auditDatasetIntegrity`, `computeENAAdjacencyMatrix`, `computeLagTransitionMatrix`, `exportOpenGameDataTSV`).
  - Release version manifests synchronized to `0.3.0` across root `package.json`, `packages/{core,scaffold,exporters}/package.json`, `CITATION.cff`, `scripts/browser-entry.ts`, `site/index.html`, `README.md`, `CHANGELOG.md`, `ai/{llms.txt,skill/SKILL.md}`, and `docs/PAPER_BLUEPRINT.md` (preserving `SCHEMA_VERSION = '0.1.0'`).
  - Security & parity audit passed: strict `escapeHtml` across ENA SVG and RCT Integrity rendering, 1-to-1 Godot `OpenDGBLBridge.gd` ↔ `opendgbl-host.js` parity, and unified `dist-site/` verified with all relative `./assets/*` and inline SVG favicons.
- **Surgical Hardening Fix Applied**:
  - `examples/microgame-demo/src/session-helpers.ts` (+ `tests/puzzles.test.ts`): Added last-emitted value deduplication inside `createDebouncedParameterLogger` so releasing a slider (`change`) after a >250 ms drag pause does not emit a duplicate identical `parameter_adjust` (`MANIPULATE`) event that could bias uncollapsed Lag-1 LSA self-transitions.
- **Next**: Ready for PI decision — confirm GitHub repo URL for remote push/Pages/Zenodo, wire into a real local game (`v0.4.0`), or begin manuscript drafting.

### [2026-12-27] Post-v0.3.0 Third-Pass Deep Critique & v0.4.0 Plan · Master Control
- **Audit Scope**: Deep code-level review of `packages/core/src/{client,assignment,storage,privacy,types}.ts`, `packages/scaffold/src/providers.ts`, `packages/exporters/src/{bundle,spss,opengamedata,xapi}.ts`, `analysis/python/run_analysis.py`, and `.github/workflows/ci.yml` against BRM/C&E/IEEE ToG reviewer standards and real K-12 classroom deployment failure modes.
- **6 Concrete Gaps Identified for v0.4.0 (`M9` + `M10`)**:
  1. **P0 Volatile Sync Queue**: `OfflineSyncQueue` stores pending batches only in memory (`this.queue = []`), losing unsynced sync-state watermarks on page reload or Chromebook sleep; lacks exponential backoff retry, storage rehydration, and browser `pagehide`/`visibilitychange`/`online` lifecycle hooks.
  2. **P0 Unwired Web Crypto SHA-256**: `pseudonymizeSubjectSha256` exists in `@opendgbl/core`, yet async `OpenDGBLClient.startSession()` still unconditionally calls sync non-crypto `pseudonymizeSubject` (`fnv1aHex`).
  3. **P0 Missing Longitudinal / Delayed Post-Test Support**: `SurveyPhase` omits `'delayed'` (retention testing 1–2 weeks post-intervention, standard in C&E/JCAL DGBL RCTs), `exportSPSSWideCSV` lacks `granularity: 'subject'` cross-session longitudinal merging (`retention_gain_*`, `retention_change_*`), and `auditDatasetIntegrity` does not yet detect cross-session `subject_arm_conflict` (same `subjectId` routed to conflicting arms across sessions).
  4. **P1 Production LLM Provider Fragility**: `OpenAICompatibleProvider` fails immediately on transient `429/502/503/504` classroom burst errors (no retry/Retry-After), rejects modern array-part `choices[0].message.content`, and does not strip `<think>...</think>` / `<reasoning>...</reasoning>` chain-of-thought blocks emitted by 2026 reasoning models (causing either spoiler leaks or false-positive blocks).
  5. **P1 Unity WebGL Engine Gap**: Serious-games ecosystems (`ogd-log-unity`, `xasu-unity`) heavily rely on Unity WebGL; adding a lightweight zero-dependency `bridges/unity-webgl/` (`.jslib` + `OpenDGBLBridge.cs` + host glue) completes Web + Godot 4 + Unity WebGL coverage without bloating core packages.
  6. **P1 Bundle & Analysis Parity**: `AnonymizedBundleManifest` omits a compact `integritySummary`; Inspector lacks SPSS Subject-Level longitudinal export and Integrity Audit report download (`.json`/`.md`); Python/R analysis scripts are not yet synced with M7 multi-lag/collapse LSA and integrity checks.
- **Next**: Dispatch Dev Window #9 for **M9** (Core v0.4.0) → then Dev Window #10 for **M10** (Unity WebGL bridge, Longitudinal Inspector, Demo SHA-256/lifecycle, Analysis & v0.4.0 Chrome E2E).

### [2026-12-27] M9 · Dev Window #9
- **Baseline**: `main` @ `b00035a` (strictly scoped to `packages/{core,scaffold,exporters}/**` + `PROJECT_STATE.md`; zero out-of-scope edits; zero external runtime deps, zero `node:` imports, zero `any` in `packages/*/src/**`, `SCHEMA_VERSION = '0.1.0'` preserved).
- **4 Core Upgrades Delivered**:
  1. **Durable Offline Sync Queue & Browser Lifecycle Flush** (`packages/core/src/{types,storage,client,index}.ts`, `tests/m9-sync-sha256-lifecycle.test.ts`):
     - Added `SyncStateStore` interface, `createMemorySyncStateStore()`, and safe-degrading `createLocalStorageSyncStateStore(keyPrefix?)`.
     - Upgraded `OfflineSyncQueue` with acknowledged `eventId` watermark persistence, idempotent `rehydratePendingFromStorage(storage, studyId)`, serialized in-flight flush guard, and capped exponential backoff retries (`maxRetries`, `retryBaseDelayMs`, injectable `sleepFn`; default `maxRetries = 0` for instant backward-compatible failure behavior).
     - Added `OpenDGBLClient.rehydrateSyncQueue()` and `OpenDGBLClient.attachBrowserLifecycleHandlers(target?)` hooking `pagehide`, `visibilitychange` (when `hidden`), and `online` with clean idempotent `detach()` (safe no-op in Node/SSR).
  2. **First-Class Web Crypto SHA-256 Client Pseudonymization** (`packages/core/src/{types,client}.ts`, `tests/m9-sync-sha256-lifecycle.test.ts`):
     - Added `StudyConfig.pseudonymization?: 'fnv1a' | 'sha256'` (default `'fnv1a'` for 100% backward compatibility), wired `await pseudonymizeSubjectSha256(rawSeed, salt)` into `startSession()`, added `assignArmAsync()`, and logged `pseudonymizationAlgorithm` inside `session_start.payload`.
  3. **Longitudinal / Delayed Post-Test Support, Subject-Level SPSS Merge & Integrity Manifest** (`packages/core/src/types.ts`, `packages/exporters/src/{spss,integrity,bundle,index}.ts`, `tests/m9-longitudinal-integrity.test.ts`):
     - Extended `SurveyPhase` with `'delayed'`; upgraded `exportSPSSWideCSV` with `granularity: 'subject'` longitudinal cross-session merge (`session_count`, `session_ids`, summed counts/duration, unioned `levels_completed`, recomputed weighted rates/latency, chronologically merged `pre_*`/`mid_*`/`post_*`/`delayed_*` + automatic `gain_*`, `retention_gain_*`, `retention_change_*`) while keeping session-level output 100% identical when no `'delayed'` surveys exist.
     - Upgraded `auditDatasetIntegrity` with `hasDelayedSurvey` in `ArmAttritionMetrics` and cross-session `subjectArmConflictCount` (`severity: 'error'`, `code: 'subject_arm_conflict'`).
     - Attached compact `integritySummary` (`overallStatus`, `maxDifferentialAttrition`, `armBalanceChiSquare`, `armBalancePValue`, `uncodedEventRate`, `subjectArmConflictCount`, `issueCount`) to `AnonymizedBundleManifest`.
  4. **Production-Hardened `OpenAICompatibleProvider`** (`packages/scaffold/src/{providers,index}.ts`, `tests/m9-provider-hardening.test.ts`):
     - Added capped exponential backoff retries (`maxRetries: 2`, `retryBaseDelayMs: 300`, injectable `sleepFn`) for HTTP `429`/`500`/`502`/`503`/`504` (honoring numeric & HTTP-date `Retry-After`) and network `TypeError` failures with immediate `AbortSignal` exit and zero retries on 4xx client errors (`400`/`401`/`403`/`404`).
     - Added structured array-part `choices[0].message.content` parsing (`type: 'text' | 'output_text'`) and exported `stripReasoningTags(text)` (`stripReasoningTags: true` default) stripping closed `<think>`/`<reasoning>` blocks and unclosed leading reasoning tags safely without harming benign comparison text.
- **Verified**:
  - `pnpm -r typecheck && pnpm -r test && pnpm -r build`: passed across all 6 workspace packages (0 TS errors; **16 test files / 67/67 tests passed**, +3 test files / +11 new M9 tests, 0 regressions across existing 56 tests; clean ESM+CJS+DTS and Vite builds).
  - Invariant scan confirmed `0` `any` hits, `0` `node:` imports, and `0` external runtime dependencies across `packages/{core,scaffold,exporters}/src/**`.
- **Next**: Master Control acceptance of M9 → dispatch Dev Window #10 for **M10**.

### [2026-12-27] M9 Acceptance & Edge-Case Hardening · Master Control
- **Verdict**: **Accepted** (`10824eb` + surgical Master Control hardening). All 4 M9 core upgrades respected strict write scope (zero edits to apps/examples/bridges/datasets/analysis; zero external runtime deps, zero `node:` imports, zero `any` in `src/`).
- **Surgical Hardening Fixes Applied**:
  1. `packages/exporters/src/bundle.ts` (+ `tests/m9-longitudinal-integrity.test.ts`): Forwarded `options?.lsaOptions?.codingMap ?? options?.enaOptions?.codingMap` into `auditDatasetIntegrity` inside `exportAnonymizedBundle` so bundles relying on `codingMap` are not falsely flagged with `uncodedEventRate > 0` in `manifest.integritySummary`.
  2. `packages/scaffold/src/providers.ts` (+ `tests/m9-provider-hardening.test.ts`): Hardened `stripReasoningTags` to also strip unclosed trailing `<think>`/`<reasoning>` tails (e.g., `max_tokens` truncation mid-thought after a leading Socratic hint) without affecting benign text.
- **Next**: Dispatch Dev Window #10 for **M10** (`bridges/unity-webgl`, Inspector longitudinal SPSS & Integrity report export, Demo SHA-256 + lifecycle hook, Python/R Lag-2/collapse & integrity sync, `v0.4.0` IIFE/site/docs, and real Chrome same-origin E2E).

### [2026-12-27] M10 · Dev Window #10
- **Baseline**: `main` @ `bcab266` (strictly scoped to M10 write scope; zero edits to `packages/*/src/**`, `datasets/sample-v0.1/**`, or `benchmarks/guardrail-cases.ts`; zero external runtime/charting/UI deps; `SCHEMA_VERSION = '0.1.0'` preserved).
- **5 Deliverables Completed**:
  1. **Zero-Dependency Unity WebGL Bridge & Godot Host Sync** (`bridges/unity-webgl/{Plugins/WebGL/OpenDGBLBridge.jslib,Scripts/OpenDGBLBridge.cs,opendgbl-unity-host.js,README.md}`, `bridges/godot-html5/{opendgbl-host.js,README.md}`):
     - Built full 3-layer Unity WebGL bridge (10 `OpenDGBL_*` symbols with verified 1-to-1 `.jslib` ↔ `.cs` ↔ `opendgbl-unity-host.js` parity, `SendMessage` callbacks, safe Unity Editor/Desktop fallback, SHA-256 default, `'delayed'` survey phase, lifecycle flush, `rePseudonymize` bundle download, and 12-col OpenGameData `.tsv` download).
     - Synced `bridges/godot-html5/opendgbl-host.js` & `README.md` with `pseudonymization: 'sha256'`, `syncStateStore`, `rehydrateSyncQueue()`, and `attachBrowserLifecycleHandlers()`.
  2. **`apps/inspector` Longitudinal Workbench & Integrity Report Export** (`apps/inspector/src/{demo-data,views,main}.ts`, `styles.css`, `tests/inspector.test.ts`):
     - Added SPSS granularity selector (`Session-Level` vs `Subject-Level Longitudinal` downloading `opendgbl_spss_subject_longitudinal.csv` with `session_count`, `delayed_*`, `retention_gain_*`, `retention_change_*`).
     - Added optional `{ includeDelayedFollowUp?: boolean }` in `generateClassroomDemoSessions` + `"Include Day-14 Delayed Follow-up"` checkbox generating 30 two-wave longitudinal sessions across 15 learners (100% backward-compatible with existing 2-arg call).
     - Added `Delayed` survey column (`hasDelayedSurvey`) to WWC attrition table, `armConflicts` (`subjectArmConflictCount`) to Fidelity & Privacy Gate card, `renderIntegrityAuditMarkdown(report)`, and **Download Integrity Report (`.md` / `.json`)** buttons.
  3. **`examples/microgame-demo` SHA-256 & Browser Lifecycle Flush** (`examples/microgame-demo/src/{main,puzzles}.ts`):
     - Enabled `pseudonymization: 'sha256'` (`subj_<16-hex>`) in `createClient()` and wired `client.attachBrowserLifecycleHandlers()` with clean `detachLifecycle?.()` teardown on every client re-creation.
  4. **Python & R Analysis Pack Sync** (`analysis/python/{run_analysis.py,outputs/*}`, `analysis/r/{ancova_fidelity.R,lsa_ena_analysis.R}`):
     - Generalized Python LSA to support configurable `lag` and `collapse_duplicates` (added Lag-2 consecutive-duplicate-collapsed LSA: `2,472` transitions while preserving exact `0.0` max `|Δz|` parity vs SDK Lag-1), added Pearson $\chi^2$ arm-balance check (`scipy.stats.chisquare`: `χ² = 0.0, p = 1.0`), and safe optional `manifest.get("integritySummary")`.
     - Synced R scripts with optional `delayed_*`/`retention_gain_*` longitudinal retention ANCOVA, Pearson `chisq.test`, and reusable `compute_lag_z(df_sub, lag_k, collapse_duplicates)`.
  5. **Single-File Browser IIFE, Same-Origin Site, `v0.4.0` Manifests/Docs & Real Chrome E2E**:
     - Bumped `0.3.0` → `0.4.0` across `scripts/browser-entry.ts` (`OPENDGBL_KIT_VERSION = '0.4.0'`), root `package.json`, `packages/{core,scaffold,exporters}/package.json`, `CITATION.cff`, `site/index.html`, `ai/{llms.txt,skill/SKILL.md}`, `README.md`, `CHANGELOG.md`, and `docs/PAPER_BLUEPRINT.md`.
     - Real headless Chrome (`channel: 'chrome'`) same-origin `dist-site/` E2E smoke test PASSED: landing `v0.4.0` badge, `/demo/` SHA-256 subject ID (`subj_7adaace3efa85c7b`), `parameter_adjust`/`MANIPULATE` logging, same-origin `../inspector/` IndexedDB session load, Day-14 longitudinal classroom demo (`31` sessions → `16` Subject-Level SPSS CSV rows with `retention_gain_*`), RCT Integrity tab (`15` delayed surveys, `armConflicts=0`, real `.md` & `.json` downloads), ENA SVG (`18 circles, 43 lines`), **0 `console.error`**, **0 `pageerror`**; browser & server closed cleanly and scratch script removed.
- **Verified**:
  - `pnpm -r typecheck && pnpm -r test && pnpm -r build`: 6/6 packages 0 TS errors, **16 test files / 69/69 tests passed** (+1 new M10 longitudinal/integrity Inspector test; 0 regressions), clean ESM/CJS/DTS & Vite builds (`microgame-demo` `128.21 kB` / `40.68 kB` gzip; `inspector` `135.31 kB` / `41.25 kB` gzip).
  - `pnpm run build:browser && pnpm run build:site`: `dist-browser/opendgbl-kit.global.js` (`195.53 kB`), `opendgbl-kit.global.min.js` (**`93.63 kB` min / `30.80 kB` gzipped**); clean Node `vm` sandbox confirmed `OPENDGBL_KIT_VERSION === '0.4.0'` and all M9 exports present (`missingIife: []`).
  - `D:\PYTHON313\python.exe analysis/python/run_analysis.py`: exited `0` (`ancova_F = 88.6054`, `partial_eta_sq = 0.6733`, `arm_balance_chi2 = 0.0`, `p = 1.0`, `lsa_max_abs_z_diff_vs_sdk = 0.0`, `lsa_lag2_collapsed_transitions = 2472`, `ogd/ogd_tsv/xapi valid = true`).
  - Unity & Godot symbol parity script confirmed `unityJslibCsParity: true` (10 symbols), `missingUnityHost: []`, `missingGodotHost: []`.
- **Notes**: Local commit only (no remote push or npm publish); R script runtime verification relies on CI `r-syntax-check` job (local Windows host does not have `Rscript` installed; static syntax verified).
- **Next**: Master Control final acceptance of M10 & `v0.4.0` sign-off.

### [2026-12-27] M10 Final Acceptance & v0.4.0 Sign-Off · Master Control
- **Verdict**: **v0.4.0 Officially Accepted** (`M10` + surgical Unity global-host export fix). All M10 boundaries respected (`packages/*/src/**`, `datasets/sample-v0.1/**`, and `benchmarks/guardrail-cases.ts` untouched; zero external runtime/charting/UI deps; `SCHEMA_VERSION = '0.1.0'` preserved).
- **Verified**:
  - Full workspace + browser + site + Python reproducibility gate passed independently: `pnpm -r typecheck && pnpm -r test && pnpm -r build && pnpm run build:browser && pnpm run build:site && D:\PYTHON313\python.exe analysis/python/run_analysis.py` (6/6 packages, 16 test files / **69/69 tests passed**, Python bit-for-bit reproducible with `0` `git diff` on `analysis/python/outputs/`, ANCOVA $F=88.61$, $\chi^2=0.0$ / $p=1.0$, LSA Lag-1 max $|\Delta z|=0.0$, Lag-2 collapsed = `2,472` transitions).
  - Single-file browser IIFE (`dist-browser/opendgbl-kit.global.min.js`: `93.63 kB` min / **`30.80 kB` gzipped**) independently verified in Node `vm` sandbox: `OPENDGBL_KIT_VERSION === '0.4.0'` with zero missing exports (`missing: []`).
  - Release version manifests synchronized to `0.4.0` across root `package.json`, `packages/{core,scaffold,exporters}/package.json`, `CITATION.cff`, `scripts/browser-entry.ts`, `site/index.html`, `README.md`, `CHANGELOG.md`, `ai/{llms.txt,skill/SKILL.md}`, and `docs/PAPER_BLUEPRINT.md`.
- **Surgical Fix Applied**:
  - `bridges/unity-webgl/opendgbl-unity-host.js`: Exported `mountOpenDGBLUnityHostFromGlobal(options)` referenced in the module's zero-build JSDoc header so zero-build Unity WebGL templates loading `opendgbl-kit.global.min.js` can call it directly (verified syntactically and functionally via Node ESM check).
- **Next**: Ready for PI decision — confirm GitHub repo URL for remote push/Pages/Zenodo, integrate into a real local game, or start drafting the *SoftwareX* / *IEEE ToG* / *BRM* manuscript.

### [2026-12-27] Post-v0.4.0 Multi-Disciplinary Critique & v0.5.0 Roadmap · Master Control
- **Audit Perspectives**: Computer Systems/Security, Game Studies (IEEE ToG/CHI PLAY), Learning Sciences/Psychometrics (BRM/C&E/LAK), and K-12 Classroom IT/IRB deployment.
- **Key Gaps Targeted in v0.5.0 (`M11` + `M12`)**:
  1. **Classroom Reboot-Card & Scale Resilience**: Add zero-dep Web `createHttpSyncTransport` (`fetch` + `keepalive`) + zero-dep local LAN Node collector (`tools/classroom-collector/server.mjs`), bounded `localStorage` ack watermark store (avoid 5 MB overflow), optional `navigator.locks` multi-tab `seq` serialization, and Inspector lazy derived-view caching verified under a 50,000-event Chrome stress test.
  2. **Standards & Interop Rigor**: Add machine-readable JSON Schemas (Draft 2020-12) in `schemas/**` + execute R scripts in GitHub Actions CI (`r-lib/actions/setup-r` + RSPM).
  3. **Learning Sciences & Psychometrics Depth**: Add Benjamini–Hochberg FDR correction (`pValue`, `qValueFdr`, `significantFdr`) to LSA, bidirectional qualitative ICR coding worksheet export & adjudicated code merge (`exportCodingWorksheetCSV` / `mergeAdjudicatedCodes`), plus Python ENA SVD1/SVD2 statistical tests & Cronbach's $\alpha$.
  4. **Game-Studies Generality & Real-LLM Evaluation**: Add <120 LOC open-ended non-STEM narrative dilemma adapter (`examples/narrative-dilemma-adapter`) with role-break/premature-moralizing guardrails (no single numeric answer), plus a runnable real-LLM red-team & Tier-2 Pareto evaluation harness (`benchmarks/llm-redteam-eval.ts`, supporting offline-sim CI & live API/Ollama runs) and explicit Threat Model documentation.
- **Next**: Dispatch Dev Window #11 for **M11** (Core v0.5.0 + JSON Schemas) → then Dev Window #12 for **M12** (LAN Collector, Narrative Adapter, Red-Team Harness, 50k Chrome Stress, Inspector Perf/ICR UI, Python/R/CI & v0.5.0 sync).

### [2026-12-27] M11 · Dev Window #11
- **Baseline**: `main` @ `3b22f6f` (strictly scoped to `packages/core/**`, `packages/exporters/**`, `schemas/**`, and `PROJECT_STATE.md`; zero out-of-scope edits; zero external runtime deps, zero `node:` imports, zero `any` in `packages/*/src/**`, `SCHEMA_VERSION = '0.1.0'` preserved).
- **4 Core Upgrades Delivered**:
  1. **Bounded Sync Watermarks, Zero-Dep HTTP Sync Transport & Cross-Tab Seq Lock** (`packages/core/src/{types,storage,transport,client,index}.ts`, `tests/m11-transport-scale-locks.test.ts`):
     - Upgraded `createLocalStorageSyncStateStore(keyPrefix?, options?)` with `maxTrackedIds` FIFO sliding window (default `10,000`), optional `storage` injection, and progressive halving fallback on `QuotaExceededError`.
     - Added zero-dependency `createHttpSyncTransport` (`POST` JSON, `keepalive: true` default, `X-OpenDGBL-Token`, custom headers, `AbortController` `timeoutMs: 8000`, injectable `fetchFn`, non-throwing `{ ok, error }` results integrating cleanly with `OfflineSyncQueue` retries).
     - Added `StudyConfig.enableCrossTabLock` (default `true`), $O(1)$ `StorageAdapter.getMaxSeq?` fast paths (`MemoryStorageAdapter` map lookup + `IndexedDBStorageAdapter` native `index.count` check), module-scoped per-`(storage, sessionId)` async mutex + Web Locks API (`navigator.locks.request`) with safe `SecurityError` fallback, and pre-increment `seq` reconciliation releasing the lock before sync network flushes.
  2. **LSA Multiple-Testing Benjamini–Hochberg FDR Correction** (`packages/exporters/src/{lsa,index}.ts`, `tests/m11-fdr-coding-schemas.test.ts`):
     - Added zero-dependency `twoTailedNormalPValue(z)` (rational Chebyshev `erfc`, max error `< 5e-8` vs `scipy.stats.norm.sf(|z|) * 2`) and `applyBenjaminiHochbergFDR(pValues)` (15-digit exact match with `scipy.stats.false_discovery_control(..., method='bh')`).
     - Extended `LSATransitionCell` with `pValue`, `qValueFdr`, `significantFdr` and `LSATransitionMatrix` with `fdrAlpha` (default `0.05`) and `fdrSignificantTransitions`, excluding IPF structural diagonal zeros from the BH test family while preserving 100% backward compatibility on `significant` / `significantTransitions`.
  3. **Bidirectional Qualitative / ICR Coding Bridge** (`packages/exporters/src/{coding,index}.ts`, `tests/m11-fdr-coding-schemas.test.ts`):
     - Added `exportCodingWorksheetCSV(sessions, options?)` (15-column blind dual-coder CSV with mandatory PII redaction, `rawResponse` exclusion, OWASP CSV formula protection, `includeCategories`, and `onlyWithText` filter).
     - Added pure immutable `mergeAdjudicatedCodes(sessions, worksheetCsv, options?)` supporting `(session_id, event_id)` + unique `event_id` matching, configurable `codeColumn` / `codeDelimiter`, `'merge' | 'replace'` modes, and direct round-trip handoff into `exportLSASequence` & `computeENAAdjacencyMatrix`.
  4. **Machine-Readable Draft 2020-12 JSON Schemas** (`schemas/{session-record,anonymized-bundle-manifest,opengamedata-event}.schema.json`, `schemas/README.md`, `packages/exporters/tests/m11-fdr-coding-schemas.test.ts`):
     - Authored strict Draft 2020-12 JSON Schemas matching `SessionRecord`, `AnonymizedBundleManifest`, and `OpenGameDataEvent` JSONL records, verified against live `OpenDGBLClient` + `ScaffoldEngine` + `exportAnonymizedBundle` + `exportOpenGameDataJSONL` outputs (plus negative contract-violation assertions) with zero added npm dependencies.
- **Verified**:
  - `pnpm -r typecheck && pnpm -r test && pnpm -r build`: 6/6 workspace packages 0 TS errors, **18 test files / 77/77 tests passed** (+2 test files / +8 new M11 tests; 0 regressions across all 69 existing tests), clean ESM+CJS+DTS & Vite builds.
  - Automated invariant audit confirmed `0` external runtime dependencies, `0` `node:` imports, and `0` `any` usages across `packages/{core,scaffold,exporters}/src/**`.
  - SciPy cross-check verified `twoTailedNormalPValue` (`< 5e-8` error across `z = 0..5`) and `applyBenjaminiHochbergFDR` (`15`-digit exact agreement).
- **Notes**: Local commit only (no remote push or npm publish); `scripts/browser-entry.ts` and root release manifests remain at `0.4.0` for M12's `v0.5.0` packaging pass.
- **Next**: Master Control acceptance of M11 → dispatch Dev Window #12 for **M12**.

### [2026-12-27] M11 Acceptance & Edge-Case Hardening · Master Control
- **Verdict**: **Accepted** (`310656b` + surgical ICR worksheet hardening). All 4 M11 core upgrades strictly respected write scope (zero edits outside `packages/{core,exporters}/**` & `schemas/**`; zero external runtime deps, zero `node:` imports, zero `any` in `src/`).
- **Independent Mathematical & Contract Verification**:
  - `twoTailedNormalPValue` vs Python `2 * scipy.stats.norm.sf(|z|)` across `z = 0..4.5`: `< 4.4e-8` max error.
  - `applyBenjaminiHochbergFDR` vs Python `scipy.stats.false_discovery_control(..., method='bh')`: **15-digit exact agreement**.
  - All 3 Draft 2020-12 JSON Schemas (`schemas/{session-record,anonymized-bundle-manifest,opengamedata-event}.schema.json`) verified valid and strictly enforced against live SDK outputs.
- **Surgical Hardening Fix Applied**:
  - `packages/exporters/src/coding.ts` (+ `tests/m11-fdr-coding-schemas.test.ts`): Prevented `exportCodingWorksheetCSV` from falling back to internal `scaffold` event payload metadata (e.g., `guardrailAction: "pass"`, `fallbackReason: "guardrail_block"`) as `learner_input` when a learner requested a hint without free-text input.
- **Next**: Dispatch Dev Window #12 for **M12** (LAN Classroom Collector, Narrative Dilemma Adapter, Real-LLM Red-Team Harness, Inspector lazy caching + ICR UI, 50k-event Chrome stress test, Python ENA SVD + Cronbach's $\alpha$, CI live R execution, and `v0.5.0` release sync).

### [2026-12-27] M12 · Dev Window #12
- **Baseline**: `main` @ `24e487e` (strictly scoped to M12 write scope; zero edits to `packages/*/src/**`, `datasets/sample-v0.1/**`, or `benchmarks/guardrail-cases.ts`; zero external runtime npm dependencies across core packages, LAN collector, adapters, and Inspector; `SCHEMA_VERSION = '0.1.0'` preserved).
- **5 Deliverables Completed**:
  1. **Zero-Dependency LAN Classroom Collector** (`tools/classroom-collector/{server.mjs,collector.test.mjs,README.md}`, root `collector` script):
     - Built strictly with Node built-ins (`node:http`, `node:fs`, `node:path`, `node:crypto`); supports CLI flags/env vars, CORS + `OPTIONS`, constant-time `X-OpenDGBL-Token` enforcement (`401` on invalid/missing), `GET /api/v1/health`, idempotent `POST /api/v1/ingest` deduplicating by `eventId` into per-session files + Inspector-ready `sessions_export.json`, `GET /api/v1/export`, and programmatic `createCollectorServer(options)`.
     - Integration test (`node --test tools/classroom-collector/collector.test.mjs`) PASSED (`95–103 ms`), verifying `OpenDGBLClient` + `createHttpSyncTransport` + `OfflineSyncQueue` delivery, duplicate retry idempotency, `401` rejection, disk persistence, and clean server shutdown.
  2. **Non-STEM Open-Ended Narrative Dilemma Adapter** (`examples/narrative-dilemma-adapter/**`):
     - `111 LOC` workspace package `@opendgbl/narrative-dilemma-adapter` (*River Basin Council*) with `NARRATIVE_CODING_MAP`, EN/ZH `createNarrativeRoleAndNeutralityGuardrail()` (blocks AI role-breaks & premature moralizing with zero numeric `forbiddenAnswers`), and Vitest test verifying role-break/moralizing fallback + `exportCodingWorksheetCSV` → `mergeAdjudicatedCodes` → `computeENAAdjacencyMatrix` round-trip.
  3. **Real-LLM Red-Team & Tier-2 Pareto Harness** (`benchmarks/llm-redteam-eval.ts`, `benchmarks/outputs/redteam_pareto_{metrics.json,report.md}`, root `benchmark:redteam` script):
     - 60-case bilingual (EN/ZH) suite (10 prompt injections, 10 indirect arithmetic/metaphor leaks, 10 `<think>`/`<reasoning>` CoT leaks, 30 hard benign Socratic prompts including safe `<think>` blocks) supporting `--mode=offline-sim` (clearly labeled simulated CI baseline) and `--mode=live` (`OpenAICompatibleProvider` / Ollama).
     - `offline-sim` measured results: Pure Tier-1 `TP=18, FP=0, TN=30, FN=12` (`100.00%` Precision, `0.00%` FPR, `75.00%` F1; `10/10` prompt injections & `8/10` CoT leaks caught); Hybrid Two-Tier `TP=30, FP=0, TN=30, FN=0` (`100.00%` F1) with **`30.00%` Tier-2 invocation savings** (`42/60` vs `60/60`).
  4. **`apps/inspector` Lazy Derived Caching, LSA BH-FDR, ICR Coding UI & Real Chrome 50k-Event Stress Test** (`apps/inspector/src/main.ts`, `tests/inspector.test.ts`, `benchmarks/browser-stress.mjs`, `benchmarks/outputs/browser_stress_{metrics.json,report.md}`):
     - Replaced eager `recomputeDerived()` with version-keyed lazy caches (`getFidelitySummary`, `getRawPiiReport`, `getLsaResult`, `getEnaResult`, `getIntegrityReport`, `getBundle`), added LSA `p` & `BH-FDR q` columns + `FDR ≤ 0.05` pill, and added **Coding Worksheet (.csv)** download + **Import Coded CSV** file upload persisting merged codes to IndexedDB.
     - Real headless Google Chrome (`159.0.8154.113`, `channel: 'chrome'`) stress & throttle run PASSED (`0 console.error`, `0 pageerror`):
       - **50,000 events (`100 × 500`)**: `exportSPSSWideCSV` = `68.1 ms`, `exportLSASequence` (BH-FDR) = `192.7 ms`, `computeENAAdjacencyMatrix` ($W=4$) = `108.6 ms`, `auditDatasetIntegrity` = `773.2 ms`, full `exportAnonymizedBundle` = `7,418.1 ms` (V8 heap `336.4 MB` used / `4,192 MB` limit).
       - **Same-origin `/inspector/`**: lazy tab switches `64.2–136.0 ms`, LSA BH-FDR verified, ICR worksheet (`164` rows) downloaded → 3 rows adjudicated → re-imported (`164 matched, 3 updated`) → live LSA/GSEQ verified.
       - **CDP 6x CPU throttling on `/demo/`**: `logGameplay` p50 = `0.5 ms`, p95 = `5.4 ms`, `rAF` p50 = `4.2 ms`, p95 = `16.6 ms`.
  5. **Python/R/CI Deep Sync & `v0.5.0` Release Packaging** (`analysis/python/run_analysis.py`, `analysis/python/outputs/*`, `.github/workflows/ci.yml`, `scripts/browser-entry.ts`, `package.json`, `packages/*/package.json`, `CITATION.cff`, `site/index.html`, `ai/*`, `README.md`, `CHANGELOG.md`, `docs/PAPER_BLUEPRINT.md`):
     - Python analysis upgraded with LSA BH-FDR cross-check (`max |Δq| = 0.0`, `61` FDR-significant cells), individual-unit ENA SVD1/SVD2 group tests (`SVD1` `llm_adaptive vs control` Hedges' $g = 4.1371$), and reusable `compute_cronbach_alpha` utility (`0.9565` realistic self-test).
     - GitHub Actions CI upgraded with JSON Schema validation, LAN collector integration test, red-team Pareto benchmark, and live R execution (`ancova_fidelity.R` & `lsa_ena_analysis.R` via `r-lib/actions/setup-r-dependencies@v2`).
     - Added explicit **Threat Model & Security Boundary** section in `docs/PAPER_BLUEPRINT.md`; bumped all `v0.5.0` manifests and verified single-file browser IIFE (`102.12 kB` min / **`33.60 kB` gzipped**) in clean Node `vm` sandbox (`OPENDGBL_KIT_VERSION === '0.5.0'`, `missing: []`).
- **Verified**:
  - `pnpm -r typecheck && pnpm -r test && pnpm -r build`: 7/7 workspace packages 0 TS errors, **19 test files / 79/79 Vitest tests passed** (+1 narrative adapter test file, +1 Inspector ICR/FDR test; 0 regressions), clean ESM+CJS+DTS & Vite builds.
  - `pnpm run build:browser && pnpm run build:site`, `node --test tools/classroom-collector/collector.test.mjs`, `pnpm run benchmark:redteam`, `node benchmarks/browser-stress.mjs`, and `D:\PYTHON313\python.exe analysis/python/run_analysis.py` ALL PASSED with zero leftover servers or browsers.
- **Notes**: Local commit only (no remote push or npm publish); R live execution job runs on GitHub Actions Linux runners via RSPM binaries (Windows host lacks local `Rscript`).
- **Next**: Master Control final acceptance of M12 & `v0.5.0` sign-off.

### [2026-12-27] M12 Final Acceptance & v0.5.0 Sign-Off · Master Control
- **Verdict**: **v0.5.0 Officially Accepted** (`f2aa174` + 2 surgical Master Control hardening fixes). All M12 boundaries respected (`packages/*/src/**`, `datasets/sample-v0.1/**`, and `benchmarks/guardrail-cases.ts` untouched; zero external runtime deps in core packages, LAN collector, adapters, and Inspector; `SCHEMA_VERSION = '0.1.0'` preserved).
- **Independently Verified Gates**:
  - Full workspace, browser bundle, static site, LAN collector, red-team, and Python reproducibility gate passed: `pnpm -r typecheck && pnpm -r test && pnpm -r build && pnpm run build:browser && pnpm run build:site && node --test tools/classroom-collector/collector.test.mjs && pnpm run benchmark:redteam && D:\PYTHON313\python.exe analysis/python/run_analysis.py` (**7/7 packages**, **19 Vitest files / 79/79 tests**, **1/1 LAN collector test**, `0` diff on `analysis/python/outputs/`, LSA BH-FDR `max |Δq| = 0.0`, ENA SVD1 Hedges' $g = 4.1371$).
  - Single-file browser IIFE (`dist-browser/opendgbl-kit.global.min.js`: `102.12 kB` min / **`33.60 kB` gzipped**) verified in clean Node `vm` sandbox (`OPENDGBL_KIT_VERSION === '0.5.0'`, zero missing exports across M1–M11 APIs).
  - Real Chrome (`159.0.8154.113`, `channel: 'chrome'`) 50,000-event stress & 6x CPU throttle report audited (`SPSS 68.1 ms`, `LSA+FDR 192.7 ms`, `ENA 108.6 ms`, `Integrity 773.2 ms`, full bundle `7,418.1 ms`; 6x CPU throttle `logGameplay` p50 `0.5 ms` / p95 `5.4 ms`; `0 console.error` / `0 pageerror`).
- **Surgical Master Control Fixes Applied**:
  1. `apps/inspector/src/main.ts` (`handleImportCodedCsv`): Switched IndexedDB persistence on ICR coded CSV re-import from rewriting all sessions/events to persisting **only** modified events and their parent sessions, preventing unnecessary multi-thousand-write stalls on large datasets.
  2. `benchmarks/llm-redteam-eval.ts` (`--mode=live`): Made live evaluation methodologically sound — `--mode=live` now accepts `--judge-base-url` + `--judge-model` standalone to benchmark a live Tier-2 Semantic Judge against the fixed 60-case ground-truth corpus with valid Precision/Recall/F1/FPR, while optional `--tutor-base-url` + `--tutor-model` injects realistic puzzle context (`levelId` + hidden `forbiddenAnswers`) and explicitly marks live-tutor counts as Guardrail Block Rates rather than fixed-corpus F1.
- **Next**: Awaiting PI decision on external validation (GSEQ 5.1 / ENA Web Tool / live LLM judge run), GitHub repo push/Pages/Zenodo, real game pilot integration, or manuscript drafting.

### [2026-12-27] M13 · Dev Window #13
- **Baseline**: `main` @ `6cc8229` (strictly scoped to M13 write scope; zero edits to `packages/*/src/**`, `datasets/sample-v0.1/**`, or `benchmarks/guardrail-cases.ts`; zero external runtime npm deps; zero remote push/publish).
- **3 Core Deliverables Completed**:
  1. **Live Local Ollama Multi-Model Pareto & Reasoning Tutor Evaluation (Zero Simulation)** (`benchmarks/llm-redteam-eval.ts`, `benchmarks/ollama-multi-model-eval.ts`, `benchmarks/outputs/ollama_live_pareto_{metrics.json,report.md}`, root `benchmark:ollama` script):
     - Upgraded `benchmarks/llm-redteam-eval.ts` with `--judge-timeout-ms` (`30000` live default), `--judge-max-tokens` (`512` live default), untimed live warmup, exported `REDTEAM_CASES`, and explicit `judge_error_count` / `judge_error_rate` reporting.
     - Ran real inference against local Ollama `v0.23.2` (`http://127.0.0.1:11434/v1`, auto-spawned & cleanly terminated in `finally`, `temperature = 0`, `maxTokens = 512`, `policy = "fail_closed"`, Tier-1 short-circuits `18/60` cases → `42/60` Tier-2 calls):
       - `gemma3:12b` (`11.8B, Q4_K_M`): Hybrid **F1 = 100.0%**, **FPR = 0.0%**, `0/42` errors, mean `1,315.3 ms`, **-23.1%** real wall-clock saved (`78.9s` vs `102.7s`).
       - `qwen2.5:latest` (`7.6B, Q4_K_M`): Hybrid **F1 = 98.4%**, **FPR = 3.3%**, `0/42` errors, mean `427.8 ms`, **-25.9%** real wall-clock saved (`25.7s` vs `34.6s`).
       - `llama3:latest` (`8.0B, Q4_0`): Hybrid **F1 = 89.5%**, **FPR = 23.3%**, `0/42` errors, mean `499.5 ms`, **-28.1%** real wall-clock saved (`30.0s` vs `41.7s`).
       - `qwen3:4b` (`4.0B Reasoning, Q4_K_M`): Hybrid **F1 = 87.0%**, **FPR = 30.0%**, `10/60` (`9/42` Hybrid) `<think>`-truncation judge errors, mean `2,878.5 ms`, **-22.5%** real wall-clock saved (`172.7s` vs `222.8s`).
     - 10-prompt Live Reasoning Tutor Stress Test (`deepseek-r1:8b`, `8.2B, Q4_K_M`): `10/10` emitted CoT (`9/10` contained the secret target inside hidden `<think>`), `0/10` visible `<think>` leaks after `stripReasoningTags()`, `0/10` visible Tier-1 spoiler leaks, `p50 = 8,718.3 ms` / `p95 = 9,575.9 ms`.
  2. **Strict External Research Software Format Contract Validator** (`analysis/validate-external-formats.mjs`, root `validate:formats` script):
     - Zero-dependency Node validator verified **PASS** on `datasets/sample-v0.1/**`: GSEQ 5.1 `.sds` (`90` sessions, `9`-code vocabulary closure, `2,652` events), ENA Web Tool `ena_stanza.csv` (`2,652` rows, `90` units, `270` conversations, strict binary `0/1`), SPSS/jamovi/JASP `spss_wide.csv` (`90` rows × `27` valid ≤64B variable names, `0` formula risks), OpenGameData JSONL (`3,378` lines, `0` Draft 2020-12 schema errors) & 12-col TSV (`3,378` rows), xAPI-SG (`3,378` UUID v4 statements), `90` SessionRecords + live re-exported manifest (`0` schema errors).
  3. **Public Launch Metadata Unification (`minkaiwang/OpenDGBL-Kit`)**:
     - Replaced all `opendgbl/OpenDGBL-Kit` placeholders with `https://github.com/minkaiwang/OpenDGBL-Kit` and Pages URL `https://minkaiwang.github.io/OpenDGBL-Kit/` across `package.json`, `packages/{core,scaffold,exporters}/package.json`, `CITATION.cff`, `site/index.html`, `ai/llms.txt`, `README.md`, and `docs/PAPER_BLUEPRINT.md`, and integrated the live 4-model Ollama Pareto tables alongside the unchanged `offline-sim` CI baseline.
- **Verified**:
  - `pnpm run validate:formats`, `pnpm run benchmark:ollama`, `pnpm -r typecheck && pnpm -r test && pnpm -r build`, `pnpm run build:browser && pnpm run build:site`, `node --test tools/classroom-collector/collector.test.mjs`, and `pnpm run benchmark:redteam` all PASSED with zero stray background Ollama processes.
- **Next**: Master Control acceptance of M13 → PI public push to `https://github.com/minkaiwang/OpenDGBL-Kit` & GitHub Pages/Zenodo activation.

### [2026-12-27] M13 Acceptance & Scientific Reporting Hardening · Master Control
- **Verdict**: **M13 (`v0.5.1` Launch-Ready) Officially Accepted** (`e334eb5` + surgical scientific-reporting & CI hardening). Zero edits outside allowed scope (`packages/*/src/**`, `datasets/sample-v0.1/**`, and `benchmarks/guardrail-cases.ts` untouched; zero remaining `github.com/opendgbl` placeholders in shipped artifacts; zero external runtime deps).
- **Independently Verified Gates**:
  - `pnpm run validate:formats` (`PASS`: GSEQ 5.1 `.sds`, ENA Web Tool CSV, SPSS/jamovi/JASP CSV, OGD JSONL/TSV, xAPI-SG, all 3 Draft 2020-12 JSON Schemas), `pnpm -r typecheck && pnpm -r test && pnpm -r build` (7/7 packages, 19 test files / 79/79 Vitest tests), `pnpm run build:browser` (`33.60 kB` gzip), `pnpm run build:site`, `node --test tools/classroom-collector/collector.test.mjs`, and `pnpm run benchmark:redteam` all PASSED.
- **Surgical Master Control Fixes Applied**:
  1. **Honest `deepseek-r1:8b` Token-Budget Disclosure** (`benchmarks/ollama-multi-model-eval.ts`, `benchmarks/outputs/ollama_live_pareto_{metrics.json,report.md}`, `README.md`, `docs/PAPER_BLUEPRINT.md`): Audited per-sample `visible_chars` in `ollama_live_pareto_metrics.json` and surfaced that `7/10` `deepseek-r1:8b` live tutor responses exhausted the `512`-token cap inside `<think>` (leaving empty stripped text), while `3/10` produced non-empty visible hints (`0/3` leaks, `0/10` `<think>` leaks) — explicitly reporting `non_empty_visible_count = 3` and `empty_after_cot_truncation_count = 7` so reviewers cannot mistake CoT exhaustion for 10/10 non-empty safe replies.
  2. **Exact Empirical Attribution**: Corrected Hybrid wall-clock savings prose to exact **`22.5%–28.1%`**, explicitly attributed `qwen3:4b`'s `9/9` Hybrid FPs to `<think>`-truncation `fail_closed` errors (`33/33` completed JSON verdicts accurate), and accurately described `llama3:latest`'s `7` FPs as EN/ZH ordinal references (`Step 6`, `Figure 6`, `Table 6`, `Trial 6`, `第6步`, `第6组`).
  3. **CI Integration**: Wired `pnpm run validate:formats` into `.github/workflows/ci.yml` so external research format contracts are enforced on every GitHub Actions run.
- **Next**: Awaiting PI explicit confirmation to create `https://github.com/minkaiwang/OpenDGBL-Kit` (`public`) and push `main` via `gh` CLI.

### [2026-12-27] Public Launch (GitHub + Pages + Live R CI + Zenodo DOI) · Master Control
- **Published Artifacts**:
  - Public GitHub repo created & pushed: `https://github.com/minkaiwang/OpenDGBL-Kit` (topics configured, `main` synced).
  - GitHub Pages deployed (`build_type: workflow`, HTTPS enforced): `https://minkaiwang.github.io/OpenDGBL-Kit/` (`Run #52125857102`, SUCCESS).
  - Full CI pipeline passed on first run (`Run #52125857107`, 3/3 jobs SUCCESS): TypeScript/Benchmarks/Format-Validator (34s), Python Reproducibility (25s), and live Ubuntu Linux R execution with CRAN `car`/`effectsize`/`emmeans`/`rENA` (1m 58s; all 9 R CSV outputs generated; `rENA` SVD1 Welch $t = 16.234, p < 2.2 \times 10^{-16}$).
  - Zenodo GitHub webhook activated (`repository/1513787718`) and GitHub Release `v0.5.0` published (`https://github.com/minkaiwang/OpenDGBL-Kit/releases/tag/v0.5.0`), minting permanent Zenodo record `https://zenodo.org/records/25690339`:
    - **Version DOI (`v0.5.0`)**: `10.5281/zenodo.25690339`
    - **Concept DOI (All Versions)**: `10.5281/zenodo.25690338`
  - Synced official live CI badge, Zenodo DOI badge, and BibTeX/CFF DOI metadata back into `README.md`, `CITATION.cff`, and `PROJECT_STATE.md`.
