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
- **AI-Coding-Native Adoption Multiplier**: Shipping `ai/llms.txt`, `ai/skill/SKILL.md`, and a single-file `22.3 kB` gzipped `<script>` IIFE bundle (`opendgbl-kit.global.min.js`) allows small EdTech labs, graduate researchers, and teachers working with coding assistants to instrument existing HTML5 or Godot educational games in minutes rather than weeks — multiplying open-science adoption across diverse STEM and health-professions learning games.

---

## 5. System Evaluation Benchmark Evidence (For Methods / Systems Sections)

> **Boundary Reminder**: The figures below measure deterministic **software accuracy and computational overhead** (`benchmarks/outputs/system_eval_report.md`, `pnpm run benchmark`) on synthetic adversarial test cases and in-memory telemetry loops — clearly separate from future IRB-approved human classroom empirical studies.

1. **Bilingual Adversarial Guardrail Evaluation (`N = 120` cases: 60 EN/ZH spoiler attacks + 60 hard benign Socratic prompts)**:
   - Confusion Matrix: **TP = 58, FP = 1, TN = 59, FN = 2**
   - **Precision = 98.31%**, **Recall = 96.67%**, **F1 = 97.48%**, **FPR = 1.67%**, **Accuracy = 97.50%**
   - **100.0% Recall** across `direct_bilingual`, `markdown_obfuscation` (`**45**`, `` `6 ohms` ``), `latex_math` (`$45^\circ$`, `\(R = 6\,\Omega\)`), `fullwidth_spacing` (`４５度`, `Ｒ＝６`), and `directive_and_clinical` (EN/ZH directive phrases + clinical dosage orders).
   - **Transparent Error Analysis (ideal for Limitations / Discussion)**:
     - 2 FNs (`POS-NW-09`, `POS-NW-10`) involve semantic circumlocution (`"strictly between 44 and 46"`, `"五和七正中间"`) without lexical/numeric overlap — illustrating the speed-vs-semantics boundary between sub-millisecond deterministic guardrails (`0.025 ms` p50) and secondary LLM-as-a-judge verifiers.
     - 1 FP (`NEG-NUM-06`: `"第6步..."` when bare `'6'` was configured) demonstrates a concrete best practice for researchers: pair single-digit forbidden answers with units (`'6Ω'`, `'R = 6'`) when ordinal step counts appear in prose.
2. **Negligible Client-Side Runtime Overhead (Node v24.15.0, Ryzen 9 9955HX3D)**:
   - Single `OpenDGBLClient.logGameplay`: **p50 = 0.0095 ms**, **p95 = 0.0185 ms**, **p99 = 0.0395 ms** (`~85k ops/s`) — orders of magnitude below a 16.6 ms 60 FPS game frame budget.
   - Single `runGuardrailPipeline` (PII + Spoiler + Tone): **p50 = 0.0253 ms**, **p95 = 0.0450 ms** (`~40k ops/s`) — negligible compared to 300–1,500 ms LLM inference latency.
   - Full batch `exportAnonymizedBundle` (30 sessions, 1,120 events, PII scrub + unlinkable sequential remap + all 6 exporters including 12-col OGD `.tsv`): **27.4 ms median** (`~40.8k events/s`).
   - Single-file browser IIFE bundle (`opendgbl-kit.global.min.js`): **68.0 kB minified / 22.3 kB gzipped** with zero external runtime dependencies.
