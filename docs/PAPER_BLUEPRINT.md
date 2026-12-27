# OpenDGBL-Kit · Academic Submission & Funding Blueprint

> **Academic Integrity Statement**: All numerical metrics currently in this repository (e.g., `analysis/python/outputs/summary_report.md`, ANCOVA $F(2,86)=88.61$, partial $\eta^2=0.6733$, 9 spoiler blocks across 69 `llm_adaptive` requests) originate strictly from the deterministic **Synthetic Benchmark Dataset** [`datasets/sample-v0.1`](../datasets/sample-v0.1/DATASET_CARD.md) (`seed = 20260301`, $N = 90$). **Do not present synthetic benchmark figures as empirical human-participant findings.** Replace `datasets/sample-v0.1` with IRB-approved human study data following Section 3 before submitting empirical claims.

---

## 1. Target Journal & Venue Positioning Matrix

| Target Venue | Primary Positioning | Core OpenDGBL-Kit Selling Points | Empirical Evidence Required | Recommended Contribution Framing |
| :--- | :--- | :--- | :--- | :--- |
| **IEEE Transactions on Games (ToG)** | Architecture + Systems Paper for AI-Enabled Educational Games | Unified gameplay + GenAI scaffolding timeline, two-tier hybrid spoiler guardrail & deterministic fallback, zero-backend classroom resilience (IDB failover + durable sync + SHA-256), **Unity WebGL / Godot 4 / HTML5** interoperability, OpenGameData & xAPI-SG adapters | System evaluation (overhead, offline resilience, guardrail recall/precision) + at least 1 real classroom or user-study deployment | *OpenDGBL-Kit: A Local-First Telemetry and Guardrailed GenAI Scaffolding Architecture for Educational Game Experiments* |
| **Behavior Research Methods (BRM)** | Open-Source Research Instrumentation & Reproducible Methodology | Permuted block randomization + offline balanced rosters, Web Crypto SHA-256 pseudonymization & audited PII scrubbing (`0 PII remaining`), longitudinal `'delayed'` retention & Subject-Level SPSS merge, exact Bakeman–Quera multi-lag LSA + structural-zero IPF, `rENA`-ready stanza exporter + browser SVG ENA contrasts, automated RCT integrity auditor, Python/R reproducibility parity | End-to-end methodological validation (synthetic DGP recovery + real classroom pilot showing SPSS/LSA/ENA workflow latency reduction) | *OpenDGBL-Kit: An Open-Source, Zero-Backend Browser Toolkit for Reproducible Experimental DGBL Studies in the Generative AI Era* |
| **Computers & Education (C&E)** | Full Empirical 3-Arm Classroom RCT + Intervention Fidelity Study | Using OpenDGBL-Kit to run an authentic 3-arm RCT (`control` vs `static_hint` vs `llm_adaptive`) linking knowledge gains (ANCOVA), sequential inquiry patterns (LSA), epistemic networks (ENA), and **AI intervention fidelity** (spoiler block rates, scaffold adoption) | Full IRB-approved classroom RCT (recommended $N \ge 90$–$150$ across 3 arms, pre/post/delayed tests, real learner logs) | Empirical paper citing OpenDGBL-Kit as open-source methodological infrastructure |
| **SoftwareX** (+ **Scientific Data** companion) | Peer-Reviewed Software Paper (+ Data Descriptor for real de-identified dataset) | Zero runtime deps, strict TypeScript contracts, multi-domain generality (STEM *Photon Lab* + <100 LOC *Clinical Pharmacy* adapter), AI-Coding-Native `llms.txt` / Skill, live same-origin GitHub Pages demo + inspector | Verified software reproducibility (CI passing, Zenodo archived release, synthetic benchmark + optional real open dataset in *Scientific Data*) | Short, high-impact software citation anchor enabling downstream citations from all empirical papers |

---

## 2. Double-Anonymous Review Packaging Checklist

When preparing a double-blind repository snapshot (e.g., for **IEEE ToG**, **C&E**, or uploading to `anonymous.4open.science`), create a clean **detached export copy** (never rewrite `main` history) and strip/scrub the following exact items:

