---
name: opendgbl-kit-integration
description: Wire OpenDGBL-Kit v0.5.0 (@opendgbl/core, @opendgbl/scaffold, @opendgbl/exporters, or single-file window.OpenDGBLKit IIFE) into any HTML5, Canvas, Phaser, React, Godot 4 Web, or Unity WebGL educational game (STEM or open-ended narrative) for 3-arm GenAI scaffolding experiments, Web Crypto SHA-256 pseudonymization, LAN collector HTTP sync, two-tier hybrid guardrails, LSA BH-FDR, bidirectional ICR qualitative coding, and Draft 2020-12 JSON Schema validated exports.
---

# OpenDGBL-Kit Integration Skill (v0.5.0)

Use this skill whenever a researcher asks to instrument an educational game (single-file HTML5, Vite/TS/JS, Godot 4 Web, or Unity WebGL) for a Digital Game-Based Learning (DGBL) experiment using `OpenDGBL-Kit`.

## Core Principles
1. **Local-First, LAN Reboot-Card Safety & Cross-Tab Scale**: Persist to `IndexedDBStorageAdapter` (`dbName: 'opendgbl_kit_v1'`, mid-session `QuotaExceededError` failover, `enableCrossTabLock` via `navigator.locks`); in school labs with reboot cards, wire `createHttpSyncTransport` (`keepalive: true` + `X-OpenDGBL-Token`) to `tools/classroom-collector/server.mjs` with bounded `createLocalStorageSyncStateStore(prefix, { maxTrackedIds: 10000 })`, `rehydrateSyncQueue()`, and `attachBrowserLifecycleHandlers()`.
2. **Zero-Build Option**: For single-HTML-file or WebGLTemplate games, drop in `<script src="./opendgbl-kit.global.min.js"></script>` (`33.6 kB` gzipped) and destructure from `window.OpenDGBLKit` (zero runtime deps).
3. **Experimental Fidelity, Production LLM Hardening & Two-Tier Guardrails**: Never bypass `ScaffoldEngine` with raw `fetch()`. Enforce arm routing (`control` | `static_hint` | `llm_adaptive`), multi-turn history, budget/cooldown limits, `OpenAICompatibleProvider` 429/5xx retries & `<think>`/`<reasoning>` stripping, Tier-1 deterministic guardrails (STEM spoilers or open-ended narrative role-break/neutrality), and optional Tier-2 `createSemanticJudgeGuardrail`.
4. **SHA-256 Privacy, Longitudinal Retention, LSA BH-FDR & ICR Coding**: Configure a private `subjectSalt` + `pseudonymization: 'sha256'`, log `'delayed'` post-tests, report BH-FDR `qValueFdr` on LSA transitions, use `exportCodingWorksheetCSV` / `mergeAdjudicatedCodes` for blind dual-coder ICR workflows, and validate outputs against `schemas/*.schema.json`.

## Step-by-Step Integration Procedure

