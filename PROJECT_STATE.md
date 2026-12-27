# OpenDGBL-Kit · Shared Project State Entry (`PROJECT_STATE.md`)

- **Project ID**: `OpenDGBL-Kit`
- **Workspace**: `e:\2026\OpenDGBL-Kit`
- **Owner / PI**: Minkai Wang (王珉锴, ZJU EdTech PhD)
- **Coordinator**: Master Control Session (`总控窗口`)
- **Current Phase**: `M0 Completed → Ready for M1 (Core Headless SDK)`
- **Current Main Branch / Baseline**: `main` (initialized at M0)
- **Authoritative Docs**:
  - Engineering Contract: `AGENTS.md`
  - Architecture & Schema Spec: `docs/ARCHITECTURE_MVP.md`

---

## Milestone Roadmap

| ID | Milestone | Write Scope | Status | Acceptance Gate |
| :--- | :--- | :--- | :---: | :--- |
| **M0** | Governance & Architecture Baseline | `AGENTS.md`, `PROJECT_STATE.md`, `docs/ARCHITECTURE_MVP.md`, `.gitignore` | **Done** | Files committed on `main`; Dev Window M1 prompt issued. |
| **M1** | Headless TypeScript SDK (`core` + `scaffold` + `exporters`) | Root `pnpm` config, `packages/core/**`, `packages/scaffold/**`, `packages/exporters/**` | **Ready (Next)** | Zero runtime deps; strict TS builds; Vitest passes covering timeline logging, condition randomization, spoiler guardrail + fidelity audit, PII redaction, and SPSS/LSA/ENA/OGD/xAPI-SG exports. |
| **M2** | Reference Micro-Game + Local Inspector + AI-Coding Kit | `apps/inspector/**`, `examples/microgame-demo/**`, `bridges/godot-html5/**`, `ai/llms.txt`, `README.md` | Pending | Zero-backend playable 3-arm microgame; browser local inspector & one-click exporter; Godot JSBridge wrapper; agent-ready `llms.txt`. |
| **M3** | Real DGBL Game Integration + Reproducible Analysis Pack | `examples/real-adapters/**`, `analysis/r-python/**`, `datasets/sample-v0.1/**` | Pending | Integrated into 1–2 real games; reproducible R/Python LSA+ENA+ANCOVA notebooks running cleanly on anonymized sample dataset. |
| **M4** | Public Open-Source Release & Paper Submission | `LICENSE`, `CHANGELOG.md`, `paper/**`, GitHub release / Zenodo | Pending | English flagship repo release; target IEEE ToG / BRM / C&E / SoftwareX + 2027 Fall Tools Competition. |

---

## Active Assignment (For Dev Window #1)

- **Assigned Milestone**: `M1 — Headless TypeScript SDK`
- **Allowed Write Scope**:
  - Root workspace config (`package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `vitest.config.ts`)
  - `packages/core/**`
  - `packages/scaffold/**`
  - `packages/exporters/**`
  - Update `Handoff Log` & status table in `PROJECT_STATE.md` upon completion
- **Explicitly Out of Scope (DO NOT BUILD IN M1)**:
  - No React/Vue/HTML UI or visualization dashboard (`apps/inspector` is M2)
  - No playable demo game (`examples/` is M2)
  - No Godot bridge or R/Python notebooks (M2/M3)
  - No external backend server or database setup

---

## Open Decisions (Held by Master Control)
1. **Publication Track**: Defaulting to Route A (flagship quality in 2027 Q1–Q3; no forced rush for 2027-01-31 IEEE ToG SI unless existing historical raw logs are provided).
2. **Real Testbed Selection for M3**: Candidate games from PI's portfolio — 1 science sandbox from *AI Learning Lab* + *Herbs & Prescriptions* (`本草与处方`, linking to *npj DM* pharmacy fidelity line) or *Life Explorer* (`人生探索局`).

---

## Handoff Log

### [2026-12-26] M0 · Master Control
- **Completed**: Verified local toolchain (`Node v24.15.0`, `pnpm 10.34.5`, `git 2.51.0`), established project differentiation vs. `OpenGameData` / `SIMVA`, created `AGENTS.md`, `PROJECT_STATE.md`, `docs/ARCHITECTURE_MVP.md`, and `.gitignore`, and initialized local git baseline.
- **Next**: Spin up Dev Window #1 to deliver **M1** (`packages/core`, `packages/scaffold`, `packages/exporters` + full unit test suite).