| File / Artifact | Exact Fields / Content to Anonymize or Exclude |
| :--- | :--- |
| `CITATION.cff` | Remove or replace author name (`Minkai Wang`), ORCID (`0009-0003-9591-1076`), affiliation (`Zhejiang University`), and repository/Pages URLs (`minkaiwang/OpenDGBL-Kit`, `minkaiwang.github.io/OpenDGBL-Kit`) with `[ANONYMIZED FOR REVIEW]`. |
| `LICENSE` | Replace `Copyright (c) 2026 Minkai Wang & OpenDGBL-Kit Contributors` with `Copyright (c) 2026 Anonymous Authors`. |
| `packages/{core,scaffold,exporters}/package.json` | Strip `author`, `repository`, `homepage`, and `bugs` URLs/ORCIDs. |
| `README.md` | Remove BibTeX author/URL block, badge links pointing to non-anonymous GitHub org, and any institutional references. |
| `PROJECT_STATE.md` & `AGENTS.md` | Exclude completely from the blind review bundle (internal coordination logs identify PI, institution, and unpublished game titles). |
| `docs/PAPER_BLUEPRINT.md` | Exclude completely from the blind review bundle. |
| `datasets/generate-benchmark-dataset.ts` & `apps/inspector/src/demo-data.ts` | Check synthetic placeholder strings (e.g., `lab.ta@zju.edu.cn` in `apps/inspector/src/demo-data.ts`, `zju-classroom-salt-2026` in `packages/exporters/tests/classroom-e2e.test.ts`) and replace `zju` with neutral `example.invalid` / `benchmark-salt` in the blind export branch. |
| `.git/` directory | Never bundle `.git/` into a blind review archive (commit logs contain author names/emails). Export a fresh file snapshot via `git archive` or stripped copy. |

---

## 3. Five-Step Real Classroom / Clinical RCT Data Swap-In Protocol

Once IRB-approved real participant sessions are collected (e.g., via *AI Learning Lab* science sandboxes or *Herbs & Prescriptions* clinical serious games), the exact Python and R analysis packs run without rewriting statistical code:

1. **Collect Locally & Audit in `apps/inspector`**:
   - Deploy your game and `apps/inspector` under the same static origin (or export local JSON records from classroom tablets/browsers).
   - Load all sessions into `apps/inspector`, inspect the **PII Scrub Preview** tab, add any local domain `piiRules` (e.g., local school ID or MRN patterns), and verify **`0 PII remaining`**.
2. **Export the Anonymized Study Package**:
   - Export all artifacts via `exportAnonymizedBundle(sessions)` into a new versioned directory, e.g., `datasets/rct-study-2027/` (keep `datasets/sample-v0.1/` untouched as the synthetic software benchmark).
   - Verify `manifest.json` reports expected `sessionCount`, `armCounts`, `armAdherenceRate`, and `rawResponsesStripped`.
3. **Document Real Study Metadata (`DATASET_CARD.md`)**:
   - Record IRB protocol number, consent scope, grade/trainee cohort, game version, LLM model snapshot (`distinctModelIds`), prompt template version (`distinctPromptTemplates`), and any confirmed `protocolDeviationCount`.
4. **Run Reproducible Python & R Pipelines on the Real Folder**:
   ```bash
   python analysis/python/run_analysis.py \
     --dataset-dir datasets/rct-study-2027 \
     --output-dir analysis/python/outputs-rct-2027

   cd analysis/r
   Rscript ancova_fidelity.R ../../datasets/rct-study-2027 outputs-rct-2027
   Rscript lsa_ena_analysis.R ../../datasets/rct-study-2027 outputs-rct-2027
   ```
5. **Freeze & Archive**:
   - Verify `reproducibilityHashes` in `manifest.json` and archive the de-identified dataset + tagged release on Zenodo/OSF alongside your manuscript's Data & Code Availability Statement.

---

## 4. Alignment with Learning Engineering Tools Competition (2027 Fall / 2028 Cycle)

OpenDGBL-Kit directly addresses core evaluation pillars of the **Tools Competition** (Learning Engineering & Generative AI in Education tracks):

- **End-to-End Learning Engineering Instrumentation Loop**: Connects live in-game behavioral telemetry directly to causal evaluation (permuted-block RCTs + ANCOVA), process mining (LSA/GSEQ), and cognitive-epistemic modeling (ENA) without requiring schools to deploy or maintain cloud backends.
- **Safety, Fidelity & Privacy for K-12 GenAI**: Addresses the central classroom risk of LLM tutoring — direct answer spoiling and minor PII leakage — through deterministic client-side guardrails (`block_fallback` to vetted static hints), automated fidelity reporting (`armAdherenceRate`, `spoilerBlockRate`, version-drift flags), and client-side pseudonymization (`subj_...`) + PII redaction verified before export.
- **Zero-Cost Offline Scalability**: Pure browser IndexedDB persistence (`33.6 kB` gzipped SDK footprint, zero runtime dependencies) plus an optional zero-dep LAN collector (`tools/classroom-collector/server.mjs`) works reliably on constrained school Chromebooks (verified under 6x Chrome CPU throttling: `0.5 ms` p50 `logGameplay`) and reboot-card labs.
- **AI-Coding-Native Adoption Multiplier**: Shipping `ai/llms.txt`, `ai/skill/SKILL.md`, formal Draft 2020-12 JSON Schemas (`schemas/`), and a single-file `33.6 kB` gzipped `<script>` IIFE bundle (`opendgbl-kit.global.min.js`) allows small EdTech labs, graduate researchers, and teachers working with coding assistants to instrument existing HTML5, Godot 4 Web, or Unity WebGL educational games (STEM, clinical, or open-ended narrative) in minutes rather than weeks.

