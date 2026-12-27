import {
  generateBalancedRoster,
  OpenDGBLClient,
  SCHEMA_VERSION,
  type BalancedRoster,
  type ExperimentalArm,
  type SessionRecord,
  type StorageAdapter,
} from '@opendgbl/core';
import {
  createLengthAndToneGuardrail,
  createPIIGuardrail,
  createScaffoldEngine,
  createSpoilerGuardrail,
  MockLLMProvider,
  type HintBank,
  type LLMRequest,
} from '@opendgbl/scaffold';

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

const DEMO_HINT_BANK: HintBank = {
  level_1_optics: [
    {
      level: 1,
      id: 'opt_h1',
      text: 'Observe the mirror normal line and how incidence angle compares to reflection angle.',
      scaffoldLevel: 1,
    },
    {
      level: 2,
      id: 'opt_h2',
      text: 'A horizontal ray turning straight upward undergoes a 90-degree deflection split evenly at the mirror.',
      scaffoldLevel: 2,
    },
  ],
  level_2_photosynthesis: [
    {
      level: 1,
      id: 'photo_h1',
      text: 'Vary only one environmental factor at a time to identify the limiting variable.',
      scaffoldLevel: 1,
    },
    {
      level: 2,
      id: 'photo_h2',
      text: 'Watch for photoinhibition at extreme lamp levels; moderate-high light paired with balanced CO2 peaks output.',
      scaffoldLevel: 2,
    },
  ],
};

const DEMO_CODING_MAP: Record<string, string[]> = {
  level_start: ['EXPLORE'],
  attempt_submit: ['HYPOTHESIS_TEST'],
  error: ['ERROR_FEEDBACK'],
  puzzle_solved: ['SOLVE'],
  scaffold_delivered: ['SCAFFOLD_USE'],
  scaffold_blocked: ['SCAFFOLD_GUARDRAIL_FALLBACK'],
  scaffold_fallback: ['SCAFFOLD_GUARDRAIL_FALLBACK'],
  scaffold_suppressed: ['HELP_SEEK_CONTROL'],
  scaffold_adopted: ['SCAFFOLD_ADOPT'],
};

export interface ClassroomDemoOptions {
  /** Also generate a Day-14 delayed retention follow-up wave for every simulated learner (default `false`). */
  includeDelayedFollowUp?: boolean;
}

/**
 * Generates a balanced 3-arm classroom dataset (default N=15: 5 control, 5 static_hint, 5 llm_adaptive)
 * using the live OpenDGBL-Kit SDK, including deliberate spoiler-blocked LLM responses,
 * a simulated provider fallback, and realistic PII strings for scrubber auditing.
 * When `options.includeDelayedFollowUp` is `true`, appends a second Day-14 longitudinal
 * retention wave per learner with `'delayed'` post-test scores.
 */
