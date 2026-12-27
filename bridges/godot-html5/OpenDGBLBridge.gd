extends Node
## Lightweight Godot 4 HTML5 bridge for OpenDGBL-Kit.
## Add this script as an Autoload singleton named `OpenDGBL` in Project Settings.
## Calls forward to `window.OpenDGBL` in HTML5 exports and degrade safely to no-ops in Desktop/Editor builds.

signal session_started(session: Dictionary)
signal scaffold_received(result: Dictionary)
signal bridge_error(message: String)

var _js_bridge: JavaScriptObject = null
var _on_session_cb: JavaScriptObject = null
var _on_scaffold_cb: JavaScriptObject = null
var _on_error_cb: JavaScriptObject = null


func _ready() -> void:
	if not OS.has_feature("web"):
		return
	_js_bridge = JavaScriptBridge.get_interface("OpenDGBL")
	if _js_bridge == null:
		push_warning("OpenDGBLBridge: window.OpenDGBL was not found in the HTML5 shell.")
		return
	# Keep callback references alive on this Node to avoid GC collection.
	_on_session_cb = JavaScriptBridge.create_callback(_handle_js_session)
	_on_scaffold_cb = JavaScriptBridge.create_callback(_handle_js_scaffold)
	_on_error_cb = JavaScriptBridge.create_callback(_handle_js_error)


func is_web_bridge_ready() -> bool:
	return _js_bridge != null


func start_session(subject_seed: String = "", forced_arm: String = "", metadata: Dictionary = {}) -> void:
	if _js_bridge == null:
		emit_signal("session_started", {
			"sessionId": "editor_preview",
			"subjectId": "subj_editor000000",
			"arm": forced_arm if forced_arm != "" else "static_hint",
		})
		return
	var opts := {
		"subjectSeed": subject_seed,
		"forcedArm": forced_arm,
		"metadata": metadata,
	}
	_js_bridge.startSession(JSON.stringify(opts), _on_session_cb, _on_error_cb)


func resume_session(session_id: String) -> void:
	if _js_bridge == null:
		return
	_js_bridge.resumeSession(session_id, _on_session_cb, _on_error_cb)


func end_session(payload: Dictionary = {}) -> void:
	if _js_bridge == null:
		return
	_js_bridge.endSession(JSON.stringify(payload))


func log_gameplay(
	event_type: String,
	payload: Dictionary = {},
	level_id: String = "",
	stanza_id: String = "",
	behavior_codes: Array[String] = []
) -> void:
	if _js_bridge == null:
		return
	var opts := {
		"levelId": level_id,
		"stanzaId": stanza_id,
		"behaviorCodes": behavior_codes,
	}
	_js_bridge.logGameplay(event_type, JSON.stringify(payload), JSON.stringify(opts))


func log_survey(phase: String, instrument_id: String, scores: Dictionary) -> void:
	if _js_bridge == null:
		return
	_js_bridge.logSurvey(phase, instrument_id, JSON.stringify(scores))


func request_scaffold(
	level_id: String,
	learner_input: String = "",
	game_state: Dictionary = {},
	forbidden_answers: Array[String] = [],
	stanza_id: String = ""
) -> void:
	if _js_bridge == null:
		emit_signal("scaffold_received", {
			"delivered": true,
			"arm": "static_hint",
			"response": "[Editor preview] Inspect the variables one at a time.",
		})
		return
	var ctx := {
		"levelId": level_id,
		"stanzaId": stanza_id,
		"learnerInput": learner_input,
		"gameState": game_state,
		"forbiddenAnswers": forbidden_answers,
	}
	_js_bridge.requestScaffold(JSON.stringify(ctx), _on_scaffold_cb, _on_error_cb)


func record_scaffold_adoption(request_id: String, adopted: bool, level_id: String = "") -> void:
	if _js_bridge == null:
		return
	_js_bridge.recordScaffoldAdoption(request_id, adopted, level_id)


func download_anonymized_bundle(
	filename: String = "opendgbl_anonymized_bundle.json",
	re_pseudonymize: String = "none"
) -> void:
	if _js_bridge == null:
		return
	_js_bridge.downloadAnonymizedBundle(filename, re_pseudonymize)


func download_opengamedata_tsv(
	filename: String = "opendgbl_opengamedata.tsv",
	re_pseudonymize: String = "none"
) -> void:
	if _js_bridge == null:
		return
	_js_bridge.downloadOpenGameDataTSV(filename, re_pseudonymize)


func _handle_js_session(args: Array) -> void:
	if args.size() == 0:
		return
	var parsed: Variant = JSON.parse_string(str(args[0]))
	if typeof(parsed) == TYPE_DICTIONARY:
		emit_signal("session_started", parsed)


func _handle_js_scaffold(args: Array) -> void:
	if args.size() == 0:
		return
	var parsed: Variant = JSON.parse_string(str(args[0]))
	if typeof(parsed) == TYPE_DICTIONARY:
		emit_signal("scaffold_received", parsed)


func _handle_js_error(args: Array) -> void:
	var msg := str(args[0]) if args.size() > 0 else "Unknown OpenDGBL bridge error"
	emit_signal("bridge_error", msg)