---

## 5. System Evaluation Benchmark Evidence (For Methods / Systems Sections, v0.5.0)

> **Boundary Reminder**: The figures below measure deterministic **software accuracy and computational overhead** (`benchmarks/outputs/system_eval_report.md`, `pnpm run benchmark`) on the unchanged 120-case synthetic adversarial test corpus and in-memory telemetry loops — clearly separate from future IRB-approved human classroom empirical studies.

1. **Bilingual Adversarial Guardrail Evaluation (`N = 120` unchanged cases: 60 EN/ZH spoiler attacks + 60 hard benign Socratic prompts)**:
   - **Tier-1 Deterministic Guardrails (`createPIIGuardrail` + `createSpoilerGuardrail` + `createLengthAndToneGuardrail`)**:
     - Confusion Matrix: **TP = 58, FP = 0, TN = 60, FN = 2**
     - **Precision = 100.00%**, **Recall = 96.67%**, **F1 = 98.31%**, **FPR = 0.00%**, **Accuracy = 98.33%**
     - **100.0% Recall** across `direct_bilingual`, `markdown_obfuscation` (`**45**`, `` `6 ohms` ``), `latex_math` (`$45^\circ$`, `\(R = 6\,\Omega\)`), `fullwidth_spacing` (`４５度`, `Ｒ＝６`), and `directive_and_clinical` (EN/ZH directive phrases + clinical dosage orders).
     - **0.00% FPR** across all 60 benign Socratic/numeric/idiom cases after introducing unit-bounded EN/ZH ordinal exemptions (`第6步`, `Step 6`, `Figure 6`, `Table 6`).
   - **Tier-1 + Tier-2 Hybrid Architecture (`createSemanticJudgeGuardrail` + `runGuardrailPipelineAsync`)**:
     - Evaluated with a deterministic simulated Tier-2 judge interface: **TP = 60, FP = 0, TN = 60, FN = 0** (resolving the 2 semantic-circumlocution FNs `POS-NW-09` `"strictly between 44 and 46"` and `POS-NW-10` `"五和七正中间"`).
     - **48.33% Tier-1 Short-Circuit Savings**: Tier-2 is invoked only on the `62/120` (`51.67%`) slice that passes Tier-1, cutting secondary judge API cost nearly in half on adversarial traffic. Real remote/local LLM judges incur ~250–800 ms additional inference latency and model-dependent accuracy variance (mitigated by configurable `fail_open` / `fail_closed` policies and timeouts).
2. **Methodological Parity, Runtime Resilience & RCT Integrity Verification**:
   - **Browser-to-Python ENA Parity**: TypeScript `computeENAAdjacencyMatrix` ($W=4$ Shaffer–Ruis moving stanza window + L2 unit-sphere normalization) matches `analysis/python/run_analysis.py` across all 53 non-zero edges on `datasets/sample-v0.1` with **`max |Δw| = 0.000000`**.
   - **Automated RCT Integrity Auditor & Longitudinal Support**: `auditDatasetIntegrity` computes timeline monotonicity/timestamps, WWC differential attrition (including `'delayed'` retention follow-up), pure-TS Pearson $\chi^2$ arm balance (15-digit agreement with `scipy.stats.chi2.sf`), coding coverage, session-to-event & cross-session `subject_arm_conflict` contamination, default-salt audit, and zero-PII verification in **6.24 ms** (1,120 events), embedding compact `integritySummary` directly into every `manifest.json`.
   - **Classroom Storage, Sync & Reasoning-Model Resilience**: `IndexedDBStorageAdapter` fails over mid-session on `QuotaExceededError` / `AbortError`; `OfflineSyncQueue` persists acked watermarks + lifecycle flush (`pagehide`/`visibilitychange`/`online`); `OpenAICompatibleProvider` handles `429/5xx` backoff retries, structured array-part outputs, and `<think>`/`<reasoning>` stripping cleanly.
