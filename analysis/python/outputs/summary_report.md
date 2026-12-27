# OpenDGBL-Kit Synthetic Benchmark Analysis Report (`sample-v0.1`)

> **SYNTHETIC BENCHMARK NOTICE**: All results below were computed from `datasets/sample-v0.1`, a 100% synthetic benchmark dataset generated via OpenDGBL-Kit simulation (`seed = 20260301`, $N = 90$). These outputs validate statistical and behavioral pipeline reproducibility and do **not** represent empirical human-subject findings.

## 1. Dataset, Manifest Parity & RCT Arm Balance
- **Sessions**: 90 (`control`: 30, `static_hint`: 30, `llm_adaptive`: 30)
- **Arm Balance Uniformity (Pearson $\chi^2$)**: $\chi^2(2) = 0.0000$, $p = 1.0000$ (`balanced = True`)
- **Timeline Events**: 3378 (manifest matches SPSS/OGD/xAPI: `True`)
- **Privacy Audit**: 82 synthetic PII instances scrubbed, 75 `rawResponse` fields stripped, `0` PII remaining.

## 2. Arm Descriptive Statistics & Knowledge ANCOVA

| Arm | N | Pre Knowledge M (SD) | Post Knowledge M (SD) | Gain M (SD) | ANCOVA Adj. Mean (SE) | Accuracy M (SD) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `control` | 30 | 51.22 (8.57) | 59.57 (9.01) | +8.35 (4.35) | 58.56 (0.88) | 0.311 (0.202) |
| `static_hint` | 30 | 48.59 (8.64) | 63.34 (11.09) | +14.75 (4.72) | 65.06 (0.88) | 0.411 (0.064) |
| `llm_adaptive` | 30 | 50.93 (9.82) | 75.66 (11.22) | +24.73 (5.25) | 74.95 (0.88) | 0.457 (0.085) |

- **ANCOVA (`post_knowledge ~ C(arm) + pre_knowledge`)**: $F(2, 86) = 88.61$, $p = 1.289e-21$, partial $\eta^2 = 0.6733$, adjusted $R^2 = 0.8514$.
- **Assumptions**: Homogeneity of regression slopes $F = 1.52$ ($p = 0.2253$); Levene residual variance test $W = 0.94$ ($p = 0.3955$).

### Pairwise Contrasts (Hedges' $g$ & Holm–Bonferroni Correction)

| Contrast | Gain Diff | ANCOVA Adj. Diff | Hedges' $g$ (Gain) | Hedges' $g$ (ANCOVA) | Welch $t$ | $p_{\text{Holm}}$ |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `llm_adaptive vs control` | +16.38 | +16.39 | +3.357 | +3.369 | +13.17 | 0.0000 |
| `static_hint vs control` | +6.41 | +6.50 | +1.393 | +1.335 | +5.47 | 0.0000 |
| `llm_adaptive vs static_hint` | +9.98 | +9.90 | +1.973 | +2.033 | +7.74 | 0.0000 |

## 3. Intervention Fidelity Audit

| Arm | Requests | Delivered | Suppressed | Spoiler Blocks | Fallbacks | Mean Latency (ms) | Scaffold Adoption Rate |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `control` | 35 | 0 | 35 | 0 | 0 | 0.00 | N/A (control) |
| `static_hint` | 59 | 59 | 0 | 0 | 0 | 0.00 | 61.7% (n=30) |
| `llm_adaptive` | 69 | 69 | 0 | 9 | 12 | 341.86 | 82.2% (n=30) |

- **Overall Arm Adherence**: `100.0%` (protocol deviations = `0`)
- **Spoiler Block Rate (`llm_adaptive`)**: `13.04%` (9 blocks); **Fallback Rate**: `7.36%` (12 fallbacks); **Offline Buffered Events**: `84`.
- **SPSS vs. Manifest Fidelity Match**: `True` · Prompt/Model Drift: `False` / `False`.

## 4. Lag-1 Sequential Analysis (Bakeman–Quera $z$-Scores & BH-FDR)
- **SDK Cross-Check**: Overall transitions = `2562` (exact match with SDK bundle: `True`, max $|\Delta z| = 0.000000$, max $|\Delta q_{\text{FDR}}| = 0.000000$, FDR-significant cells = `61`).

