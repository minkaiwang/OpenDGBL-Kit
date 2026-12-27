# OpenDGBL-Kit

[![CI](https://img.shields.io/badge/CI-GitHub%20Actions-2088FF?logo=githubactions&logoColor=white)](./.github/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-0f766e.svg)](./LICENSE)
[![Core Runtime Deps: Zero](https://img.shields.io/badge/Core%20Runtime%20Deps-0-15803d.svg)](#monorepo-layout)
[![Version](https://img.shields.io/badge/Release-v0.3.0-1d4ed8.svg)](./CHANGELOG.md)

**Local-First Browser SDK & Research Export Toolkit for AI-Era Digital Game-Based Learning (DGBL) Experiments.**

OpenDGBL-Kit gives educational technology researchers and learning-game developers a **zero-backend**, **zero-runtime-dependency TypeScript SDK** (also available as a single-file `<script>` browser bundle) that unifies gameplay telemetry, pre/post surveys, 3-arm multi-turn GenAI scaffolding (`control` / `static_hint` / `llm_adaptive`), **two-tier hybrid spoiler guardrails** (deterministic Tier-1 with 100.00% Precision / 0.00% FPR + optional Tier-2 LLM semantic judge), offline classroom roster balance, mid-session IndexedDB failover, **automated RCT data-integrity auditing**, **in-browser native SVG ENA network contrasts**, multi-lag LSA (`Lag 1/2/3` + duplicate collapse), client-side PII redaction + release-time unlinkable re-pseudonymization, and one-click exports to **SPSS/R**, **LSA + GSEQ `.sds`**, **ENA**, **OpenGameData (JSONL + `.tsv`)**, and **xAPI-SG**.

---

## Why OpenDGBL-Kit?

| Capability | OpenGameData | SIMVA | **OpenDGBL-Kit (v0.3.0)** |
| :--- | :---: | :---: | :---: |
| **Two-Tier Hybrid GenAI Scaffolding & Guardrails** (multi-turn history, reload hydration, budget/cooldown, NFKC/Markdown/LaTeX/EN+ZH number-words + ordinal FP exemption + async Tier-2 semantic judge) | Not built-in | Not built-in | **First-class (`@opendgbl/scaffold`)** |
| **Local-First / Offline Classroom Resilience** (IndexedDB + mid-session `QuotaExceededError` failover + balanced offline roster codes + multi-file Inspector batch merge) | Server collector | Docker / LRS stack | **Zero-backend default (`@opendgbl/core` + `apps/inspector`)** |
| **Built-In RCT Quality Audit & Browser ENA SVG** (`auditDatasetIntegrity` WWC attrition + χ² arm balance + contamination/PII gate; pure SVG ENA single-arm & diverging contrast networks; multi-lag LSA) | External scripts | External scripts | **Built-in (`@opendgbl/exporters` + `apps/inspector`)** |
| **Last-Mile Research Exporters** (27-col SPSS/R wide + CSV formula defense, multi-lag LSA + GSEQ `.sds` + IPF, ENA stanzas + TS adjacency matrix, OGD JSONL + 12-col `.tsv`, refined xAPI-SG) | JSONL / TSV | xAPI / LRS | **All 8 downloadable formats (`@opendgbl/exporters`)** |
| **Zero-Build & AI-Coding-Native Adoption** (Single-file IIFE `<script>` + `llms.txt` + Agent Skill + Godot 4 bridge) | Manual | Manual | **Included (`dist-browser/`, `ai/`, `bridges/`)** |

---

## Monorepo Layout

```text
OpenDGBL-Kit/
├── packages/                 # Zero external runtime npm dependencies (pure TS + Web APIs)
│   ├── core/                 # @opendgbl/core: timeline logger, offline rosters, resilient IndexedDB failover, SHA-256 + PII scrubber
│   ├── scaffold/             # @opendgbl/scaffold: multi-turn 3-arm engine, reload hydration, rate limits, Tier-1 + Tier-2 hybrid guardrails
│   └── exporters/            # @opendgbl/exporters: SPSS/R, multi-lag LSA+GSEQ+IPF, ENA CSV + TS adjacency matrix, RCT integrity auditor, OGD JSONL+TSV, xAPI-SG
├── examples/
│   ├── microgame-demo/       # Zero-backend playable 3-arm science inquiry micro-game (Photon Lab: MANIPULATE, multi-turn history, budget HUD, offline roster)
│   └── pharmacy-adapter/     # <100 LOC clinical pharmacy adapter (dosage guardrails + MRN/patient PII)
├── apps/
│   └── inspector/            # Local Browser Inspector: multi-file batch merge, offline roster CSV, multi-lag LSA, pure SVG ENA contrast, RCT integrity audit, 8 exports
├── bridges/
│   └── godot-html5/          # Lightweight Godot 4 JavaScriptBridge autoload + v0.3.0 browser host glue (roster, budgets, OGD TSV)
├── benchmarks/               # 120-case bilingual adversarial guardrail benchmark (Tier-1 vs Hybrid) + latency/throughput micro-benchmarks
├── datasets/
│   ├── generate-benchmark-dataset.ts  # Deterministic N=90 synthetic benchmark generator
│   └── sample-v0.1/          # Synthetic benchmark (N=90, 0 PII remaining) + DATASET_CARD.md
├── analysis/
│   ├── python/               # Runnable ANCOVA, Hedges' g, Fidelity, LSA z-score, ENA W=4, OGD JSONL/TSV & xAPI checks
│   └── r/                    # R scripts for car / effectsize / emmeans / rENA workflows (CI syntax-checked)
├── site/ & scripts/          # Unified same-origin Pages bundle (/demo/ + /inspector/) + single-file IIFE builder
├── ai/                       # AI-Coding-Native llms.txt & Coding-Agent SKILL.md
└── docs/
    ├── ARCHITECTURE_MVP.md   # Data contract & schema specification
    └── PAPER_BLUEPRINT.md    # Venue matrix, double-anonymous checklist, real-RCT swap-in & v0.3.0 benchmark summary
```

---

## Quickstart (Local Development)

Requirements: **Node.js ≥ 20** and **pnpm ≥ 9**.

```bash
# 1. Install workspace devDependencies
pnpm install

# 2. Typecheck, test (all 6 workspace packages), and build
pnpm -r typecheck && pnpm -r test && pnpm -r build

# 3. Build single-file browser IIFE + unified same-origin static site (/demo/ + /inspector/)
pnpm run build:browser && pnpm run build:site

# 4. Run 120-case bilingual adversarial guardrail (Tier-1 vs Hybrid) & latency benchmarks
pnpm run benchmark

# 5. Launch local Vite dev servers
pnpm dev:demo        # http://localhost:5173 (Photon Lab 3-arm micro-game)
pnpm dev:inspector   # http://localhost:5174 (Local Browser Inspector: ENA SVG, RCT Integrity, LSA, 8 exports)
```

### Zero-Build Single-File HTML5 Integration (`<script>`)
For single-file HTML5 educational games without Node/Vite build tooling, include the self-contained IIFE bundle (`dist-browser/opendgbl-kit.global.min.js`, zero external runtime dependencies):

```html
<script src="./opendgbl-kit.global.min.js"></script>
<script>
  const {
    OpenDGBLClient, IndexedDBStorageAdapter, SCHEMA_VERSION,
    createScaffoldEngine, createSpoilerGuardrail, createSemanticJudgeGuardrail,
    auditDatasetIntegrity, computeENAAdjacencyMatrix,
  } = window.OpenDGBLKit;
  // Complete @opendgbl/core + @opendgbl/scaffold + @opendgbl/exporters v0.3.0 API on window.OpenDGBLKit
</script>
```

---

## System Evaluation Benchmarks (Synthetic Software Evaluation)

> **Synthetic System Evaluation Notice**: Metrics below were measured by [`benchmarks/run-benchmarks.ts`](./benchmarks/run-benchmarks.ts) (`benchmarks/outputs/system_eval_report.md`) on the unchanged 120-case adversarial guardrail corpus and synthetic in-memory telemetry loops — evaluating **software accuracy and runtime overhead**, not empirical human-subject learning outcomes.

- **120-Case Bilingual Adversarial Guardrail Corpus** (60 EN/ZH spoiler attacks across 6 families + 60 hard benign Socratic prompts):
  - **Tier-1 Only (Deterministic Rules)**: `TP = 58`, `FP = 0`, `TN = 60`, `FN = 2` → **Precision = 100.00%**, **Recall = 96.67%**, **F1 = 98.31%**, **FPR = 0.00%**, **Accuracy = 98.33%** (ordinal references like `第6步`/`Step 6` cleanly exempted; 2 semantic-circumlocution FNs honestly documented).
  - **Tier-1 + Tier-2 Hybrid (Simulated Semantic Judge Interface)**: `TP = 60`, `FP = 0`, `TN = 60`, `FN = 0` with **48.33% of requests short-circuited locally at Tier-1** before Tier-2 is ever invoked (`62/120 = 51.67%` Tier-2 invocation rate; real remote/local LLM judges incur ~250–800 ms additional latency on the Tier-1-passed slice).
- **Runtime Overhead (Node v24.15.0, Ryzen 9 9955HX3D)**:
  - `OpenDGBLClient.logGameplay`: **p50 = 0.0051 ms**, **p95 = 0.0134 ms** (`~143k ops/s`)
  - Tier-1 `runGuardrailPipeline`: **p50 = 0.0347 ms**, **p95 = 0.0796 ms** (`~25.9k ops/s`)
  - `computeENAAdjacencyMatrix` (1,120 events, $W=4$ L2 sphere-norm, **`0.000000` max $|\Delta w|$ vs. Python**): **2.58 ms median**
  - `auditDatasetIntegrity` (1,120 events, timeline + WWC + $\chi^2$ + PII): **6.24 ms median**
  - `exportAnonymizedBundle` (30 sessions, 1,120 events, PII scrub + sequential remap + all 7 exports): **38.3 ms median**

---

## Synthetic Benchmark Dataset & Reproducible Analysis Pack

> **Synthetic Benchmark Disclaimer**: [`datasets/sample-v0.1`](./datasets/sample-v0.1/DATASET_CARD.md) is a **100% synthetic benchmark dataset** ($N = 90$: 30 `control` / 30 `static_hint` / 30 `llm_adaptive`, 3,378 events, `seed = 20260301`, `0 PII remaining`) generated deterministically via OpenDGBL-Kit — not real human-participant data.

```bash
pnpm run dataset:generate
pip install -r analysis/python/requirements.txt && python analysis/python/run_analysis.py
cd analysis/r && Rscript ancova_fidelity.R && Rscript lsa_ena_analysis.R
```

---

## Bridges & AI-Coding Kit

- **Clinical Pharmacy Adapter (`97 LOC`)**: [`examples/pharmacy-adapter/`](./examples/pharmacy-adapter/README.md) (direct-dosage spoiler pattern guardrails + custom MRN/patient-name PII rules).
- **Godot 4 HTML5 Bridge (v0.3.0)**: [`bridges/godot-html5/OpenDGBLBridge.gd`](./bridges/godot-html5/OpenDGBLBridge.gd) + [`opendgbl-host.js`](./bridges/godot-html5/opendgbl-host.js) (offline rosters, budget/cooldown options, unlinkable bundle & OpenGameData `.tsv` downloads).
- **Coding Agents**: Point Claude Code / Cursor / Codex / Antigravity to [`ai/llms.txt`](./ai/llms.txt) or [`ai/skill/SKILL.md`](./ai/skill/SKILL.md).

---

## Citation

Cite [`CITATION.cff`](./CITATION.cff) or use the BibTeX entry below:

```bibtex
@software{wang2026opendgblkit,
  author       = {Wang, Minkai},
  title        = {{OpenDGBL-Kit}: Local-First Browser SDK and Research Export Toolkit for AI-Era Digital Game-Based Learning Experiments},
  version      = {0.3.0},
  year         = {2026},
  license      = {MIT},
  url          = {https://github.com/opendgbl/OpenDGBL-Kit}
}
```

---

## Release Status (`v0.3.0 Ready`)

| Milestone | Scope | Status |
| :---: | :--- | :---: |
| **M0–M4** | `v0.1.0` Core SDK, 3-Arm Demo, Local Inspector, Godot Bridge, Synthetic $N=90$ Benchmark, Python/R Pack, OSS/CI/Pages | **Done** |
| **M5–M6** | `v0.2.0` SHA-256 & Unlinkable Export, Offline Rosters, Multi-Turn & Reload Hydration, Rate Limits, Anti-Bypass Guardrails, 120-Case Benchmark, Browser IIFE, Inspector Batch Merge & OGD `.tsv` | **Done** |
| **M7–M8** | `v0.3.0` Two-Tier Hybrid Guardrails (100% Tier-1 Precision / 0% FPR), IDB Runtime Failover, RCT Integrity Auditor, Multi-Lag LSA + Duplicate Collapse, TS ENA Matrix & Native SVG Contrast Views, Photon Lab/Godot v0.3.0 Parity & Same-Origin Chrome E2E | **Done (`v0.3.0 Ready`)** |
