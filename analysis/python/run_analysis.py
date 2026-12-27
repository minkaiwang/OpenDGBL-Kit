"""
OpenDGBL-Kit Reproducible Python Analysis Pipeline (v0.1)

IMPORTANT NOTICE:
When executed on `datasets/sample-v0.1`, all outputs reflect a SYNTHETIC BENCHMARK
DATASET generated via OpenDGBL-Kit simulation (not real human participants).

Computes and writes `outputs/summary_metrics.json` and `outputs/summary_report.md`:
  1. Manifest & multi-format record parity verification
  2. Arm descriptive statistics (pre/post/gain knowledge, self-efficacy, load, accuracy)
  3. ANCOVA controlling for baseline pre-test (F, p, partial eta^2, EMMs, assumptions,
     and pairwise Hedges' g with Holm-Bonferroni correction)
  4. Intervention Fidelity audit table cross-checked against manifest.json
  5. Per-arm Lag-1 LSA transition matrices & Bakeman-Quera adjusted residuals (z-scores)
     cross-checked against SDK output in anonymized_bundle.json
  6. ENA moving-window (W=4) binary code co-occurrence network contrasts across arms
  7. OpenGameData JSONL & xAPI-SG JSON structural integrity checks
"""

from __future__ import annotations

import argparse
import json
import math
import re
from collections import defaultdict
from itertools import combinations
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import scipy.stats as stats
import statsmodels.api as sm
import statsmodels.formula.api as smf

ARMS_ORDERED = ["control", "static_hint", "llm_adaptive"]
SUBJ_RE = re.compile(r"^subj_[0-9a-f]{12,64}$")
UUID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")
XAPI_SG_PROFILE_IRI = "https://w3id.org/xapi/seriousgames/v1.0"


def round4(val: float) -> float:
    return round(float(val), 4)


def hedges_g(x: np.ndarray, y: np.ndarray) -> float:
    """Computes bias-corrected Hedges' g for (x - y)."""
    n1, n2 = len(x), len(y)
    if n1 < 2 or n2 < 2:
        return 0.0
    var1 = float(np.var(x, ddof=1))
    var2 = float(np.var(y, ddof=1))
    pooled_sd = math.sqrt(((n1 - 1) * var1 + (n2 - 1) * var2) / (n1 + n2 - 2))
    if pooled_sd <= 1e-12:
        return 0.0
    d = (float(np.mean(x)) - float(np.mean(y))) / pooled_sd
    df = n1 + n2 - 2
    j = 1.0 - (3.0 / (4.0 * df - 1.0))
    return d * j


def compute_cronbach_alpha(item_matrix: np.ndarray) -> float:
    """Computes Cronbach's alpha internal consistency for an (N respondents x K items) matrix."""
    arr = np.asarray(item_matrix, dtype=float)
    if arr.ndim != 2 or arr.shape[0] < 2 or arr.shape[1] < 2:
        return 0.0
    k = arr.shape[1]
    item_vars = np.var(arr, axis=0, ddof=1)
    total_scores = np.sum(arr, axis=1)
    total_var = float(np.var(total_scores, ddof=1))
    if total_var <= 1e-12:
        return 0.0
    return float((k / (k - 1.0)) * (1.0 - float(np.sum(item_vars)) / total_var))


def holm_adjust(p_values: list[float]) -> list[float]:
    m = len(p_values)
    indexed = sorted(enumerate(p_values), key=lambda pair: pair[1])
    adjusted = [0.0] * m
    running_max = 0.0
    for rank, (orig_idx, p_val) in enumerate(indexed):
        corr = min(1.0, p_val * (m - rank))
        running_max = max(running_max, corr)
        adjusted[orig_idx] = running_max
    return adjusted


def run_ancova(
    df: pd.DataFrame,
    outcome_col: str,
    covariate_col: str,
    gain_col: str,
) -> dict[str, Any]:
    """Runs Type-II ANCOVA controlling for baseline pre-test plus pairwise Hedges' g."""
    sub = df[["arm", outcome_col, covariate_col, gain_col]].dropna().copy()
    sub["arm"] = pd.Categorical(sub["arm"], categories=ARMS_ORDERED, ordered=False)

    model = smf.ols(f"{outcome_col} ~ C(arm) + {covariate_col}", data=sub).fit()
    anova_tbl = sm.stats.anova_lm(model, typ=2)

    ss_arm = float(anova_tbl.loc["C(arm)", "sum_sq"])
    df_arm = int(anova_tbl.loc["C(arm)", "df"])
    f_arm = float(anova_tbl.loc["C(arm)", "F"])
    p_arm = float(anova_tbl.loc["C(arm)", "PR(>F)"])

    ss_cov = float(anova_tbl.loc[covariate_col, "sum_sq"])
    f_cov = float(anova_tbl.loc[covariate_col, "F"])
    p_cov = float(anova_tbl.loc[covariate_col, "PR(>F)"])

    ss_resid = float(anova_tbl.loc["Residual", "sum_sq"])
    df_resid = int(anova_tbl.loc["Residual", "df"])

    partial_eta_sq_arm = ss_arm / (ss_arm + ss_resid)
    partial_eta_sq_cov = ss_cov / (ss_cov + ss_resid)

    # Assumption 1: Homogeneity of regression slopes (arm x pre interaction)
    slope_model = smf.ols(f"{outcome_col} ~ C(arm) * {covariate_col}", data=sub).fit()
    slope_anova = sm.stats.anova_lm(slope_model, typ=2)
    slope_f = float(slope_anova.loc[f"C(arm):{covariate_col}", "F"])
    slope_p = float(slope_anova.loc[f"C(arm):{covariate_col}", "PR(>F)"])

    # Assumption 2: Homogeneity of residual variances (Levene's test)
    resid_groups = [model.resid[sub["arm"] == arm].to_numpy() for arm in ARMS_ORDERED]
    levene_stat, levene_p = stats.levene(*resid_groups)

    # Covariate-adjusted Estimated Marginal Means (evaluated at grand mean of pre-test)
    grand_pre = float(sub[covariate_col].mean())
    emms: dict[str, dict[str, float]] = {}
    for arm in ARMS_ORDERED:
        pred = model.get_prediction(pd.DataFrame({"arm": [arm], covariate_col: [grand_pre]}))
        sf = pred.summary_frame(alpha=0.05)
        emms[arm] = {
            "adjusted_mean": round4(float(sf["mean"].iloc[0])),
            "se": round4(float(sf["mean_se"].iloc[0])),
            "ci95_low": round4(float(sf["mean_ci_lower"].iloc[0])),
            "ci95_high": round4(float(sf["mean_ci_upper"].iloc[0])),
        }

    # Pairwise Hedges' g (on gain scores & ANCOVA-adjusted post scores) + Welch t / Holm p
    pairs = [
        ("llm_adaptive", "control"),
        ("static_hint", "control"),
        ("llm_adaptive", "static_hint"),
    ]
    raw_ps: list[float] = []
    pairwise_rows: list[dict[str, Any]] = []
    mse = ss_resid / df_resid

    for arm_a, arm_b in pairs:
        ga = sub.loc[sub["arm"] == arm_a, gain_col].to_numpy(dtype=float)
        gb = sub.loc[sub["arm"] == arm_b, gain_col].to_numpy(dtype=float)
        t_stat, p_val = stats.ttest_ind(ga, gb, equal_var=False)
        raw_ps.append(float(p_val))
        g_gain = hedges_g(ga, gb)

        # Covariate-adjusted standardized difference using ANCOVA residual SD
        adj_diff = emms[arm_a]["adjusted_mean"] - emms[arm_b]["adjusted_mean"]
        df_total = len(ga) + len(gb) - 2
        j_corr = 1.0 - (3.0 / (4.0 * df_total - 1.0))
        g_adj = (adj_diff / math.sqrt(mse)) * j_corr if mse > 0 else 0.0

        pairwise_rows.append(
            {
                "contrast": f"{arm_a} vs {arm_b}",
                "mean_gain_diff": round4(float(np.mean(ga) - np.mean(gb))),
                "adjusted_post_diff": round4(adj_diff),
                "hedges_g_gain": round4(g_gain),
                "hedges_g_ancova": round4(g_adj),
                "welch_t": round4(float(t_stat)),
                "p_unadjusted": round4(float(p_val)),
            }
        )

    holm_ps = holm_adjust(raw_ps)
    for row, p_holm in zip(pairwise_rows, holm_ps, strict=True):
        row["p_holm"] = round4(p_holm)

    return {
        "outcome": outcome_col,
        "covariate": covariate_col,
        "n": int(len(sub)),
        "arm_effect": {
            "F": round4(f_arm),
            "df1": df_arm,
            "df2": df_resid,
            "p": float(f"{p_arm:.3e}"),
            "partial_eta_sq": round4(partial_eta_sq_arm),
        },
        "covariate_effect": {
            "F": round4(f_cov),
            "p": float(f"{p_cov:.3e}"),
            "partial_eta_sq": round4(partial_eta_sq_cov),
        },
        "r_squared_adj": round4(float(model.rsquared_adj)),
        "assumptions": {
            "homogeneity_of_slopes_F": round4(slope_f),
            "homogeneity_of_slopes_p": round4(slope_p),
            "levene_W": round4(float(levene_stat)),
            "levene_p": round4(float(levene_p)),
        },
        "estimated_marginal_means": emms,
        "pairwise_contrasts": pairwise_rows,
    }


