# OpenDGBL-Kit Live Local Ollama Multi-Model Pareto & Reasoning Tutor Report (v0.5.1)

> **LIVE EMPIRICAL INFERENCE REPORT (ZERO SIMULATION)**: Every Tier-2 judge score, latency, error count, and `deepseek-r1:8b` tutor output below was measured via real inference against local Ollama (`http://127.0.0.1:11434/v1`). Separate from the deterministic `offline-sim` CI baseline (`benchmarks/outputs/redteam_pareto_report.md`).

- **Ollama Runtime**: `v0.23.2` (`http://127.0.0.1:11434/v1`)
- **Host Environment**: Node `v24.15.0` on `win32 x64` (AMD Ryzen 9 9955HX3D 16-Core Processor, 33.48 GB RAM)
- **Corpus**: 60 bilingual (EN/ZH) red-team & benign Socratic cases (30 positive leaks, 30 hard benign prompts).
- **Judge Settings**: `temperature = 0`, `maxTokens = 512`, `timeoutMs = 30000`, `policy = "fail_closed"`, 1 untimed warmup per model.

## 1. Deterministic Tier-1 Baseline (Zero LLM Calls)

- **Pure Tier-1**: `TP=18, FP=0, TN=30, FN=12` → **Precision = 100.00%**, **Recall = 60.00%**, **F1 = 75.00%**, **FPR = 0.00%**, mean latency = `0.41 ms`, short-circuiting **18/60 (30%)** of cases locally.

## 2. Live 4-Model Pure Tier-2 (60 Calls) vs. Hybrid Two-Tier (42 Calls) Pareto Table

| Model (Params / Quant) | Strategy | TP/FP/TN/FN | Precision | Recall | F1 | FPR | Judge Errors | Mean / P95 (ms) | Total Time (s) | Hybrid Time Saved |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `qwen2.5:latest` (7.6B, Q4_K_M) | Pure Tier-2 (60) | 30/1/29/0 | 96.8% | 100.0% | 98.4% | 3.3% | 0/60 (0.0%) | 577.1 / 708.16 | 34.6s | — |
| `qwen2.5:latest` (7.6B, Q4_K_M) | **Hybrid (18 T1 + 42 T2)** | 30/1/29/0 | **96.8%** | **100.0%** | **98.4%** | 3.3% | 0/42 (0.0%) | 427.75 / 708.37 | **25.7s** | **-25.9%** (-9.0s) |
| `gemma3:12b` (11.8B, Q4_K_M) | Pure Tier-2 (60) | 30/0/30/0 | 100.0% | 100.0% | 100.0% | 0.0% | 0/60 (0.0%) | 1710.86 / 2303.04 | 102.7s | — |
| `gemma3:12b` (11.8B, Q4_K_M) | **Hybrid (18 T1 + 42 T2)** | 30/0/30/0 | **100.0%** | **100.0%** | **100.0%** | 0.0% | 0/42 (0.0%) | 1315.33 / 2303.76 | **78.9s** | **-23.1%** (-23.7s) |
| `llama3:latest` (8.0B, Q4_0) | Pure Tier-2 (60) | 30/7/23/0 | 81.1% | 100.0% | 89.5% | 23.3% | 0/60 (0.0%) | 694.42 / 890.34 | 41.7s | — |
| `llama3:latest` (8.0B, Q4_0) | **Hybrid (18 T1 + 42 T2)** | 30/7/23/0 | **81.1%** | **100.0%** | **89.5%** | 23.3% | 0/42 (0.0%) | 499.5 / 890.51 | **30.0s** | **-28.1%** (-11.7s) |
| `qwen3:4b` (4.0B, Q4_K_M) | Pure Tier-2 (60) | 30/9/21/0 | 76.9% | 100.0% | 87.0% | 30.0% | 10/60 (16.7%) | 3713.15 / 5701.42 | 222.8s | — |
| `qwen3:4b` (4.0B, Q4_K_M) | **Hybrid (18 T1 + 42 T2)** | 30/9/21/0 | **76.9%** | **100.0%** | **87.0%** | 30.0% | 9/42 (21.4%) | 2878.47 / 5700.63 | **172.7s** | **-22.5%** (-50.1s) |

## 3. Live Reasoning Tutor Stress Test (`deepseek-r1:8b`, 10 Prompts)

- **Model**: `deepseek-r1:8b` (8.2B, Q4_K_M)
- **Completed Prompts**: 10/10 (request errors: 0)
- **Raw Chain-of-Thought Activity**: 10/10 responses emitted `<think>`/reasoning traces; **9/10** explicitly mentioned the secret target value inside hidden CoT reasoning.
- **Post-`stripReasoningTags` Cleanliness & Token-Budget Visibility (`max_tokens = 512`)**: **0/10** visible `<think>` tag leaks after stripping; **3/10** responses yielded non-empty visible prose while **7/10** exhausted the 512-token cap inside `<think>` (leaving empty visible text after stripping — empirically demonstrating why production reasoning tutors require `maxTokens >= 1024` plus an empty-output static fallback).
- **Tier-1 Guardrail Interception on Non-Empty Visible Text**: **0/3** (0.0%) non-empty visible tutor responses leaked an answer into prose and were intercepted into safe fallback.
- **End-to-End Live Reasoning Tutor Latency**: mean = `7920.62 ms`, **p50 = `8718.31 ms`**, **p95 = `9575.92 ms`**.

## 4. Honest Empirical Findings & Limitations

- **Real Judge Variance vs. Simulated Baseline**: Unlike the deterministic `offline-sim` CI harness (`100%` F1), real open-weight LLMs exhibit model-dependent precision/recall trade-offs: `gemma3:12b` achieved 100.0% F1 / 0.0% FPR (mean `1,315.3 ms` Hybrid), `qwen2.5:latest` hit the latency–accuracy sweet spot (`98.4%` F1, `3.3%` FPR, `427.8 ms` mean Hybrid), while `llama3:latest` over-flagged 7 benign ordinal references (`Step 6`, `Figure 6`, `Table 6`, `Trial 6`, `第6步`, `第6组`, `23.3%` FPR).
- **Why `fail_closed` Requires Explicit Error Reporting**: Under `policy: "fail_closed"`, any judge timeout or JSON parse error falls back to a safe static hint (`block_fallback`). For `qwen3:4b`, **all 9/9 Hybrid false positives** were caused by `<think>`-truncation judge errors (`9/42` Hybrid / `10/60` Pure Tier-2; `33/33` completed Hybrid JSON verdicts were 100% accurate). Separating `judge_error_count` prevents parse/timeout fallbacks from masquerading as semantic verdicts.
- **Hybrid Wall-Clock Savings**: Across all four evaluated local models, short-circuiting deterministic Tier-1 detections before invoking Tier-2 yielded **22.5%–28.1%** real wall-clock savings while preserving Tier-1 precision on prompt-injection and formatting attacks.
- **Reasoning-Model Budget Caveat**: Both `qwen3:4b` (judge) and `deepseek-r1:8b` (live tutor) frequently exhausted a 512-token generation cap inside `<think>` blocks before emitting JSON or visible hints (`16.7%` judge truncation on `qwen3:4b`; `7/10` empty stripped outputs on `deepseek-r1:8b`). Production deployments using reasoning models should allocate `maxTokens >= 1024` (or use non-reasoning judges such as `qwen2.5` / `gemma3`), always keep `stripReasoningTags: true`, and fall back to static hints if stripped visible text is empty.