| Arm | Top Positive Significant Transition ($z \ge 1.96$) | Observed | Expected | $z$ | BH-FDR $q$ |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `control` | `MANIPULATE -> HYPOTHESIS_TEST` | 289 | 86.82 | +31.02 | 0.0000 |
| `control` | `SOLVE -> EXPLORE` | 51 | 3.18 | +28.45 | 0.0000 |
| `control` | `HYPOTHESIS_TEST -> ERROR_FEEDBACK` | 211 | 63.39 | +25.09 | 0.0000 |
| `static_hint` | `MANIPULATE -> HYPOTHESIS_TEST` | 218 | 57.12 | +28.84 | 0.0000 |
| `static_hint` | `SCAFFOLD_USE -> SCAFFOLD_ADOPT` | 59 | 4.18 | +28.84 | 0.0000 |
| `static_hint` | `SOLVE -> EXPLORE` | 59 | 4.25 | +28.58 | 0.0000 |
| `llm_adaptive` | `MANIPULATE -> HYPOTHESIS_TEST` | 190 | 47.01 | +27.71 | 0.0000 |
| `llm_adaptive` | `SOLVE -> EXPLORE` | 56 | 4.38 | +26.70 | 0.0000 |
| `llm_adaptive` | `SCAFFOLD_USE -> SCAFFOLD_ADOPT` | 57 | 5.12 | +24.97 | 0.0000 |

### Lag-2 Sequential Analysis (Consecutive Duplicates Collapsed)
- **Overall Lag-2 Transitions (Collapsed)**: `2472` (significant $|z| \ge 1.96$: `15`).

| Arm | Top Lag-2 Collapsed Transition ($z \ge 1.96$) | Observed | Expected | $z$ |
| :--- | :--- | :---: | :---: | :---: |
| `control` | `MANIPULATE -> ERROR_FEEDBACK` | 211 | 65.43 | +24.63 |
| `control` | `ERROR_FEEDBACK -> HYPOTHESIS_TEST` | 164 | 64.50 | +16.92 |
| `static_hint` | `MANIPULATE -> ERROR_FEEDBACK` | 130 | 35.34 | +20.39 |
| `static_hint` | `ERROR_FEEDBACK -> SCAFFOLD_ADOPT` | 59 | 9.49 | +18.23 |
| `llm_adaptive` | `ERROR_FEEDBACK -> SCAFFOLD_ADOPT` | 69 | 9.72 | +21.54 |
| `llm_adaptive` | `MANIPULATE -> ERROR_FEEDBACK` | 105 | 27.03 | +18.79 |

## 5. ENA Binary Stanza Co-occurrence Contrasts ($W = 4$, Sphere-Normalized)

| Code Pair (`llm_adaptive` vs `control`) | `llm_adaptive` Mean | `control` Mean | Diff (`llm - ctrl`) |
| :--- | :---: | :---: | :---: |
| `HYPOTHESIS_TEST -- SCAFFOLD_ADOPT` | 0.2906 | 0.0000 | +0.2906 |
| `HYPOTHESIS_TEST -- SCAFFOLD_USE` | 0.2435 | 0.0000 | +0.2435 |
| `MANIPULATE -- SCAFFOLD_USE` | 0.2435 | 0.0000 | +0.2435 |
| `ERROR_FEEDBACK -- HYPOTHESIS_TEST` | 0.2751 | 0.4798 | -0.2047 |
| `ERROR_FEEDBACK -- SCAFFOLD_ADOPT` | 0.1870 | 0.0000 | +0.1870 |
| `MANIPULATE -- SCAFFOLD_ADOPT` | 0.1453 | 0.0000 | +0.1453 |

### ENA Unit-Level SVD Projection & Group Tests (SVD1 = 69.7%, SVD2 = 18.4% variance)

| Arm | N | SVD1 M (SD) | SVD2 M (SD) |
| :--- | :---: | :---: | :---: |
| `control` | 30 | -0.3739 (0.1334) | -0.0608 (0.2415) |
| `static_hint` | 30 | +0.1098 (0.1659) | +0.0491 (0.0767) |
| `llm_adaptive` | 30 | +0.2641 (0.1689) | +0.0117 (0.0972) |

| Dimension (`llm_adaptive` vs `control`) | Mean Diff | Welch $t$ ($p$) | Mann–Whitney $U$ ($p$) | Hedges' $g$ |
| :--- | :---: | :---: | :---: | :---: |
| `SVD1` | +0.6380 | +16.23 (1.212e-22) | 892.0 (6.496e-11) | +4.137 |
| `SVD2` | +0.0725 | +1.53 (1.352e-01) | 565.0 (9.029e-02) | +0.389 |

## 6. Interoperability Schema Integrity (`OpenGameData` & `xAPI-SG`)
- **`opengamedata.jsonl`**: `3378` lines, `valid = True`, `raw_response_leaks = 0`, `scaffold_audit_events = 175`.
- **`opengamedata.tsv`** (12-col `ogd-core`): `3378` rows, `headers_valid = True`, `valid = True`, `raw_response_leaks = 0`.
- **`xapi_sg.json`**: `3378` statements, `valid = True`, `mbox_pii_leaks = 0`, `invalid_uuids = 0`.