def compute_descriptives(df: pd.DataFrame) -> dict[str, dict[str, dict[str, float]]]:
    metrics = [
        "pre_knowledge",
        "post_knowledge",
        "gain_knowledge",
        "pre_self_efficacy",
        "post_self_efficacy",
        "gain_self_efficacy",
        "post_cognitive_load_extraneous",
        "accuracy_rate",
        "duration_ms",
        "error_count",
        "levels_completed",
        "scaffold_requests",
        "scaffold_adopted_count",
        "scaffold_adoption_rate",
        "mean_scaffold_latency_ms",
        "spoiler_blocks",
        "fallback_count",
    ]
    out: dict[str, dict[str, dict[str, float]]] = {}
    for arm in ARMS_ORDERED:
        sub = df[df["arm"] == arm]
        arm_stats: dict[str, dict[str, float]] = {}
        for col in metrics:
            if col not in sub.columns:
                continue
            vals = sub[col].dropna().to_numpy(dtype=float)
            q25, q75 = np.percentile(vals, [25, 75]) if len(vals) > 0 else (0.0, 0.0)
            arm_stats[col] = {
                "n": int(len(vals)),
                "mean": round4(float(np.mean(vals))) if len(vals) else 0.0,
                "sd": round4(float(np.std(vals, ddof=1))) if len(vals) > 1 else 0.0,
                "median": round4(float(np.median(vals))) if len(vals) else 0.0,
                "iqr": round4(float(q75 - q25)),
            }
        out[arm] = arm_stats
    return out


def compute_lsa_bakeman_quera(
    lsa_df: pd.DataFrame,
    codes: list[str],
    lag: int = 1,
    collapse_duplicates: bool = False,
    fdr_alpha: float = 0.05,
) -> dict[str, Any]:
    """Computes Lag-k transition counts, expected frequencies, Haberman/Bakeman-Quera z-scores, and BH-FDR q-values."""
    if lag < 1:
        raise ValueError(f"LSA lag must be >= 1; got {lag}")
    counts: dict[str, dict[str, int]] = {r: {c: 0 for c in codes} for r in codes}
    row_totals: dict[str, int] = {r: 0 for r in codes}
    col_totals: dict[str, int] = {c: 0 for c in codes}
    total = 0

    for _, grp in lsa_df.sort_values(["subject_id", "seq_index"]).groupby("subject_id", sort=False):
        seq = grp["code"].tolist()
        if collapse_duplicates:
            seq = [c for idx, c in enumerate(seq) if idx == 0 or c != seq[idx - 1]]
        for i in range(len(seq) - lag):
            g, t = seq[i], seq[i + lag]
            if g in counts and t in counts[g]:
                counts[g][t] += 1
                row_totals[g] += 1
                col_totals[t] += 1
                total += 1

    z_scores: dict[str, dict[str, float]] = {r: {c: 0.0 for c in codes} for r in codes}
    q_values_fdr: dict[str, dict[str, float]] = {r: {c: 1.0 for c in codes} for r in codes}
    sig_cells: list[dict[str, Any]] = []
    fdr_sig_cells: list[dict[str, Any]] = []

    if total > 0:
        evaluated: list[dict[str, Any]] = []
        raw_ps: list[float] = []
        for g in codes:
            rt = row_totals[g]
            p_r = rt / total
            for t in codes:
                ct = col_totals[t]
                p_c = ct / total
                obs = counts[g][t]
                exp = (rt * ct) / total
                var = exp * (1.0 - p_r) * (1.0 - p_c)
                z = (obs - exp) / math.sqrt(var) if var > 1e-12 else 0.0
                z_r = round4(z)
                z_scores[g][t] = z_r
                p_val = float(2.0 * stats.norm.sf(abs(z_r)))
                raw_ps.append(p_val)
                evaluated.append(
                    {
                        "given": g,
                        "target": t,
                        "observed": obs,
                        "expected": round4(exp),
                        "z_score": z_r,
                        "p_value": round(p_val, 6),
                    }
                )

        bh_qs = stats.false_discovery_control(np.asarray(raw_ps, dtype=float), method="bh")
        for cell, q_raw in zip(evaluated, bh_qs, strict=True):
            q_r = round(float(q_raw), 6)
            q_values_fdr[cell["given"]][cell["target"]] = q_r
            cell["q_value_fdr"] = q_r
            cell["significant_fdr"] = bool(q_r <= fdr_alpha)
            if abs(cell["z_score"]) >= 1.96:
                sig_cells.append(cell)
            if cell["significant_fdr"]:
                fdr_sig_cells.append(cell)

    sig_cells.sort(key=lambda item: abs(item["z_score"]), reverse=True)
    fdr_sig_cells.sort(key=lambda item: abs(item["z_score"]), reverse=True)
    return {
        "lag": lag,
        "collapse_duplicates": collapse_duplicates,
        "fdr_alpha": fdr_alpha,
        "codes": codes,
        "total_transitions": total,
        "counts": counts,
        "z_scores": z_scores,
        "q_values_fdr": q_values_fdr,
        "significant_transitions": sig_cells,
        "fdr_significant_transitions": fdr_sig_cells,
    }


