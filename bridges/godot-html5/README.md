# Godot 4 HTML5 Bridge for OpenDGBL-Kit (v0.4.0)

Lightweight `JavaScriptBridge` adapter that connects Godot 4.x Web (HTML5) educational games to `OpenDGBL-Kit` (`@opendgbl/core`, `@opendgbl/scaffold`, `@opendgbl/exporters`) with zero backend required.

## Files
- `OpenDGBLBridge.gd` — Godot 4 Autoload singleton wrapping `JavaScriptBridge`. Safely falls back to mock preview signals when running inside the Desktop Editor (`!OS.has_feature("web")`).
- `opendgbl-host.js` — Browser ESM glue script mounting `window.OpenDGBL` over browser IndexedDB (`opendgbl_kit_v1` with automatic runtime failover), Web Crypto SHA-256 pseudonymization (`pseudonymization: 'sha256'`), browser lifecycle auto-flush (`attachBrowserLifecycleHandlers()` + `createLocalStorageSyncStateStore()`), offline balanced rosters, multi-turn 3-arm scaffolding with budget/cooldown caps and bilingual anti-bypass spoiler guardrails, plus PII-scrubbed anonymized bundle & OpenGameData `.tsv` downloads.

## Setup (3 Steps)

### 1. Bundle the Host Glue Script
Create a tiny entry file in your web export folder (bundled via Vite or esbuild):

```js
import { parseRosterCSV } from '@opendgbl/core';
import { mountOpenDGBLGodotHost } from './opendgbl-host.js';

const roster = parseRosterCSV('code,arm\nP01,control\nP02,static_hint\nP03,llm_adaptive');

mountOpenDGBLGodotHost({
  studyId: 'my-godot-rct-2026',
  subjectSalt: 'private-classroom-salt-2026', // Never reuse public studyId in real studies
  pseudonymization: 'sha256', // Web Crypto SHA-256 subject pseudonyms (default in v0.4.0)
  gameId: 'herbs-and-prescriptions',
  gameVersion: '1.0.0',
  arms: ['control', 'static_hint', 'llm_adaptive'],
  roster, // Optional offline classroom balanced entry-code roster
  maxHistoryTurns: 6,
  maxScaffoldsPerLevel: 4,
  maxScaffoldsPerSession: 10,
  cooldownMs: 3000,
  codingMap: {
    parameter_adjust: ['MANIPULATE'],
    attempt_submit: ['HYPOTHESIS_TEST'],
    puzzle_solved: ['SOLVE'],
    scaffold_delivered: ['SCAFFOLD_USE'],
    scaffold_blocked: ['SCAFFOLD_FALLBACK'],
  },
  hintBank: {
    level_1: [
      { level: 1, text: 'Compare the contraindications before adjusting dosage.' },
      { level: 2, text: 'Check whether two ingredients share an antagonistic property.' },
    ],
  },
});
```

### 2. Include It in Godot's HTML5 Export Template
In Godot 4: **Project → Export → Web → HTML → Head Include**:

```html
<script type="module" src="./opendgbl-bundle.js"></script>
```

### 3. Register Autoload & Call from GDScript
1. Copy `OpenDGBLBridge.gd` into your Godot project (e.g., `res://addons/opendgbl/OpenDGBLBridge.gd`).
2. Add it under **Project → Project Settings → Autoload** with node name `OpenDGBL`.
3. Call it from any scene:

```gdscript
func _ready() -> void:
	OpenDGBL.session_started.connect(_on_session_started)
	OpenDGBL.scaffold_received.connect(_on_scaffold_received)
	OpenDGBL.start_session("P03", "", {"class": "8A"})
	OpenDGBL.log_survey("pre", "domain_knowledge", {"score": 55})

func _on_attempt_submitted(correct: bool, choice: String) -> void:
	OpenDGBL.log_gameplay("attempt_submit", {"correct": correct, "choice": choice}, "level_1", "L1")

func _on_hint_button_pressed(question: String) -> void:
	OpenDGBL.request_scaffold(
		"level_1",
		question,
		{"attempts": 2},
		["ephedra", "42"], # forbidden direct answers caught by spoiler guardrail
		"L1"
	)

func _on_scaffold_received(result: Dictionary) -> void:
	if result.get("rateLimited", false):
		$HintLabel.text = str(result.get("response", ""))
		return
	if result.get("delivered", false):
		$HintLabel.text = str(result.get("response", ""))
		# Later, when learner applies the hint:
		OpenDGBL.record_scaffold_adoption(str(result.get("requestId", "")), true, "level_1")

func _on_session_started(session: Dictionary) -> void:
	print("OpenDGBL session ready, arm=", session.get("arm"))

func _on_teacher_export_hotkey() -> void:
	# Export unlinkable sequential P001..P0N IDs across all research formats
	OpenDGBL.download_anonymized_bundle("study_bundle.json", "sequential")
	OpenDGBL.download_opengamedata_tsv("study_ogd.tsv", "sequential")
```

## Method Parity (`OpenDGBLBridge.gd` ↔ `window.OpenDGBL`)
- `start_session` ↔ `startSession`
- `resume_session` ↔ `resumeSession` (automatically hydrates multi-turn history & hint budgets)
- `end_session` ↔ `endSession`
- `log_gameplay` ↔ `logGameplay`
- `log_survey` ↔ `logSurvey`
- `request_scaffold` ↔ `requestScaffold`
- `record_scaffold_adoption` ↔ `recordScaffoldAdoption`
- `download_anonymized_bundle(filename, re_pseudonymize)` ↔ `downloadAnonymizedBundle(filename, rePseudonymizeOnExport)`
- `download_opengamedata_tsv(filename, re_pseudonymize)` ↔ `downloadOpenGameDataTSV(filename, rePseudonymizeOnExport)`

## Inspecting & Exporting Classroom Data
Because `opendgbl-host.js` writes to the browser's `opendgbl_kit_v1` IndexedDB store, researchers can either call `OpenDGBL.download_anonymized_bundle()` / `OpenDGBL.download_opengamedata_tsv()` from a teacher hotkey or open `apps/inspector` on the same origin to inspect ENA networks, RCT data integrity, and export SPSS, LSA/GSEQ, ENA, OpenGameData (JSONL + `.tsv`), and xAPI-SG files.
