# Clinical Pharmacy Serious-Game Adapter (`@opendgbl/pharmacy-adapter`)

Minimal (<100 LOC) headless adapter demonstrating how OpenDGBL-Kit generalizes beyond K-12 STEM into **clinical pharmacy / rational prescribing serious games** (dosage verification, drug–drug contraindication screening, and medical-privacy-safe GenAI tutoring).

## What This Adapter Demonstrates
1. **Clinical Behavior Codebook (`CLINICAL_CODING_MAP`)**: Maps `patient_chart_open`, `contraindication_check`, `prescription_submit`, `adverse_event`, `case_resolved`, and scaffolding events directly into LSA/ENA analytical codes (`INFO_GATHER`, `SAFETY_CHECK`, `PRESCRIBE_DECISION`, `GUIDELINE_SCAFFOLD`, `SPOILER_FALLBACK`).
2. **Clinical Spoiler Guardrail (`CLINICAL_SPOILER_PATTERNS`)**: Intercepts AI tutor responses that leak concrete prescribing orders (e.g., `"prescribe 500 mg ..."`) or exact forbidden drug/dose strings and automatically falls back to an evidence-based clinical reasoning prompt while logging `fidelity: fallback_triggered`.
3. **Medical Privacy Extension (`CLINICAL_PII_RULES`)**: Extends OpenDGBL-Kit's built-in PII scrubbers with custom rules for Medical Record Numbers (`MRN-...`, `病历号：...`) and explicitly labeled patient names (`Patient: ...`, `患者：...`), verified to leave `0 PII remaining` upon `exportAnonymizedBundle()`.

## Run Tests
```bash
pnpm --filter @opendgbl/pharmacy-adapter test
```