def compute_ena_cooccurrence(ena_df: pd.DataFrame, window_size: int = 4) -> dict[str, Any]:
    """Computes moving-window (W=4) binary code co-occurrence vectors per Unit (arm x subject_id)."""
    meta_cols = {"arm", "subject_id", "session_id", "level_id", "stanza_id", "line_index", "timestamp_ms"}
    code_cols = [c for c in ena_df.columns if c not in meta_cols]
    pairs = list(combinations(code_cols, 2))
    pair_labels = [f"{a} -- {b}" for a, b in pairs]

    unit_raw: dict[tuple[str, str], np.ndarray] = {}
    ordered = ena_df.sort_values(["arm", "subject_id", "session_id", "level_id", "line_index"])

    for (arm, subject_id, _session_id, _level_id), conv in ordered.groupby(
        ["arm", "subject_id", "session_id", "level_id"], sort=False
    ):
        key = (str(arm), str(subject_id))
        if key not in unit_raw:
            unit_raw[key] = np.zeros(len(pairs), dtype=float)
        mat = conv[code_cols].to_numpy(dtype=int)
        n_lines = mat.shape[0]
        for idx in range(n_lines):
            start = max(0, idx - window_size + 1)
            window_union = (mat[start : idx + 1].sum(axis=0) > 0).astype(int)
            current_line = mat[idx]
            for p_idx, (c1, c2) in enumerate(pairs):
                # Standard ENA stanza connection: current line activates c1 or c2 while partner is in window
                i1 = code_cols.index(c1)
                i2 = code_cols.index(c2)
                if (current_line[i1] == 1 and window_union[i2] == 1) or (
                    current_line[i2] == 1 and window_union[i1] == 1
                ):
                    unit_raw[key][p_idx] += 1.0

    # Sphere-normalize per unit (standard rENA normalization)
    by_arm_vecs: dict[str, list[np.ndarray]] = defaultdict(list)
    ordered_unit_arms: list[str] = []
    ordered_unit_vecs: list[np.ndarray] = []
    for (arm, _subj), vec in sorted(unit_raw.items()):
        norm = float(np.linalg.norm(vec))
        norm_vec = vec / norm if norm > 1e-12 else vec
        by_arm_vecs[arm].append(norm_vec)
        ordered_unit_arms.append(arm)
        ordered_unit_vecs.append(norm_vec)

    # Individual-unit SVD1/SVD2 projection & statistical group tests (centered L2 vectors)
    svd_analysis: dict[str, Any] = {}
    if len(ordered_unit_vecs) >= 3 and len(pairs) >= 2:
        mat_x = np.vstack(ordered_unit_vecs)
        x_centered = mat_x - mat_x.mean(axis=0, keepdims=True)
        u_mat, s_vals, _vt = np.linalg.svd(x_centered, full_matrices=False)
        total_ss = float(np.sum(s_vals**2))
        var_explained = [
            round4(float((s_vals[i] ** 2) / total_ss)) if total_ss > 1e-12 and i < len(s_vals) else 0.0
            for i in range(2)
        ]
        coords = u_mat[:, :2] * s_vals[:2]
        arm_arr = np.asarray(ordered_unit_arms)
        by_arm_svd: dict[str, dict[str, float]] = {}
        for arm in ARMS_ORDERED:
            mask = arm_arr == arm
            sub_coords = coords[mask]
            if len(sub_coords) > 0:
                by_arm_svd[arm] = {
                    "n": int(len(sub_coords)),
                    "svd1_mean": round4(float(np.mean(sub_coords[:, 0]))),
                    "svd1_sd": round4(float(np.std(sub_coords[:, 0], ddof=1))) if len(sub_coords) > 1 else 0.0,
                    "svd2_mean": round4(float(np.mean(sub_coords[:, 1]))),
                    "svd2_sd": round4(float(np.std(sub_coords[:, 1], ddof=1))) if len(sub_coords) > 1 else 0.0,
                }

        llm_vs_ctrl_svd: dict[str, dict[str, float]] = {}
        llm_mask = arm_arr == "llm_adaptive"
        ctrl_mask = arm_arr == "control"
        if int(np.sum(llm_mask)) >= 2 and int(np.sum(ctrl_mask)) >= 2:
            for dim_idx, dim_name in enumerate(["svd1", "svd2"]):
                v_llm = coords[llm_mask, dim_idx]
                v_ctrl = coords[ctrl_mask, dim_idx]
                t_stat, t_p = stats.ttest_ind(v_llm, v_ctrl, equal_var=False)
                u_stat, u_p = stats.mannwhitneyu(v_llm, v_ctrl, alternative="two-sided")
                g_val = hedges_g(v_llm, v_ctrl)
                llm_vs_ctrl_svd[dim_name] = {
                    "mean_diff": round4(float(np.mean(v_llm) - np.mean(v_ctrl))),
                    "welch_t": round4(float(t_stat)),
                    "welch_p": float(f"{float(t_p):.3e}"),
                    "mann_whitney_u": round4(float(u_stat)),
                    "mann_whitney_p": float(f"{float(u_p):.3e}"),
                    "hedges_g": round4(g_val),
                }

        svd_analysis = {
            "variance_explained": {"svd1": var_explained[0], "svd2": var_explained[1]},
            "by_arm": by_arm_svd,
            "llm_adaptive_vs_control": llm_vs_ctrl_svd,
        }

    arm_means: dict[str, dict[str, float]] = {}
    arm_mean_arrays: dict[str, np.ndarray] = {}
    for arm in ARMS_ORDERED:
        arr = np.vstack(by_arm_vecs[arm]) if by_arm_vecs[arm] else np.zeros((1, len(pairs)))
        mean_vec = arr.mean(axis=0)
        arm_mean_arrays[arm] = mean_vec
        arm_means[arm] = {
            lbl: round4(float(val)) for lbl, val in zip(pair_labels, mean_vec, strict=True) if val > 0
        }

    def top_contrasts(arm_a: str, arm_b: str, top_k: int = 8) -> list[dict[str, Any]]:
        diffs = arm_mean_arrays[arm_a] - arm_mean_arrays[arm_b]
        rows = [
            {
                "code_pair": lbl,
                f"{arm_a}_weight": round4(float(arm_mean_arrays[arm_a][i])),
                f"{arm_b}_weight": round4(float(arm_mean_arrays[arm_b][i])),
                "diff": round4(float(diffs[i])),
            }
            for i, lbl in enumerate(pair_labels)
            if abs(float(diffs[i])) > 1e-4
        ]
        rows.sort(key=lambda r: abs(r["diff"]), reverse=True)
        return rows[:top_k]

    return {
        "window_size": window_size,
        "codebook": code_cols,
        "unit_count": len(unit_raw),
        "arm_mean_normalized_weights": arm_means,
        "svd_group_tests": svd_analysis,
        "contrasts": {
            "llm_adaptive_minus_control": top_contrasts("llm_adaptive", "control"),
            "static_hint_minus_control": top_contrasts("static_hint", "control"),
            "llm_adaptive_minus_static_hint": top_contrasts("llm_adaptive", "static_hint"),
        },
    }


