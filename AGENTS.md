# OpenDGBL-Kit · Repository Engineering Contract (`AGENTS.md`)

> Applicable to all coding agents and sessions working in `e:\2026\OpenDGBL-Kit`.

## 1. Mission & Positioning
`OpenDGBL-Kit` is an English-first, open-source, **Local-First Browser SDK & Research Export Toolkit** for AI-era Digital Game-Based Learning (DGBL) experiments.
Its four non-negotiable differentiators over existing tools (`OpenGameData`, `SIMVA`):
1. **GenAI Scaffolding & Intervention Fidelity as First-Class Citizens**: Unified timeline linking gameplay events, experimental arms (`control` / `static_hint` / `llm_adaptive`), prompt/model snapshots, and spoiler-guardrail audit records.
2. **Local-First / Zero-Backend**: Browser-native persistence (IndexedDB / memory fallback), offline-safe classroom operation, optional pluggable sync transport, built-in client-side pseudonymization and PII redaction.
3. **Last-Mile Research Exporters + Standard Interop**: Direct export to SPSS/R wide tables, Lag Sequential Analysis (LSA) coded sequences, Epistemic Network Analysis (ENA) Unit-Conversation-Code stanza tables, plus OpenGameData JSONL and xAPI-SG adapters.
4. **AI-Coding-Native Adoption**: Minimal TypeScript surface, strict JSON/TS schemas, and agent-ready specs (`llms.txt` / Skill) so researchers can wire experiments cleanly with AI coding assistants.

## 2. Role Split & Token Discipline
- **Master Control (总控)**: Owns architecture decisions, milestone slicing, acceptance review, and cross-window handoffs via `PROJECT_STATE.md`.
- **Dev Windows (开发窗口)**: Execute **one assigned milestone only**.
  - Read ONLY `AGENTS.md`, `PROJECT_STATE.md`, `docs/ARCHITECTURE_MVP.md`, and files directly inside your assigned write scope.
  - Do NOT expand scope, refactor unrelated modules, add heavy UI dashboards prematurely, or invent new dependencies without need.
  - Keep tool calls batched and responses concise to protect user token budget.

## 3. Technical Standards
- **Toolchain (verified local)**: Node 24 (`v24.15.0`), `pnpm` (`10.x`), TypeScript `strict: true`, ESM-first dual exports where needed, `vitest` for tests.
- **Zero-Bloat Core**: `packages/core`, `packages/scaffold`, and `packages/exporters` must keep **zero runtime npm dependencies** (pure TypeScript + standard Web APIs only; devDependencies for build/test/lint are fine).
- **Privacy & Ethics**: Never log raw personal identifiers (real names, emails, student numbers) into default exports. All default subject IDs must be pseudonymized (`subj_...`), and free-text inputs (e.g., learner chat to LLM) must pass through pluggable PII redaction before dataset bundle export.
- **Public API & Documentation Language**: All code, identifiers, comments, schemas, tests, and public docs are in **English** (internal coordination notes in `PROJECT_STATE.md` may be bilingual/Chinese for the maintainer).
- **Browser Testing Note (Windows)**: If any future milestone runs headless Playwright tests on Windows, pass `channel: 'chromium'` or `channel: 'chrome'` (never `chrome-headless-shell.exe`) and close all spawned servers/browsers before finishing.

## 4. Handoff & Completion Gate
Before declaring a milestone complete, the active Dev Window must:
1. Run full build, typecheck, and unit tests (`pnpm -r typecheck && pnpm -r test && pnpm -r build`) and verify all pass.
2. Update the `Handoff Log` and current status section in `PROJECT_STATE.md` with: commit SHA (or working tree summary), files created/changed, exact commands verified, known gaps/risks, and recommended next step.
3. Do NOT push to remote repositories or publish packages without explicit user confirmation.
