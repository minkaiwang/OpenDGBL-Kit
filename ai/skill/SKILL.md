---
name: opendgbl-kit-integration
description: Wire OpenDGBL-Kit (@opendgbl/core, @opendgbl/scaffold, @opendgbl/exporters, or single-file window.OpenDGBLKit IIFE) into any HTML5, Canvas, Phaser, React, or Godot Web educational game for 3-arm GenAI scaffolding experiments, offline roster balance, multi-turn guardrailed tutoring, local-first IndexedDB persistence, and publication-ready SPSS/LSA/ENA/OpenGameData(JSONL+TSV)/xAPI-SG exports.
---

# OpenDGBL-Kit Integration Skill (v0.2.0)

Use this skill whenever a researcher asks to instrument an educational game (single-file HTML5, Vite/TS/JS, or Godot 4 Web) for a Digital Game-Based Learning (DGBL) experiment using `OpenDGBL-Kit`.

## Core Principles
1. **Local-First & Zero-Backend**: Persist to `IndexedDBStorageAdapter` (`dbName: 'opendgbl_kit_v1'`) so classrooms work offline; collect multi-device JSON files and merge them via `apps/inspector` batch import.
2. **Zero-Build Option**: For single-HTML-file or no-bundler games, drop in `<script src="./opendgbl-kit.global.min.js"></script>` and destructure from `window.OpenDGBLKit` (`~22.3 kB` gzipped, zero runtime deps).
3. **Experimental Fidelity & Classroom Safety**: Never bypass `ScaffoldEngine` with raw `fetch()`. Enforce arm routing (`control` | `static_hint` | `llm_adaptive`), multi-turn history, budget/cooldown limits (`maxScaffoldsPerLevel`, `maxScaffoldsPerSession`, `cooldownMs`), and bilingual anti-bypass spoiler guardrails.
4. **Privacy & Unlinkable Release**: Configure a private `subjectSalt` (never leave default public `studyId`), pass raw IDs only via `subjectSeed`, and export public datasets via `exportAnonymizedBundle(records, { rePseudonymizeOnExport: 'sequential' })`.

## Step-by-Step Integration Procedure

### Step 1 — Define the Study Contract
Identify 5 inputs from the target game (ask only if genuinely ambiguous):
1. `studyId`, private `subjectSalt`, `gameId`, `gameVersion`.
2. Experimental arms (default `['control', 'static_hint', 'llm_adaptive']`) and assignment mode:
   - Offline computer lab: generate balanced entry codes ahead of time via `generateBalancedRoster()` (or Inspector's **Offline Classroom Roster Generator**) and pass `roster` in `StudyConfig`.
   - Online / reload-safe: `'deterministic_hash'` or `'blocked'`.
3. `levelId` list (maps to ENA Conversations & SPSS `levels_completed`) and optional `stanzaId`.
4. `codingMap`: map raw `eventType` values to LSA/ENA behavior codes (`level_start`, `attempt_submit`, `error`, `puzzle_solved`, `scaffold_delivered`, `scaffold_blocked`, `scaffold_adopted`).
5. Per-level `hintBank` (1–3 progressive static hints) and `forbiddenAnswers` (prefer unit-qualified forms like `'45 degrees'`, `'6Ω'`, `'R = 6'` for short digits so ordinal prose like `"Step 6"` never false-triggers).

### Step 2 — Initialize Client & Multi-Turn Scaffold Engine
- **Bundler/TS projects**: import from `@opendgbl/core`, `@opendgbl/scaffold`, `@opendgbl/exporters`.
- **Single-HTML-file projects**: load `<script src="./opendgbl-kit.global.min.js"></script>` and read `window.OpenDGBLKit`.
- **Godot 4 Web projects**: copy `bridges/godot-html5/OpenDGBLBridge.gd` + `opendgbl-host.js`.
- Instantiate `OpenDGBLClient.init({ ..., subjectSalt, roster?, codingMap, storage: new IndexedDBStorageAdapter() })`.
- Instantiate `createScaffoldEngine({ client, hintBank, provider, maxHistoryTurns: 6, maxScaffoldsPerLevel: 3, maxScaffoldsPerSession: 10, cooldownMs: 5000, guardrails: [createPIIGuardrail(), createSpoilerGuardrail(), createLengthAndToneGuardrail({ maxChars: 280, requireQuestionPrompt: true })] })`.

### Step 3 — Wire Lifecycle, Surveys, Gameplay, and Scaffolding Hooks
1. **Start or Resume**: Check `storage.listSessions(studyId)` for incomplete sessions (`!s.endedAtIso`) and call `client.resumeSession(sessionId)`. `ScaffoldEngine` automatically calls `hydrateFromStorage()` on the next `requestScaffold` so progressive hint steps, budgets, cooldowns, and scrubbed multi-turn history survive browser refreshes.
2. **Pre / Mid / Post Surveys**: `client.logSurvey('pre' | 'mid' | 'post', instrumentId, scoreOrMap)` -> automatically computes `gain_<instrumentId>` in SPSS wide CSV.
3. **Gameplay**: Log `level_start`, `attempt_submit` (with `correct: boolean`), `error`, and `puzzle_solved` with `levelId` and `stanzaId`.
4. **Scaffolding & Adoption**: Call `scaffold.requestScaffold({ levelId, stanzaId, learnerInput, gameState, forbiddenAnswers })`. Render `result.response` when `result.delivered === true` (if rate-limited, show `result.response` cleanly without calling LLM). Record learner follow-through via `scaffold.recordScaffoldAdoption(result.audit.requestId, adopted, { levelId })`.
5. **Finish & Unlinkable Export**: Call `client.endSession()`. For public sharing or paper supplements, export via `exportAnonymizedBundle(records, { rePseudonymizeOnExport: 'sequential' })` (or Inspector's **Batch Import JSON(s)** + **Release IDs: Sequential Unlinkable** selector) to produce SPSS CSV, LSA CSV, GSEQ `.sds`, ENA CSV, OpenGameData JSONL + `.tsv`, xAPI-SG JSON, and full bundle JSON with consistent `P001..P0N` IDs.

## Verification Checklist Before Finishing
- [ ] `client.isUsingDefaultStudySalt()` is `false` (private `subjectSalt` set) and `subjectId` matches `subj_...`.
- [ ] Offline roster codes assign exact balanced arms across fresh clients.
- [ ] Refreshing mid-session via `resumeSession()` preserves monotonic `seq`, progressive hint step, and scrubbed multi-turn history.
- [ ] Adversarial Markdown (`**45**`), LaTeX (`$45^\circ$`), fullwidth (`４５`), and EN/ZH number-word spoilers trigger `block_fallback` -> static hint + `fidelity: fallback_triggered`.
- [ ] Rapid clicking triggers `fidelity: scaffold_rate_limited` with zero extra LLM calls.
- [ ] `detectPII(bundle.sessions).totalRedactions === 0` and all 8 export files use identical remapped `P001..P0N` IDs when `rePseudonymizeOnExport: 'sequential'`.
- [ ] `pnpm -r typecheck && pnpm -r test && pnpm -r build` passes cleanly.
