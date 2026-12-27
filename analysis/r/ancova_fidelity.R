#!/usr/bin/env Rscript
# ==============================================================================
# OpenDGBL-Kit · ANCOVA & Intervention Fidelity Analysis (R)
# ==============================================================================
# IMPORTANT NOTICE:
# The default dataset (`datasets/sample-v0.1`) is a 100% SYNTHETIC BENCHMARK
# DATASET generated deterministically via OpenDGBL-Kit simulation (N = 90).
# Do NOT report results from `sample-v0.1` as empirical human-subject findings.
# ==============================================================================

suppressPackageStartupMessages({
  library(readr)
  library(dplyr)
  library(jsonlite)
  library(car)
  library(effectsize)
  library(emmeans)
})

args <- commandArgs(trailingOnly = TRUE)
dataset_dir <- if (length(args) >= 1) args[1] else file.path("..", "..", "datasets", "sample-v0.1")
output_dir  <- if (length(args) >= 2) args[2] else file.path("outputs")
dir.create(output_dir, recursive = TRUE, showWarnings = FALSE)

cat("======================================================================\n")
cat("OpenDGBL-Kit R Analysis — SYNTHETIC BENCHMARK DATASET VERIFICATION\n")
cat("Dataset dir:", normalizePath(dataset_dir, mustWork = FALSE), "\n")
cat("======================================================================\n\n")

# 1. Load wide SPSS/R table and study manifest
spss <- read_csv(file.path(dataset_dir, "spss_wide.csv"), show_col_types = FALSE) |>
  mutate(
    arm = factor(arm, levels = c("control", "static_hint", "llm_adaptive"))
  )

manifest <- fromJSON(file.path(dataset_dir, "manifest.json"))
if (!("session_count" %in% names(spss))) {
  stopifnot(nrow(spss) == manifest$sessionCount)
}

# Arm balance chi-square uniformity check
arm_tab <- table(spss$arm)
arm_chisq <- stats::chisq.test(arm_tab)
cat("--- RCT Arm Balance Uniformity Check (Pearson Chi-Square) ---\n")
print(arm_chisq)
if (!is.null(manifest$integritySummary)) {
  cat("Manifest integritySummary status:", manifest$integritySummary$overallStatus, "\n\n")
}

# 2. Arm Descriptive Statistics
desc_tbl <- spss |>
  group_by(arm) |>
  summarise(
    n = n(),
    pre_mean = mean(pre_knowledge, na.rm = TRUE),
    pre_sd = sd(pre_knowledge, na.rm = TRUE),
    post_mean = mean(post_knowledge, na.rm = TRUE),
    post_sd = sd(post_knowledge, na.rm = TRUE),
    gain_mean = mean(gain_knowledge, na.rm = TRUE),
    gain_sd = sd(gain_knowledge, na.rm = TRUE),
    accuracy_mean = mean(accuracy_rate, na.rm = TRUE),
    error_mean = mean(error_count, na.rm = TRUE),
    levels_completed_mean = mean(levels_completed, na.rm = TRUE),
    adoption_rate_mean = mean(scaffold_adoption_rate, na.rm = TRUE),
    load_mean = mean(post_cognitive_load_extraneous, na.rm = TRUE),
    .groups = "drop"
  )

cat("--- Arm Descriptives (Synthetic Benchmark) ---\n")
print(desc_tbl)
write_csv(desc_tbl, file.path(output_dir, "r_descriptives_by_arm.csv"))

# 3. Type-II ANCOVA controlling for baseline pre_knowledge
ancova_fit <- lm(post_knowledge ~ arm + pre_knowledge, data = spss)
ancova_tbl <- car::Anova(ancova_fit, type = 2)
eta_tbl <- effectsize::eta_squared(ancova_tbl, partial = TRUE)

cat("\n--- Type-II ANCOVA: post_knowledge ~ arm + pre_knowledge ---\n")
print(ancova_tbl)
cat("\n--- Partial Eta-Squared ---\n")
print(eta_tbl)

# 4. Assumption Diagnostics
slope_fit <- lm(post_knowledge ~ arm * pre_knowledge, data = spss)
slope_test <- car::Anova(slope_fit, type = 2)
levene_res <- car::leveneTest(residuals(ancova_fit) ~ spss$arm)

