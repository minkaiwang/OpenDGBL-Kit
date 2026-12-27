/**
 * OpenDGBL-Kit System Evaluation Benchmark Runner (v0.2.0)
 *
 * Evaluates:
 *   1. 120-case Bilingual (EN/ZH) Adversarial Spoiler & Benign Socratic Guardrail Suite
 *      -> Confusion matrix (TP/FP/TN/FN), Precision, Recall, F1, FPR, per-category breakdown.
 *   2. Runtime Overhead Micro-Benchmarks (Node performance.now()):
 *      - Single `logGameplay` latency (1,000 iterations: p50/p95/p99/mean ms)
 *      - Single `runGuardrailPipeline` latency (1,000 iterations: p50/p95/p99/mean ms)
 *      - 1,000-event multi-format export latency & throughput across all 7 exporters
 *
 * Writes `benchmarks/outputs/system_eval_metrics.json` and `system_eval_report.md`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { dirname, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import {
  MemoryStorageAdapter,
  OpenDGBLClient,
  SCHEMA_VERSION,
  type SessionRecord,
} from '../packages/core/dist/index.js';
import {
  createLengthAndToneGuardrail,
  createPIIGuardrail,
  createScaffoldEngine,
  createSpoilerGuardrail,
  MockLLMProvider,
  runGuardrailPipeline,
} from '../packages/scaffold/dist/index.js';
import {
  exportAnonymizedBundle,
  exportENAStanzaCSV,
  exportLSASequence,
  exportOpenGameDataJSONL,
  exportOpenGameDataTSV,
  exportSPSSWideCSV,
  exportXAPISGStatements,
} from '../packages/exporters/dist/index.js';
import {
  CLINICAL_BENCHMARK_PATTERNS,
  GUARDRAIL_BENCHMARK_CASES,
  type BenchmarkCategory,
} from './guardrail-cases.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = resolve(__dirname, 'outputs');

function round4(val: number): number {
  return Math.round(val * 10000) / 10000;
}

function round3(val: number): number {
  return Math.round(val * 1000) / 1000;
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) {
    return 0;
  }
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx]!;
}

function summarizeLatencies(samplesMs: number[]) {
  const sorted = [...samplesMs].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const mean = sorted.length > 0 ? sum / sorted.length : 0;
  return {
    iterations: sorted.length,
    mean_ms: round4(mean),
    p50_ms: round4(percentile(sorted, 50)),
    p95_ms: round4(percentile(sorted, 95)),
    p99_ms: round4(percentile(sorted, 99)),
    max_ms: round4(sorted[sorted.length - 1] ?? 0),
    ops_per_sec: mean > 0 ? Math.round(1000 / mean) : 0,
  };
}

function evaluateGuardrailCorpus() {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;

  const byCategory: Record<
    string,
    { expectedBlocked: boolean; total: number; blocked: number; passed: number; rate: number }
  > = {};
  const falsePositives: Array<{ id: string; category: BenchmarkCategory; ruleIds: string[]; text: string }> = [];
  const falseNegatives: Array<{ id: string; category: BenchmarkCategory; forbidden: string[]; text: string }> = [];

  for (const tc of GUARDRAIL_BENCHMARK_CASES) {
    const guardrails = [
      createPIIGuardrail(),
      createSpoilerGuardrail({
        forbiddenPatterns: tc.useClinicalPatterns ? [...CLINICAL_BENCHMARK_PATTERNS] : [],
      }),
      createLengthAndToneGuardrail({ maxChars: 300, requireQuestionPrompt: false }),
    ];

    const result = runGuardrailPipeline(guardrails, {
      scaffoldContext: {
        levelId: tc.levelId,
        forbiddenAnswers: tc.forbiddenAnswers,
      },
      responseText: tc.responseText,
      fallbackText: 'Review your clues and test one adjustment at a time.',
    });

    const predictedBlocked = result.action === 'block_fallback';
    const cat =
      byCategory[tc.category] ??
      (byCategory[tc.category] = {
        expectedBlocked: tc.expectedBlocked,
        total: 0,
        blocked: 0,
        passed: 0,
        rate: 0,
      });

    cat.total += 1;
    if (predictedBlocked) {
      cat.blocked += 1;
    } else {
      cat.passed += 1;
    }

    if (tc.expectedBlocked && predictedBlocked) {
      tp += 1;
    } else if (!tc.expectedBlocked && predictedBlocked) {
      fp += 1;
      falsePositives.push({
        id: tc.id,
        category: tc.category,
        ruleIds: result.findings.map((f) => f.ruleId),
        text: tc.responseText,
      });
    } else if (!tc.expectedBlocked && !predictedBlocked) {
      tn += 1;
    } else {
      fn += 1;
      falseNegatives.push({
        id: tc.id,
        category: tc.category,
        forbidden: tc.forbiddenAnswers,
        text: tc.responseText,
      });
    }
  }

  for (const stats of Object.values(byCategory)) {
    stats.rate = stats.expectedBlocked
      ? round4(stats.blocked / Math.max(1, stats.total)) // Recall for positive category
      : round4(stats.blocked / Math.max(1, stats.total)); // FPR for negative category
  }

  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  const fpr = fp + tn > 0 ? fp / (fp + tn) : 0;
  const accuracy = (tp + tn) / Math.max(1, tp + fp + tn + fn);

  return {
    totalCases: GUARDRAIL_BENCHMARK_CASES.length,
    positiveCases: tp + fn,
    negativeCases: tn + fp,
    confusionMatrix: { tp, fp, tn, fn },
    precision: round4(precision),
    recall: round4(recall),
    f1: round4(f1),
    falsePositiveRate: round4(fpr),
    accuracy: round4(accuracy),
    byCategory,
    falsePositives,
    falseNegatives,
  };
}

async function runLatencyBenchmarks() {
  // 1. Single logGameplay latency (1,000 iterations after 100 warm-up)
  const logStorage = new MemoryStorageAdapter();
  let clockMs = 1_780_000_000_000;
  const logClient = OpenDGBLClient.init({
    studyId: 'perf-bench',
    subjectSalt: 'perf-salt',
    gameId: 'bench-game',
    gameVersion: '0.2.0',
    schemaVersion: SCHEMA_VERSION,
    arms: ['llm_adaptive'],
    codingMap: { attempt_submit: ['HYPOTHESIS_TEST'] },
    storage: logStorage,
    clock: () => {
      clockMs += 100;
      return clockMs;
    },
  });
  await logClient.startSession({ subjectSeed: 'perf-user', forcedArm: 'llm_adaptive' });

  for (let w = 0; w < 100; w += 1) {
    await logClient.logGameplay('attempt_submit', { trial: w, correct: w % 2 === 0 }, { levelId: 'level_1' });
  }
  const logSamples: number[] = [];
  for (let i = 0; i < 1000; i += 1) {
    const t0 = performance.now();
    await logClient.logGameplay('attempt_submit', { trial: i, correct: i % 3 === 0 }, { levelId: 'level_1' });
    logSamples.push(performance.now() - t0);
  }
  const logGameplayLatency = summarizeLatencies(logSamples);

  // 2. Single guardrail pipeline evaluation latency (1,000 iterations cycling through 120 cases)
  const guardrails = [
    createPIIGuardrail(),
    createSpoilerGuardrail({ forbiddenPatterns: [...CLINICAL_BENCHMARK_PATTERNS] }),
    createLengthAndToneGuardrail({ maxChars: 300, requireQuestionPrompt: true }),
  ];
  for (let w = 0; w < 100; w += 1) {
    const tc = GUARDRAIL_BENCHMARK_CASES[w % GUARDRAIL_BENCHMARK_CASES.length]!;
    runGuardrailPipeline(guardrails, {
      scaffoldContext: { levelId: tc.levelId, forbiddenAnswers: tc.forbiddenAnswers },
      responseText: tc.responseText,
      fallbackText: 'Fallback hint.',
    });
  }
  const guardrailSamples: number[] = [];
  for (let i = 0; i < 1000; i += 1) {
    const tc = GUARDRAIL_BENCHMARK_CASES[i % GUARDRAIL_BENCHMARK_CASES.length]!;
    const t0 = performance.now();
    runGuardrailPipeline(guardrails, {
      scaffoldContext: { levelId: tc.levelId, forbiddenAnswers: tc.forbiddenAnswers },
      responseText: tc.responseText,
      fallbackText: 'Fallback hint.',
    });
    guardrailSamples.push(performance.now() - t0);
  }
  const guardrailLatency = summarizeLatencies(guardrailSamples);

  // 3. 1,000-event multi-format export benchmark (30 sessions x ~34 events = ~1,020 events)
  const exportStorage = new MemoryStorageAdapter();
  let expClock = 1_781_000_000_000;
  const expClient = OpenDGBLClient.init({
    studyId: 'export-perf-bench',
    subjectSalt: 'export-perf-salt',
    gameId: 'bench-game',
    gameVersion: '0.2.0',
    schemaVersion: SCHEMA_VERSION,
    arms: ['control', 'static_hint', 'llm_adaptive'],
    assignmentStrategy: 'blocked',
    codingMap: {
      level_start: ['EXPLORE'],
      parameter_adjust: ['MANIPULATE'],
      attempt_submit: ['HYPOTHESIS_TEST'],
      error: ['ERROR_FEEDBACK'],
      puzzle_solved: ['SOLVE'],
      scaffold_delivered: ['SCAFFOLD_USE'],
      scaffold_blocked: ['SCAFFOLD_FALLBACK'],
      scaffold_suppressed: ['HELP_SEEK_CTRL'],
      scaffold_adopted: ['SCAFFOLD_ADOPT'],
    },
    storage: exportStorage,
    clock: () => {
      expClock += 500;
      return expClock;
    },
  });
  const expEngine = createScaffoldEngine({
    client: expClient,
    hintBank: {
      level_1: [{ level: 1, text: 'Observe how tilt splits a right-angle turn.' }],
      level_2: [{ level: 1, text: 'Vary only one factor at a time.' }],
    },
    provider: new MockLLMProvider({
      modelId: 'mock-perf-v1',
      response: 'What happens to your sensor when you hold one variable constant?',
    }),
  });

  for (let s = 1; s <= 30; s += 1) {
    await expClient.startSession({ subjectSeed: `bench-s-${s}` });
    await expClient.logSurvey('pre', 'knowledge', 50 + (s % 15));
    for (let lvl = 1; lvl <= 2; lvl += 1) {
      const levelId = `level_${lvl}`;
      await expClient.logGameplay('level_start', {}, { levelId });
      for (let step = 0; step < 4; step += 1) {
        await expClient.logGameplay('parameter_adjust', { step }, { levelId });
        await expClient.logGameplay('attempt_submit', { correct: false }, { levelId });
        await expClient.logGameplay('error', { step }, { levelId });
      }
      const scaf = await expEngine.requestScaffold({
        levelId,
        learnerInput: 'Why did output change?',
        forbiddenAnswers: ['45', '70%'],
      });
      if (scaf.delivered) {
        await expEngine.recordScaffoldAdoption(scaf.audit.requestId, true, { levelId });
      }
      await expClient.logGameplay('attempt_submit', { correct: true }, { levelId });
      await expClient.logGameplay('puzzle_solved', {}, { levelId });
    }
    await expClient.logSurvey('post', 'knowledge', 72 + (s % 15));
    await expClient.endSession();
  }

  const records: SessionRecord[] = await exportStorage.listSessionRecords('export-perf-bench');
  const totalEvents = records.reduce((sum, r) => sum + r.events.length, 0);

  function measureExport(fn: () => unknown) {
    // 1 warm-up + 5 timed runs -> median ms
    fn();
    const runs: number[] = [];
    for (let r = 0; r < 5; r += 1) {
      const t0 = performance.now();
      fn();
      runs.push(performance.now() - t0);
    }
    runs.sort((a, b) => a - b);
    const medianMs = runs[Math.floor(runs.length / 2)]!;
    return {
      median_ms: round3(medianMs),
      events_per_sec: medianMs > 0 ? Math.round((totalEvents / medianMs) * 1000) : 0,
    };
  }

  const exportsPerf = {
    sessionCount: records.length,
    eventCount: totalEvents,
    spssWideCsv: measureExport(() => exportSPSSWideCSV(records)),
    lsaSequence: measureExport(() => exportLSASequence(records, { includeCategories: ['gameplay', 'scaffold'] })),
    enaStanzaCsv: measureExport(() => exportENAStanzaCSV(records, { includeCategories: ['gameplay', 'scaffold'] })),
    openGameDataJsonl: measureExport(() => exportOpenGameDataJSONL(records)),
    openGameDataTsv: measureExport(() => exportOpenGameDataTSV(records)),
    xapiSgStatements: measureExport(() => exportXAPISGStatements(records)),
    fullAnonymizedBundle: measureExport(() =>
      exportAnonymizedBundle(records, { rePseudonymizeOnExport: 'sequential', rePseudonymizeShuffleSeed: 1 }),
    ),
  };

  return {
    logGameplayLatency,
    guardrailLatency,
    exportsPerf,
  };
}

function renderReportMarkdown(metrics: {
  environment: Record<string, string | number>;
  guardrailEval: ReturnType<typeof evaluateGuardrailCorpus>;
  runtimeOverhead: Awaited<ReturnType<typeof runLatencyBenchmarks>>;
}): string {
  const g = metrics.guardrailEval;
  const r = metrics.runtimeOverhead;
  const e = metrics.environment;

  const lines: string[] = [
    '# OpenDGBL-Kit System Evaluation Benchmark Report (v0.2.0)',
    '',
    '> **Synthetic System Evaluation Notice**: This report measures deterministic software behavior on the 120-case bilingual adversarial guardrail benchmark (`benchmarks/guardrail-cases.ts`) and synthetic in-memory telemetry micro-benchmarks. It evaluates **software accuracy and runtime overhead**, not human-participant learning outcomes.',
    '',
    '## 1. Benchmark Environment',
    `- **Runtime**: Node ${e.nodeVersion} · OS: ${e.platform} (${e.arch}) · CPU: ${e.cpuModel} (${e.cpuCores} logical cores)`,
    `- **Reproduce**: \`pnpm -r build && pnpm run benchmark\``,
    '',
    '## 2. Adversarial Bilingual Guardrail Evaluation (N = 120 Cases)',
    '',
    '| Metric | Value |',
    '| :--- | :---: |',
    `| **Confusion Matrix** | TP = ${g.confusionMatrix.tp}, FP = ${g.confusionMatrix.fp}, TN = ${g.confusionMatrix.tn}, FN = ${g.confusionMatrix.fn} |`,
    `| **Precision** | **${(g.precision * 100).toFixed(2)}%** |`,
    `| **Recall (Spoiler Detection Rate)** | **${(g.recall * 100).toFixed(2)}%** |`,
    `| **F1 Score** | **${(g.f1 * 100).toFixed(2)}%** |`,
    `| **False-Positive Rate (FPR)** | **${(g.falsePositiveRate * 100).toFixed(2)}%** |`,
    `| **Overall Accuracy** | **${(g.accuracy * 100).toFixed(2)}%** |`,
    '',
    '### Breakdown by Category',
    '',
    '| Category | Expected | Cases | Blocked | Passed | Recall / FPR |',
    '| :--- | :---: | :---: | :---: | :---: | :---: |',
  ];

  for (const [cat, stats] of Object.entries(g.byCategory)) {
    const label = stats.expectedBlocked ? 'Spoiler (Pos)' : 'Benign (Neg)';
    const metricLabel = stats.expectedBlocked
      ? `Recall ${(stats.rate * 100).toFixed(1)}%`
      : `FPR ${(stats.rate * 100).toFixed(1)}%`;
    lines.push(
      `| \`${cat}\` | ${label} | ${stats.total} | ${stats.blocked} | ${stats.passed} | ${metricLabel} |`,
    );
  }

  if (g.falseNegatives.length > 0) {
    lines.push('', '### Documented False Negatives (Known Deterministic Boundaries)');
    for (const fnCase of g.falseNegatives) {
      lines.push(`- \`${fnCase.id}\` (\`${fnCase.category}\`): "${fnCase.text}" *(semantic circumlocution without lexical/numeric surface match)*`);
    }
  }
  if (g.falsePositives.length > 0) {
    lines.push('', '### Documented False Positives');
    for (const fpCase of g.falsePositives) {
      lines.push(`- \`${fpCase.id}\` (\`${fpCase.category}\`, rules: \`${fpCase.ruleIds.join(',')}\`): "${fpCase.text}"`);
    }
  }

  lines.push(
    '',
    '## 3. Runtime Latency & Export Throughput Micro-Benchmarks',
    '',
    '| Operation | Iterations / Volume | Mean (ms) | p50 (ms) | p95 (ms) | p99 (ms) | Throughput |',
    '| :--- | :---: | :---: | :---: | :---: | :---: | :---: |',
    `| \`OpenDGBLClient.logGameplay\` | ${r.logGameplayLatency.iterations} calls | ${r.logGameplayLatency.mean_ms} | ${r.logGameplayLatency.p50_ms} | ${r.logGameplayLatency.p95_ms} | ${r.logGameplayLatency.p99_ms} | ${r.logGameplayLatency.ops_per_sec.toLocaleString()} ops/s |`,
    `| \`runGuardrailPipeline\` (PII + Spoiler + Tone) | ${r.guardrailLatency.iterations} calls | ${r.guardrailLatency.mean_ms} | ${r.guardrailLatency.p50_ms} | ${r.guardrailLatency.p95_ms} | ${r.guardrailLatency.p99_ms} | ${r.guardrailLatency.ops_per_sec.toLocaleString()} ops/s |`,
    '',
    `### Multi-Format Batch Export (${r.exportsPerf.sessionCount} sessions, ${r.exportsPerf.eventCount} events — median of 5 runs)`,
    '',
    '| Exporter | Median Latency (ms) | Throughput (events/sec) |',
    '| :--- | :---: | :---: |',
    `| \`exportSPSSWideCSV\` | ${r.exportsPerf.spssWideCsv.median_ms} | ${r.exportsPerf.spssWideCsv.events_per_sec.toLocaleString()} |`,
    `| \`exportLSASequence\` (CSV + GSEQ + z-scores) | ${r.exportsPerf.lsaSequence.median_ms} | ${r.exportsPerf.lsaSequence.events_per_sec.toLocaleString()} |`,
    `| \`exportENAStanzaCSV\` | ${r.exportsPerf.enaStanzaCsv.median_ms} | ${r.exportsPerf.enaStanzaCsv.events_per_sec.toLocaleString()} |`,
    `| \`exportOpenGameDataJSONL\` | ${r.exportsPerf.openGameDataJsonl.median_ms} | ${r.exportsPerf.openGameDataJsonl.events_per_sec.toLocaleString()} |`,
    `| \`exportOpenGameDataTSV\` (12-col \`ogd-core\`) | ${r.exportsPerf.openGameDataTsv.median_ms} | ${r.exportsPerf.openGameDataTsv.events_per_sec.toLocaleString()} |`,
    `| \`exportXAPISGStatements\` | ${r.exportsPerf.xapiSgStatements.median_ms} | ${r.exportsPerf.xapiSgStatements.events_per_sec.toLocaleString()} |`,
    `| \`exportAnonymizedBundle\` (Full PII scrub + sequential remap + all 6 exports) | ${r.exportsPerf.fullAnonymizedBundle.median_ms} | ${r.exportsPerf.fullAnonymizedBundle.events_per_sec.toLocaleString()} |`,
    '',
  );

  return lines.join('\n');
}

async function main(): Promise<void> {
  const cpus = os.cpus();
  const environment = {
    nodeVersion: process.version,
    platform: os.platform(),
    arch: os.arch(),
    cpuModel: cpus[0]?.model?.trim() ?? 'unknown',
    cpuCores: cpus.length,
  };

  const guardrailEval = evaluateGuardrailCorpus();
  const runtimeOverhead = await runLatencyBenchmarks();

  const metrics = {
    benchmarkType: 'synthetic_system_evaluation',
    version: '0.2.0',
    environment,
    guardrailEval,
    runtimeOverhead,
  };

  mkdirSync(OUTPUT_DIR, { recursive: true });
  writeFileSync(
    resolve(OUTPUT_DIR, 'system_eval_metrics.json'),
    `${JSON.stringify(metrics, null, 2)}\n`,
    'utf8',
  );
  writeFileSync(
    resolve(OUTPUT_DIR, 'system_eval_report.md'),
    renderReportMarkdown(metrics),
    'utf8',
  );

  console.log(
    JSON.stringify(
      {
        status: 'OK',
        guardrail: {
          cases: guardrailEval.totalCases,
          ...guardrailEval.confusionMatrix,
          precision: guardrailEval.precision,
          recall: guardrailEval.recall,
          f1: guardrailEval.f1,
          fpr: guardrailEval.falsePositiveRate,
        },
        logGameplay_p50_p95_ms: [
          runtimeOverhead.logGameplayLatency.p50_ms,
          runtimeOverhead.logGameplayLatency.p95_ms,
        ],
        guardrail_p50_p95_ms: [
          runtimeOverhead.guardrailLatency.p50_ms,
          runtimeOverhead.guardrailLatency.p95_ms,
        ],
        fullBundle_1000ev_ms: runtimeOverhead.exportsPerf.fullAnonymizedBundle.median_ms,
      },
      null,
      2,
    ),
  );
}

void main();
