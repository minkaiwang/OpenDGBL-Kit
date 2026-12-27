# Dataset Card: OpenDGBL-Kit Synthetic Benchmark Dataset (`sample-v0.1`)

> **IMPORTANT ETHICAL & ACADEMIC INTEGRITY NOTICE**
> **`datasets/sample-v0.1` is a 100% SYNTHETIC BENCHMARK DATASET** generated deterministically via [`datasets/generate-benchmark-dataset.ts`](../generate-benchmark-dataset.ts) using the live OpenDGBL-Kit SDK (`@opendgbl/core`, `@opendgbl/scaffold`, `@opendgbl/exporters`).
> It contains **zero real human participants** and **must never be cited or reported as empirical human-subjects evidence**. Its sole purpose is end-to-end software verification, schema interoperability testing, and reproducible demonstration of ANCOVA, Intervention Fidelity, LSA/GSEQ, and ENA analysis pipelines.

---

## 1. Overview & Provenance

| Attribute | Value |
| :--- | :--- |
| **Dataset Type** | Synthetic Benchmark Dataset (`synthetic_benchmark`) |
| **Study Identifier** | `opendgbl-synthetic-benchmark-v0.1` |
| **Simulated Game** | `photon-lab-benchmark` (`v0.1.0`, 3 inquiry levels: optics, photosynthesis, DC circuit) |
| **Schema Version** | `0.1.0` (`docs/ARCHITECTURE_MVP.md`) |
| **Sample Size ($N$)** | `90` simulated learner sessions (`30 control`, `30 static_hint`, `30 llm_adaptive`) |
| **Randomization** | Permuted block randomization (`assignmentStrategy: 'blocked'`) |
| **Total Timeline Events** | `3,378` strictly monotonic events (`seq = 1..K` per session) |
| **Generator Seed** | `20260301` (deterministic PRNG + Box–Muller Gaussian noise) |
| **Deterministic Export Timestamp** | `2026-12-26T12:00:00.000Z` |

### Reproducing Bit-Identical Artifacts
```bash
pnpm -r build && pnpm run dataset:generate
```

---

## 2. Included Artifacts

| File | Format | Purpose |
| :--- | :--- | :--- |
| `spss_wide.csv` | RFC-4180 CSV | Wide-format subject table (90 rows × 27 columns, incl. 5 process metrics) for SPSS, jamovi, JASP, R, and Python ANCOVA. |
| `lsa_sequence.csv` | RFC-4180 CSV | Ordered gameplay + scaffold behavior code sequences (2,652 coded rows) for Lag Sequential Analysis. |
| `lsa_gseq.sds` | GSEQ 5 `.sds` | Sequential Data Interchange Standard file with `*arm` factor and 90 session streams. |
| `ena_stanza.csv` | RFC-4180 CSV | Binary `0`/`1` Unit (`arm`, `subject_id`) × Conversation (`session_id`, `level_id`) table for `rENA` / ENA Web Tool. |
| `opengamedata.jsonl` | JSONL | 3,378 OpenGameData-aligned event records with `event_data.scaffold_audit` preserved (`rawResponse` stripped). |
| `opengamedata.tsv` | TSV (12-col) | 3,378 UW–Madison `ogd-core` canonical tab-separated rows (`session_id`, `app_id`, `app_version`, `log_version`, `user_id`, `timestamp`, `client_time`, `offset`, `event_name`, `event_sequence_index`, `event_data`, `game_state`). |
| `xapi_sg.json` | JSON Array | 3,378 xAPI Serious Games (`v1.0`) compliant statements with fine-grained scaffold verbs (`https://opendgbl.org/xapi/verbs/`). |
| `anonymized_bundle.json` | JSON | Complete PII-scrubbed bundle containing `manifest`, sanitized `sessions`, and all derived exports. |
| `manifest.json` | JSON | Study metadata, Intervention Fidelity summary, PII redaction counts, and reproducibility hashes. |

---

## 3. Codebook (Variable Dictionary)