cat("\n--- Homogeneity of Regression Slopes (arm:pre_knowledge) ---\n")
print(slope_test["arm:pre_knowledge", , drop = FALSE])
cat("\n--- Levene Test on ANCOVA Residuals ---\n")
print(levene_res)

# 5. Estimated Marginal Means & Holm-adjusted Pairwise Contrasts
emm <- emmeans::emmeans(ancova_fit, specs = ~ arm)
emm_pairs <- pairs(emm, adjust = "holm")

cat("\n--- Estimated Marginal Means (Adjusted for Pre-Test) ---\n")
print(emm)
cat("\n--- Pairwise Contrasts (Holm-Bonferroni) ---\n")
print(emm_pairs)

write_csv(as.data.frame(emm), file.path(output_dir, "r_ancova_emms.csv"))
write_csv(as.data.frame(emm_pairs), file.path(output_dir, "r_ancova_pairwise.csv"))

# 6. Pairwise Hedges' g on Gain Scores
compute_pair_g <- function(arm_a, arm_b) {
  xa <- spss |> filter(arm == arm_a) |> pull(gain_knowledge)
  xb <- spss |> filter(arm == arm_b) |> pull(gain_knowledge)
  g <- effectsize::hedges_g(xa, xb)
  tibble(
    contrast = paste(arm_a, "vs", arm_b),
    hedges_g = g$Hedges_g[1],
    ci_low = g$CI_low[1],
    ci_high = g$CI_high[1]
  )
}

hedges_tbl <- bind_rows(
  compute_pair_g("llm_adaptive", "control"),
  compute_pair_g("static_hint", "control"),
  compute_pair_g("llm_adaptive", "static_hint")
)
cat("\n--- Pairwise Hedges' g (Gain Knowledge) ---\n")
print(hedges_tbl)
write_csv(hedges_tbl, file.path(output_dir, "r_hedges_g.csv"))

# 7. Intervention Fidelity Audit Table (cross-checked against manifest.json)
fidelity_tbl <- spss |>
  group_by(arm) |>
  summarise(
    sessions = n(),
    scaffold_requests = sum(scaffold_requests, na.rm = TRUE),
    scaffold_delivered = sum(scaffold_delivered, na.rm = TRUE),
    spoiler_blocks = sum(spoiler_blocks, na.rm = TRUE),
    fallback_count = sum(fallback_count, na.rm = TRUE),
    mean_adherence = mean(fidelity_adherence_rate, na.rm = TRUE),
    .groups = "drop"
  )

stopifnot(sum(fidelity_tbl$spoiler_blocks) == manifest$fidelitySummary$spoilerBlockCount)
stopifnot(sum(fidelity_tbl$fallback_count) == manifest$fidelitySummary$fallbackCount)

cat("\n--- Intervention Fidelity Summary by Arm ---\n")
print(fidelity_tbl)
write_csv(fidelity_tbl, file.path(output_dir, "r_fidelity_by_arm.csv"))

# 8. Optional Longitudinal Delayed Retention Analysis (when delayed_* / retention_gain_* columns exist)
delayed_cols <- grep("^delayed_", names(spss), value = TRUE)
retention_gain_cols <- grep("^retention_gain_", names(spss), value = TRUE)
if (length(delayed_cols) > 0) {
  cat("\n--- Longitudinal Delayed Retention Columns Detected ---\n")
  cat("Delayed columns:", paste(delayed_cols, collapse = ", "), "\n")
  if ("delayed_knowledge" %in% names(spss) && "pre_knowledge" %in% names(spss)) {
    delayed_fit <- lm(delayed_knowledge ~ arm + pre_knowledge, data = spss)
    delayed_ancova <- car::Anova(delayed_fit, type = 2)
    cat("--- Delayed Retention Type-II ANCOVA: delayed_knowledge ~ arm + pre_knowledge ---\n")
    print(delayed_ancova)
  }
  if (length(retention_gain_cols) > 0) {
    ret_summary <- spss |>
      group_by(arm) |>
      summarise(
        across(all_of(c(delayed_cols, retention_gain_cols)), ~ mean(.x, na.rm = TRUE)),
        .groups = "drop"
      )
    print(ret_summary)
    write_csv(ret_summary, file.path(output_dir, "r_delayed_retention_by_arm.csv"))
  }
} else {
  cat("\n(No delayed_* retention columns detected; single-wave RCT mode.)\n")
}

cat("\nDone. Outputs written to:", normalizePath(output_dir, mustWork = FALSE), "\n")
