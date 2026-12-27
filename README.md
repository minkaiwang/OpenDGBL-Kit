# OpenDGBL-Kit

[![CI](https://img.shields.io/badge/CI-GitHub%20Actions-2088FF?logo=githubactions&logoColor=white)](./.github/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-0f766e.svg)](./LICENSE)
[![Core Runtime Deps: Zero](https://img.shields.io/badge/Core%20Runtime%20Deps-0-15803d.svg)](#monorepo-layout)
[![Version](https://img.shields.io/badge/Release-v0.1.0-1d4ed8.svg)](./CHANGELOG.md)

**Local-First Browser SDK & Research Export Toolkit for AI-Era Digital Game-Based Learning (DGBL) Experiments.**

OpenDGBL-Kit gives educational technology researchers and learning-game developers a **zero-backend**, **zero-bloat TypeScript SDK** that unifies gameplay telemetry, pre/post surveys, 3-arm GenAI scaffolding (`control` / `static_hint` / `llm_adaptive`), spoiler & pedagogy guardrails, intervention fidelity auditing, client-side PII redaction, and one-click exports to **SPSS/R**, **LSA + GSEQ `.sds`**, **ENA**, **OpenGameData JSONL**, and **xAPI-SG**.

---

## Why OpenDGBL-Kit?

Existing game analytics pipelines were designed before LLM-driven adaptive tutoring and classroom-scale offline browser studies. OpenDGBL-Kit bridges four critical gaps:

| Capability | OpenGameData | SIMVA | **OpenDGBL-Kit** |
| :--- | :---: | :---: | :---: |
| **GenAI Scaffolding & Spoiler Guardrails** (prompt hashes, model snapshots, auto static fallback, fidelity audit) | Not built-in | Not built-in | **First-class (`@opendgbl/scaffold`)** |
| **Local-First / Zero-Backend Classroom Mode** (browser IndexedDB + offline recovery, optional sync transport) | Server collector | Docker / LRS stack | **Zero-backend default (`@opendgbl/core`)** |
| **Last-Mile Research Exporters** (SPSS/R wide, LSA + GSEQ `.sds` + Bakeman–Quera $z$-scores, ENA binary stanzas) | JSONL / Python ETL | xAPI / LRS | **All 5 formats + PII-scrubbed bundle (`@opendgbl/exporters`)** |
| **Client-Side Pseudonymization & PII Scrubbing** (salted `subj_...` + regex/custom free-text scrubber) | Manual | External | **Built-in & audited before export** |
| **AI-Coding-Native Adoption** (`llms.txt` + Agent Skill + strict zero-`any` TypeScript contracts) | Manual | Manual | **Included (`ai/llms.txt`, `ai/skill/SKILL.md`)** |

---

## Monorepo Layout

```text
OpenDGBL-Kit/
├── packages/                 # Zero external runtime npm dependencies (pure TS + Web APIs)
│   ├── core/                 # @opendgbl/core: timeline logger, arm assigner, IndexedDB/Memory, PII scrubber
│   ├── scaffold/             # @opendgbl/scaffold: 3-arm engine, spoiler/tone/PII guardrails, fidelity summary
│   └── exporters/            # @opendgbl/exporters: SPSS/R, LSA+GSEQ+z, ENA, OpenGameData, xAPI-SG, bundle
├── examples/
│   ├── microgame-demo/       # Zero-backend playable 3-arm science inquiry micro-game (Photon Lab)
│   └── pharmacy-adapter/     # <100 LOC second-domain clinical pharmacy adapter (dosage guardrails + MRN PII)
├── apps/
│   └── inspector/            # Local-only Browser Inspector, Fidelity Auditor, PII Preview & 1-Click Exporter
├── bridges/
│   └── godot-html5/          # Lightweight Godot 4 JavaScriptBridge autoload + browser host glue
├── datasets/
│   ├── generate-benchmark-dataset.ts  # Deterministic N=90 synthetic benchmark generator
│   └── sample-v0.1/          # Synthetic benchmark (N=90, 0 PII remaining) + DATASET_CARD.md
├── analysis/
│   ├── python/               # Runnable ANCOVA, Hedges' g, Fidelity, LSA z-score, ENA, OGD/xAPI validator
│   └── r/                    # R scripts for car / effectsize / emmeans / rENA workflows
├── site/ & scripts/          # Unified same-origin static bundle (/demo/ + /inspector/ sharing IndexedDB)
├── ai/                       # AI-Coding-Native llms.txt & Coding-Agent SKILL.md
└── docs/
    ├── ARCHITECTURE_MVP.md   # Data contract & schema specification (v0.1.0)
    └── PAPER_BLUEPRINT.md    # Venue matrix, double-anonymous checklist, real-RCT swap-in & Tools Competition guide
```

---

## Quickstart (Local Development)

Requirements: **Node.js ≥ 20** and **pnpm ≥ 9**.

```bash
# 1. Install workspace devDependencies
pnpm install

# 2. Run typecheck, unit + E2E tests (23 tests), and production builds across all 6 packages
pnpm -r typecheck && pnpm -r test && pnpm -r build

# 3. Build the unified same-origin static site (dist-site/ -> /demo/ + /inspector/ sharing IndexedDB)
pnpm run build:site

# 4. Or launch individual Vite dev servers
pnpm dev:demo        # http://localhost:5173 (Photon Lab 3-arm micro-game)
pnpm dev:inspector   # http://localhost:5174 (Local Browser Inspector & Exporter)
```

### Same-Origin Pages Architecture (`/demo/` + `/inspector/`)
When deployed via GitHub Pages (`.github/workflows/pages.yml`) or served locally from `dist-site/`, both **Photon Lab** (`./demo/`) and the **Local Browser Inspector** (`./inspector/`) share the **same browser origin**. Sessions played in `/demo/` immediately persist to local `IndexedDB` (`opendgbl_kit_v1`) and appear automatically in `/inspector/` for unified timeline review, PII diff auditing, and 1-click downloads across all 7 research formats.

---

## Synthetic Benchmark Dataset & Reproducible Analysis Pack

> **Synthetic Benchmark Disclaimer**: [`datasets/sample-v0.1`](./datasets/sample-v0.1/DATASET_CARD.md) is a **100% synthetic benchmark dataset** ($N = 90$: 30 `control` / 30 `static_hint` / 30 `llm_adaptive`, 3,378 events, `seed = 20260301`, `0 PII remaining`) generated deterministically by OpenDGBL-Kit for pipeline reproducibility and methodological demonstration — not human-participant empirical data.

```bash
# Regenerate datasets/sample-v0.1 deterministically via the live TypeScript SDK
pnpm run dataset:generate

# Run the Python reproducible analysis pack (ANCOVA, Hedges' g, Fidelity, LSA vs. SDK cross-check, ENA W=4, OGD/xAPI checks)
pip install -r analysis/python/requirements.txt
python analysis/python/run_analysis.py
# -> writes analysis/python/outputs/summary_report.md and summary_metrics.json

# Run the R analysis scripts (requires car, effectsize, emmeans, rENA)
cd analysis/r && Rscript ancova_fidelity.R && Rscript lsa_ena_analysis.R
```

---

## Minimal SDK Example

```ts
import { IndexedDBStorageAdapter, OpenDGBLClient, SCHEMA_VERSION } from '@opendgbl/core';
import {
  createLengthAndToneGuardrail,
  createPIIGuardrail,
  createScaffoldEngine,
  createSpoilerGuardrail,
  MockLLMProvider,
} from '@opendgbl/scaffold';
import { exportAnonymizedBundle } from '@opendgbl/exporters';

const storage = new IndexedDBStorageAdapter();
const client = OpenDGBLClient.init({
  studyId: 'photon-rct-2026',
  gameId: 'photon-lab',
  gameVersion: '0.1.0',
  schemaVersion: SCHEMA_VERSION,
  arms: ['control', 'static_hint', 'llm_adaptive'],
  assignmentStrategy: 'blocked',
  codingMap: {
    attempt_submit: ['HYPOTHESIS_TEST'],
    puzzle_solved: ['SOLVE'],
    scaffold_delivered: ['SCAFFOLD_USE'],
    scaffold_blocked: ['SCAFFOLD_GUARDRAIL_FALLBACK'],
  },
  storage,
});

const scaffold = createScaffoldEngine({
  client,
  hintBank: {
    level_1: [{ level: 1, text: 'Compare the angle of incidence to the angle of reflection.' }],
  },
  provider: new MockLLMProvider({ modelId: 'mock-socratic-v1' }),
  guardrails: [
    createPIIGuardrail(),
    createSpoilerGuardrail(),
    createLengthAndToneGuardrail({ maxChars: 280, requireQuestionPrompt: true }),
  ],
});

await client.startSession({ subjectSeed: 'raw-student-id-01' }); // stored as subj_<12-hex>
await client.logSurvey('pre', 'optics_knowledge', 50);
await client.logGameplay('attempt_submit', { angle: 25, correct: false }, { levelId: 'level_1' });

const hint = await scaffold.requestScaffold({
  levelId: 'level_1',
  learnerInput: 'Why did my beam miss?',
  forbiddenAnswers: ['45', '45 degrees'], // spoiler-leaking LLM outputs auto-fallback to hintBank
});

await client.logGameplay('puzzle_solved', {}, { levelId: 'level_1' });
await client.logSurvey('post', 'optics_knowledge', 85);
await client.endSession();

// Zero-PII anonymized bundle with SPSS, LSA+GSEQ+z, ENA, OpenGameData JSONL, and xAPI-SG
const bundle = exportAnonymizedBundle(await storage.listSessionRecords('photon-rct-2026'));
```

---

## Domain Adapters, Engine Bridges & AI-Coding Kit

- **Second-Domain Clinical Pharmacy Adapter (`97 LOC`)**: [`examples/pharmacy-adapter/`](./examples/pharmacy-adapter/README.md) demonstrates direct-dosage spoiler pattern guardrails and custom Medical Record Number (MRN) / EN+ZH patient-name PII scrubbers.
- **Godot 4 HTML5 Bridge**: Drop [`bridges/godot-html5/OpenDGBLBridge.gd`](./bridges/godot-html5/OpenDGBLBridge.gd) in as an Autoload and mount [`opendgbl-host.js`](./bridges/godot-html5/opendgbl-host.js) in your Web export shell.
- **Coding Agents (Claude Code / Cursor / Codex / Antigravity)**: Point your agent to [`ai/llms.txt`](./ai/llms.txt) or [`ai/skill/SKILL.md`](./ai/skill/SKILL.md) to instrument any HTML5 game cleanly in one shot.

---

## Citation

If you use OpenDGBL-Kit in your research, please cite [`CITATION.cff`](./CITATION.cff) or use the BibTeX entry below (update the repository/Zenodo DOI once tagged for archival release):

```bibtex
@software{wang2026opendgblkit,
  author       = {Wang, Minkai},
  title        = {{OpenDGBL-Kit}: Local-First Browser SDK and Research Export Toolkit for AI-Era Digital Game-Based Learning Experiments},
  version      = {0.1.0},
  year         = {2026},
  license      = {MIT},
  url          = {https://github.com/opendgbl/OpenDGBL-Kit}
}
```

---

## Release Status (`v0.1.0 Ready`)

| Milestone | Scope | Status |
| :---: | :--- | :---: |
| **M0** | Governance & MVP Architecture Specification | **Done** |
| **M1** | Zero-Dependency Headless TypeScript SDK (`core` + `scaffold` + `exporters`) + 30-Student E2E | **Done** |
| **M2** | Reference 3-Arm Micro-Game + Local Browser Inspector + Godot 4 Bridge + AI-Coding Kit | **Done** |
| **M3** | Synthetic $N=90$ Benchmark Dataset + Reproducible Python/R Pack + Clinical Pharmacy Adapter | **Done** |
| **M4** | OSS Governance, GitHub Actions CI & Same-Origin Pages Bundle, Citation & Academic Blueprint | **Done (`v0.1.0 Ready`)** |

See [`docs/PAPER_BLUEPRINT.md`](./docs/PAPER_BLUEPRINT.md) for journal venue positioning, double-anonymous review packaging, real classroom RCT swap-in instructions, and Learning Engineering Tools Competition alignment.