### Step 1 — Define the Study Contract
Identify 5 inputs from the target game (ask only if genuinely ambiguous):
1. `studyId`, private `subjectSalt`, `gameId`, `gameVersion`.
2. Experimental arms (default `['control', 'static_hint', 'llm_adaptive']`) and assignment mode:
   - Offline computer lab: generate balanced entry codes ahead of time via `generateBalancedRoster()` (or Inspector's **Offline Classroom Roster Generator**) and pass `roster` in `StudyConfig`.
   - Online / reload-safe: `'deterministic_hash'` or `'blocked'`.
3. `levelId` list (maps to ENA Conversations & SPSS `levels_completed`) and optional `stanzaId`.
4. `codingMap`: map raw `eventType` values to LSA/ENA behavior codes (`level_start`, `parameter_adjust` → `MANIPULATE`, `attempt_submit`, `error`, `puzzle_solved`, `scaffold_delivered`, `scaffold_blocked`, `scaffold_adopted`).
5. Per-level `hintBank` (1–3 progressive static hints) and `forbiddenAnswers` (Tier-1 exempts unambiguous EN/ZH ordinals like `Step 6` / `第6步`; add Tier-2 `createSemanticJudgeGuardrail` if semantic circumlocution protection is needed).

### Step 2 — Initialize Client & Multi-Turn Scaffold Engine
- **Bundler/TS projects**: import from `@opendgbl/core`, `@opendgbl/scaffold`, `@opendgbl/exporters`.
- **Single-HTML-file projects**: load `<script src="./opendgbl-kit.global.min.js"></script>` and read `window.OpenDGBLKit`.
- **Godot 4 Web projects**: copy `bridges/godot-html5/OpenDGBLBridge.gd` + `opendgbl-host.js`.
- **Unity WebGL projects**: copy `bridges/unity-webgl/Plugins/WebGL/OpenDGBLBridge.jslib`, `Scripts/OpenDGBLBridge.cs`, and `opendgbl-unity-host.js`.
- Instantiate `OpenDGBLClient.init({ ..., subjectSalt, pseudonymization: 'sha256', roster?, codingMap, storage: new IndexedDBStorageAdapter(), syncStateStore?: createLocalStorageSyncStateStore() })` and call `client.attachBrowserLifecycleHandlers()`.
- Instantiate `createScaffoldEngine({ client, hintBank, provider, maxHistoryTurns: 6, maxScaffoldsPerLevel: 4, maxScaffoldsPerSession: 10, cooldownMs: 3000, guardrails: [createPIIGuardrail(), createSpoilerGuardrail(), createLengthAndToneGuardrail({ maxChars: 280, requireQuestionPrompt: true })] })`.

### Step 3 — Wire Lifecycle, Surveys, Gameplay, and Scaffolding Hooks
1. **Start or Resume**: Check `storage.listSessions(studyId)` for incomplete sessions (`!s.endedAtIso`), call `client.resumeSession(sessionId)`, and call `await scaffold.hydrateFromStorage(sessionId)` so `scaffold.getHistory(levelId)`, progressive hint steps, budgets, and cooldowns restore immediately after reload.
2. **Pre / Mid / Post / Delayed Surveys**: `client.logSurvey('pre' | 'mid' | 'post' | 'delayed', instrumentId, scoreOrMap)` -> automatically computes `gain_*`, `retention_gain_*`, and `retention_change_*` in SPSS wide CSV (use `granularity: 'subject'` to merge multi-day sessions per learner).
3. **Gameplay**: Log `level_start`, debounced `parameter_adjust` (`~250ms` + flush on `change`/submit), `attempt_submit` (with `correct: boolean`), `error`, and `puzzle_solved` with `levelId` and `stanzaId`.
4. **Scaffolding & Adoption**: Call `scaffold.requestScaffold({ levelId, stanzaId, learnerInput, gameState, forbiddenAnswers })`. Render `result.response` when `result.delivered === true` (and handle `scaffold_rate_limited` cleanly). Record learner follow-through via `scaffold.recordScaffoldAdoption(result.audit.requestId, adopted, { levelId })`.
5. **Audit & Unlinkable Export**: Call `client.endSession()`. Export via `exportAnonymizedBundle(records, { rePseudonymizeOnExport: 'sequential', lsaOptions: { lag: 1, collapseConsecutiveDuplicates: true } })`, verify `auditDatasetIntegrity(bundle.sessions)`, and inspect ENA contrasts via `computeENAAdjacencyMatrix` or same-origin `apps/inspector`.

## Verification Checklist Before Finishing
- [ ] `client.isUsingDefaultStudySalt()` is `false` (private `subjectSalt` set) and `subjectId` matches `subj_...`.
- [ ] Offline roster codes assign exact balanced arms across fresh clients.
- [ ] Slider/parameter adjustments emit debounced `parameter_adjust` (`MANIPULATE`) without flooding.
- [ ] Refreshing mid-session via `resumeSession()` + `hydrateFromStorage()` preserves monotonic `seq`, progressive hint step, and scrubbed multi-turn history.
- [ ] Adversarial Markdown/LaTeX/fullwidth/number-word spoilers trigger `block_fallback` while ordinal references (`Step 6` / `第6步`) pass with zero false positives.
- [ ] `auditDatasetIntegrity(bundle.sessions)` reports `overallStatus === 'pass'` and `0 PII remaining`, with consistent `P001..P0N` IDs across all 8 export formats.
- [ ] `pnpm -r typecheck && pnpm -r test && pnpm -r build` passes cleanly.