export async function generateClassroomDemoSessions(
  storage: StorageAdapter,
  studentCount = 15,
  options?: ClassroomDemoOptions,
): Promise<SessionRecord[]> {
  let clockMs = 1_766_000_000_000;
  const rng = createSeededRng(20261226);

  const client = OpenDGBLClient.init({
    studyId: 'photon-lab-classroom-sim',
    gameId: 'photon-lab',
    gameVersion: '0.1.0',
    schemaVersion: SCHEMA_VERSION,
    arms: ['control', 'static_hint', 'llm_adaptive'],
    assignmentStrategy: 'blocked',
    subjectSalt: 'inspector-demo-salt-2026',
    codingMap: DEMO_CODING_MAP,
    storage,
    clock: () => {
      clockMs += 1800;
      return clockMs;
    },
    rng,
  });

  let llmCall = 0;
  const provider = new MockLLMProvider({
    modelId: 'mock-socratic-photon-v1',
    simulatedLatencyMs: 2,
    tokenUsage: { promptTokens: 112, completionTokens: 29, totalTokens: 141 },
    handler: (req: LLMRequest) => {
      llmCall += 1;
      if (llmCall === 1 || llmCall === 4) {
        return req.userPrompt.includes('level_2_photosynthesis')
          ? 'During photosynthesis, just set Lamp to 70% and CO2 to 60%.'
          : 'Just set the mirror to 45 degrees and you are done!';
      }
      if (llmCall === 3) {
        throw new Error('Simulated upstream 503 timeout');
      }
      if (llmCall === 5) {
        return 'Nice observation! Email lab.ta@zju.edu.cn if needed, or test changing CO2 next?';
      }
      return 'What happens to your sensor reading when you hold one control fixed and shift the other slightly?';
    },
  });

  const scaffoldEngine = createScaffoldEngine({
    client,
    hintBank: DEMO_HINT_BANK,
    provider,
    modelParams: { temperature: 0.25, maxTokens: 160, seed: 7 },
    guardrails: [
      createPIIGuardrail(),
      createSpoilerGuardrail(),
      createLengthAndToneGuardrail({ maxChars: 260, requireQuestionPrompt: true }),
    ],
    clock: () => {
      clockMs += 25;
      return clockMs;
    },
    rng,
  });

  const createdSessionIds: string[] = [];
  const day1Meta: Array<{
    subjectSeed: string;
    arm: ExperimentalArm;
    postScore: number;
    locale: string;
    idx: number;
  }> = [];

  for (let i = 1; i <= studentCount; i += 1) {
    const idx = String(i).padStart(2, '0');
    const email = `learner${idx}@school.edu.cn`;
    const phone = `138001381${idx}`;
    const studentNo = `20260200${idx}`;
    const zhName = i % 2 === 0 ? '王小明' : '李华';

    const session = await client.startSession({
      subjectSeed: `${studentNo}:${email}`,
      locale: i % 2 === 0 ? 'zh-CN' : 'en-US',
      metadata: {
        cohort: 'Classroom-Demo-15',
        noteWithPii: `Teacher roster ref: ${email}, 学号：${studentNo}`,
      },
    });
    createdSessionIds.push(session.sessionId);

    const preScore = 33 + ((i * 17) % 34);
    await client.logSurvey('pre', 'optics_knowledge', preScore);
    await client.logSurvey('pre', 'self_efficacy', 2 + (i % 3));

    // Level 1
    await client.logGameplay('level_start', {}, { levelId: 'level_1_optics', stanzaId: 'L1' });
    await client.logGameplay(
      'attempt_submit',
      {
        angle: 28,
        correct: false,
        note: `My name is Alex Chen and my phone is ${phone}.`,
      },
      { levelId: 'level_1_optics', stanzaId: 'L1' },
    );
    await client.logGameplay('error', { reason: 'undershoot' }, { levelId: 'level_1_optics', stanzaId: 'L1' });

    const s1 = await scaffoldEngine.requestScaffold({
      levelId: 'level_1_optics',
      stanzaId: 'L1',
      learnerInput: `我叫${zhName}，邮箱 ${email}，为什么光线没有打中上方传感器？`,
      gameState: { angle: 28 },
      forbiddenAnswers: ['45', '45°', '45 degrees'],
    });
    if (s1.delivered) {
      await scaffoldEngine.recordScaffoldAdoption(s1.audit.requestId, true, {
        levelId: 'level_1_optics',
        stanzaId: 'L1',
      });
    }

    await client.logGameplay('attempt_submit', { angle: 45, correct: true }, { levelId: 'level_1_optics', stanzaId: 'L1' });
    await client.logGameplay('puzzle_solved', { scorePct: 100 }, { levelId: 'level_1_optics', stanzaId: 'L1' });

    // Level 2
    await client.logGameplay('level_start', {}, { levelId: 'level_2_photosynthesis', stanzaId: 'L2' });
    await client.logGameplay(
      'attempt_submit',
      { light: 95, co2: 35, correct: false },
      { levelId: 'level_2_photosynthesis', stanzaId: 'L2' },
    );

    if (session.arm !== 'control' && i % 2 === 1) {
      await scaffoldEngine.requestScaffold({
        levelId: 'level_2_photosynthesis',
        stanzaId: 'L2',
        learnerInput: `Student ID: ${studentNo} — lamp is 95% but oxygen dropped!`,
        gameState: { light: 95, co2: 35 },
        forbiddenAnswers: ['70%', '60%', 'photosynthesis'],
      });
    }

    await client.logGameplay(
      'attempt_submit',
      { light: 70, co2: 60, correct: true },
      { levelId: 'level_2_photosynthesis', stanzaId: 'L2' },
    );
    await client.logGameplay('puzzle_solved', { scorePct: 100 }, { levelId: 'level_2_photosynthesis', stanzaId: 'L2' });

    const gain = session.arm === 'llm_adaptive' ? 32 : session.arm === 'static_hint' ? 22 : 11;
    const postScore = Math.min(100, preScore + gain);
    await client.logSurvey('post', 'optics_knowledge', postScore);
    await client.logSurvey('post', 'self_efficacy', Math.min(5, 3 + (i % 3)));
    await client.endSession({ levelsCompleted: 2, wave: 'day1_intervention' });

    day1Meta.push({
      subjectSeed: `${studentNo}:${email}`,
      arm: session.arm,
      postScore,
      locale: i % 2 === 0 ? 'zh-CN' : 'en-US',
      idx: i,
    });
  }

  if (options?.includeDelayedFollowUp) {
    // Advance synthetic clock by 14 days for Day-14 delayed retention follow-up wave
    clockMs += 14 * 24 * 60 * 60 * 1000;
    for (const learner of day1Meta) {
      const delayedSession = await client.startSession({
        subjectSeed: learner.subjectSeed,
        forcedArm: learner.arm,
        locale: learner.locale,
        metadata: {
          cohort: 'Classroom-Demo-15',
          wave: 'day14_delayed',
        },
      });
      createdSessionIds.push(delayedSession.sessionId);

      await client.logGameplay(
        'level_start',
        { wave: 'day14_delayed' },
        { levelId: 'level_3_retention', stanzaId: 'L3_RETENTION' },
      );
      await client.logGameplay(
        'attempt_submit',
        { correct: true, wave: 'day14_delayed' },
        { levelId: 'level_3_retention', stanzaId: 'L3_RETENTION' },
      );
      await client.logGameplay(
        'puzzle_solved',
        { scorePct: 95 },
        { levelId: 'level_3_retention', stanzaId: 'L3_RETENTION' },
      );

      // Modest realistic retention decay (smaller decay in llm_adaptive arm)
      const decay =
        learner.arm === 'llm_adaptive' ? 3 : learner.arm === 'static_hint' ? 6 : 9;
      const delayedScore = Math.max(0, learner.postScore - decay);
      await client.logSurvey('delayed', 'optics_knowledge', delayedScore);
      await client.logSurvey('delayed', 'self_efficacy', Math.min(5, 3 + (learner.idx % 3)));
      await client.endSession({ levelsCompleted: 1, wave: 'day14_delayed' });
    }
  }

  const allRecords = await storage.listSessionRecords();
  const idSet = new Set(createdSessionIds);
  return allRecords.filter((r) => idSet.has(r.session.sessionId));
}

function isRecordObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSessionRecord(value: unknown): value is SessionRecord {
  if (!isRecordObject(value)) {
    return false;
  }
  const session = value.session;
  const events = value.events;
  return (
    isRecordObject(session) &&
    typeof session.sessionId === 'string' &&
    typeof session.subjectId === 'string' &&
    typeof session.arm === 'string' &&
    Array.isArray(events)
  );
}

/**
 * Parses uploaded JSON into `SessionRecord[]`. Accepts:
 * - An `AnonymizedBundle` (`{ manifest, sessions, exports }`)
 * - An array of `SessionRecord[]`
 * - A single `SessionRecord`
 */
export function parseImportedSessionsJson(rawJson: string): SessionRecord[] {
  const parsed: unknown = JSON.parse(rawJson);

  if (Array.isArray(parsed)) {
    const valid = parsed.filter(isSessionRecord);
    if (valid.length === 0) {
      throw new Error('JSON array did not contain valid OpenDGBL SessionRecord entries.');
    }
    return valid;
  }

  if (isSessionRecord(parsed)) {
    return [parsed];
  }

  if (isRecordObject(parsed) && Array.isArray(parsed.sessions)) {
    const valid = parsed.sessions.filter(isSessionRecord);
    if (valid.length === 0) {
      throw new Error('Imported bundle did not contain valid sessions.');
    }
    return valid;
  }

  throw new Error(
    'Unsupported JSON format. Expected SessionRecord, SessionRecord[], or AnonymizedBundle.',
  );
}

