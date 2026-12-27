# Godot 4 HTML5 Bridge for OpenDGBL-Kit

Lightweight `JavaScriptBridge` adapter that connects Godot 4.x Web (HTML5) educational games to `OpenDGBL-Kit` (`@opendgbl/core`, `@opendgbl/scaffold`, `@opendgbl/exporters`) with zero backend required.

## Files
- `OpenDGBLBridge.gd` — Godot 4 Autoload singleton wrapping `JavaScriptBridge`. Safely falls back to mock preview signals when running inside the Desktop Editor (`!OS.has_feature("web")`).
- `opendgbl-host.js` — Browser ESM glue script mounting `window.OpenDGBL` over browser IndexedDB (`opendgbl_kit_v1`), 3-arm scaffolding + spoiler guardrails, and anonymized bundle downloads.

## Setup (3 Steps)

### 1. Bundle the Host Glue Script
Create a tiny entry file in your web export folder (bundled via Vite or esbuild):

```js
import { mountOpenDGBLGodotHost } from './opendgbl-host.js';

mountOpenDGBLGodotHost({
  studyId: 'my-godot-rct-2026',
  gameId: 'herbs-and-prescriptions',
  gameVersion: '1.0.0',
  arms: ['control', 'static_hint', 'llm_adaptive'],
  codingMap: {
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
	OpenDGBL.start_session("student-seed-01", "", {"class": "8A"})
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
	if result.get("delivered", false):
		$HintLabel.text = str(result.get("response", ""))
		# Later, when learner applies the hint:
		OpenDGBL.record_scaffold_adoption(str(result.get("requestId", "")), true, "level_1")

func _on_session_started(session: Dictionary) -> void:
	print("OpenDGBL session ready, arm=", session.get("arm"))
```

## Inspecting & Exporting Classroom Data
Because `opendgbl-host.js` writes to the browser's `opendgbl_kit_v1` IndexedDB store, researchers can either call `OpenDGBL.download_anonymized_bundle()` from a teacher hotkey or open `apps/inspector` on the same origin to audit Intervention Fidelity and export SPSS, LSA/GSEQ, ENA, OpenGameData, and xAPI-SG files.
