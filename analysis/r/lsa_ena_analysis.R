#!/usr/bin/env Rscript
# ==============================================================================
# OpenDGBL-Kit · Lag Sequential Analysis (LSA) & Epistemic Network Analysis (rENA)
# ==============================================================================
# IMPORTANT NOTICE:
# The default dataset (`datasets/sample-v0.1`) is a 100% SYNTHETIC BENCHMARK
# DATASET generated deterministically via OpenDGBL-Kit simulation (N = 90).
# Do NOT report results from `sample-v0.1` as empirical human-subject findings.
# ==============================================================================

suppressPackageStartupMessages({
  library(readr)
  library(dplyr)
  library(tidyr)
  library(rENA)
})

args <- commandArgs(trailingOnly = TRUE)
dataset_dir <- if (length(args) >= 1) args[1] else file.path("..", "..", "datasets", "sample-v0.1")
output_dir  <- if (length(args) >= 2) args[2] else file.path("outputs")
dir.create(output_dir, recursive = TRUE, showWarnings = FALSE)

cat("======================================================================\n")
cat("OpenDGBL-Kit R LSA + rENA Pipeline — SYNTHETIC BENCHMARK DATASET\n")
cat("======================================================================\n\n")

# ------------------------------------------------------------------------------
# Part A: Multi-Lag LSA (Lag-k & Optional Consecutive Duplicate Collapse)
# ------------------------------------------------------------------------------
lsa_df <- read_csv(file.path(dataset_dir, "lsa_sequence.csv"), show_col_types = FALSE)

compute_lag_z <- function(df_sub, lag_k = 1L, collapse_duplicates = FALSE) {
  lag_int <- as.integer(lag_k)
  stopifnot(lag_int >= 1L)

  ordered_df <- df_sub |>
    arrange(subject_id, seq_index) |>
    group_by(subject_id)

  if (isTRUE(collapse_duplicates)) {
    ordered_df <- ordered_df |>
      filter(row_number() == 1L | code != lag(code, n = 1L))
  }

  pairs_df <- ordered_df |>
    mutate(target = lead(code, n = lag_int)) |>
    ungroup() |>
    filter(!is.na(target)) |>
    rename(given = code)

  codes <- sort(unique(c(pairs_df$given, pairs_df$target)))
  tab <- table(factor(pairs_df$given, levels = codes), factor(pairs_df$target, levels = codes))
  total_n <- sum(tab)
  row_tot <- rowSums(tab)
  col_tot <- colSums(tab)

  res_list <- list()
  idx <- 1L
  for (g in codes) {
    for (t in codes) {
      obs <- as.numeric(tab[g, t])
      exp_val <- (row_tot[g] * col_tot[t]) / total_n
      p_r <- row_tot[g] / total_n
      p_c <- col_tot[t] / total_n
      denom <- sqrt(exp_val * (1 - p_r) * (1 - p_c))
      z_val <- if (!is.na(denom) && denom > 1e-12) (obs - exp_val) / denom else 0
      res_list[[idx]] <- tibble(
        lag = lag_int,
        collapsed = isTRUE(collapse_duplicates),
        given = g,
        target = t,
        observed = obs,
        expected = round(exp_val, 4),
        z_score = round(z_val, 4),
        significant = abs(z_val) >= 1.96
      )
      idx <- idx + 1L
    }
  }
  bind_rows(res_list) |> arrange(desc(abs(z_score)))
}

compute_lag1_z <- function(df_sub) {
  compute_lag_z(df_sub, lag_k = 1L, collapse_duplicates = FALSE)
}

lsa_overall <- compute_lag_z(lsa_df, lag_k = 1L, collapse_duplicates = FALSE)
cat("--- Top 10 Overall Lag-1 LSA Transitions (Bakeman-Quera z) ---\n")
print(head(lsa_overall, 10))
write_csv(lsa_overall, file.path(output_dir, "r_lsa_overall_zscores.csv"))

lsa_lag2_collapsed <- compute_lag_z(lsa_df, lag_k = 2L, collapse_duplicates = TRUE)
cat("\n--- Top 10 Overall Lag-2 LSA Transitions (Consecutive Duplicates Collapsed) ---\n")
print(head(lsa_lag2_collapsed, 10))
write_csv(lsa_lag2_collapsed, file.path(output_dir, "r_lsa_lag2_collapsed_zscores.csv"))

lsa_by_arm <- lsa_df |>
  group_split(arm) |>
  lapply(function(grp) {
    arm_name <- unique(grp$arm)[1]
    compute_lag_z(grp, lag_k = 1L, collapse_duplicates = FALSE) |> mutate(arm = arm_name, .before = 1)
  }) |>
  bind_rows()

write_csv(lsa_by_arm, file.path(output_dir, "r_lsa_by_arm_zscores.csv"))

# ------------------------------------------------------------------------------
# Part B: Standard rENA Epistemic Network Analysis (Moving Stanza Window = 4)
# ------------------------------------------------------------------------------
ena_raw <- read_csv(file.path(dataset_dir, "ena_stanza.csv"), show_col_types = FALSE)

meta_cols <- c("arm", "subject_id", "session_id", "level_id", "stanza_id", "line_index", "timestamp_ms")
code_cols <- setdiff(colnames(ena_raw), meta_cols)

units_df <- ena_raw[, c("arm", "subject_id"), drop = FALSE]
conversations_df <- ena_raw[, c("session_id", "level_id"), drop = FALSE]
codes_df <- ena_raw[, code_cols, drop = FALSE]

accum <- rENA::ena.accumulate.data(
  units = units_df,
  conversation = conversations_df,
  codes = codes_df,
  window.size.back = 4
)

ena_set <- rENA::ena.make.set(enadata = accum)

# Extract SVD1 / SVD2 coordinates per subject and compare llm_adaptive vs control
points_df <- as.data.frame(ena_set$points)
cat("\n--- rENA Dimension Summary (Mean SVD1 / SVD2 by Arm) ---\n")
ena_arm_summary <- points_df |>
  group_by(arm) |>
  summarise(
    n = n(),
    mean_SVD1 = mean(SVD1, na.rm = TRUE),
    sd_SVD1 = sd(SVD1, na.rm = TRUE),
    mean_SVD2 = mean(SVD2, na.rm = TRUE),
    sd_SVD2 = sd(SVD2, na.rm = TRUE),
    .groups = "drop"
  )
print(ena_arm_summary)
write_csv(ena_arm_summary, file.path(output_dir, "r_ena_arm_centroids.csv"))

llm_svd1 <- points_df$SVD1[points_df$arm == "llm_adaptive"]
ctrl_svd1 <- points_df$SVD1[points_df$arm == "control"]
cat("\n--- Welch Two-Sample t-Test on ENA Dimension 1 (llm_adaptive vs control) ---\n")
print(t.test(llm_svd1, ctrl_svd1))

cat("\nDone. Outputs written to:", normalizePath(output_dir, mustWork = FALSE), "\n")
