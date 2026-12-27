/**
 * Minimal browser host glue exposing `window.OpenDGBL` for Godot 4 HTML5 exports (v0.4.0).
 *
 * Bundle this module with your bundler (Vite/esbuild) or load the single-file
 * `opendgbl-kit.global.min.js` bundle in Godot HTML5 Export -> Head Include,
 * then call `mountOpenDGBLGodotHost(...)`.
 */
import {
  createLocalStorageSyncStateStore,
  IndexedDBStorageAdapter,
  OpenDGBLClient,
  SCHEMA_VERSION,
} from '@opendgbl/core';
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

function normalizeRePseudonymizeMode(mode) {
  return mode === 'sequential' || mode === 'ephemeral_hash' ? mode : 'none';
}

function triggerFileDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Initializes OpenDGBL-Kit (v0.4.0) and attaches the synchronous/callback `window.OpenDGBL`
 * facade expected by `OpenDGBLBridge.gd`.
 *
 * @param {object} options
 * @param {string} options.studyId
 * @param {string} [options.subjectSalt]
 * @param {'fnv1a' | 'sha256'} [options.pseudonymization]
 * @param {string} options.gameId
 * @param {string} options.gameVersion
 * @param {string[]} [options.arms]
 * @param {'deterministic_hash' | 'random' | 'blocked'} [options.assignmentStrategy]
 * @param {Record<string, string>} [options.roster]
 * @param {Record<string, string[]>} [options.codingMap]
 * @param {Record<string, Array<{ level: number; text: string }>>} [options.hintBank]
 * @param {number} [options.maxHistoryTurns]
 * @param {number} [options.maxScaffoldsPerLevel]
 * @param {number} [options.maxScaffoldsPerSession]
 * @param {number} [options.cooldownMs]
 * @param {string} [options.rateLimitMessage]
 * @param {object} [options.syncTransport]
 * @param {object} [options.syncStateStore]
 * @param {number} [options.syncMaxRetries]
 * @param {{ baseUrl?: string; apiKey?: string; modelId?: string }} [options.llm]
 */
export function mountOpenDGBLGodotHost(options) {
  const storage = new IndexedDBStorageAdapter();
  const syncStateStore =
    options.syncStateStore ??
    (options.syncTransport ? createLocalStorageSyncStateStore() : undefined);

  const client = OpenDGBLClient.init({
    studyId: options.studyId,
    subjectSalt: options.subjectSalt,
    pseudonymization: options.pseudonymization ?? 'sha256',
    gameId: options.gameId,
    gameVersion: options.gameVersion,
    schemaVersion: SCHEMA_VERSION,
    arms: options.arms ?? ['control', 'static_hint', 'llm_adaptive'],
    assignmentStrategy: options.assignmentStrategy ?? 'deterministic_hash',
    roster: options.roster,
    codingMap: options.codingMap,
    storage,
    syncTransport: options.syncTransport,
    syncBatchSize: options.syncBatchSize,
    syncStateStore,
    syncMaxRetries: options.syncMaxRetries,
  });

  const detachLifecycle = client.attachBrowserLifecycleHandlers();
  if (options.syncTransport) {
    void client.rehydrateSyncQueue().then(() => client.flushSync());
  }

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
    maxHistoryTurns: options.maxHistoryTurns,
    maxScaffoldsPerLevel: options.maxScaffoldsPerLevel,
    maxScaffoldsPerSession: options.maxScaffoldsPerSession,
    cooldownMs: options.cooldownMs,
    rateLimitMessage: options.rateLimitMessage,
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
        .then(async (session) => {
          if (session) {
            await scaffoldEngine.hydrateFromStorage(session.sessionId);
          }
          onSuccess?.(JSON.stringify(session ?? {}));
        })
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
              rateLimited: result.event.eventType === 'scaffold_rate_limited',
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

    downloadAnonymizedBundle(
      filename = 'opendgbl_anonymized_bundle.json',
      rePseudonymizeOnExport = 'none',
    ) {
      const mode = normalizeRePseudonymizeMode(rePseudonymizeOnExport);
      void storage.listSessionRecords(options.studyId).then((records) => {
        const bundle = exportAnonymizedBundle(records, { rePseudonymizeOnExport: mode });
        triggerFileDownload(
          filename || 'opendgbl_anonymized_bundle.json',
          JSON.stringify(bundle, null, 2),
          'application/json;charset=utf-8',
        );
      });
    },

    downloadOpenGameDataTSV(
      filename = 'opendgbl_opengamedata.tsv',
      rePseudonymizeOnExport = 'none',
    ) {
      const mode = normalizeRePseudonymizeMode(rePseudonymizeOnExport);
      void storage.listSessionRecords(options.studyId).then((records) => {
        const bundle = exportAnonymizedBundle(records, { rePseudonymizeOnExport: mode });
        triggerFileDownload(
          filename || 'opendgbl_opengamedata.tsv',
          bundle.exports.openGameDataTsv,
          'text/tab-separated-values;charset=utf-8',
        );
      });
    },
  };

  window.OpenDGBL = bridgeApi;
  return { client, scaffoldEngine, storage, bridgeApi, detachLifecycle };
}
