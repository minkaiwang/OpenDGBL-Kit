# OpenDGBL-Kit · Academic Submission & Funding Blueprint

> **Academic Integrity Statement**: All numerical metrics currently in this repository (e.g., `analysis/python/outputs/summary_report.md`, ANCOVA $F(2,86)=88.61$, partial $\eta^2=0.6733$, 9 spoiler blocks across 69 `llm_adaptive` requests) originate strictly from the deterministic **Synthetic Benchmark Dataset** [`datasets/sample-v0.1`](../datasets/sample-v0.1/DATASET_CARD.md) (`seed = 20260301`, $N = 90$). **Do not present synthetic benchmark figures as empirical human-participant findings.** Replace `datasets/sample-v0.1` with IRB-approved human study data following Section 3 before submitting empirical claims.

---

## 1. Target Journal & Venue Positioning Matrix

| Target Venue | Primary Positioning | Core OpenDGBL-Kit Selling Points | Empirical Evidence Required | Recommended Contribution Framing |
| :--- | :--- | :--- | :--- | :--- |
| **IEEE Transactions on Games (ToG)** | Architecture + Systems Paper for AI-Enabled Educational Games | Unified gameplay + GenAI scaffolding timeline, real-time spoiler guardrail & deterministic fallback, zero-backend classroom resilience, Godot 4 / HTML5 interoperability, OpenGameData & xAPI-SG adapters | System evaluation (overhead, offline resilience, guardrail recall/precision) + at least 1 real classroom or user-study deployment | *OpenDGBL-Kit: A Local-First Telemetry and Guardrailed GenAI Scaffolding Architecture for Educational Game Experiments* |
| **Behavior Research Methods (BRM)** | Open-Source Research Instrumentation & Reproducible Methodology | Permuted block randomization, client-side pseudonymization & audited PII scrubbing (`0 PII remaining`), exact Bakeman–Quera lag-1 LSA + structural-zero IPF, `rENA`-ready stanza exporter, Python/R reproducibility parity | End-to-end methodological validation (synthetic DGP recovery + real classroom pilot showing SPSS/LSA/ENA workflow latency reduction) | *OpenDGBL-Kit: An Open-Source, Zero-Backend Browser Toolkit for Reproducible Experimental DGBL Studies in the Generative AI Era* |
| **Computers & Education (C&E)** | Full Empirical 3-Arm Classroom RCT + Intervention Fidelity Study | Using OpenDGBL-Kit to run an authentic 3-arm RCT (`control` vs `static_hint` vs `llm_adaptive`) linking knowledge gains (ANCOVA), sequential inquiry patterns (LSA), epistemic networks (ENA), and **AI intervention fidelity** (spoiler block rates, scaffold adoption) | Full IRB-approved classroom RCT (recommended $N \ge 90$–$150$ across 3 arms, pre/post/delayed tests, real learner logs) | Empirical paper citing OpenDGBL-Kit as open-source methodological infrastructure |
| **SoftwareX** (+ **Scientific Data** companion) | Peer-Reviewed Software Paper (+ Data Descriptor for real de-identified dataset) | Zero runtime deps, strict TypeScript contracts, multi-domain generality (STEM *Photon Lab* + <100 LOC *Clinical Pharmacy* adapter), AI-Coding-Native `llms.txt` / Skill, live same-origin GitHub Pages demo + inspector | Verified software reproducibility (CI passing, Zenodo archived release, synthetic benchmark + optional real open dataset in *Scientific Data*) | Short, high-impact software citation anchor enabling downstream citations from all empirical papers |

---

## 2. Double-Anonymous Review Packaging Checklist

When preparing a double-blind repository snapshot (e.g., for **IEEE ToG**, **C&E**, or uploading to `anonymous.4open.science`), create a clean **detached export copy** (never rewrite `main` history) and strip/scrub the following exact items:

| File / Artifact | Exact Fields / Content to Anonymize or Exclude |
| :--- | :--- |
| `CITATION.cff` | Remove or replace author name (`Minkai Wang`), ORCID (`0009-0003-9591-1076`), affiliation (`Zhejiang University`), and repository URL with `[ANONYMIZED FOR REVIEW]`. |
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
- **Zero-Cost Offline Scalability**: Pure browser IndexedDB persistence (`< 30 kB` gzipped SDK/inspector footprint, zero runtime dependencies) works reliably on constrained school Chromebooks and intermittent classroom Wi-Fi.
- **AI-Coding-Native Adoption Multiplier**: Shipping `ai/llms.txt` and `ai/skill/SKILL.md` allows small EdTech labs, graduate researchers, and teachers working with coding assistants to instrument existing HTML5 or Godot educational games in minutes rather than weeks — multiplying open-science adoption across diverse STEM and health-professions learning games.