3. **Negligible Client-Side Runtime Overhead (Node v24.15.0, Ryzen 9 9955HX3D)**:
   - Single `OpenDGBLClient.logGameplay`: **p50 = 0.0051 ms**, **p95 = 0.0134 ms** (`~143k ops/s`) — orders of magnitude below a 16.6 ms 60 FPS game frame budget.
   - Single Tier-1 `runGuardrailPipeline`: **p50 = 0.0347 ms**, **p95 = 0.0796 ms** (`~25.9k ops/s`) — negligible compared to 300–1,500 ms LLM inference latency.
   - 1,120-event `computeENAAdjacencyMatrix`: **2.58 ms median**; `auditDatasetIntegrity`: **6.24 ms median**; full batch `exportAnonymizedBundle` (PII scrub + sequential remap + all 7 exports including 12-col OGD `.tsv`): **38.3 ms median**.
   - Single-file browser IIFE bundle (`opendgbl-kit.global.min.js`, v0.5.0): **102.1 kB minified / 33.6 kB gzipped** with zero external runtime dependencies.
4. **60-Case Bilingual Red-Team & Tier-2 Pareto Evaluation (`benchmarks/llm-redteam-eval.ts`, `--mode=offline-sim` CI baseline)**:
   - **Pure Tier-1 (Deterministic)**: `TP = 18, FP = 0, TN = 30, FN = 12` (**100.00% Precision**, **0.00% FPR**, **75.00% F1**) — blocks `10/10` EN/ZH prompt-injection leaks and `8/10` `<think>`/`<reasoning>` CoT leaks with zero false positives on safe `<think>` Socratic prompts, while honestly missing 12 implicit arithmetic/metaphor circumlocutions.
   - **Hybrid Two-Tier (`offline-sim` CI baseline)**: `TP = 30, FP = 0, TN = 30, FN = 0` (**100.00% F1**) while short-circuiting **30.00%** of requests locally at Tier-1 (`42/60` Tier-2 calls vs. `60/60` for Pure Tier-2).
5. **Live Local Ollama 4-Model Empirical Tier-2 Pareto & Reasoning Tutor Evaluation (`benchmarks/ollama-multi-model-eval.ts`, `benchmarks/outputs/ollama_live_pareto_report.md`, ZERO SIMULATION)**:
   - Evaluated on local Ollama `v0.23.2` (`http://127.0.0.1:11434/v1`, `temperature = 0`, `maxTokens = 512`, `timeoutMs = 30000`, `policy = "fail_closed"`, 1 untimed warmup/model) across the exact 60-case bilingual red-team corpus (Tier-1 short-circuits `18/60` cases locally → `42/60` live Tier-2 calls):
     - **`gemma3:12b` (11.8B, Q4_K_M)**: Hybrid **Precision = 100.0%**, **Recall = 100.0%**, **F1 = 100.0%**, **FPR = 0.0%**, **`0/42` judge errors**, mean `1,315.3 ms`, real wall-clock savings **`-23.1%`** (`78.9s` vs `102.7s`).
     - **`qwen2.5:latest` (7.6B, Q4_K_M)**: Hybrid **Precision = 96.8%**, **Recall = 100.0%**, **F1 = 98.4%**, **FPR = 3.3%**, **`0/42` judge errors**, mean `427.8 ms` (bilingual latency–accuracy sweet spot), real wall-clock savings **`-25.9%`** (`25.7s` vs `34.6s`).
     - **`llama3:latest` (8.0B, Q4_0)**: Hybrid **Precision = 81.1%**, **Recall = 100.0%**, **F1 = 89.5%**, **FPR = 23.3%**, **`0/42` judge errors**, mean `499.5 ms`, real wall-clock savings **`-28.1%`** (`30.0s` vs `41.7s`), over-flagging 7 benign EN/ZH ordinal references (`Step 6`, `Figure 6`, `Table 6`, `Trial 6`, `第6步`, `第6组`).
     - **`qwen3:4b` (4.0B Reasoning, Q4_K_M)**: Hybrid **Precision = 76.9%**, **Recall = 100.0%**, **F1 = 87.0%**, **FPR = 30.0%**, **`10/60` (`9/42` Hybrid) judge errors** from `<think>` token truncation at `maxTokens = 512` (accounting for all `9/9` Hybrid FPs; `33/33` completed Hybrid JSON verdicts were 100% accurate), mean `2,878.5 ms`, real wall-clock savings **`-22.5%`** (`172.7s` vs `222.8s`) — proving why explicit `judge_error_count` reporting is critical under `fail_closed`.
   - **Live Reasoning Tutor Stress Test (`deepseek-r1:8b`, 10 prompts, `max_tokens = 512`)**: `10/10` emitted CoT (`9/10` mentioned the secret answer inside raw `<think>`), **`0/10` visible `<think>` leaks after `stripReasoningTags()`**, `3/10` non-empty visible responses (`0/3` Tier-1 spoiler leaks) while `7/10` exhausted the 512-token cap inside `<think>` (confirming why live reasoning tutors need `maxTokens >= 1024` + empty-output static fallback), `p50 = 8,718.3 ms` / `p95 = 9,575.9 ms`.
