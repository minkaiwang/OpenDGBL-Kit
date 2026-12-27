# OpenDGBL-Kit

**Local-First Browser SDK & Research Export Toolkit for AI-Era Digital Game-Based Learning (DGBL) Experiments.**

OpenDGBL-Kit gives educational technology researchers and learning-game developers a **zero-backend**, **zero-bloat TypeScript SDK** that unifies gameplay telemetry, pre/post surveys, 3-arm GenAI scaffolding (`control` / `static_hint` / `llm_adaptive`), spoiler & pedagogy guardrails, intervention fidelity auditing, client-side PII redaction, and one-click exports to **SPSS/R**, **LSA + GSEQ `.sds`**, **ENA**, **OpenGameData JSONL**, and **xAPI-SG**.

---

## Why OpenDGBL-Kit?

Existing game analytics pipelines were designed before LLM-driven adaptive tutoring and classroom-scale offline browser studies. OpenDGBL-Kit bridges four critical gaps:

| Capability | OpenGameData | SIMVA | **OpenDGBL-Kit** |
| :--- | :---: | :---: | :---: |
| **GenAI Scaffolding & Spoiler Guardrails** (prompt hashes, model snapshots, auto static fallback, fidelity audit) | Not built-in | Not built-in | **First-class (`@opendgbl/scaffold`)** |
| **Local-First / Zero-Backend Classroom Mode** (browser IndexedDB + offline recovery, optional sync transport) | Server collector | Docker / LRS stack | **Zero-backend default (`@opendgbl/core`)** |
| **Last-Mile Research Exporters** (SPSS/R wide, LSA + GSEQ `.sds` + Bakeman-Quera $z$-scores, ENA binary stanzas) | JSONL / Python ETL | xAPI / LRS | **All 5 formats + PII-scrubbed bundle (`@opendgbl/exporters`)** |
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
│   └── microgame-demo/       # Zero-backend playable 3-arm science inquiry micro-game (Photon Lab)
├── apps/
│   └── inspector/            # Local-only Browser Inspector, Fidelity Auditor, PII Preview & 1-Click Exporter
├── bridges/
│   └── godot-html5/          # Lightweight Godot 4 JavaScriptBridge autoload + browser host glue
├── ai/
│   ├── llms.txt              # Concise LLM integration spec
│   └── skill/SKILL.md        # Coding-agent integration skill
└── docs/
    └── ARCHITECTURE_MVP.md   # Data contract & schema specification (v0.1.0)
```

---

## Quickstart (Local Development)

Requirements: **Node.js ≥ 20** and **pnpm ≥ 9**.

```bash
# 1. Install workspace devDependencies
pnpm install

# 2. Run typecheck, unit + 30-student 3-arm classroom E2E tests, and production builds
pnpm -r typecheck && pnpm -r test && pnpm -r build

# 3. Play the zero-backend 3-arm reference micro-game (http://localhost:5173)
pnpm dev:demo

# 4. Launch the Local Browser Inspector & 1-Click Research Exporter (http://localhost:5174)
pnpm dev:inspector
```

> **Tip:** Both `examples/microgame-demo` and `apps/inspector` persist to browser IndexedDB (`opendgbl_kit_v1`) and require no backend server. Inside `apps/inspector`, click **Generate 15-Student Classroom Demo** to explore unified timelines, spoiler-guardrail fallbacks, PII redaction diffs, Bakeman-Quera lag-1 $z$-scores, and all 7 downloadable research formats immediately.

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
  forbiddenAnswers: ['45', '45 degrees'], // spoiler-leaking LLM responses auto-fallback to hintBank
});

await client.logGameplay('puzzle_solved', {}, { levelId: 'level_1' });
await client.logSurvey('post', 'optics_knowledge', 85);
await client.endSession();

// Zero-PII anonymized bundle with SPSS, LSA+GSEQ+z, ENA, OpenGameData JSONL, and xAPI-SG
const bundle = exportAnonymizedBundle(await storage.listSessionRecords('photon-rct-2026'));
```

---

## Bridges & AI-Coding Adoption

- **Godot 4 HTML5 Games**: Drop [`bridges/godot-html5/OpenDGBLBridge.gd`](./bridges/godot-html5/OpenDGBLBridge.gd) in as an Autoload and mount [`opendgbl-host.js`](./bridges/godot-html5/opendgbl-host.js) in your Web export shell.
- **Coding Agents (Claude Code / Cursor / Codex / Antigravity)**: Point your agent to [`ai/llms.txt`](./ai/llms.txt) or [`ai/skill/SKILL.md`](./ai/skill/SKILL.md) to instrument any HTML5 game cleanly in one shot.

---

## Roadmap

| Milestone | Scope | Status |
| :---: | :--- | :---: |
| **M0** | Governance & MVP Architecture Specification | Done |
| **M1** | Zero-Dependency Headless TypeScript SDK (`core` + `scaffold` + `exporters`) + 30-Student E2E | Done |
| **M2** | Reference 3-Arm Micro-Game + Local Browser Inspector + Godot 4 Bridge + AI-Coding Kit | **Done** |
| **M3** | Real DGBL Game Adapters + Reproducible R/Python Analysis Pack (ANCOVA, LSA, rENA) | Planned |
| **M4** | Public Open-Source Release, Zenodo Archive & Research Paper Package | Planned |