### 3.1 `spss_wide.csv`
| Column | Type | Description |
| :--- | :--- | :--- |
| `subject_id` | string | Deterministic salted pseudonym (`subj_<12-hex>`); never contains raw names/emails/student numbers. |
| `session_id` | string | Unique session identifier (`sess_<16-hex>`). |
| `study_id` | string | Constant study identifier (`opendgbl-synthetic-benchmark-v0.1`). |
| `arm` | categorical | Experimental arm: `control`, `static_hint`, or `llm_adaptive`. |
| `duration_ms` | integer | Session duration in milliseconds (`endedAtIso - startedAtIso`). |
| `total_events` | integer | Total timeline events logged across all 5 categories (`session`, `gameplay`, `survey`, `scaffold`, `fidelity`). |
| `gameplay_events` | integer | Count of `category === 'gameplay'` events. |
| `attempt_count` | integer | Count of graded hypothesis submission events (`attempt_submit`). |
| `correct_count` | integer | Count of attempts where `payload.correct === true`. |
| `accuracy_rate` | float `[0,1]` | `correct_count / attempt_count` rounded to 4 decimals. |
| `scaffold_requests` | integer | Count of scaffold events triggered in the session (including suppressed requests on `control`). |
| `scaffold_delivered` | integer | Count of scaffolds actually delivered to the learner (`0` on `control`). |
| `spoiler_blocks` | integer | Count of LLM outputs intercepted by `createSpoilerGuardrail` (`guardrailAction === 'block_fallback'`). |
| `fallback_count` | integer | Total static fallbacks triggered (spoiler blocks + simulated provider 503 timeouts). |
| `fidelity_adherence_rate` | float `[0,1]` | Protocol adherence score (`1.0` indicates zero cross-arm leakage or protocol deviations). |
| `error_count` | integer | Count of explicit `error` / `adverse_event` gameplay events (or failed attempts when no explicit error events exist). |
| `levels_completed` | integer | Distinct `levelId` count with a `puzzle_solved`, `level_complete`, or `case_resolved` event. |
| `scaffold_adopted_count` | integer | Count of `scaffold_adopted` events with `adopted === true`. |
| `scaffold_adoption_rate` | float `[0,1]` | `scaffold_adopted_count / scaffold_delivered` (blank when `scaffold_delivered === 0`). |
| `mean_scaffold_latency_ms` | float | Mean scaffold delivery latency in milliseconds (blank when `scaffold_requests === 0`). |
| `pre_knowledge`, `post_knowledge`, `gain_knowledge` | float | Simulated pre/post domain knowledge scores (0–100 scale) and `post - pre` gain. |
| `pre_self_efficacy`, `post_self_efficacy`, `gain_self_efficacy` | float | Simulated pre/post inquiry self-efficacy scores (1–5 scale) and `post - pre` gain. |
| `post_cognitive_load_extraneous` | float | Simulated post-session extraneous cognitive load rating (1–7 scale). |

### 3.2 Behavioral Codes (`lsa_sequence.csv`, `lsa_gseq.sds`, `ena_stanza.csv`)
| Code | Source `eventType` | Analytical Meaning |
| :--- | :--- | :--- |
| `EXPLORE` | `level_start` | Learner enters a new scientific inquiry puzzle. |
| `MANIPULATE` | `parameter_adjust` | Learner adjusts an experimental variable slider. |
| `HYPOTHESIS_TEST` | `attempt_submit` | Learner submits a hypothesis test for evaluation. |
| `ERROR_FEEDBACK` | `error` | System returns diagnostic feedback following an unsuccessful attempt. |
| `SOLVE` | `puzzle_solved` | Learner reaches the target scientific criterion for the level. |
| `HELP_SEEK_CTRL` | `scaffold_suppressed` | Control-arm learner requests help (cleanly suppressed and logged). |
| `SCAFFOLD_USE` | `scaffold_delivered` | Learner receives a static hint or guardrail-passing Socratic LLM scaffold. |
| `SCAFFOLD_FALLBACK` | `scaffold_blocked` / `scaffold_fallback` | Guardrail blocked an AI spoiler or caught an LLM outage and served a static fallback hint. |
| `SCAFFOLD_ADOPT` | `scaffold_adopted` | Learner records adoption/non-adoption feedback after receiving a scaffold. |

---

## 4. Intervention Fidelity & Privacy Audit Summary

From `manifest.json` (verified programmatically at generation time):
- **Arm Adherence**: `100%` (`protocolDeviationCount = 0`; `0` scaffolds leaked to `control`).
- **Scaffolding Totals**: `163` total requests (`35` suppressed on `control`, `59` delivered on `static_hint`, `69` delivered on `llm_adaptive`).
- **Spoiler Guardrail & Fallbacks**: `9` deliberate spoiler-leaking LLM responses intercepted (`13.04%` of `llm_adaptive` calls) + `3` simulated upstream 503 outages = `12` safe static fallbacks (`fallbackRate = 7.36%`).
- **Offline Sync Stress Test**: `84` `fidelity:offline_buffered` records generated during 3 simulated classroom Wi-Fi drops, flushed cleanly on session end.
- **Version Drift**: `promptVersionDriftDetected = false`, `modelVersionDriftDetected = false`.
- **Privacy & PII Verification**:
  - `82` synthetic PII instances injected prior to export (`email`: 26, `cn_mobile`: 15, `self_intro_en`: 15, `student_id_label`: 15, `self_intro_zh`: 11) -> **100% redacted** by `exportAnonymizedBundle()`.
  - `75` raw LLM responses (`scaffoldAudit.rawResponse`) stripped by default.
  - Post-export verification via `detectPII()` confirmed **`0` PII occurrences remaining** across `sessions`, `spss_wide.csv`, `opengamedata.jsonl`, and `xapi_sg.json`.

---

## 5. Reproducibility Hashes (Dual-Lane FNV-1a)
- `sessionsHash`: `6b099929f1193ed3`
- `spssCsvHash`: `8dc8d00cdbeb0b7a`
- `lsaCsvHash`: `8046bbf7c3d6e951`
- `enaCsvHash`: `745b95daf4362870`
- `openGameDataHash`: `52b22103440adea9`
- `openGameDataTsvHash`: `5f61c4c48a9efe6a`
- `xapiHash`: `6df1473dcd386b03`