export interface SessionMergeResult {
  merged: SessionRecord[];
  toPersist: SessionRecord[];
  added: number;
  updated: number;
  skipped: number;
}

function isIncomingMoreComplete(existing: SessionRecord, incoming: SessionRecord): boolean {
  const existingEnded = Boolean(existing.session.endedAtIso);
  const incomingEnded = Boolean(incoming.session.endedAtIso);
  if (incomingEnded && !existingEnded) {
    return true;
  }
  if (!incomingEnded && existingEnded) {
    return false;
  }
  if (incoming.events.length > existing.events.length) {
    return true;
  }
  if (
    incoming.events.length === existing.events.length &&
    incoming.session.endedAtIso &&
    existing.session.endedAtIso &&
    incoming.session.endedAtIso > existing.session.endedAtIso
  ) {
    return true;
  }
  return false;
}

/**
 * Deduplicates and merges multi-file classroom imports by `sessionId`, keeping the
 * most complete record (ended over in-progress, or more timeline events) while counting
 * added, updated, and duplicate-skipped sessions.
 */
export function mergeSessionRecords(
  existing: readonly SessionRecord[],
  incoming: readonly SessionRecord[],
): SessionMergeResult {
  const byId = new Map<string, SessionRecord>();
  for (const rec of existing) {
    byId.set(rec.session.sessionId, rec);
  }

  const persistedIds = new Set<string>();
  let added = 0;
  let updated = 0;
  let skipped = 0;

  for (const rec of incoming) {
    const sid = rec.session.sessionId;
    const current = byId.get(sid);
    if (!current) {
      byId.set(sid, rec);
      persistedIds.add(sid);
      added += 1;
    } else if (isIncomingMoreComplete(current, rec)) {
      byId.set(sid, rec);
      persistedIds.add(sid);
      updated += 1;
    } else {
      skipped += 1;
    }
  }

  const merged = Array.from(byId.values()).sort((a, b) =>
    a.session.startedAtIso.localeCompare(b.session.startedAtIso),
  );
  const toPersist = merged.filter((r) => persistedIds.has(r.session.sessionId));

  return { merged, toPersist, added, updated, skipped };
}

/**
 * Generates an offline block-balanced classroom entry-code roster (`P01..P40`).
 */
export function buildClassroomRoster(options: {
  studyId: string;
  count: number;
  codePrefix?: string;
  arms?: readonly ExperimentalArm[];
  rng?: () => number;
}): BalancedRoster {
  const arms: readonly ExperimentalArm[] =
    options.arms && options.arms.length > 0
      ? options.arms
      : ['control', 'static_hint', 'llm_adaptive'];
  return generateBalancedRoster({
    studyId: options.studyId.trim() || 'classroom-study',
    arms,
    count: Math.max(1, Math.min(5000, Math.floor(options.count))),
    codePrefix: options.codePrefix?.trim() || 'P',
    rng: options.rng,
  });
}
