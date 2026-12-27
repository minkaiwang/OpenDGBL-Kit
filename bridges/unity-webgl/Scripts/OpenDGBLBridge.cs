using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using UnityEngine;

namespace OpenDGBL
{
    /// <summary>
    /// Zero-dependency Unity WebGL bridge for OpenDGBL-Kit (v0.4.0).
    /// Attach to a persistent GameObject (e.g., named "OpenDGBLBridge").
    /// Forwards calls to `window.OpenDGBL` in WebGL builds and safely degrades
    /// to local mock callbacks in the Unity Editor / Desktop player.
    /// </summary>
    public sealed class OpenDGBLBridge : MonoBehaviour
    {
        public static OpenDGBLBridge Instance { get; private set; }

        /// <summary>Raised with the raw JSON payload returned by startSession / resumeSession.</summary>
        public event Action<string> OnSessionStarted;

        /// <summary>Raised with the raw JSON payload returned by requestScaffold.</summary>
        public event Action<string> OnScaffoldReceived;

        /// <summary>Raised when the browser OpenDGBL host reports an async error.</summary>
        public event Action<string> OnBridgeError;

#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")]
        private static extern int OpenDGBL_IsReady();

        [DllImport("__Internal")]
        private static extern void OpenDGBL_StartSession(
            string optsJson,
            string gameObjectName,
            string successMethod,
            string errorMethod
        );

        [DllImport("__Internal")]
        private static extern void OpenDGBL_ResumeSession(
            string sessionId,
            string gameObjectName,
            string successMethod,
            string errorMethod
        );

        [DllImport("__Internal")]
        private static extern void OpenDGBL_EndSession(string payloadJson);

        [DllImport("__Internal")]
        private static extern void OpenDGBL_LogGameplay(
            string eventType,
            string payloadJson,
            string optsJson
        );

        [DllImport("__Internal")]
        private static extern void OpenDGBL_LogSurvey(
            string phase,
            string instrumentId,
            string scoresJson
        );

        [DllImport("__Internal")]
        private static extern void OpenDGBL_RequestScaffold(
            string ctxJson,
            string gameObjectName,
            string successMethod,
            string errorMethod
        );

        [DllImport("__Internal")]
        private static extern void OpenDGBL_RecordScaffoldAdoption(
            string requestId,
            int adopted,
            string levelId
        );

        [DllImport("__Internal")]
        private static extern void OpenDGBL_DownloadAnonymizedBundle(
            string filename,
            string rePseudonymize
        );

        [DllImport("__Internal")]
        private static extern void OpenDGBL_DownloadOpenGameDataTSV(
            string filename,
            string rePseudonymize
        );
#endif

        private void Awake()
        {
            if (Instance != null && Instance != this)
            {
                Destroy(gameObject);
                return;
            }
            Instance = this;
            DontDestroyOnLoad(gameObject);
        }

        public bool IsWebBridgeReady()
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            return OpenDGBL_IsReady() == 1;
#else
            return false;
#endif
        }

        public void StartSession(
            string subjectSeed = "",
            string forcedArm = "",
            string metadataJson = "{}"
        )
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            string optsJson = BuildStartSessionJson(subjectSeed, forcedArm, metadataJson);
            OpenDGBL_StartSession(optsJson, gameObject.name, nameof(HandleJsSession), nameof(HandleJsError));
#else
            string previewArm = string.IsNullOrEmpty(forcedArm) ? "static_hint" : forcedArm;
            string preview = "{\"sessionId\":\"editor_preview\",\"subjectId\":\"subj_editor0000000000\",\"arm\":\"" +
                             EscapeJson(previewArm) + "\"}";
            OnSessionStarted?.Invoke(preview);
#endif
        }

        public void ResumeSession(string sessionId)
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            OpenDGBL_ResumeSession(sessionId ?? string.Empty, gameObject.name, nameof(HandleJsSession), nameof(HandleJsError));
#endif
        }

        public void EndSession(string payloadJson = "{}")
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            OpenDGBL_EndSession(string.IsNullOrWhiteSpace(payloadJson) ? "{}" : payloadJson);
#endif
        }

        public void LogGameplay(
            string eventType,
            string payloadJson = "{}",
            string levelId = "",
            string stanzaId = "",
            IReadOnlyList<string> behaviorCodes = null
        )
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            string optsJson = BuildGameplayOptsJson(levelId, stanzaId, behaviorCodes);
            OpenDGBL_LogGameplay(
                eventType ?? string.Empty,
                string.IsNullOrWhiteSpace(payloadJson) ? "{}" : payloadJson,
                optsJson
            );
#endif
        }

        /// <summary>
        /// Logs a survey measurement. Supported phases: "pre", "mid", "post", or "delayed" (longitudinal retention).
        /// </summary>
        public void LogSurvey(string phase, string instrumentId, string scoresJson)
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            OpenDGBL_LogSurvey(
                phase ?? "post",
                instrumentId ?? "survey",
                string.IsNullOrWhiteSpace(scoresJson) ? "{}" : scoresJson
            );
