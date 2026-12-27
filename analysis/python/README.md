# OpenDGBL-Kit Reproducible Python Analysis Pack

> **Synthetic Benchmark Disclaimer**: The default input (`datasets/sample-v0.1`) is a **synthetic benchmark dataset** generated deterministically via OpenDGBL-Kit simulation ($N = 90$, 30 per arm). It is provided strictly for reproducible pipeline verification, not as human-participant empirical evidence.

## Quickstart

```bash
pip install -r analysis/python/requirements.txt
python analysis/python/run_analysis.py
```

Custom paths are supported via `--dataset-dir` and `--output-dir`:

```bash
python analysis/python/run_analysis.py \
  --dataset-dir datasets/sample-v0.1 \
  --output-dir analysis/python/outputs
```

## Outputs Written
- `outputs/summary_report.md`: APA-structured Markdown summary covering arm descriptives, Type-II ANCOVA (`post_knowledge ~ C(arm) + pre_knowledge`) with partial $\eta^2$, estimated marginal means, regression-slope/Levene assumption checks, pairwise Hedges' $g$ (Holm–Bonferroni adjusted), Intervention Fidelity audit table, per-arm Lag-1 LSA Bakeman–Quera $z$-scores (cross-checked against SDK output), ENA moving-window ($W = 4$) co-occurrence contrasts, and OpenGameData/xAPI-SG structural checks.
- `outputs/summary_metrics.json`: Machine-readable JSON with all computed tables and validation assertions.
