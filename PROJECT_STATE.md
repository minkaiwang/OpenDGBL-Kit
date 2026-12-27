# OpenDGBL-Kit · Shared Project State Entry (`PROJECT_STATE.md`)

- **Project ID**: `OpenDGBL-Kit`
- **Workspace**: `e:\2026\OpenDGBL-Kit`
- **Owner / PI**: Minkai Wang (王珉锴, ZJU EdTech PhD)
- **Coordinator**: Master Control Session (`总控窗口`)
- **Current Phase**: `M2 Accepted → Ready for M3 (Benchmark Dataset + Reproducible Analysis Pack + Serious-Game Adapter)`
- **Current Main Branch / Baseline**: `main` (`0f0d75a` M2 accepted)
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
| **M3** | Real DGBL Game Integration + Reproducible Analysis Pack | `examples/real-adapters/**`, `analysis/r-python/**`, `datasets/sample-v0.1/**` | **Ready (Next)** | Integrated into 1–2 real games; reproducible R/Python LSA+ENA+ANCOVA notebooks running cleanly on anonymized sample dataset. |
| **M4** | Public Open-Source Release & Paper Submission | `LICENSE`, `CHANGELOG.md`, `paper/**`, GitHub release / Zenodo | Pending | English flagship repo release; target IEEE ToG / BRM / C&E / SoftwareX + 2027 Fall Tools Competition. |

---

## Active Assignment (For Dev Window #3)

- **Assigned Milestone**: `M3 — Benchmark Dataset (N=90) + Reproducible Python/R Analysis Pack + Second-Domain Serious-Game Adapter`
- **Allowed Write Scope**:
  - `datasets/sample-v0.1/**` — Deterministic generator script (`scripts/generate-benchmark-dataset.ts`) + generated $N=90$ (30/arm) PII-scrubbed multi-level benchmark dataset (`spss_wide.csv`, `lsa_sequence.csv`, `lsa_gseq.sds`, `ena_stanza.csv`, `opengamedata.jsonl`, `xapi_sg.json`, `anonymized_bundle.json`, `manifest.json`) + `DATASET_CARD.md` (Datasheet / Codebook / Ethical & Privacy Audit statement)
  - `analysis/python/**` — Runnable Python reproducible analysis scripts (`run_analysis.py`, `requirements.txt`, `README.md`) computing APA-ready ANCOVA / gain-score arm comparisons, Intervention Fidelity audit tables, per-arm Bakeman–Quera LSA transition z-score tables, ENA co-occurrence network contrasts, and OpenGameData/xAPI-SG schema validation checks (saving structured JSON/Markdown summary tables)
  - `analysis/r/**` — Clean R analysis scripts (`ancova_fidelity.R`, `lsa_ena_analysis.R`, `README.md`) ready for `car`/`effectsize`/`rENA` workflows (with clear package list & deterministic CSV loading from `datasets/sample-v0.1/`)
  - `examples/pharmacy-adapter/**` — Lightweight second-domain adapter example (`src/adapter.ts`, `tests/pharmacy-adapter.test.ts`, `README.md`) demonstrating a minimal drop-in integration for a clinical/pharmacy serious game (dosage & contraindication checking, custom clinical spoiler guardrail, custom PII rule for medical record numbers, and fidelity verification — bridging to PI's *npj Digital Medicine* serious-game fidelity research line)
  - Root `package.json` (only adding convenience script e.g. `dataset:generate` if needed) and `pnpm-workspace.yaml` (only if adding `examples/pharmacy-adapter` tests, which already matches `examples/*`)
  - Update `Handoff Log` & status table in `PROJECT_STATE.md` upon completion
- **Explicitly Out of Scope (DO NOT BUILD IN M3)**:
  - Do NOT touch `packages/core`, `packages/scaffold`, `packages/exporters`, `apps/inspector`, or `examples/microgame-demo` unless a verified blocking defect is found
  - Do NOT invent fake human empirical study claims — clearly label `datasets/sample-v0.1` everywhere as a **synthetic benchmark dataset generated via OpenDGBL-Kit** for pipeline reproducibility and methodological demonstration
  - Do NOT modify external folders outside `e:\2026\OpenDGBL-Kit`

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
