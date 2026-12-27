# OpenDGBL-Kit

[![CI](https://img.shields.io/badge/CI-GitHub%20Actions-2088FF?logo=githubactions&logoColor=white)](./.github/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-0f766e.svg)](./LICENSE)
[![Core Runtime Deps: Zero](https://img.shields.io/badge/Core%20Runtime%20Deps-0-15803d.svg)](#monorepo-layout)
[![Version](https://img.shields.io/badge/Release-v0.2.0-1d4ed8.svg)](./CHANGELOG.md)

**Local-First Browser SDK & Research Export Toolkit for AI-Era Digital Game-Based Learning (DGBL) Experiments.**

OpenDGBL-Kit gives educational technology researchers and learning-game developers a **zero-backend**, **zero-runtime-dependency TypeScript SDK** (also available as a **22.3 kB gzipped single-file `<script>` bundle**) that unifies gameplay telemetry, pre/post surveys, 3-arm multi-turn GenAI scaffolding (`control` / `static_hint` / `llm_adaptive`), bilingual anti-bypass spoiler guardrails, offline classroom roster balance, intervention fidelity auditing, client-side PII redaction + release-time unlinkable re-pseudonymization, and one-click exports to **SPSS/R**, **LSA + GSEQ `.sds`**, **ENA**, **OpenGameData (JSONL + `.tsv`)**, and **xAPI-SG**.

---

## Why OpenDGBL-Kit?

| Capability | OpenGameData | SIMVA | **OpenDGBL-Kit (v0.2.0)** |
| :--- | :---: | :---: | :---: |
| **Multi-Turn GenAI Scaffolding & Anti-Bypass Guardrails** (prompt hashes, reload hydration, budget/cooldown, NFKC/Markdown/LaTeX/EN+ZH number-word spoiler blocking, auto static fallback) | Not built-in | Not built-in | **First-class (`@opendgbl/scaffold`)** |
| **Local-First / Offline Classroom Mode** (browser IndexedDB + reload recovery + pre-generated balanced roster codes + multi-file Inspector merge) | Server collector | Docker / LRS stack | **Zero-backend default (`@opendgbl/core` + `apps/inspector`)** |
| **Last-Mile Research Exporters** (27-col SPSS/R wide with CSV formula defense, LSA + GSEQ `.sds` + Bakeman–Quera $z$-scores + IPF, ENA binary stanzas, OGD JSONL + 12-col `.tsv`, refined xAPI-SG) | JSONL / TSV | xAPI / LRS | **All 8 downloadable formats (`@opendgbl/exporters`)** |
| **Cryptographic Privacy & Unlinkable Release** (Web Crypto SHA-256 pseudonyms, PII scrubbing, release-time `P001..P0N` or ephemeral-salt remap) | Manual | External | **Built-in & audited (`0 PII remaining`)** |
| **Zero-Build & AI-Coding-Native Adoption** (`22.3 kB` gzipped IIFE `<script>` + `llms.txt` + Agent Skill) | Manual | Manual | **Included (`dist-browser/`, `ai/`)** |

---

## Monorepo Layout

```text
OpenDGBL-Kit/
├── packages/                 # Zero external runtime npm dependencies (pure TS + Web APIs)
│   ├── core/                 # @opendgbl/core: timeline logger, offline rosters, IndexedDB/Memory, SHA-256 + PII scrubber
│   ├── scaffold/             # @opendgbl/scaffold: multi-turn 3-arm engine, reload hydration, rate limits, anti-bypass guardrails
│   └── exporters/            # @opendgbl/exporters: SPSS/R, LSA+GSEQ+z, ENA, OGD JSONL+TSV, xAPI-SG, unlinkable bundle
├── examples/
│   ├── microgame-demo/       # Zero-backend playable 3-arm science inquiry micro-game (Photon Lab)
│   └── pharmacy-adapter/     # <100 LOC clinical pharmacy adapter (dosage guardrails + MRN/patient PII)
├── apps/
│   └── inspector/            # Local Browser Inspector: multi-file batch merge, offline roster CSV, PII diff, 8 exports
├── bridges/
│   └── godot-html5/          # Lightweight Godot 4 JavaScriptBridge autoload + browser host glue
├── benchmarks/               # 120-case bilingual adversarial guardrail benchmark + latency/throughput micro-benchmarks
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
    └── PAPER_BLUEPRINT.md    # Venue matrix, double-anonymous checklist, real-RCT swap-in & benchmark summary
```

---

## Quickstart (Local Development)

Requirements: **Node.js ≥ 20** and **pnpm ≥ 9**.

```bash
# 1. Install workspace devDependencies
pnpm install

# 2. Typecheck, test (37 tests across 10 files), and build all 6 workspace packages
pnpm -r typecheck && pnpm -r test && pnpm -r build

# 3. Build single-file browser IIFE (22.3 kB gzip) + unified same-origin static site (/demo/ + /inspector/)
pnpm run build:browser && pnpm run build:site

# 4. Run 120-case bilingual adversarial guardrail & runtime latency benchmarks
pnpm run benchmark

# 5. Launch local Vite dev servers
pnpm dev:demo        # http://localhost:5173 (Photon Lab 3-arm micro-game)
pnpm dev:inspector   # http://localhost:5174 (Local Browser Inspector: batch merge, roster CSV, 8 exports)
```

### Zero-Build Single-File HTML5 Integration (`<script>`)
For single-file HTML5 educational games without Node/Vite build tooling, include the self-contained IIFE bundle (`68.0 kB` minified / `22.3 kB` gzipped):

```html
<script src="./opendgbl-kit.global.min.js"></script>
<script>
  const { OpenDGBLClient, IndexedDBStorageAdapter, SCHEMA_VERSION, createScaffoldEngine, createSpoilerGuardrail } =
    window.OpenDGBLKit;
  // Full @opendgbl/core + @opendgbl/scaffold + @opendgbl/exporters API available on window.OpenDGBLKit
</script>
```

---

## System Evaluation Benchmarks (Synthetic Software Evaluation)

> **Synthetic System Evaluation Notice**: Metrics below were measured by [`benchmarks/run-benchmarks.ts`](./benchmarks/run-benchmarks.ts) (`benchmarks/outputs/system_eval_report.md`) on synthetic adversarial test cases and in-memory telemetry loops — evaluating **software accuracy and runtime overhead**, not empirical human-subject learning outcomes.

- **120-Case Bilingual Adversarial Guardrail Corpus** (60 EN/ZH spoiler attacks across 6 families + 60 hard benign Socratic prompts):
  - **Confusion Matrix**: `TP = 58`, `FP = 1`, `TN = 59`, `FN = 2`
  - **Precision**: `98.31%` · **Recall**: `96.67%` · **F1**: `97.48%` · **False-Positive Rate**: `1.67%`
  - **100.0% Recall** on direct EN/ZH leaks, Markdown bold/code obfuscations, LaTeX math (`$45^\circ$`), fullwidth NFKC/spacing attacks, and bilingual directive/clinical dosage leaks; **2 documented FNs** (`between 44 and 46` / `五和七正中间`) characterize the semantic-circumlocution boundary of deterministic zero-latency guardrails.
- **Runtime Overhead (Node v24.15.0, Ryzen 9 9955HX3D)**:
  - `OpenDGBLClient.logGameplay`: **p50 = 0.0095 ms**, **p95 = 0.0185 ms**, **p99 = 0.0395 ms** (`~85k ops/s`)
  - `runGuardrailPipeline` (PII + Spoiler + Tone): **p50 = 0.0253 ms**, **p95 = 0.0450 ms** (`~40k ops/s`)
  - `exportAnonymizedBundle` (30 sessions, 1,120 events, PII scrub + sequential remap + all 6 exporters): **27.4 ms median** (`~40.8k events/s`)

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
- **Godot 4 HTML5 Bridge**: [`bridges/godot-html5/OpenDGBLBridge.gd`](./bridges/godot-html5/OpenDGBLBridge.gd) + [`opendgbl-host.js`](./bridges/godot-html5/opendgbl-host.js).
- **Coding Agents**: Point Claude Code / Cursor / Codex / Antigravity to [`ai/llms.txt`](./ai/llms.txt) or [`ai/skill/SKILL.md`](./ai/skill/SKILL.md).

---

## Citation

Cite [`CITATION.cff`](./CITATION.cff) or use the BibTeX entry below:

```bibtex
@software{wang2026opendgblkit,
  author       = {Wang, Minkai},
  title        = {{OpenDGBL-Kit}: Local-First Browser SDK and Research Export Toolkit for AI-Era Digital Game-Based Learning Experiments},
  version      = {0.2.0},
  year         = {2026},
  license      = {MIT},
  url          = {https://github.com/opendgbl/OpenDGBL-Kit}
}
```

---

## Release Status (`v0.2.0 Ready`)

| Milestone | Scope | Status |
| :---: | :--- | :---: |
| **M0–M4** | `v0.1.0` Core SDK, 3-Arm Demo, Local Inspector, Godot Bridge, Synthetic $N=90$ Benchmark, Python/R Pack, OSS/CI/Pages | **Done** |
| **M5** | `v0.2.0` SHA-256 & Unlinkable Export, Offline Rosters, Multi-Turn & Reload Hydration, Rate Limits, Anti-Bypass Guardrails, OGD `.tsv` & Refined xAPI | **Done** |
| **M6** | `v0.2.0` 120-Case Adversarial Guardrail & Latency Benchmarks, Single-File IIFE Bundle (`22.3 kB` gz), Inspector Classroom Merge/Roster/TSV & Dataset/CI Sync | **Done (`v0.2.0 Ready`)** |
