# River Basin Council · Narrative Dilemma Adapter (`@opendgbl/narrative-dilemma-adapter`)

A `< 120 LOC` headless TypeScript adapter demonstrating how **OpenDGBL-Kit** generalizes beyond STEM numeric puzzles to **open-ended civic/ethics role-play games** with no single ground-truth numeric answer.

## What It Demonstrates
- **Open-Ended Deliberation Codebook (`NARRATIVE_CODING_MAP`)**: Automatically tags `view_stakeholder` (`EXPLORE_PERSPECTIVE`), `compare_tradeoff` (`WEIGH_TRADEOFF`), `submit_rationale` (`JUSTIFY_CHOICE`), `revise_policy` (`REVISE_STANCE`), `scaffold_delivered` (`SCAFFOLD_USE`), and `scaffold_blocked` (`SCAFFOLD_GUARDRAIL_FALLBACK`).
- **Role-Break & Premature-Moralizing Guardrail (`createNarrativeRoleAndNeutralityGuardrail`)**: Operates with zero `forbiddenAnswers`, intercepting out-of-character AI admissions (`"as an AI language model"`, `"作为大语言模型"`) and prescriptive moral takeovers (`"the only ethical choice is"`, `"你必须选择"`) and falling back to an in-character reflective question.
- **Bidirectional ICR Qualitative Coding Round-Trip**: Verified end-to-end with `exportCodingWorksheetCSV` → human/AI adjudication → `mergeAdjudicatedCodes` → `computeENAAdjacencyMatrix`.

## Run Tests

```bash
pnpm --filter @opendgbl/narrative-dilemma-adapter test
```