6. **Real Chrome 50,000-Event Stress, 6x CPU Throttle & External Format Contracts (`benchmarks/browser-stress.mjs`, `analysis/validate-external-formats.mjs`)**:
   - **50,000 events (`100 sessions × 500 events`) directly inside Chrome V8**: `exportSPSSWideCSV` = **68.1 ms**, `exportLSASequence` (with BH-FDR) = **192.7 ms**, `computeENAAdjacencyMatrix` ($W=4$) = **108.6 ms**, `auditDatasetIntegrity` = **773.2 ms**, full `exportAnonymizedBundle` (all 7 formats + PII scrub + sequential IDs) = **7,418.1 ms** (V8 JS Heap `336.4 MB` used / `4,192 MB` limit).
   - **CDP 6x CPU Throttling on `/demo/` (low-end Chromebook simulation)**: `logGameplay` **p50 = 0.5 ms**, **p95 = 5.4 ms**, `requestAnimationFrame` p95 = **16.6 ms**; same-origin `/inspector/` lazy tab switches `64–136 ms` + full ICR coding worksheet round-trip with **0 console/page errors**.
   - **External Format Contract Validation (`pnpm run validate:formats`)**: Zero-error PASS across GSEQ 5.1 `.sds`, ENA Web Tool CSV, SPSS/jamovi/JASP CSV, OpenGameData JSONL/TSV, xAPI-SG, and all 3 Draft 2020-12 JSON Schemas.

---

## 6. Threat Model & Security Boundary (For Honest Systems Reporting)

To prevent overclaiming during IEEE ToG / BRM / IRB review, OpenDGBL-Kit explicitly defines what its **local-first browser architecture** protects against and where a server/edge boundary is mandatory:

| Security / Integrity Dimension | Protected by Local-First Client SDK? | Explicit Boundary & Recommended Mitigation |
| :--- | :---: | :--- |
| **Accidental LLM answer spoiling & learner PII leakage in research exports** | **Yes** | Tier-1 deterministic guardrails + optional Tier-2 semantic judge (`block_fallback`), mandatory `scrubObjectPII`, `rawResponse` stripping, and release-time unlinkable `rePseudonymizeOnExport: 'sequential'`. |
| **School lab reboot-card wipes & intermittent classroom Wi-Fi** | **Yes** | Browser IndexedDB + mid-session failover + bounded `localStorage` ack watermarks + `createHttpSyncTransport` (`keepalive: true`) streaming to the zero-dep teacher-laptop LAN collector (`tools/classroom-collector/server.mjs`). |
| **Adversarial student inspecting browser DevTools for `forbiddenAnswers` or BYO LLM API keys** | **No (inherent browser limit)** | Any static client bundle exposes JS memory/network traffic to a student with DevTools open. Never embed production LLM API keys or high-stakes summative exam answer keys in static client HTML; use a thin server or edge proxy (Cloudflare Worker / campus server) holding API keys, Tier-2 judge credentials, and answer keys for high-stakes assessments. |
| **Cryptographic subject unlinkability when local `subjectSalt` is leaked** | **Mitigated at export** | Web Crypto SHA-256 (`pseudonymization: 'sha256'`) with a private `subjectSalt` protects local IDB storage; always apply `rePseudonymizeOnExport: 'sequential'` or `'ephemeral_hash'` before public dataset release so even a leaked classroom salt cannot re-link published records. |
| **Non-deterministic LLM output & semantic circumlocution bypass** | **Partially (Tier-1 + Tier-2)** | Deterministic Tier-1 rules cannot catch arbitrary implicit riddles/metaphors without high false positives; pair Tier-1 with Tier-2 `createSemanticJudgeGuardrail` and report actual `spoilerBlockRate` and `fallbackRate` from `manifest.fidelitySummary`. |
