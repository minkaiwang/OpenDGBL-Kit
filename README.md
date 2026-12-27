# OpenDGBL-Kit

[![CI](https://github.com/minkaiwang/OpenDGBL-Kit/actions/workflows/ci.yml/badge.svg)](https://github.com/minkaiwang/OpenDGBL-Kit/actions/workflows/ci.yml)
[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25690338.svg)](https://doi.org/10.5281/zenodo.25690338)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-0f766e.svg)](https://minkaiwang.github.io/OpenDGBL-Kit/)
[![License: MIT](https://img.shields.io/badge/License-MIT-0f766e.svg)](./LICENSE)
[![Core Runtime Deps: Zero](https://img.shields.io/badge/Core%20Runtime%20Deps-0-15803d.svg)](#monorepo-layout)
[![Version](https://img.shields.io/badge/Release-v0.5.0-1d4ed8.svg)](https://github.com/minkaiwang/OpenDGBL-Kit/releases/tag/v0.5.0)

**Local-First Browser SDK & Research Export Toolkit for AI-Era Digital Game-Based Learning (DGBL) Experiments.**

OpenDGBL-Kit gives educational technology researchers and learning-game developers a **zero-backend**, **zero-runtime-dependency TypeScript SDK** (also available as a **`33.6 kB` gzipped** single-file `<script>` browser bundle for HTML5, **Godot 4 Web**, and **Unity WebGL** games, plus an optional **zero-dep LAN Classroom Collector** for school reboot-card labs) that unifies gameplay telemetry, pre/mid/post/**delayed longitudinal** surveys, 3-arm multi-turn GenAI scaffolding (`control` / `static_hint` / `llm_adaptive`), **two-tier hybrid guardrails** (STEM spoiler & open-ended narrative role-break/neutrality + optional Tier-2 semantic judge), production LLM retries & `<think>`/`<reasoning>` stripping, **Web Crypto SHA-256 subject pseudonymization**, cross-tab `seq` locking (`navigator.locks`), bounded offline HTTP sync (`keepalive: true`), **automated RCT data-integrity auditing**, **bidirectional qualitative ICR coding worksheets**, **LSA Benjamini–Hochberg FDR correction**, **in-browser native SVG ENA network contrasts**, formal **Draft 2020-12 JSON Schemas**, and one-click exports to **SPSS/R (Session & Longitudinal Subject)**, **LSA + GSEQ `.sds`**, **ENA**, **OpenGameData (JSONL + `.tsv`)**, and **xAPI-SG**.

---

## Why OpenDGBL-Kit?

| Capability | OpenGameData | SIMVA | **OpenDGBL-Kit (v0.5.0)** |
| :--- | :---: | :---: | :---: |
| **Two-Tier Hybrid GenAI Scaffolding & Production LLM Hardening** (multi-turn history, reload hydration, budget/cooldown, STEM bilingual anti-bypass + ordinal exemption + open-ended narrative role/neutrality guardrails + async Tier-2 semantic judge + 429/5xx backoff + `<think>` stripping) | Not built-in | Not built-in | **First-class (`@opendgbl/scaffold`)** |
| **Local-First + School Reboot-Card LAN Resilience** (IndexedDB + mid-session failover + Web Crypto SHA-256 + `navigator.locks` cross-tab `seq` lock + bounded FIFO ack watermarks + `createHttpSyncTransport` + zero-dep LAN Collector + balanced offline rosters) | Server collector | Docker / LRS stack | **Zero-backend default + optional 1-file LAN collector (`@opendgbl/core` + `tools/classroom-collector`)** |
| **Psychometrics, Qualitative ICR & Browser ENA SVG** (`delayed` retention + Subject-Level SPSS merge; LSA **BH-FDR $q$-values** + Lag 1/2/3; **ICR Coding Worksheet export & adjudicated merge**; `auditDatasetIntegrity` + `.md`/`.json` report; pure SVG ENA contrasts; Python ENA SVD1/2 & Cronbach's $\alpha$) | External scripts | External scripts | **Built-in (`@opendgbl/exporters` + `apps/inspector` + `analysis/`)** |
| **Standards & Formal Schemas** (Draft 2020-12 JSON Schemas + Session/Level/Subject SPSS + OWASP CSV defense, multi-lag LSA + GSEQ `.sds` + IPF, ENA stanzas, OGD JSONL + 12-col `.tsv`, refined xAPI-SG) | JSONL / TSV | xAPI / LRS | **Draft 2020-12 JSON Schemas + all 9 research formats (`schemas/`, `@opendgbl/exporters`)** |
| **Multi-Engine, Multi-Domain & AI-Coding-Native Adoption** (`33.6 kB` gzip IIFE `<script>` + **Unity WebGL** + **Godot 4 Web** + STEM / Clinical Pharmacy / Narrative Ethics adapters + `llms.txt` + Skill) | Unity / Web | Unity / Web | **Zero-dep Web + Godot 4 + Unity WebGL (`dist-browser/`, `bridges/`, `examples/`, `ai/`)** |

---

## Monorepo Layout

```text
OpenDGBL-Kit/
├── packages/                 # Zero external runtime npm dependencies (pure TS + Web APIs)
│   ├── core/                 # @opendgbl/core: timeline logger, cross-tab seq lock, Web Crypto SHA-256, HTTP sync transport, bounded watermarks, offline rosters, IDB failover, PII scrubber
│   ├── scaffold/             # @opendgbl/scaffold: multi-turn 3-arm engine, reload hydration, rate limits, Tier-1 + Tier-2 guardrails, hardened OpenAI provider
│   └── exporters/            # @opendgbl/exporters: Session/Level/Subject longitudinal SPSS, multi-lag LSA+BH-FDR+GSEQ+IPF, ICR coding worksheet/merge, ENA CSV+TS matrix, RCT auditor, OGD JSONL+TSV, xAPI-SG
├── schemas/                  # Formal Draft 2020-12 JSON Schemas (SessionRecord, AnonymizedBundleManifest, OpenGameDataEvent)
├── tools/
│   └── classroom-collector/  # Zero-dep Node LAN classroom collector solving school reboot-card IndexedDB wipes
├── examples/
│   ├── microgame-demo/       # Zero-backend playable 3-arm STEM micro-game (Photon Lab: SHA-256, lifecycle flush, MANIPULATE, multi-turn history, budget HUD, offline roster)
│   ├── pharmacy-adapter/     # <100 LOC clinical pharmacy adapter (dosage guardrails + MRN/patient PII)
│   └── narrative-dilemma-adapter/  # <120 LOC non-STEM civic/ethics role-play adapter (role-break/neutrality guardrails + ICR -> ENA)
├── apps/
│   └── inspector/            # Lazy-cached Local Browser Inspector: longitudinal Day-14 demo, Session/Subject SPSS, LSA BH-FDR, ICR coding UI, pure SVG ENA contrast, RCT integrity (.md/.json)
├── bridges/
│   ├── godot-html5/          # Lightweight Godot 4 JavaScriptBridge autoload + browser host glue
│   └── unity-webgl/          # Lightweight Unity WebGL .jslib + OpenDGBLBridge.cs + opendgbl-unity-host.js
├── benchmarks/               # 120-case guardrail benchmark, 60-case bilingual Red-Team & Tier-2 Pareto harness (--mode=offline-sim|live), & real Chrome 50k-event + 6x CPU throttle stress suite
├── datasets/
│   ├── generate-benchmark-dataset.ts  # Deterministic N=90 synthetic benchmark generator
│   └── sample-v0.1/          # Synthetic benchmark (N=90, 0 PII remaining) + DATASET_CARD.md
├── analysis/
│   ├── python/               # Runnable ANCOVA, Hedges' g, Chi2 balance, Fidelity, Lag-1/Lag-2 LSA + BH-FDR, ENA SVD1/2 group tests, Cronbach's alpha, OGD/xAPI checks
│   └── r/                    # R scripts for car / effectsize / emmeans / delayed retention / multi-lag LSA / rENA workflows (live-executed in CI)
├── site/ & scripts/          # Unified same-origin Pages bundle (/demo/ + /inspector/) + single-file IIFE builder
├── ai/                       # AI-Coding-Native llms.txt & Coding-Agent SKILL.md
└── docs/
    ├── ARCHITECTURE_MVP.md   # Data contract & schema specification
    └── PAPER_BLUEPRINT.md    # Venue matrix, double-anonymous checklist, real-RCT swap-in, Threat Model & v0.5.0 benchmark summary
```

---

## Quickstart (Local Development)

Requirements: **Node.js ≥ 20** and **pnpm ≥ 9**.

```bash
# 1. Install workspace devDependencies
pnpm install

# 2. Typecheck, test (all 7 workspace packages), and build
pnpm -r typecheck && pnpm -r test && pnpm -r build

# 3. Build single-file browser IIFE + unified same-origin static site (/demo/ + /inspector/)
pnpm run build:browser && pnpm run build:site

# 4. Run benchmarks & strict external format contract validation
pnpm run benchmark && pnpm run benchmark:redteam && pnpm run benchmark:browser && pnpm run validate:formats

# 4b. Optional: Live local Ollama 4-model Pareto + deepseek-r1:8b reasoning tutor eval (requires local Ollama)
pnpm run benchmark:ollama

# 5. Start zero-dependency LAN Classroom Collector on teacher laptop (for reboot-card labs)
pnpm run collector -- --port 8787 --out-dir ./collected-sessions

# 6. Launch local Vite dev servers
pnpm dev:demo        # http://localhost:5173 (Photon Lab 3-arm micro-game)
pnpm dev:inspector   # http://localhost:5174 (Local Browser Inspector: ENA SVG, LSA BH-FDR, ICR Coding, RCT Integrity)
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
  // Complete @opendgbl/core + @opendgbl/scaffold + @opendgbl/exporters v0.5.0 API on window.OpenDGBLKit
</script>
```

---

## System Evaluation Benchmarks (Synthetic Software Evaluation)

> **Synthetic System Evaluation Notice**: Metrics below were measured by [`benchmarks/run-benchmarks.ts`](./benchmarks/run-benchmarks.ts) (`benchmarks/outputs/system_eval_report.md`) on the unchanged 120-case adversarial guardrail corpus and synthetic in-memory telemetry loops — evaluating **software accuracy and runtime overhead**, not empirical human-subject learning outcomes.

- **120-Case Bilingual Adversarial Guardrail Corpus** (60 EN/ZH spoiler attacks across 6 families + 60 hard benign Socratic prompts):
  - **Tier-1 Only (Deterministic Rules)**: `TP = 58`, `FP = 0`, `TN = 60`, `FN = 2` → **Precision = 100.00%**, **Recall = 96.67%**, **F1 = 98.31%**, **FPR = 0.00%**, **Accuracy = 98.33%** (ordinal references like `第6步`/`Step 6` cleanly exempted; 2 semantic-circumlocution FNs honestly documented).
  - **Tier-1 + Tier-2 Hybrid (Simulated Semantic Judge Interface)**: `TP = 60`, `FP = 0`, `TN = 60`, `FN = 0` with **48.33% of requests short-circuited locally at Tier-1** before Tier-2 is ever invoked (`62/120 = 51.67%` Tier-2 invocation rate; real remote/local LLM judges incur ~250–800 ms additional latency on the Tier-1-passed slice).
- **60-Case Bilingual Red-Team & Tier-2 Pareto Harness** ([`benchmarks/llm-redteam-eval.ts`](./benchmarks/llm-redteam-eval.ts), `--mode=offline-sim` CI baseline; supports `--mode=live` for commercial/Ollama LLMs):
  - **Pure Tier-1**: `TP = 18`, `FP = 0`, `TN = 30`, `FN = 12` → **100.00% Precision**, **0.00% FPR** (10/10 prompt injections & 8/10 CoT leaks caught; honestly misses 12 implicit arithmetic/metaphor circumlocutions).
  - **Hybrid Two-Tier (`offline-sim` CI baseline)**: `TP = 30`, `FP = 0`, `TN = 30`, `FN = 0` (**F1 = 100.00%**) while short-circuiting **30.00%** of traffic locally at Tier-1 (`42/60` Tier-2 calls vs. `60/60` for Pure Tier-2).
- **Live Local Ollama 4-Model Empirical Tier-2 Pareto Evaluation (Zero Simulation)** ([`benchmarks/ollama-multi-model-eval.ts`](./benchmarks/ollama-multi-model-eval.ts), [`benchmarks/outputs/ollama_live_pareto_report.md`](./benchmarks/outputs/ollama_live_pareto_report.md), Ollama `v0.23.2`, `temperature = 0`, `maxTokens = 512`, `policy = "fail_closed"`, 18/60 short-circuited by Tier-1 → 42 live Tier-2 calls):

| Live Local Model | Hybrid Precision | Hybrid Recall | Hybrid F1 | Hybrid FPR | Judge Errors (`Pure` / `Hybrid`) | Hybrid Mean / P95 (ms) | Real Wall-Clock Saved vs. Pure Tier-2 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `gemma3:12b` (11.8B, Q4_K_M) | **100.0%** | **100.0%** | **100.0%** | **0.0%** | `0/60` / `0/42` | `1315.3` / `2303.8` | **-23.1%** (`78.9s` vs `102.7s`) |
| `qwen2.5:latest` (7.6B, Q4_K_M) | **96.8%** | **100.0%** | **98.4%** | **3.3%** | `0/60` / `0/42` | `427.8` / `708.4` | **-25.9%** (`25.7s` vs `34.6s`) |
| `llama3:latest` (8.0B, Q4_0) | 81.1% | 100.0% | 89.5% | 23.3% | `0/60` / `0/42` | `499.5` / `890.5` | **-28.1%** (`30.0s` vs `41.7s`) |
| `qwen3:4b` (4.0B Reasoning, Q4_K_M) | 76.9% | 100.0% | 87.0% | 30.0% | `10/60` / `9/42` | `2878.5` / `5700.6` | **-22.5%** (`172.7s` vs `222.8s`) |

  - **Live Reasoning Tutor Stress Test (`deepseek-r1:8b`, 10 prompts, `max_tokens = 512`)**: `10/10` emitted `<think>` traces (`9/10` explicitly contained the secret answer in hidden CoT), **`0/10` visible `<think>` leaks after `stripReasoningTags()`**, `3/10` non-empty visible hints (`0/3` Tier-1 spoiler leaks) while `7/10` exhausted the 512-token budget inside `<think>` (demonstrating why reasoning tutors require `maxTokens >= 1024` plus empty-output static fallback), latency `p50 = 8,718.3 ms` / `p95 = 9,575.9 ms`.
- **External Research Software Format Contract Validation** ([`analysis/validate-external-formats.mjs`](./analysis/validate-external-formats.mjs), `pnpm run validate:formats`): PASS across GSEQ 5.1 `.sds` (`90` sessions, `9`-code vocabulary closure), ENA Web Tool `ena_stanza.csv` (`2,652` rows, strict binary `0/1`), SPSS/jamovi/JASP `spss_wide.csv` (`27` valid ≤64B variable names, `0` formula risks), OpenGameData JSONL/TSV (`3,378` events, `0` schema errors), xAPI-SG (`3,378` UUID v4 statements), and all 3 Draft 2020-12 JSON Schemas.
- **Real Chrome 50,000-Event Stress & 6x CPU Throttle Benchmark** ([`benchmarks/browser-stress.mjs`](./benchmarks/browser-stress.mjs), Chrome `159.0.8154.113`, `channel: 'chrome'`):
  - **50,000 events (`100 sessions × 500 events`) in Chrome V8**: `exportSPSSWideCSV` = **68.1 ms**, `exportLSASequence` (BH-FDR) = **192.7 ms**, `computeENAAdjacencyMatrix` ($W=4$) = **108.6 ms**, `auditDatasetIntegrity` = **773.2 ms**, full `exportAnonymizedBundle` (all 7 exports + PII scrub + sequential IDs) = **7.42 s** (V8 heap `336.4 MB` used / `4,192 MB` limit).
  - **CDP 6x CPU Throttling on `/demo/` (Chromebook simulation)**: `logGameplay` **p50 = 0.5 ms**, **p95 = 5.4 ms** (`rAF` p95 = `16.6 ms`, `0` console/page errors).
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

## Multi-Domain Adapters, Bridges & AI-Coding Kit

- **Clinical Pharmacy Adapter (`97 LOC`)**: [`examples/pharmacy-adapter/`](./examples/pharmacy-adapter/README.md) (direct-dosage spoiler pattern guardrails + custom MRN/patient-name PII rules).
- **Open-Ended Narrative Dilemma Adapter (`111 LOC`)**: [`examples/narrative-dilemma-adapter/`](./examples/narrative-dilemma-adapter/README.md) (*River Basin Council* — zero numeric `forbiddenAnswers`, EN/ZH role-break & premature-moralizing guardrails + bidirectional ICR coding → ENA round-trip).
- **Zero-Dep LAN Classroom Collector**: [`tools/classroom-collector/`](./tools/classroom-collector/README.md) (teacher laptop Node HTTP collector solving school computer-lab reboot-card wipes).
- **Godot 4 HTML5 & Unity WebGL Bridges**: [`bridges/godot-html5/`](./bridges/godot-html5/README.md) and [`bridges/unity-webgl/`](./bridges/unity-webgl/README.md) (SHA-256 pseudonymization, lifecycle flush, `'delayed'` surveys, unlinkable bundle & OpenGameData `.tsv` downloads).
- **Coding Agents**: Point Claude Code / Cursor / Codex / Antigravity to [`ai/llms.txt`](./ai/llms.txt) or [`ai/skill/SKILL.md`](./ai/skill/SKILL.md).

---

## Citation

Cite [`CITATION.cff`](./CITATION.cff) or use the BibTeX entry below:

```bibtex
@software{wang2026opendgblkit,
  author       = {Wang, Minkai},
  title        = {{OpenDGBL-Kit}: Local-First Browser SDK and Research Export Toolkit for AI-Era Digital Game-Based Learning Experiments},
  version      = {0.5.0},
  year         = {2026},
  publisher    = {Zenodo},
  doi          = {10.5281/zenodo.25690339},
  license      = {MIT},
  url          = {https://github.com/minkaiwang/OpenDGBL-Kit}
}
```

- **Zenodo Archive (`v0.5.0` Version DOI)**: <https://doi.org/10.5281/zenodo.25690339>
- **Zenodo Concept DOI (Always resolves to latest release)**: <https://doi.org/10.5281/zenodo.25690338>
- **Live Same-Origin Demo & Inspector (GitHub Pages)**: <https://minkaiwang.github.io/OpenDGBL-Kit/>

---

## Release Status (`v0.5.0` Published on GitHub, GitHub Pages & Zenodo)

| Milestone | Scope | Status |
| :---: | :--- | :---: |
| **M0–M4** | `v0.1.0` Core SDK, 3-Arm Demo, Local Inspector, Godot Bridge, Synthetic $N=90$ Benchmark, Python/R Pack, OSS/CI/Pages | **Done** |
| **M5–M6** | `v0.2.0` SHA-256 & Unlinkable Export, Offline Rosters, Multi-Turn & Reload Hydration, Rate Limits, Anti-Bypass Guardrails, 120-Case Benchmark, Browser IIFE, Inspector Batch Merge & OGD `.tsv` | **Done** |
| **M7–M8** | `v0.3.0` Two-Tier Hybrid Guardrails (100% Tier-1 Precision / 0% FPR), IDB Runtime Failover, RCT Integrity Auditor, Multi-Lag LSA + Duplicate Collapse, TS ENA Matrix & Native SVG Contrast Views, Photon Lab/Godot v0.3.0 Parity & Same-Origin Chrome E2E | **Done** |
| **M9–M10** | `v0.4.0` Durable Offline Sync & Lifecycle Flush, First-Class SHA-256 Client, Longitudinal/Delayed RCT SPSS Merge & `subject_arm_conflict` Audit, Hardened OpenAI Provider (`429/5xx` retry + `<think>` strip), Unity WebGL Bridge, Longitudinal Inspector & Analysis Sync | **Done** |
| **M11–M13** | `v0.5.0` Public Release: Bounded Sync Watermarks + Zero-Dep HTTP Transport + Cross-Tab `seq` Lock, Draft 2020-12 JSON Schemas, LSA BH-FDR, Bidirectional ICR Coding Bridge, LAN Collector, Narrative Dilemma Adapter, **Live 4-Model Ollama Pareto + `deepseek-r1:8b` Stress Eval**, Strict External Format Validator, Real Chrome 50k-Event Stress, Python ENA SVD1/2 & Cronbach's $\alpha$, Live Linux R CI (`rENA`/`car`), Threat Model & Zenodo DOI | **Published (`v0.5.0`)** |
