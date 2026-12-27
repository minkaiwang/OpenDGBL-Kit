# OpenDGBL-Kit Reproducible R Analysis Pack

> **Synthetic Benchmark Disclaimer**: The default input (`datasets/sample-v0.1`) is a **synthetic benchmark dataset** generated deterministically via OpenDGBL-Kit simulation ($N = 90$, 30 per arm). It is intended strictly for pipeline demonstration and reproducibility verification, not as empirical human-participant evidence.

## Required CRAN Packages

```r
install.packages(c(
  "readr",
  "dplyr",
  "tidyr",
  "jsonlite",
  "car",
  "effectsize",
  "emmeans",
  "rENA"
))
```

## Running the Scripts

Run from `analysis/r/` (or pass custom `<dataset_dir> <output_dir>` arguments):

```bash
cd analysis/r

# 1. Arm descriptives, Type-II ANCOVA, partial eta^2, EMMs, Hedges' g, and Fidelity audit
Rscript ancova_fidelity.R

# 2. Per-arm Lag-1 Bakeman-Quera LSA z-scores + standard rENA (window.size.back = 4)
Rscript lsa_ena_analysis.R
```

## Outputs Written to `analysis/r/outputs/`
- `r_descriptives_by_arm.csv` — Arm-level pre/post/gain knowledge, accuracy, and cognitive load summary.
- `r_ancova_emms.csv` & `r_ancova_pairwise.csv` — Pre-test adjusted marginal means and Holm–Bonferroni contrasts.
- `r_hedges_g.csv` — Pairwise Hedges' $g$ with 95% confidence intervals.
- `r_fidelity_by_arm.csv` — Scaffolding delivery, spoiler blocks, fallbacks, and arm adherence audit table.
- `r_lsa_overall_zscores.csv` & `r_lsa_by_arm_zscores.csv` — Lag-1 Bakeman–Quera adjusted residuals.
- `r_ena_arm_centroids.csv` — `rENA` SVD1/SVD2 centroids per arm.