#endif
        }

        public void RequestScaffold(
            string levelId,
            string learnerInput = "",
            string gameStateJson = "{}",
            IReadOnlyList<string> forbiddenAnswers = null,
            string stanzaId = ""
        )
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            string ctxJson = BuildScaffoldCtxJson(levelId, stanzaId, learnerInput, gameStateJson, forbiddenAnswers);
            OpenDGBL_RequestScaffold(ctxJson, gameObject.name, nameof(HandleJsScaffold), nameof(HandleJsError));
#else
            OnScaffoldReceived?.Invoke(
                "{\"delivered\":true,\"arm\":\"static_hint\",\"response\":\"[Editor preview] Inspect one variable at a time.\",\"requestId\":\"scaf_editor\",\"guardrailAction\":\"pass\",\"fallbackUsed\":false,\"rateLimited\":false}"
            );
#endif
        }

        public void RecordScaffoldAdoption(string requestId, bool adopted, string levelId = "")
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            OpenDGBL_RecordScaffoldAdoption(
                requestId ?? string.Empty,
                adopted ? 1 : 0,
                levelId ?? string.Empty
            );
#endif
        }

        /// <summary>
        /// Downloads an anonymized research bundle. `rePseudonymize` accepts "none", "sequential", or "ephemeral_hash".
        /// </summary>
        public void DownloadAnonymizedBundle(
            string filename = "opendgbl_anonymized_bundle.json",
            string rePseudonymize = "none"
        )
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            OpenDGBL_DownloadAnonymizedBundle(
                string.IsNullOrWhiteSpace(filename) ? "opendgbl_anonymized_bundle.json" : filename,
                string.IsNullOrWhiteSpace(rePseudonymize) ? "none" : rePseudonymize
            );
#endif
        }

        /// <summary>
        /// Downloads a 12-column OpenGameData TSV file. `rePseudonymize` accepts "none", "sequential", or "ephemeral_hash".
        /// </summary>
        public void DownloadOpenGameDataTSV(
            string filename = "opendgbl_opengamedata.tsv",
            string rePseudonymize = "none"
        )
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            OpenDGBL_DownloadOpenGameDataTSV(
                string.IsNullOrWhiteSpace(filename) ? "opendgbl_opengamedata.tsv" : filename,
                string.IsNullOrWhiteSpace(rePseudonymize) ? "none" : rePseudonymize
            );
#endif
        }

        // Receiver methods invoked by OpenDGBLBridge.jslib via SendMessage
        public void HandleJsSession(string sessionJson)
        {
            OnSessionStarted?.Invoke(sessionJson);
        }

        public void HandleJsScaffold(string resultJson)
        {
            OnScaffoldReceived?.Invoke(resultJson);
        }

        public void HandleJsError(string message)
        {
            OnBridgeError?.Invoke(message);
        }

        private static string EscapeJson(string input)
        {
            if (string.IsNullOrEmpty(input))
            {
                return string.Empty;
            }
            var sb = new StringBuilder(input.Length + 8);
            for (int i = 0; i < input.Length; i++)
            {
                char ch = input[i];
                switch (ch)
                {
                    case '\\': sb.Append("\\\\"); break;
                    case '"': sb.Append("\\\""); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default: sb.Append(ch); break;
                }
            }
            return sb.ToString();
        }

        private static string SerializeStringArray(IReadOnlyList<string> items)
        {
            if (items == null || items.Count == 0)
            {
                return "[]";
            }
            var sb = new StringBuilder("[");
            for (int i = 0; i < items.Count; i++)
            {
                if (i > 0) sb.Append(',');
                sb.Append('"').Append(EscapeJson(items[i])).Append('"');
            }
            sb.Append(']');
            return sb.ToString();
        }

        private static string BuildStartSessionJson(string subjectSeed, string forcedArm, string metadataJson)
        {
            string meta = string.IsNullOrWhiteSpace(metadataJson) ? "{}" : metadataJson;
            return "{\"subjectSeed\":\"" + EscapeJson(subjectSeed) +
                   "\",\"forcedArm\":\"" + EscapeJson(forcedArm) +
                   "\",\"metadata\":" + meta + "}";
        }

        private static string BuildGameplayOptsJson(string levelId, string stanzaId, IReadOnlyList<string> behaviorCodes)
        {
            return "{\"levelId\":\"" + EscapeJson(levelId) +
                   "\",\"stanzaId\":\"" + EscapeJson(stanzaId) +
                   "\",\"behaviorCodes\":" + SerializeStringArray(behaviorCodes) + "}";
        }

        private static string BuildScaffoldCtxJson(
            string levelId,
            string stanzaId,
            string learnerInput,
            string gameStateJson,
            IReadOnlyList<string> forbiddenAnswers
        )
        {
            string gs = string.IsNullOrWhiteSpace(gameStateJson) ? "{}" : gameStateJson;
            return "{\"levelId\":\"" + EscapeJson(levelId) +
                   "\",\"stanzaId\":\"" + EscapeJson(stanzaId) +
                   "\",\"learnerInput\":\"" + EscapeJson(learnerInput) +
                   "\",\"gameState\":" + gs +
                   ",\"forbiddenAnswers\":" + SerializeStringArray(forbiddenAnswers) + "}";
        }
    }
}