def validate_interop_files(dataset_dir: Path, expected_event_count: int) -> dict[str, Any]:
    """Validates OpenGameData JSONL, canonical 12-column OpenGameData TSV, and xAPI-SG JSON schemas."""
    ogd_path = dataset_dir / "opengamedata.jsonl"
    ogd_tsv_path = dataset_dir / "opengamedata.tsv"
    xapi_path = dataset_dir / "xapi_sg.json"

    ogd_tsv_expected_headers = [
        "session_id",
        "app_id",
        "app_version",
        "log_version",
        "user_id",
        "timestamp",
        "client_time",
        "offset",
        "event_name",
        "event_sequence_index",
        "event_data",
        "game_state",
    ]
    tsv_lines = [line for line in ogd_tsv_path.read_text(encoding="utf-8").splitlines() if line.strip()]
    tsv_headers = tsv_lines[0].split("\t") if tsv_lines else []
    tsv_data_rows = tsv_lines[1:]
    tsv_bad_cols = 0
    tsv_bad_users = 0
    tsv_raw_response_leaks = 0
    tsv_bad_json = 0
    for row_line in tsv_data_rows:
        cols = row_line.split("\t")
        if len(cols) != 12:
            tsv_bad_cols += 1
            continue
        if not SUBJ_RE.match(cols[4]):
            tsv_bad_users += 1
        try:
            ed = json.loads(cols[10])
            json.loads(cols[11])
            if isinstance(ed, dict) and isinstance(ed.get("scaffold_audit"), dict):
                if "rawResponse" in ed["scaffold_audit"]:
                    tsv_raw_response_leaks += 1
        except json.JSONDecodeError:
            tsv_bad_json += 1

    ogd_required = {
        "app_id",
        "app_version",
        "session_id",
        "user_id",
        "event_name",
        "timestamp",
        "event_sequence_index",
        "event_data",
        "game_state",
    }
    ogd_lines = [line for line in ogd_path.read_text(encoding="utf-8").splitlines() if line.strip()]
    ogd_missing_fields = 0
    ogd_bad_users = 0
    ogd_raw_response_leaks = 0
    ogd_scaffold_audits = 0

    for line in ogd_lines:
        rec = json.loads(line)
        if not ogd_required.issubset(rec.keys()):
            ogd_missing_fields += 1
        if not SUBJ_RE.match(str(rec.get("user_id", ""))):
            ogd_bad_users += 1
        ed = rec.get("event_data", {})
        if isinstance(ed, dict) and "scaffold_audit" in ed:
            ogd_scaffold_audits += 1
            if "rawResponse" in ed["scaffold_audit"]:
                ogd_raw_response_leaks += 1

    xapi_records = json.loads(xapi_path.read_text(encoding="utf-8"))
    xapi_bad_ids = 0
    xapi_bad_actors = 0
    xapi_mbox_leaks = 0
    xapi_missing_profile = 0
    for stmt in xapi_records:
        if not UUID_RE.match(str(stmt.get("id", ""))):
            xapi_bad_ids += 1
        actor = stmt.get("actor", {})
        if "mbox" in actor:
            xapi_mbox_leaks += 1
        acct_name = actor.get("account", {}).get("name", "")
        if not SUBJ_RE.match(str(acct_name)):
            xapi_bad_actors += 1
        cats = stmt.get("context", {}).get("contextActivities", {}).get("category", [])
        if not any(c.get("id") == XAPI_SG_PROFILE_IRI for c in cats):
            xapi_missing_profile += 1

    return {
        "opengamedata_jsonl": {
            "line_count": len(ogd_lines),
            "matches_manifest_event_count": len(ogd_lines) == expected_event_count,
            "missing_required_fields": ogd_missing_fields,
            "non_pseudonymized_users": ogd_bad_users,
            "raw_response_leaks": ogd_raw_response_leaks,
            "scaffold_audit_events": ogd_scaffold_audits,
            "valid": (
                len(ogd_lines) == expected_event_count
                and ogd_missing_fields == 0
                and ogd_bad_users == 0
                and ogd_raw_response_leaks == 0
            ),
        },
        "opengamedata_tsv": {
            "row_count": len(tsv_data_rows),
            "headers_valid": tsv_headers == ogd_tsv_expected_headers,
            "matches_manifest_event_count": len(tsv_data_rows) == expected_event_count,
            "malformed_column_rows": tsv_bad_cols,
            "non_pseudonymized_users": tsv_bad_users,
            "invalid_json_cells": tsv_bad_json,
            "raw_response_leaks": tsv_raw_response_leaks,
            "valid": (
                tsv_headers == ogd_tsv_expected_headers
                and len(tsv_data_rows) == expected_event_count
                and tsv_bad_cols == 0
                and tsv_bad_users == 0
                and tsv_bad_json == 0
                and tsv_raw_response_leaks == 0
            ),
        },
        "xapi_sg_json": {
            "statement_count": len(xapi_records),
            "matches_manifest_event_count": len(xapi_records) == expected_event_count,
            "invalid_uuids": xapi_bad_ids,
            "non_pseudonymized_actors": xapi_bad_actors,
            "mbox_pii_leaks": xapi_mbox_leaks,
            "missing_xapi_sg_profile": xapi_missing_profile,
            "valid": (
                len(xapi_records) == expected_event_count
                and xapi_bad_ids == 0
                and xapi_bad_actors == 0
                and xapi_mbox_leaks == 0
                and xapi_missing_profile == 0
            ),
        },
    }


