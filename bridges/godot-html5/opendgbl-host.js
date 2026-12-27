/**
 * Minimal browser host glue exposing `window.OpenDGBL` for Godot 4 HTML5 exports.
 *
 * Bundle this module with your bundler (Vite/esbuild) or load your built SDK bundle
 * in the Godot HTML5 Export -> Head Include section, then call `mountOpenDGBLGodotHost(...)`.
 */
import { IndexedDBStorageAdapter, OpenDGBLClient, SCHEMA_VERSION } from '@opendgbl/core';
import {
  createLengthAndToneGuardrail,
  createPIIGuardrail,
  createScaffoldEngine,
  createSpoilerGuardrail,
  MockLLMProvider,
  OpenAICompatibleProvider,
} from '@opendgbl/scaffold';
import { exportAnonymizedBundle } from '@opendgbl/exporters';

function parseJsonSafe(raw, fallback = {}) {
  if (typeof raw !== 'string' || raw.trim() === '') {
    return fallback;
  }
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/**
 * Initializes OpenDGBL-Kit and attaches the synchronous/callback `window.OpenDGBL`
 * facade expected by `OpenDGBLBridge.gd`.
 *
 * @param {object} options
 * @param {string} options.studyId
 * @param {string} options.gameId
 * @param {string} options.gameVersion
 * @param {string[]} [options.arms]
 * @param {Record<string, string[]>} [options.codingMap]
 * @param {Record<string, Array<{ level: number; text: string }>>} [options.hintBank]
 * @param {{ baseUrl?: string; apiKey?: string; modelId?: string }} [options.llm]
 */
export function mountOpenDGBLGodotHost(options) {
  const storage = new IndexedDBStorageAdapter();
  const client = OpenDGBLClient.init({
    studyId: options.studyId,
    gameId: options.gameId,
    gameVersion: options.gameVersion,
    schemaVersion: SCHEMA_VERSION,
    arms: options.arms ?? ['control', 'static_hint', 'llm_adaptive'],
    assignmentStrategy: options.assignmentStrategy ?? 'deterministic_hash',
    codingMap: options.codingMap,
    storage,
  });

  const provider =
    options.llm && options.llm.baseUrl && options.llm.modelId
      ? new OpenAICompatibleProvider({
          baseUrl: options.llm.baseUrl,
          apiKey: options.llm.apiKey,
          modelId: options.llm.modelId,
        })
      : new MockLLMProvider({
          modelId: 'mock-godot-tutor-v1',
          response:
            'Look closely at how changing one parameter affects the outcome. What do you want to test next?',
        });

  const scaffoldEngine = createScaffoldEngine({
    client,
    hintBank: options.hintBank ?? {
      default: [
        { level: 1, text: 'Review the clues on screen and test one small change.' },
      ],
    },
    provider,
    guardrails: [
      createPIIGuardrail(),
      createSpoilerGuardrail(),
      createLengthAndToneGuardrail({ maxChars: 280, requireQuestionPrompt: true }),
    ],
  });

  const bridgeApi = {
    startSession(optsJson, onSuccess, onError) {
      const opts = parseJsonSafe(optsJson, {});
      client
        .startSession({
          subjectSeed: opts.subjectSeed || undefined,
          forcedArm: opts.forcedArm || undefined,
          metadata: opts.metadata && Object.keys(opts.metadata).length > 0 ? opts.metadata : undefined,
        })
        .then((session) => onSuccess?.(JSON.stringify(session)))
        .catch((err) => onError?.(err instanceof Error ? err.message : String(err)));
    },

    resumeSession(sessionId, onSuccess, onError) {
      client
        .resumeSession(sessionId)
        .then((session) => onSuccess?.(JSON.stringify(session ?? {})))
        .catch((err) => onError?.(err instanceof Error ? err.message : String(err)));
    },

    endSession(payloadJson) {
      const payload = parseJsonSafe(payloadJson, {});
      void client.endSession(payload);
    },

    logGameplay(eventType, payloadJson, optsJson) {
      const payload = parseJsonSafe(payloadJson, {});
      const opts = parseJsonSafe(optsJson, {});
      void client.logGameplay(eventType, payload, {
        levelId: opts.levelId || undefined,
        stanzaId: opts.stanzaId || undefined,
        behaviorCodes: Array.isArray(opts.behaviorCodes) && opts.behaviorCodes.length > 0
          ? opts.behaviorCodes
          : undefined,
      });
    },

    logSurvey(phase, instrumentId, scoresJson) {
      const scores = parseJsonSafe(scoresJson, {});
      void client.logSurvey(phase, instrumentId, scores);
    },

    requestScaffold(ctxJson, onSuccess, onError) {
      const ctx = parseJsonSafe(ctxJson, {});
      scaffoldEngine
        .requestScaffold({
          levelId: ctx.levelId || 'default',
          stanzaId: ctx.stanzaId || undefined,
          learnerInput: ctx.learnerInput || undefined,
          gameState: ctx.gameState && Object.keys(ctx.gameState).length > 0 ? ctx.gameState : undefined,
          forbiddenAnswers: Array.isArray(ctx.forbiddenAnswers) ? ctx.forbiddenAnswers : undefined,
        })
        .then((result) =>
          onSuccess?.(
            JSON.stringify({
              delivered: result.delivered,
              arm: result.arm,
              response: result.response,
              requestId: result.audit.requestId,
              guardrailAction: result.audit.guardrailAction,
              fallbackUsed: result.audit.fallbackUsed,
            }),
          ),
        )
        .catch((err) => onError?.(err instanceof Error ? err.message : String(err)));
    },

    recordScaffoldAdoption(requestId, adopted, levelId) {
      void scaffoldEngine.recordScaffoldAdoption(requestId, Boolean(adopted), {
        levelId: levelId || undefined,
      });
    },

    downloadAnonymizedBundle(filename = 'opendgbl_anonymized_bundle.json') {
      void storage.listSessionRecords(options.studyId).then((records) => {
        const bundle = exportAnonymizedBundle(records);
        const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
      });
    },
  };

  window.OpenDGBL = bridgeApi;
  return { client, scaffoldEngine, storage, bridgeApi };
}
