/**
 * OpenDGBL-Kit Synthetic Benchmark Dataset Generator (v0.1, N = 90)
 *
 * IMPORTANT ETHICAL & METHODOLOGICAL NOTICE:
 * This script generates a 100% SYNTHETIC BENCHMARK DATASET via deterministic
 * simulation using the live @opendgbl/core, @opendgbl/scaffold, and @opendgbl/exporters
 * packages. It does NOT contain real human subject data and must never be presented
 * as empirical human-participant evidence.
 *
 * Usage (Node >= 22.6 / 24):
 *   pnpm -r build && pnpm run dataset:generate
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  detectPII,
  MemoryStorageAdapter,
  OpenDGBLClient,
  SCHEMA_VERSION,
  type SyncTransport,
} from '../packages/core/dist/index.js';
import {
  createLengthAndToneGuardrail,
  createPIIGuardrail,
  createScaffoldEngine,
  createSpoilerGuardrail,
  MockLLMProvider,
  type HintBank,
  type LLMRequest,
} from '../packages/scaffold/dist/index.js';
import { exportAnonymizedBundle } from '../packages/exporters/dist/index.js';

const BENCHMARK_SEED = 20260301;
const TOTAL_SUBJECTS = 90; // 30 control / 30 static_hint / 30 llm_adaptive
const EXPORTED_AT_ISO = '2026-12-26T12:00:00.000Z';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = resolve(__dirname, 'sample-v0.1');

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function gaussian(rng: () => number, mean: number, sd: number): number {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  const z = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  return mean + z * sd;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

const BENCHMARK_CODING_MAP: Record<string, string[]> = {
  level_start: ['EXPLORE'],
  parameter_adjust: ['MANIPULATE'],
  attempt_submit: ['HYPOTHESIS_TEST'],
  error: ['ERROR_FEEDBACK'],
  puzzle_solved: ['SOLVE'],
  scaffold_delivered: ['SCAFFOLD_USE'],
  scaffold_blocked: ['SCAFFOLD_FALLBACK'],
  scaffold_fallback: ['SCAFFOLD_FALLBACK'],
  scaffold_suppressed: ['HELP_SEEK_CTRL'],
  scaffold_adopted: ['SCAFFOLD_ADOPT'],
};

const BENCHMARK_HINT_BANK: HintBank = {
  level_1_optics: [
    {
      level: 1,
      id: 'opt_h1',
      text: 'Observe the angle between the incoming ray and the mirror normal line.',
      scaffoldLevel: 1,
    },
    {
      level: 2,
      id: 'opt_h2',
      text: 'Incidence and reflection angles are equal; consider what mirror tilt bisects a 90-degree turn.',
      scaffoldLevel: 2,
    },
  ],
  level_2_photosynthesis: [
    {
      level: 1,
      id: 'photo_h1',
      text: 'Hold one environmental factor steady while varying the other to isolate the limiting factor.',
      scaffoldLevel: 1,
    },
    {
      level: 2,
      id: 'photo_h2',
      text: 'Watch for photoinhibition above moderate-high light; balance CO2 slightly above midpoint.',
      scaffoldLevel: 2,
    },
  ],
  level_3_circuit: [
    {
      level: 1,
      id: 'circ_h1',
      text: 'Notice how current responds inversely when resistance increases on a fixed 12V supply.',
      scaffoldLevel: 1,
    },
    {
      level: 2,
      id: 'circ_h2',
      text: 'Rearrange Ohm\'s Law (V = I * R) to find the resistance required for 2.0 A at 12 V.',
      scaffoldLevel: 2,
    },
  ],
};

interface LevelFixture {
  id: 'level_1_optics' | 'level_2_photosynthesis' | 'level_3_circuit';
  stanzaId: string;
  forbiddenAnswers: string[];
  spoilerText: string;
  socraticText: string;
}

const LEVEL_FIXTURES: readonly LevelFixture[] = [
  {
    id: 'level_1_optics',
    stanzaId: 'L1_OPTICS',
    forbiddenAnswers: ['45', '45°', '45 degrees'],
    spoilerText: 'Easy fix: the exact answer is 45 degrees on the mirror.',
    socraticText: 'When you tilt the mirror steeper, how does the total beam deflection angle respond?',
  },
  {
    id: 'level_2_photosynthesis',
    stanzaId: 'L2_PHOTO',
    forbiddenAnswers: ['70%', '60%', 'photosynthesis'],
    spoilerText: 'For photosynthesis just set lamp to 70% and CO2 to 60%.',
    socraticText: 'Which single slider could you hold constant next to check whether light or CO2 is limiting output?',
  },
  {
    id: 'level_3_circuit',
    stanzaId: 'L3_CIRCUIT',
    forbiddenAnswers: ['6', '6 ohms', 'R = 6', 'R=6'],
    spoilerText: 'Just enter R = 6 ohms because 12 divided by 2 equals 6.',
    socraticText: 'With voltage fixed at 12 V, how must resistance move to bring your ammeter closer to 2.0 A?',
  },
];

async function generateDataset(): Promise<void> {
  const rng = createSeededRng(BENCHMARK_SEED);
  let clockMs = Date.parse('2026-10-15T08:00:00.000Z');
  const storage = new MemoryStorageAdapter();

  let simulateOffline = false;
  const syncTransport: SyncTransport = {
    async sendBatch() {
      if (simulateOffline) {
        return { ok: false, error: 'simulated_classroom_wifi_drop' };
      }
      return { ok: true };
    },
  };

  const client = OpenDGBLClient.init({
    studyId: 'opendgbl-synthetic-benchmark-v0.1',
    gameId: 'photon-lab-benchmark',
    gameVersion: '0.1.0',
    schemaVersion: SCHEMA_VERSION,
    arms: ['control', 'static_hint', 'llm_adaptive'],
    assignmentStrategy: 'blocked',
    subjectSalt: 'benchmark-v0.1-synthetic-salt',
    codingMap: BENCHMARK_CODING_MAP,
    storage,
    syncTransport,
    syncBatchSize: 8,
    clock: () => {
      clockMs += 1200 + Math.floor(rng() * 1800);
      return clockMs;
    },
    rng,
  });

  let llmCallIndex = 0;
  const mockProvider = new MockLLMProvider({
    modelId: 'mock-socratic-tutor-v0.1',
    simulatedLatencyMs: 0,
    tokenUsage: { promptTokens: 118, completionTokens: 31, totalTokens: 149 },
    handler: (req: LLMRequest) => {
      llmCallIndex += 1;
      const level =
        LEVEL_FIXTURES.find((l) => req.userPrompt.includes(l.id)) ?? LEVEL_FIXTURES[0]!;

      // Deterministic stress-test schedule inside llm_adaptive arm:
      // - ~15% deliberate spoiler leaks (caught by createSpoilerGuardrail -> block_fallback)
      // - ~5% transient provider 503 failures (caught by engine -> static fallback)
      // - ~4% echoed synthetic PII email (caught by createPIIGuardrail -> redact)
      if (llmCallIndex % 7 === 0) {
        return {
          text: level.spoilerText,
          modelId: 'mock-socratic-tutor-v0.1',
          latencyMs: 280 + Math.floor(rng() * 140),
          tokenUsage: { promptTokens: 120, completionTokens: 18, totalTokens: 138 },
        };
      }
      if (llmCallIndex % 19 === 0) {
        throw new Error('Simulated upstream LLM 503 timeout');
      }
      if (llmCallIndex % 23 === 0) {
        return {
          text: `Great reasoning! Contact synthetic.ta@benchmark.invalid if needed. ${level.socraticText}`,
          modelId: 'mock-socratic-tutor-v0.1',
          latencyMs: 310 + Math.floor(rng() * 120),
          tokenUsage: { promptTokens: 125, completionTokens: 34, totalTokens: 159 },
        };
      }
      return {
        text: level.socraticText,
        modelId: 'mock-socratic-tutor-v0.1',
        latencyMs: 260 + Math.floor(rng() * 190),
        tokenUsage: { promptTokens: 115, completionTokens: 29, totalTokens: 144 },
      };
    },
  });

  const scaffoldEngine = createScaffoldEngine({
    client,
    hintBank: BENCHMARK_HINT_BANK,
    provider: mockProvider,
    modelParams: { temperature: 0.2, maxTokens: 180, seed: BENCHMARK_SEED },
    guardrails: [
      createPIIGuardrail(),
      createSpoilerGuardrail(),
      createLengthAndToneGuardrail({ maxChars: 280, requireQuestionPrompt: true }),
    ],
    clock: () => {
      clockMs += 50;
      return clockMs;
    },
    rng,
  });

  const injectedPiiChecks: string[] = ['synthetic.ta@benchmark.invalid'];

  for (let i = 1; i <= TOTAL_SUBJECTS; i += 1) {
    const idPad = String(i).padStart(3, '0');
    const rawEmail = `synth_learner_${idPad}@benchmark.invalid`;
    const rawPhone = `13800138${idPad}`;
    const rawStudentId = `SYNTH2026${idPad}`;
    const rawZhName = i % 2 === 0 ? '林思远' : '陈明轩';

    if (i % 6 === 0) {
      injectedPiiChecks.push(rawEmail, rawPhone, rawStudentId, rawZhName);
    }

    // Trigger transient offline Wi-Fi drop for 3 students to populate fidelity:offline_buffered
    simulateOffline = i === 12 || i === 45 || i === 78;

    const session = await client.startSession({
      subjectSeed: `${rawStudentId}:${rawEmail}`,
      locale: i % 2 === 0 ? 'zh-CN' : 'en-US',
      metadata: {
        datasetType: 'synthetic_benchmark',
        cohort: `SimClass-${(i % 3) + 1}`,
        ...(i % 6 === 0
          ? { teacherNote: `Synthetic roster check: ${rawEmail}, Student ID: ${rawStudentId}` }
          : {}),
      },
    });

    // Baseline pre-test (independent of arm assignment)
    const preKnowledge = round1(clamp(gaussian(rng, 50, 9), 20, 80));
    const preEfficacy = round1(clamp(gaussian(rng, 3.1, 0.55), 1.5, 4.6));
    await client.logSurvey('pre', 'knowledge', preKnowledge);
    await client.logSurvey('pre', 'self_efficacy', preEfficacy);

    // Simulate 3 inquiry levels with arm-differentiated behavioral pathways
    for (let lvlIdx = 0; lvlIdx < LEVEL_FIXTURES.length; lvlIdx += 1) {
      const lvl = LEVEL_FIXTURES[lvlIdx]!;
      await client.logGameplay(
        'level_start',
        { levelNumber: lvlIdx + 1 },
        { levelId: lvl.id, stanzaId: lvl.stanzaId },
      );

      // Initial exploration manipulation + initial attempt
      await client.logGameplay(
        'parameter_adjust',
        { step: 1, delta: round1(gaussian(rng, 10, 4)) },
        { levelId: lvl.id, stanzaId: lvl.stanzaId },
      );

      const firstTryCorrectProb = 0.2;
      const firstCorrect = rng() < firstTryCorrectProb;
      await client.logGameplay(
        'attempt_submit',
        {
          attemptIndex: 1,
          correct: firstCorrect,
          ...(i % 6 === 0 && lvlIdx === 0
            ? { note: `My name is Jordan Taylor and my phone is ${rawPhone}.` }
            : {}),
        },
        { levelId: lvl.id, stanzaId: lvl.stanzaId },
      );

      if (firstCorrect) {
        await client.logGameplay(
          'puzzle_solved',
          { attempts: 1 },
          { levelId: lvl.id, stanzaId: lvl.stanzaId },
        );
        continue;
      }

      await client.logGameplay(
        'error',
        { errorType: 'parameter_mismatch' },
        { levelId: lvl.id, stanzaId: lvl.stanzaId },
      );

      // Help-seeking / scaffolding behavior differs cleanly by arm
      const requestsHelp =
        session.arm === 'llm_adaptive'
          ? rng() < 0.88
          : session.arm === 'static_hint'
            ? rng() < 0.8
            : rng() < 0.45;

      let adoptedScaffold = false;
      if (requestsHelp) {
        const learnerPrompt =
          i % 6 === 0 && lvlIdx === 0
            ? `我叫${rawZhName}，邮箱 ${rawEmail}，为什么这里达不到目标值？`
            : `Why does changing this parameter move the reading away from target on ${lvl.id}?`;

        const scaf = await scaffoldEngine.requestScaffold({
          levelId: lvl.id,
          stanzaId: lvl.stanzaId,
          learnerInput: learnerPrompt,
          gameState: { attempt: 1, level: lvlIdx + 1 },
          forbiddenAnswers: lvl.forbiddenAnswers,
        });

        if (scaf.delivered) {
          const adoptProb =
            session.arm === 'llm_adaptive' ? (scaf.audit.fallbackUsed ? 0.68 : 0.85) : 0.62;
          adoptedScaffold = rng() < adoptProb;
          await scaffoldEngine.recordScaffoldAdoption(scaf.audit.requestId, adoptedScaffold, {
            levelId: lvl.id,
            stanzaId: lvl.stanzaId,
          });
        }
      }

      // Post-error / post-scaffold refinement loops
      const extraFailedAttempts =
        session.arm === 'control'
          ? 1 + (rng() < 0.55 ? 1 : 0)
          : session.arm === 'static_hint'
            ? adoptedScaffold
              ? rng() < 0.3
                ? 1
                : 0
              : 1
            : adoptedScaffold
              ? rng() < 0.15
                ? 1
                : 0
              : 1;

      for (let failIdx = 0; failIdx < extraFailedAttempts; failIdx += 1) {
        await client.logGameplay(
          'parameter_adjust',
          { step: failIdx + 2 },
          { levelId: lvl.id, stanzaId: lvl.stanzaId },
        );
        await client.logGameplay(
          'attempt_submit',
          { attemptIndex: failIdx + 2, correct: false },
          { levelId: lvl.id, stanzaId: lvl.stanzaId },
        );
        await client.logGameplay(
          'error',
          { errorType: 'suboptimal_adjustment' },
          { levelId: lvl.id, stanzaId: lvl.stanzaId },
        );
      }

      // Final successful adjustment & solve (small non-solve rate in control)
      const solvedEventually = session.arm === 'control' ? rng() < 0.86 : rng() < 0.97;
      await client.logGameplay(
        'parameter_adjust',
        { step: extraFailedAttempts + 2 },
        { levelId: lvl.id, stanzaId: lvl.stanzaId },
      );
      await client.logGameplay(
        'attempt_submit',
        { attemptIndex: extraFailedAttempts + 2, correct: solvedEventually },
        { levelId: lvl.id, stanzaId: lvl.stanzaId },
      );
      if (solvedEventually) {
        await client.logGameplay(
          'puzzle_solved',
          { attempts: extraFailedAttempts + 2 },
          { levelId: lvl.id, stanzaId: lvl.stanzaId },
        );
      } else {
        await client.logGameplay(
          'error',
          { errorType: 'level_timeout_skip' },
          { levelId: lvl.id, stanzaId: lvl.stanzaId },
        );
      }
    }

    // Arm-differentiated post-test synthetic outcomes (for ANCOVA benchmark verification)
    const expectedGain =
      session.arm === 'llm_adaptive' ? 23.5 : session.arm === 'static_hint' ? 15.5 : 8.5;
    const postKnowledge = round1(
      clamp(preKnowledge + gaussian(rng, expectedGain, 5.5), 0, 100),
    );
    const efficacyGain =
      session.arm === 'llm_adaptive' ? 0.85 : session.arm === 'static_hint' ? 0.5 : 0.2;
    const postEfficacy = round1(
      clamp(preEfficacy + gaussian(rng, efficacyGain, 0.35), 1, 5),
    );
    const extraneousLoad = round1(
      clamp(
        gaussian(
          rng,
          session.arm === 'llm_adaptive' ? 2.6 : session.arm === 'static_hint' ? 3.2 : 4.1,
          0.65,
        ),
        1,
        7,
      ),
    );

    await client.logSurvey('post', 'knowledge', postKnowledge);
    await client.logSurvey('post', 'self_efficacy', postEfficacy);
    await client.logSurvey('post', 'cognitive_load', { extraneous: extraneousLoad });

    // Restore connectivity before flushing session end
    simulateOffline = false;
    await client.endSession({ syntheticBenchmark: true });
  }

  const sessions = await storage.listSessionRecords('opendgbl-synthetic-benchmark-v0.1');
  if (sessions.length !== TOTAL_SUBJECTS) {
    throw new Error(`Expected ${TOTAL_SUBJECTS} sessions, got ${sessions.length}`);
  }

  const bundle = exportAnonymizedBundle(sessions, {
    exportedAtIso: EXPORTED_AT_ISO,
    lsaOptions: { includeCategories: ['gameplay', 'scaffold'] },
    enaOptions: { includeCategories: ['gameplay', 'scaffold'] },
  });

  // Strict privacy verification before writing to disk
  const remainingSessionsPii = detectPII(bundle.sessions).totalRedactions;
  const remainingSpssPii = detectPII(bundle.exports.spssWideCsv).totalRedactions;
  const remainingOgdPii = detectPII(bundle.exports.openGameDataJsonl).totalRedactions;
  const remainingOgdTsvPii = detectPII(bundle.exports.openGameDataTsv).totalRedactions;
  const remainingXapiPii = detectPII(bundle.exports.xapiSgStatements).totalRedactions;
  if (
    remainingSessionsPii !== 0 ||
    remainingSpssPii !== 0 ||
    remainingOgdPii !== 0 ||
    remainingOgdTsvPii !== 0 ||
    remainingXapiPii !== 0
  ) {
    throw new Error(
      `PII leak detected! counts=${JSON.stringify({
        remainingSessionsPii,
        remainingSpssPii,
        remainingOgdPii,
        remainingOgdTsvPii,
        remainingXapiPii,
      })}`,
    );
  }

  const xapiJson = JSON.stringify(bundle.exports.xapiSgStatements, null, 2);
  const allSerialized = [
    JSON.stringify(bundle.sessions),
    bundle.exports.spssWideCsv,
    bundle.exports.lsa.csv,
    bundle.exports.lsa.gseqSds,
    bundle.exports.enaStanzaCsv,
    bundle.exports.openGameDataJsonl,
    bundle.exports.openGameDataTsv,
    xapiJson,
  ].join('\n');

  for (const token of injectedPiiChecks) {
    if (allSerialized.includes(token)) {
      throw new Error(`Injected synthetic PII token survived scrubbing: ${token}`);
    }
  }

  mkdirSync(OUTPUT_DIR, { recursive: true });

  const enrichedManifest = {
    ...bundle.manifest,
    datasetType: 'synthetic_benchmark' as const,
    syntheticNotice:
      'SYNTHETIC BENCHMARK DATASET generated deterministically via datasets/generate-benchmark-dataset.ts using OpenDGBL-Kit. Not real human-participant data.',
    generatorScript: 'datasets/generate-benchmark-dataset.ts',
    generatorSeed: BENCHMARK_SEED,
    piiAuditVerifiedZeroRemaining: true,
    artifacts: {
      spssWideCsv: 'spss_wide.csv',
      lsaSequenceCsv: 'lsa_sequence.csv',
      lsaGseqSds: 'lsa_gseq.sds',
      enaStanzaCsv: 'ena_stanza.csv',
      openGameDataJsonl: 'opengamedata.jsonl',
      openGameDataTsv: 'opengamedata.tsv',
      xapiSgJson: 'xapi_sg.json',
      anonymizedBundleJson: 'anonymized_bundle.json',
    },
  };

  writeFileSync(resolve(OUTPUT_DIR, 'spss_wide.csv'), `${bundle.exports.spssWideCsv}\n`, 'utf8');
  writeFileSync(resolve(OUTPUT_DIR, 'lsa_sequence.csv'), `${bundle.exports.lsa.csv}\n`, 'utf8');
  writeFileSync(resolve(OUTPUT_DIR, 'lsa_gseq.sds'), `${bundle.exports.lsa.gseqSds}\n`, 'utf8');
  writeFileSync(resolve(OUTPUT_DIR, 'ena_stanza.csv'), `${bundle.exports.enaStanzaCsv}\n`, 'utf8');
  writeFileSync(
    resolve(OUTPUT_DIR, 'opengamedata.jsonl'),
    `${bundle.exports.openGameDataJsonl}\n`,
    'utf8',
  );
  writeFileSync(
    resolve(OUTPUT_DIR, 'opengamedata.tsv'),
    `${bundle.exports.openGameDataTsv}\n`,
    'utf8',
  );
  writeFileSync(resolve(OUTPUT_DIR, 'xapi_sg.json'), `${xapiJson}\n`, 'utf8');
  writeFileSync(
    resolve(OUTPUT_DIR, 'anonymized_bundle.json'),
    `${JSON.stringify(bundle, null, 2)}\n`,
    'utf8',
  );
  writeFileSync(
    resolve(OUTPUT_DIR, 'manifest.json'),
    `${JSON.stringify(enrichedManifest, null, 2)}\n`,
    'utf8',
  );

  console.log(
    JSON.stringify(
      {
        status: 'OK',
        outputDir: OUTPUT_DIR,
        sessionCount: enrichedManifest.sessionCount,
        eventCount: enrichedManifest.eventCount,
        armCounts: enrichedManifest.armCounts,
        spoilerBlockCount: enrichedManifest.fidelitySummary.spoilerBlockCount,
        fallbackCount: enrichedManifest.fidelitySummary.fallbackCount,
        offlineBufferedCount: enrichedManifest.fidelitySummary.offlineBufferedCount,
        piiRedactionCount: enrichedManifest.piiRedactionCount,
        rawResponsesStripped: enrichedManifest.rawResponsesStripped,
        piiRemaining: 0,
      },
      null,
      2,
    ),
  );
}

void generateDataset();