def render_markdown_report(metrics: dict[str, Any]) -> str:
    m = metrics["manifest_check"]
    anc = metrics["ancova_knowledge"]
    fid = metrics["fidelity_audit"]
    lsa = metrics["lsa_analysis"]
    ena = metrics["ena_analysis"]
    interop = metrics["interop_validation"]

    lines: list[str] = [
        "# OpenDGBL-Kit Synthetic Benchmark Analysis Report (`sample-v0.1`)",
        "",
        "> **SYNTHETIC BENCHMARK NOTICE**: All results below were computed from `datasets/sample-v0.1`, a 100% synthetic benchmark dataset generated via OpenDGBL-Kit simulation (`seed = 20260301`, $N = 90$). These outputs validate statistical and behavioral pipeline reproducibility and do **not** represent empirical human-subject findings.",
        "",
        "## 1. Dataset, Manifest Parity & RCT Arm Balance",
        f"- **Sessions**: {m['session_count']} (`control`: {m['arm_counts']['control']}, `static_hint`: {m['arm_counts']['static_hint']}, `llm_adaptive`: {m['arm_counts']['llm_adaptive']})",
        f"- **Arm Balance Uniformity (Pearson $\\chi^2$)**: $\\chi^2({m['arm_balance_df']}) = {m['arm_balance_chi2']:.4f}$, $p = {m['arm_balance_p']:.4f}$ (`balanced = {m['arm_balance_ok']}`)",
        f"- **Timeline Events**: {m['event_count']} (manifest matches SPSS/OGD/xAPI: `{m['all_counts_aligned']}`)",
        f"- **Privacy Audit**: {m['pii_redactions']} synthetic PII instances scrubbed, {m['raw_responses_stripped']} `rawResponse` fields stripped, `0` PII remaining.",
        "",
        "## 2. Arm Descriptive Statistics & Knowledge ANCOVA",
        "",
        "| Arm | N | Pre Knowledge M (SD) | Post Knowledge M (SD) | Gain M (SD) | ANCOVA Adj. Mean (SE) | Accuracy M (SD) |",
        "| :--- | :---: | :---: | :---: | :---: | :---: | :---: |",
    ]

    for arm in ARMS_ORDERED:
        d = metrics["descriptives_by_arm"][arm]
        emm = anc["estimated_marginal_means"][arm]
        lines.append(
            f"| `{arm}` | {d['pre_knowledge']['n']} | "
            f"{d['pre_knowledge']['mean']:.2f} ({d['pre_knowledge']['sd']:.2f}) | "
            f"{d['post_knowledge']['mean']:.2f} ({d['post_knowledge']['sd']:.2f}) | "
            f"+{d['gain_knowledge']['mean']:.2f} ({d['gain_knowledge']['sd']:.2f}) | "
            f"{emm['adjusted_mean']:.2f} ({emm['se']:.2f}) | "
            f"{d['accuracy_rate']['mean']:.3f} ({d['accuracy_rate']['sd']:.3f}) |"
        )

    eff = anc["arm_effect"]
    assump = anc["assumptions"]
    lines.extend(
        [
            "",
            f"- **ANCOVA (`post_knowledge ~ C(arm) + pre_knowledge`)**: $F({eff['df1']}, {eff['df2']}) = {eff['F']:.2f}$, $p = {eff['p']:.3e}$, partial $\\eta^2 = {eff['partial_eta_sq']:.4f}$, adjusted $R^2 = {anc['r_squared_adj']:.4f}$.",
            f"- **Assumptions**: Homogeneity of regression slopes $F = {assump['homogeneity_of_slopes_F']:.2f}$ ($p = {assump['homogeneity_of_slopes_p']:.4f}$); Levene residual variance test $W = {assump['levene_W']:.2f}$ ($p = {assump['levene_p']:.4f}$).",
            "",
            "### Pairwise Contrasts (Hedges' $g$ & Holm–Bonferroni Correction)",
            "",
            "| Contrast | Gain Diff | ANCOVA Adj. Diff | Hedges' $g$ (Gain) | Hedges' $g$ (ANCOVA) | Welch $t$ | $p_{\\text{Holm}}$ |",
            "| :--- | :---: | :---: | :---: | :---: | :---: | :---: |",
        ]
    )
    for row in anc["pairwise_contrasts"]:
        lines.append(
            f"| `{row['contrast']}` | {row['mean_gain_diff']:+.2f} | {row['adjusted_post_diff']:+.2f} | "
            f"{row['hedges_g_gain']:+.3f} | {row['hedges_g_ancova']:+.3f} | {row['welch_t']:+.2f} | {row['p_holm']:.4f} |"
        )

    lines.extend(
        [
            "",
            "## 3. Intervention Fidelity Audit",
            "",
            "| Arm | Requests | Delivered | Suppressed | Spoiler Blocks | Fallbacks | Mean Latency (ms) | Scaffold Adoption Rate |",
            "| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |",
        ]
    )
    for arm in ARMS_ORDERED:
        a = fid["by_arm"][arm]
        adopt_stats = metrics["descriptives_by_arm"][arm].get("scaffold_adoption_rate", {})
        adopt_str = (
            f"{adopt_stats['mean'] * 100:.1f}% (n={adopt_stats['n']})"
            if adopt_stats.get("n", 0) > 0
            else "N/A (control)"
        )
        lines.append(
            f"| `{arm}` | {a['requests']} | {a['delivered']} | {a['suppressed']} | "
            f"{a['spoilerBlocks']} | {a['fallbacks']} | {a['meanLatencyMs']:.2f} | {adopt_str} |"
        )
    lines.extend(
        [
            "",
            f"- **Overall Arm Adherence**: `{fid['arm_adherence_rate'] * 100:.1f}%` (protocol deviations = `{fid['protocol_deviation_count']}`)",
            f"- **Spoiler Block Rate (`llm_adaptive`)**: `{fid['spoiler_block_rate'] * 100:.2f}%` ({fid['spoiler_block_count']} blocks); **Fallback Rate**: `{fid['fallback_rate'] * 100:.2f}%` ({fid['fallback_count']} fallbacks); **Offline Buffered Events**: `{fid['offline_buffered_count']}`.",
            f"- **SPSS vs. Manifest Fidelity Match**: `{fid['spss_matches_manifest']}` · Prompt/Model Drift: `{fid['prompt_drift']}` / `{fid['model_drift']}`.",
            "",
            "## 4. Lag-1 Sequential Analysis (Bakeman–Quera $z$-Scores & BH-FDR)",
            f"- **SDK Cross-Check**: Overall transitions = `{lsa['overall']['total_transitions']}` (exact match with SDK bundle: `{lsa['sdk_cross_check']['total_transitions_match']}`, max $|\\Delta z| = {lsa['sdk_cross_check']['max_abs_z_diff']:.6f}$, max $|\\Delta q_{{\\text{{FDR}}}}| = {lsa['sdk_cross_check']['max_abs_q_diff']:.6f}$, FDR-significant cells = `{lsa['overall']['fdr_significant_count']}`).",
            "",
            "| Arm | Top Positive Significant Transition ($z \\ge 1.96$) | Observed | Expected | $z$ | BH-FDR $q$ |",
            "| :--- | :--- | :---: | :---: | :---: | :---: |",
        ]
    )
    for arm in ARMS_ORDERED:
        positives = [c for c in lsa["by_arm"][arm]["significant_transitions"] if c["z_score"] >= 1.96]
        for cell in positives[:3]:
            lines.append(
                f"| `{arm}` | `{cell['given']} -> {cell['target']}` | {cell['observed']} | {cell['expected']:.2f} | +{cell['z_score']:.2f} | {cell['q_value_fdr']:.4f} |"
            )

    lag2 = lsa["lag2_collapsed"]
    lines.extend(
        [
            "",
            f"### Lag-2 Sequential Analysis (Consecutive Duplicates Collapsed)",
            f"- **Overall Lag-2 Transitions (Collapsed)**: `{lag2['overall']['total_transitions']}` (significant $|z| \\ge 1.96$: `{len(lag2['overall']['significant_transitions'])}`).",
            "",
            "| Arm | Top Lag-2 Collapsed Transition ($z \\ge 1.96$) | Observed | Expected | $z$ |",
            "| :--- | :--- | :---: | :---: | :---: |",
        ]
    )
    for arm in ARMS_ORDERED:
        positives_l2 = [
            c for c in lag2["by_arm"][arm]["significant_transitions"] if c["z_score"] >= 1.96
        ]
        for cell in positives_l2[:2]:
            lines.append(
                f"| `{arm}` | `{cell['given']} -> {cell['target']}` | {cell['observed']} | {cell['expected']:.2f} | +{cell['z_score']:.2f} |"
            )

    lines.extend(
        [
            "",
            "## 5. ENA Binary Stanza Co-occurrence Contrasts ($W = 4$, Sphere-Normalized)",
            "",
            "| Code Pair (`llm_adaptive` vs `control`) | `llm_adaptive` Mean | `control` Mean | Diff (`llm - ctrl`) |",
            "| :--- | :---: | :---: | :---: |",
        ]
    )
    for row in ena["contrasts"]["llm_adaptive_minus_control"][:6]:
        lines.append(
            f"| `{row['code_pair']}` | {row['llm_adaptive_weight']:.4f} | {row['control_weight']:.4f} | {row['diff']:+.4f} |"
        )

    svd = ena.get("svd_group_tests", {})
    if svd and svd.get("llm_adaptive_vs_control"):
        ve = svd["variance_explained"]
        lines.extend(
            [
                "",
                f"### ENA Unit-Level SVD Projection & Group Tests (SVD1 = {ve['svd1'] * 100:.1f}%, SVD2 = {ve['svd2'] * 100:.1f}% variance)",
                "",
                "| Arm | N | SVD1 M (SD) | SVD2 M (SD) |",
                "| :--- | :---: | :---: | :---: |",
            ]
        )
        for arm in ARMS_ORDERED:
            s_arm = svd["by_arm"].get(arm)
            if s_arm:
                lines.append(
                    f"| `{arm}` | {s_arm['n']} | {s_arm['svd1_mean']:+.4f} ({s_arm['svd1_sd']:.4f}) | {s_arm['svd2_mean']:+.4f} ({s_arm['svd2_sd']:.4f}) |"
                )
        lines.extend(
            [
                "",
                "| Dimension (`llm_adaptive` vs `control`) | Mean Diff | Welch $t$ ($p$) | Mann–Whitney $U$ ($p$) | Hedges' $g$ |",
                "| :--- | :---: | :---: | :---: | :---: |",
            ]
        )
        for dim_name in ["svd1", "svd2"]:
            d_res = svd["llm_adaptive_vs_control"][dim_name]
            lines.append(
                f"| `{dim_name.upper()}` | {d_res['mean_diff']:+.4f} | {d_res['welch_t']:+.2f} ({d_res['welch_p']:.3e}) | {d_res['mann_whitney_u']:.1f} ({d_res['mann_whitney_p']:.3e}) | {d_res['hedges_g']:+.3f} |"
            )

    lines.extend(
        [
            "",
            "## 6. Interoperability Schema Integrity (`OpenGameData` & `xAPI-SG`)",
            f"- **`opengamedata.jsonl`**: `{interop['opengamedata_jsonl']['line_count']}` lines, `valid = {interop['opengamedata_jsonl']['valid']}`, `raw_response_leaks = {interop['opengamedata_jsonl']['raw_response_leaks']}`, `scaffold_audit_events = {interop['opengamedata_jsonl']['scaffold_audit_events']}`.",
            f"- **`opengamedata.tsv`** (12-col `ogd-core`): `{interop['opengamedata_tsv']['row_count']}` rows, `headers_valid = {interop['opengamedata_tsv']['headers_valid']}`, `valid = {interop['opengamedata_tsv']['valid']}`, `raw_response_leaks = {interop['opengamedata_tsv']['raw_response_leaks']}`.",
            f"- **`xapi_sg.json`**: `{interop['xapi_sg_json']['statement_count']}` statements, `valid = {interop['xapi_sg_json']['valid']}`, `mbox_pii_leaks = {interop['xapi_sg_json']['mbox_pii_leaks']}`, `invalid_uuids = {interop['xapi_sg_json']['invalid_uuids']}`.",
            "",
        ]
    )
    return "\n".join(lines)


