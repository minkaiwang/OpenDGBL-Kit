# Unity WebGL Bridge for OpenDGBL-Kit (v0.4.0)

Lightweight, zero-dependency bridge connecting **Unity WebGL** educational and serious games (`Unity 2021+` / `Unity 6`) to `OpenDGBL-Kit` (`@opendgbl/core`, `@opendgbl/scaffold`, `@opendgbl/exporters`) with local-first IndexedDB persistence, Web Crypto SHA-256 pseudonymization, durable offline sync lifecycle hooks, 3-arm guardrailed GenAI scaffolding, and longitudinal/delayed post-test telemetry.

## Files
- `Plugins/WebGL/OpenDGBLBridge.jslib` — Emscripten JavaScript plugin forwarding Unity `DllImport("__Internal")` calls to `window.OpenDGBL` and invoking C# callbacks via `SendMessage`.
- `Scripts/OpenDGBLBridge.cs` — Persistent `MonoBehaviour` singleton (`OpenDGBL.OpenDGBLBridge`) with safe Unity Editor / Desktop preview fallbacks and zero third-party JSON dependencies.
- `opendgbl-unity-host.js` — Browser host glue mounting `window.OpenDGBL` (supports SHA-256 pseudonymization, offline classroom rosters, multi-turn history & budget/cooldown limits, `attachBrowserLifecycleHandlers()`, `rehydrateSyncQueue()`, and unlinkable bundle + OpenGameData `.tsv` downloads).

## Setup (3 Steps)

### 1. Copy Plugin & C# Script into Your Unity Project
- Copy `Plugins/WebGL/OpenDGBLBridge.jslib` → `Assets/Plugins/WebGL/OpenDGBLBridge.jslib`.
- Copy `Scripts/OpenDGBLBridge.cs` → `Assets/Scripts/OpenDGBLBridge.cs`.
- Attach `OpenDGBLBridge` to a scene GameObject named `OpenDGBLBridge`.

### 2. Mount `window.OpenDGBL` in Your WebGLTemplate `index.html`

#### Option A — Zero-Build Single-File Bundle (`opendgbl-kit.global.min.js`)
Copy `dist-browser/opendgbl-kit.global.min.js` into `Assets/WebGLTemplates/OpenDGBL/` and add before Unity starts:

```html
<script src="./opendgbl-kit.global.min.js"></script>
<script>
  const sdk = window.OpenDGBLKit;
  const storage = new sdk.IndexedDBStorageAdapter();
  const client = sdk.OpenDGBLClient.init({
    studyId: 'my-unity-rct-2026',
    subjectSalt: 'private-classroom-salt-2026',
    pseudonymization: 'sha256',
    gameId: 'unity-science-lab',
    gameVersion: '1.0.0',
    schemaVersion: sdk.SCHEMA_VERSION,
    arms: ['control', 'static_hint', 'llm_adaptive'],
    roster: sdk.parseRosterCSV('code,arm\nP01,control\nP02,static_hint\nP03,llm_adaptive'),
    codingMap: {
      parameter_adjust: ['MANIPULATE'],
      attempt_submit: ['HYPOTHESIS_TEST'],
      puzzle_solved: ['SOLVE'],
      scaffold_delivered: ['SCAFFOLD_USE'],
      scaffold_blocked: ['SCAFFOLD_FALLBACK'],
    },
    storage,
  });
  client.attachBrowserLifecycleHandlers();
  // Wire the same window.OpenDGBL methods shown in opendgbl-unity-host.js
</script>
```

#### Option B — Bundled ESM Host (`opendgbl-unity-host.js`)
Bundle `opendgbl-unity-host.js` with Vite/esbuild and call `mountOpenDGBLUnityHost({ studyId, subjectSalt, pseudonymization: 'sha256', gameId, gameVersion, roster, hintBank, maxScaffoldsPerLevel: 4, cooldownMs: 3000 })` in your WebGLTemplate `<head>`.

### 3. Call from Unity C#

```csharp
using OpenDGBL;
using UnityEngine;

public class ExperimentController : MonoBehaviour
{
    private void Start()
    {
        OpenDGBLBridge.Instance.OnSessionStarted += json => Debug.Log("Session: " + json);
        OpenDGBLBridge.Instance.OnScaffoldReceived += json => Debug.Log("Scaffold: " + json);
        OpenDGBLBridge.Instance.OnBridgeError += err => Debug.LogWarning("OpenDGBL error: " + err);

        OpenDGBLBridge.Instance.StartSession("P03", "", "{\"class\":\"8A\"}");
        OpenDGBLBridge.Instance.LogSurvey("pre", "knowledge", "{\"score\":55}");
    }

    public void OnPlayerAttempt(bool correct, float angle)
    {
        OpenDGBLBridge.Instance.LogGameplay(
            "attempt_submit",
            $"{{\"correct\":{(correct ? "true" : "false")},\"angle\":{angle}}}",
            "level_1_optics",
            "L1"
        );
    }

    public void OnHintRequested(string question)
    {
        OpenDGBLBridge.Instance.RequestScaffold(
            "level_1_optics",
            question,
            "{\"angle\":35}",
            new[] { "45", "45 degrees" },
            "L1"
        );
    }

    public void OnDelayedFollowUpCompleted(int score)
    {
        OpenDGBLBridge.Instance.LogSurvey("delayed", "knowledge", $"{{\"score\":{score}}}");
        OpenDGBLBridge.Instance.EndSession("{\"wave\":\"day14\"}");
        OpenDGBLBridge.Instance.DownloadAnonymizedBundle("unity_study_bundle.json", "sequential");
        OpenDGBLBridge.Instance.DownloadOpenGameDataTSV("unity_study_ogd.tsv", "sequential");
    }
}
```

## 1-to-1 Symbol Parity (`OpenDGBLBridge.cs` ↔ `OpenDGBLBridge.jslib` ↔ `window.OpenDGBL`)
- `IsWebBridgeReady` ↔ `OpenDGBL_IsReady` ↔ `Boolean(window.OpenDGBL)`
- `StartSession` ↔ `OpenDGBL_StartSession` ↔ `startSession`
- `ResumeSession` ↔ `OpenDGBL_ResumeSession` ↔ `resumeSession`
- `EndSession` ↔ `OpenDGBL_EndSession` ↔ `endSession`
- `LogGameplay` ↔ `OpenDGBL_LogGameplay` ↔ `logGameplay`
- `LogSurvey` ↔ `OpenDGBL_LogSurvey` ↔ `logSurvey` (`pre` / `mid` / `post` / `delayed`)
- `RequestScaffold` ↔ `OpenDGBL_RequestScaffold` ↔ `requestScaffold`
- `RecordScaffoldAdoption` ↔ `OpenDGBL_RecordScaffoldAdoption` ↔ `recordScaffoldAdoption`
- `DownloadAnonymizedBundle` ↔ `OpenDGBL_DownloadAnonymizedBundle` ↔ `downloadAnonymizedBundle`
- `DownloadOpenGameDataTSV` ↔ `OpenDGBL_DownloadOpenGameDataTSV` ↔ `downloadOpenGameDataTSV`
