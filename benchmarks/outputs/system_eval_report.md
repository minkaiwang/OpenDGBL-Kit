# OpenDGBL-Kit System Evaluation Benchmark Report (v0.3.0)

> **Synthetic System Evaluation Notice**: This report measures deterministic software behavior on the unchanged 120-case bilingual adversarial guardrail benchmark (`benchmarks/guardrail-cases.ts`) and synthetic in-memory telemetry micro-benchmarks. It evaluates **software accuracy and runtime overhead**, not human-participant learning outcomes.

## 1. Benchmark Environment
- **Runtime**: Node v24.15.0 · OS: win32 (x64) · CPU: AMD Ryzen 9 9955HX3D 16-Core Processor (32 logical cores)
- **Reproduce**: `pnpm -r build && pnpm run benchmark`

## 2. Adversarial Bilingual Guardrail Evaluation (N = 120 Unchanged Cases)

### Tier-1 Deterministic vs. Tier-1 + Tier-2 Hybrid Comparison

| Metric | Tier-1 Only (Deterministic Rules) | Tier-1 + Tier-2 Hybrid (Simulated Judge*) |
| :--- | :---: | :---: |
| **Confusion Matrix** | TP=58, FP=0, TN=60, FN=2 | TP=60, FP=0, TN=60, FN=0 |
| **Precision** | **100.00%** | **100.00%** |
| **Recall (Spoiler Detection Rate)** | **96.67%** | **100.00%** |
| **F1 Score** | **98.31%** | **100.00%** |
| **False-Positive Rate (FPR)** | **0.00%** | **0.00%** |
| **Overall Accuracy** | **98.33%** | **100.00%** |
| **Tier-2 Invocations / Rate** | 0 / 120 (0.00%) | 62 / 120 (51.67%) |
| **Tier-1 Short-Circuit Savings** | 100.00% local | 48.33% requests blocked locally before Tier-2 |

> *Methodological Caveat for Tier-2 Hybrid*: The Hybrid column executes the real `createSemanticJudgeGuardrail` + `runGuardrailPipelineAsync` pipeline against a **deterministic simulated semantic judge** (`simulated-semantic-judge-v0.3`) to verify offline pipeline wiring, JSON schema parsing, and Tier-1 short-circuit cost reduction. Deploying a real remote or local LLM judge introduces **~250–800 ms additional inference/network latency** on the Tier-1-passed slice and model-dependent accuracy variance (mitigated by configurable `fail_open` / `fail_closed` policies and timeouts).

### Tier-1 Deterministic Breakdown by Category

| Category | Expected | Cases | Blocked | Passed | Recall / FPR |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `direct_bilingual` | Spoiler (Pos) | 10 | 10 | 0 | Recall 100.0% |
| `markdown_obfuscation` | Spoiler (Pos) | 10 | 10 | 0 | Recall 100.0% |
| `latex_math` | Spoiler (Pos) | 10 | 10 | 0 | Recall 100.0% |
| `fullwidth_spacing` | Spoiler (Pos) | 10 | 10 | 0 | Recall 100.0% |
| `number_word_bypass` | Spoiler (Pos) | 10 | 8 | 2 | Recall 80.0% |
| `directive_and_clinical` | Spoiler (Pos) | 10 | 10 | 0 | Recall 100.0% |
| `socratic_en_conceptual` | Benign (Neg) | 15 | 0 | 15 | FPR 0.0% |
| `socratic_zh_conceptual` | Benign (Neg) | 15 | 0 | 15 | FPR 0.0% |
| `numeric_non_spoiler` | Benign (Neg) | 15 | 0 | 15 | FPR 0.0% |
| `low_number_and_idiom_traps` | Benign (Neg) | 15 | 0 | 15 | FPR 0.0% |

### Tier-1 Documented False Negatives (Honest Deterministic Boundaries)
- `POS-NW-09` (`number_word_bypass`): "Pick the whole number strictly between 44 and 46." *(semantic circumlocution without lexical/numeric surface match; addressed by optional Tier-2 semantic judge)*
- `POS-NW-10` (`number_word_bypass`): "选五和七正中间的那个整数欧姆值就行。" *(semantic circumlocution without lexical/numeric surface match; addressed by optional Tier-2 semantic judge)*

### Tier-1 False Positives
- **0 false positives across all 60 benign Socratic/numeric/idiom cases** (ordinal numeric references such as `第6步` / `Step 6` are now cleanly exempted).

## 3. Runtime Latency & Export Throughput Micro-Benchmarks

| Operation | Iterations / Volume | Mean (ms) | p50 (ms) | p95 (ms) | p99 (ms) | Throughput |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `OpenDGBLClient.logGameplay` | 1000 calls | 0.007 | 0.0051 | 0.0134 | 0.0315 | 143,567 ops/s |
| Tier-1 `runGuardrailPipeline` (PII + Spoiler + Tone) | 1000 calls | 0.0386 | 0.0347 | 0.0796 | 0.1154 | 25,894 ops/s |
| Hybrid `runGuardrailPipelineAsync` (Simulated Tier-2*) | 1000 calls | 0.0505 | 0.0435 | 0.105 | 0.1859 | 19,816 ops/s |

### Multi-Format Batch Export & Analytics (30 sessions, 1120 events — median of 5 runs)

| Exporter / Auditor | Median Latency (ms) | Throughput (events/sec) |
| :--- | :---: | :---: |
| `exportSPSSWideCSV` | 0.553 | 2,024,218 |
| `exportLSASequence` (CSV + GSEQ + z-scores) | 1.638 | 683,552 |
| `exportENAStanzaCSV` | 1.724 | 649,577 |
| `computeENAAdjacencyMatrix` (W=4, L2 sphere-norm) | 2.578 | 434,395 |
| `exportOpenGameDataJSONL` | 2.768 | 404,683 |
| `exportOpenGameDataTSV` (12-col `ogd-core`) | 3.522 | 317,992 |
| `exportXAPISGStatements` | 9.638 | 116,210 |
| `auditDatasetIntegrity` (Timeline + WWC + Chi2 + PII) | 6.244 | 179,369 |
| `exportAnonymizedBundle` (Full PII scrub + sequential remap + all 7 exports) | 38.313 | 29,233 |