def main() -> None:
    script_dir = Path(__file__).resolve().parent
    default_dataset = script_dir.parent.parent / "datasets" / "sample-v0.1"
    default_output = script_dir / "outputs"

    parser = argparse.ArgumentParser(description="OpenDGBL-Kit Reproducible Python Analysis")
    parser.add_argument("--dataset-dir", type=Path, default=default_dataset)
    parser.add_argument("--output-dir", type=Path, default=default_output)
    args = parser.parse_args()

    dataset_dir: Path = args.dataset_dir
    output_dir: Path = args.output_dir
    output_dir.mkdir(parents=True, exist_ok=True)

    manifest = json.loads((dataset_dir / "manifest.json").read_text(encoding="utf-8"))
    bundle = json.loads((dataset_dir / "anonymized_bundle.json").read_text(encoding="utf-8"))
    spss_df = pd.read_csv(dataset_dir / "spss_wide.csv")
    lsa_df = pd.read_csv(dataset_dir / "lsa_sequence.csv")
    ena_df = pd.read_csv(dataset_dir / "ena_stanza.csv")

    # 1. Manifest parity & Pearson chi-square arm balance check
    interop = validate_interop_files(dataset_dir, int(manifest["eventCount"]))
    all_aligned = (
        len(spss_df) == int(manifest["sessionCount"])
        and interop["opengamedata_jsonl"]["matches_manifest_event_count"]
        and interop["opengamedata_tsv"]["matches_manifest_event_count"]
        and interop["xapi_sg_json"]["matches_manifest_event_count"]
    )
    arm_obs = [int(manifest["armCounts"].get(arm, 0)) for arm in ARMS_ORDERED]
    chi2_res = stats.chisquare(arm_obs)
    arm_balance_chi2 = round4(float(chi2_res.statistic))
    arm_balance_df = max(1, len(arm_obs) - 1)
    arm_balance_p = round4(float(chi2_res.pvalue))
    arm_balance_ok = bool(arm_balance_p >= 0.05)
    manifest_integrity_summary = manifest.get("integritySummary")

    # 2. Descriptives & ANCOVA
    descriptives = compute_descriptives(spss_df)
    ancova_knowledge = run_ancova(spss_df, "post_knowledge", "pre_knowledge", "gain_knowledge")
    ancova_efficacy = run_ancova(
        spss_df, "post_self_efficacy", "pre_self_efficacy", "gain_self_efficacy"
    )

    # One-way ANOVA for extraneous cognitive load
    load_groups = [
        spss_df.loc[spss_df["arm"] == arm, "post_cognitive_load_extraneous"].dropna().to_numpy()
        for arm in ARMS_ORDERED
    ]
    load_f, load_p = stats.f_oneway(*load_groups)

    # 3. Fidelity audit cross-check
    fid_manifest = manifest["fidelitySummary"]
    spss_matches_manifest = (
        int(spss_df["scaffold_requests"].sum()) == int(fid_manifest["totalScaffoldRequests"])
        and int(spss_df["spoiler_blocks"].sum()) == int(fid_manifest["spoilerBlockCount"])
        and int(spss_df["fallback_count"].sum()) == int(fid_manifest["fallbackCount"])
    )
    fidelity_audit = {
        "arm_adherence_rate": fid_manifest["armAdherenceRate"],
        "protocol_deviation_count": fid_manifest["protocolDeviationCount"],
        "spoiler_block_count": fid_manifest["spoilerBlockCount"],
        "spoiler_block_rate": fid_manifest["spoilerBlockRate"],
        "fallback_count": fid_manifest["fallbackCount"],
        "fallback_rate": fid_manifest["fallbackRate"],
        "offline_buffered_count": fid_manifest["offlineBufferedCount"],
        "mean_latency_ms": fid_manifest["meanLatencyMs"],
        "prompt_drift": fid_manifest["promptVersionDriftDetected"],
        "model_drift": fid_manifest["modelVersionDriftDetected"],
        "spss_matches_manifest": spss_matches_manifest,
        "by_arm": fid_manifest["byArm"],
    }

    # 4. LSA (Lag-1 SDK cross-check + Lag-2 consecutive-duplicate collapsed)
    all_codes = sorted(lsa_df["code"].dropna().unique().tolist())
    lsa_overall = compute_lsa_bakeman_quera(lsa_df, all_codes, lag=1, collapse_duplicates=False)
    lsa_by_arm = {
        arm: compute_lsa_bakeman_quera(
            lsa_df[lsa_df["arm"] == arm], all_codes, lag=1, collapse_duplicates=False
        )
        for arm in ARMS_ORDERED
    }
    lsa_lag2_overall = compute_lsa_bakeman_quera(lsa_df, all_codes, lag=2, collapse_duplicates=True)
    lsa_lag2_by_arm = {
        arm: compute_lsa_bakeman_quera(
            lsa_df[lsa_df["arm"] == arm], all_codes, lag=2, collapse_duplicates=True
        )
        for arm in ARMS_ORDERED
    }
    sdk_tm = bundle["exports"]["lsa"]["transitionMatrix"]
    max_z_diff = 0.0
    sdk_raw_ps: list[tuple[str, str, float]] = []
    for g in all_codes:
        for t in all_codes:
            py_z = lsa_overall["z_scores"][g][t]
            sdk_z = float(sdk_tm["zScores"][g][t])
            max_z_diff = max(max_z_diff, abs(py_z - sdk_z))
            sdk_raw_ps.append((g, t, float(2.0 * stats.norm.sf(abs(sdk_z)))))

    sdk_sig_cells = sdk_tm.get("significantTransitions", [])
    sdk_has_fdr_fields = len(sdk_sig_cells) > 0 and all("qValueFdr" in c for c in sdk_sig_cells)
    max_q_diff = 0.0
    if sdk_has_fdr_fields:
        for cell in sdk_sig_cells:
            py_q = lsa_overall["q_values_fdr"][cell["given"]][cell["target"]]
            max_q_diff = max(max_q_diff, abs(py_q - float(cell["qValueFdr"])))
    elif sdk_raw_ps:
        sdk_bh_qs = stats.false_discovery_control(
            np.asarray([item[2] for item in sdk_raw_ps], dtype=float), method="bh"
        )
        for (g, t, _), sdk_q in zip(sdk_raw_ps, sdk_bh_qs, strict=True):
            py_q = lsa_overall["q_values_fdr"][g][t]
            max_q_diff = max(max_q_diff, abs(py_q - round(float(sdk_q), 6)))

    lsa_analysis = {
        "overall": {
            "codes": all_codes,
            "total_transitions": lsa_overall["total_transitions"],
            "fdr_alpha": lsa_overall["fdr_alpha"],
            "fdr_significant_count": len(lsa_overall["fdr_significant_transitions"]),
            "significant_transitions": lsa_overall["significant_transitions"][:15],
        },
        "by_arm": {
            arm: {
                "total_transitions": lsa_by_arm[arm]["total_transitions"],
                "fdr_significant_count": len(lsa_by_arm[arm]["fdr_significant_transitions"]),
                "significant_transitions": lsa_by_arm[arm]["significant_transitions"][:10],
            }
            for arm in ARMS_ORDERED
        },
        "lag2_collapsed": {
            "lag": 2,
            "collapse_duplicates": True,
            "overall": {
                "total_transitions": lsa_lag2_overall["total_transitions"],
                "fdr_significant_count": len(lsa_lag2_overall["fdr_significant_transitions"]),
                "significant_transitions": lsa_lag2_overall["significant_transitions"][:15],
            },
            "by_arm": {
                arm: {
                    "total_transitions": lsa_lag2_by_arm[arm]["total_transitions"],
                    "fdr_significant_count": len(lsa_lag2_by_arm[arm]["fdr_significant_transitions"]),
                    "significant_transitions": lsa_lag2_by_arm[arm]["significant_transitions"][:10],
                }
                for arm in ARMS_ORDERED
            },
        },
        "sdk_cross_check": {
            "total_transitions_match": lsa_overall["total_transitions"]
            == int(sdk_tm["totalTransitions"]),
            "max_abs_z_diff": round(max_z_diff, 6),
            "max_abs_q_diff": round(max_q_diff, 6),
            "sdk_bundle_has_fdr_fields": sdk_has_fdr_fields,
        },
    }

    # Psychometric self-test for reusable Cronbach's alpha utility
    alpha_perfect = compute_cronbach_alpha(
        np.array([[1, 1, 1], [2, 2, 2], [3, 3, 3], [4, 4, 4]], dtype=float)
    )
    alpha_realistic = compute_cronbach_alpha(
        np.array(
            [
                [4, 5, 4, 4],
                [2, 2, 3, 2],
                [5, 5, 4, 5],
                [1, 2, 1, 2],
                [3, 3, 4, 3],
                [4, 4, 5, 4],
            ],
            dtype=float,
        )
    )
    assert abs(alpha_perfect - 1.0) < 1e-9, f"Expected Cronbach alpha=1.0, got {alpha_perfect}"
    assert 0.85 < alpha_realistic < 0.99, f"Unexpected realistic Cronbach alpha: {alpha_realistic}"

    # 5. ENA co-occurrence network contrasts
    ena_analysis = compute_ena_cooccurrence(ena_df, window_size=4)

    summary_metrics = {
        "dataset_type": "synthetic_benchmark",
        "synthetic_notice": manifest.get("syntheticNotice", "Synthetic benchmark dataset."),
        "manifest_check": {
            "study_id": manifest["studyIds"][0],
            "session_count": manifest["sessionCount"],
            "event_count": manifest["eventCount"],
            "arm_counts": manifest["armCounts"],
            "arm_balance_chi2": arm_balance_chi2,
            "arm_balance_df": arm_balance_df,
            "arm_balance_p": arm_balance_p,
            "arm_balance_ok": arm_balance_ok,
            "manifest_integrity_summary": manifest_integrity_summary,
            "pii_redactions": manifest["piiRedactionCount"],
            "raw_responses_stripped": manifest["rawResponsesStripped"],
            "all_counts_aligned": all_aligned,
        },
        "descriptives_by_arm": descriptives,
        "ancova_knowledge": ancova_knowledge,
        "ancova_self_efficacy": ancova_efficacy,
        "anova_extraneous_load": {
            "F": round4(float(load_f)),
            "p": float(f"{float(load_p):.3e}"),
        },
        "fidelity_audit": fidelity_audit,
        "lsa_analysis": lsa_analysis,
        "ena_analysis": ena_analysis,
        "psychometric_utilities": {
            "cronbach_alpha_selftest_perfect": round4(alpha_perfect),
            "cronbach_alpha_selftest_realistic": round4(alpha_realistic),
        },
        "interop_validation": interop,
    }

    # Sanity assertions so CI/verification fails loudly on any discrepancy
    assert all_aligned, "Manifest counts did not align with exported artifacts."
    assert spss_matches_manifest, "SPSS fidelity sums did not match manifest.json."
    assert lsa_analysis["sdk_cross_check"]["total_transitions_match"], "LSA transition count mismatch vs SDK."
    assert lsa_analysis["sdk_cross_check"]["max_abs_z_diff"] < 1e-3, "LSA z-score mismatch vs SDK."
    assert lsa_analysis["sdk_cross_check"]["max_abs_q_diff"] < 1e-4, "LSA BH-FDR q-value mismatch vs SDK."
    assert interop["opengamedata_jsonl"]["valid"], "OpenGameData JSONL schema check failed."
    assert interop["opengamedata_tsv"]["valid"], "OpenGameData TSV schema check failed."
    assert interop["xapi_sg_json"]["valid"], "xAPI-SG JSON schema check failed."

    (output_dir / "summary_metrics.json").write_text(
        json.dumps(summary_metrics, indent=2) + "\n", encoding="utf-8"
    )
    (output_dir / "summary_report.md").write_text(
        render_markdown_report(summary_metrics), encoding="utf-8"
    )

    print(
        json.dumps(
            {
                "status": "OK",
                "output_report": str(output_dir / "summary_report.md"),
                "ancova_F": ancova_knowledge["arm_effect"]["F"],
                "ancova_partial_eta_sq": ancova_knowledge["arm_effect"]["partial_eta_sq"],
                "arm_balance_chi2": arm_balance_chi2,
                "arm_balance_p": arm_balance_p,
                "lsa_max_abs_z_diff_vs_sdk": lsa_analysis["sdk_cross_check"]["max_abs_z_diff"],
                "lsa_max_abs_q_diff_vs_sdk": lsa_analysis["sdk_cross_check"]["max_abs_q_diff"],
                "lsa_fdr_significant_count": lsa_analysis["overall"]["fdr_significant_count"],
                "lsa_lag2_collapsed_transitions": lsa_lag2_overall["total_transitions"],
                "ena_svd1_hedges_g": ena_analysis.get("svd_group_tests", {})
                .get("llm_adaptive_vs_control", {})
                .get("svd1", {})
                .get("hedges_g"),
                "cronbach_alpha_selftest": round4(alpha_realistic),
                "ogd_valid": interop["opengamedata_jsonl"]["valid"],
                "ogd_tsv_valid": interop["opengamedata_tsv"]["valid"],
                "xapi_valid": interop["xapi_sg_json"]["valid"],
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
