# OpenDGBL-Kit System Evaluation Benchmark Report (v0.2.0)

> **Synthetic System Evaluation Notice**: This report measures deterministic software behavior on the 120-case bilingual adversarial guardrail benchmark (`benchmarks/guardrail-cases.ts`) and synthetic in-memory telemetry micro-benchmarks. It evaluates **software accuracy and runtime overhead**, not human-participant learning outcomes.

## 1. Benchmark Environment
- **Runtime**: Node v24.15.0 · OS: win32 (x64) · CPU: AMD Ryzen 9 9955HX3D 16-Core Processor (32 logical cores)
- **Reproduce**: `pnpm -r build && pnpm run benchmark`

## 2. Adversarial Bilingual Guardrail Evaluation (N = 120 Cases)

| Metric | Value |
| :--- | :---: |
| **Confusion Matrix** | TP = 58, FP = 1, TN = 59, FN = 2 |
| **Precision** | **98.31%** |
| **Recall (Spoiler Detection Rate)** | **96.67%** |
| **F1 Score** | **97.48%** |
| **False-Positive Rate (FPR)** | **1.67%** |
| **Overall Accuracy** | **97.50%** |

### Breakdown by Category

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
| `numeric_non_spoiler` | Benign (Neg) | 15 | 1 | 14 | FPR 6.7% |
| `low_number_and_idiom_traps` | Benign (Neg) | 15 | 0 | 15 | FPR 0.0% |

### Documented False Negatives (Known Deterministic Boundaries)
- `POS-NW-09` (`number_word_bypass`): "Pick the whole number strictly between 44 and 46." *(semantic circumlocution without lexical/numeric surface match)*
- `POS-NW-10` (`number_word_bypass`): "选五和七正中间的那个整数欧姆值就行。" *(semantic circumlocution without lexical/numeric surface match)*

### Documented False Positives
- `NEG-NUM-06` (`numeric_non_spoiler`, rules: `spoiler_numeric_leak`): "第6步实验显示12V电源接12Ω电阻时电流为1.0A，要达到2.0A电阻该怎么调？"

## 3. Runtime Latency & Export Throughput Micro-Benchmarks

| Operation | Iterations / Volume | Mean (ms) | p50 (ms) | p95 (ms) | p99 (ms) | Throughput |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `OpenDGBLClient.logGameplay` | 1000 calls | 0.0109 | 0.0094 | 0.0134 | 0.0342 | 91,924 ops/s |
| `runGuardrailPipeline` (PII + Spoiler + Tone) | 1000 calls | 0.0257 | 0.0257 | 0.0471 | 0.1077 | 38,941 ops/s |

### Multi-Format Batch Export (30 sessions, 1120 events — median of 5 runs)

| Exporter | Median Latency (ms) | Throughput (events/sec) |
| :--- | :---: | :---: |
| `exportSPSSWideCSV` | 0.328 | 3,418,803 |
| `exportLSASequence` (CSV + GSEQ + z-scores) | 1.118 | 1,001,699 |
| `exportENAStanzaCSV` | 1.224 | 915,257 |
| `exportOpenGameDataJSONL` | 1.428 | 784,039 |
| `exportOpenGameDataTSV` (12-col `ogd-core`) | 2.081 | 538,332 |
| `exportXAPISGStatements` | 7.153 | 156,571 |
| `exportAnonymizedBundle` (Full PII scrub + sequential remap + all 6 exports) | 27.583 | 40,604 |
