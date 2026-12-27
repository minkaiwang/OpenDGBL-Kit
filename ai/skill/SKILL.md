---
name: opendgbl-kit-integration
description: Wire OpenDGBL-Kit (@opendgbl/core, @opendgbl/scaffold, @opendgbl/exporters) into any HTML5, Canvas, Phaser, React, or Godot Web educational game for 3-arm GenAI scaffolding experiments, local-first IndexedDB persistence, spoiler guardrails, and publication-ready SPSS/LSA/ENA/OpenGameData/xAPI-SG exports.
---

# OpenDGBL-Kit Integration Skill

Use this skill whenever a researcher asks to instrument an educational game (HTML5/TS/JS or Godot 4 Web) for a Digital Game-Based Learning (DGBL) experiment using `OpenDGBL-Kit`.

## Core Principles
1. **Local-First & Zero-Backend**: Persist to `IndexedDBStorageAdapter` (`dbName: 'opendgbl_kit_v1'`) so classrooms work offline and sessions can be audited immediately in `apps/inspector`.
2. **Single Monotonic Timeline**: Route gameplay, surveys, scaffolding, and fidelity events through one `OpenDGBLClient` instance so `seq`, `timestampMs`, and `elapsedMs` remain strictly aligned.
3. **Experimental Fidelity First**: Never bypass `ScaffoldEngine` with direct `fetch()` calls to an LLM. Every scaffold request must pass through arm routing (`control` | `static_hint` | `llm_adaptive`) and the spoiler + PII guardrail pipeline.
4. **Privacy by Design**: Never place real names, emails, or student numbers in `subjectId`, and never commit API keys. Export public datasets via `exportAnonymizedBundle()`.

## Step-by-Step Integration Procedure

### Step 1 — Define the Study Contract
Identify the following 5 inputs from the target game (ask the user only if genuinely ambiguous):
1. `studyId`, `gameId`, `gameVersion`.
2. Experimental arms (default: `['control', 'static_hint', 'llm_adaptive']`) and randomization strategy (`'blocked'` for balanced classroom RCTs, `'deterministic_hash'` for reproducible reload-safe assignment).
3. `levelId` list (one per task/puzzle; maps to ENA Conversations and SPSS level rows) and optional `stanzaId`.
4. `codingMap`: map raw `eventType` strings to analytical codes for LSA & ENA (e.g., `attempt_submit -> ['HYPOTHESIS_TEST']`, `puzzle_solved -> ['SOLVE']`, `scaffold_delivered -> ['SCAFFOLD_USE']`, `scaffold_blocked -> ['SCAFFOLD_FALLBACK']`).
5. Per-level `hintBank` (1–3 progressive static hints per `levelId`) and `forbiddenAnswers` (exact target strings, numbers, or formulas that the AI tutor must never reveal directly).

### Step 2 — Initialize Client & Scaffold Engine
Create a single telemetry module (e.g., `src/telemetry.ts`):
- Instantiate `new IndexedDBStorageAdapter()` and `OpenDGBLClient.init({ ..., schemaVersion: SCHEMA_VERSION, codingMap, storage })`.
- Instantiate `createScaffoldEngine({ client, hintBank, provider, guardrails: [createPIIGuardrail(), createSpoilerGuardrail(), createLengthAndToneGuardrail({ maxChars: 280, requireQuestionPrompt: true })] })`.
- Default `provider` to `MockLLMProvider` for offline testing, with optional runtime BYO `OpenAICompatibleProvider` configuration (stored in memory only).
- For Godot 4 HTML5 games, use `bridges/godot-html5/OpenDGBLBridge.gd` + `bridges/godot-html5/opendgbl-host.js`.

### Step 3 — Wire Lifecycle, Surveys, Gameplay, and Scaffolding Hooks
1. **Session Start & Resume**:
   - On page load, call `storage.listSessions(studyId)` and check for incomplete sessions (`!s.endedAtIso`). Offer `client.resumeSession(sessionId)` to preserve monotonic `seq` across browser reloads.
   - Otherwise start with `client.startSession({ subjectSeed, forcedArm?, metadata? })`.
2. **Pre / Mid / Post Instruments**:
   - Call `client.logSurvey('pre' | 'mid' | 'post', instrumentId, numericScoreOrMap)`. Matching `pre` and `post` calls for the same `instrumentId` automatically produce `gain_<instrumentId>` in `exportSPSSWideCSV`.
3. **Gameplay Actions**:
   - Call `client.logGameplay('level_start', {}, { levelId, stanzaId })` on entering each level.
   - Call `client.logGameplay('attempt_submit', { correct: boolean, ...state }, { levelId, stanzaId })` on every learner submission.
   - Call `client.logGameplay('error', { ... }, { levelId, stanzaId })` on mistakes and `client.logGameplay('puzzle_solved', { ... }, { levelId, stanzaId })` on completion.
4. **Scaffolding & Adoption**:
   - On hint request, call `scaffoldEngine.requestScaffold({ levelId, stanzaId, learnerInput, gameState, forbiddenAnswers })`.
   - Render `result.response` only when `result.delivered === true` (suppress cleanly on `control`).
   - Offer quick learner feedback or detect post-hint action and call `scaffoldEngine.recordScaffoldAdoption(result.audit.requestId, adopted, { levelId })`.
5. **Session End & Export**:
   - Call `client.endSession({ ...summary })`.
   - Provide an export trigger calling `exportAnonymizedBundle(await storage.listSessionRecords(studyId))` to download scrubbed SPSS CSV, LSA CSV + GSEQ `.sds`, ENA CSV, OpenGameData JSONL, xAPI-SG JSON, or full bundle JSON.

## Verification Checklist Before Finishing
- [ ] Starting a session produces a pseudonymized `subj_<12-hex>` ID (no raw names/emails in `subjectId`).
- [ ] Switching among `control`, `static_hint`, and `llm_adaptive` behaves strictly per arm (`control` invokes 0 LLM calls).
- [ ] A deliberate spoiler response containing any `forbiddenAnswers` entry is blocked (`guardrailAction === 'block_fallback'`), returns the static hint, and logs `fidelity: fallback_triggered`.
- [ ] Refreshing mid-session resumes cleanly via `IndexedDBStorageAdapter` with strictly monotonic `seq` (no duplicates or resets).
- [ ] `detectPII(exportAnonymizedBundle(records).sessions).totalRedactions === 0`.
- [ ] `pnpm -r typecheck && pnpm -r test && pnpm -r build` passes cleanly.
