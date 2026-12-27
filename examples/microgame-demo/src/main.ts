import {
  IndexedDBStorageAdapter,
  OpenDGBLClient,
  SCHEMA_VERSION,
  type ExperimentalArm,
  type SessionContext,
  type TimelineEvent,
} from '@opendgbl/core';
import {
  computeFidelitySummary,
  createLengthAndToneGuardrail,
  createPIIGuardrail,
  createScaffoldEngine,
  createSpoilerGuardrail,
  MockLLMProvider,
  OpenAICompatibleProvider,
  type LLMProvider,
  type ScaffoldEngine,
  type ScaffoldResult,
} from '@opendgbl/scaffold';
import { exportAnonymizedBundle } from '@opendgbl/exporters';
import {
  CODING_MAP,
  GAME_ID,
  GAME_VERSION,
  HINT_BANK,
  LEVELS,
  POST_SURVEY_QUESTIONS,
  PRE_SURVEY_QUESTIONS,
  scoreSurvey,
  STUDY_ID,
  type LevelEvaluation,
  type LevelSpec,
} from './puzzles.js';
import { renderLevelSvg } from './svg-views.js';

type Screen = 'setup' | 'play' | 'post' | 'summary';
type ArmChoice = 'auto' | 'control' | 'static_hint' | 'llm_adaptive';

interface DemoCursor {
  sessionId: string;
  screen: 'play' | 'post';
  levelIndex: number;
  solvedLevels: string[];
}

const CURSOR_STORAGE_KEY = 'opendgbl_photon_lab_cursor_v1';

interface AppState {
  screen: Screen;
  subjectSeed: string;
  armChoice: ArmChoice;
  llmMode: 'mock' | 'byo';
  byoBaseUrl: string;
  byoApiKey: string;
  byoModelId: string;
  preAnswers: Record<string, string>;
  preEfficacy: number;
  postAnswers: Record<string, string>;
  postEfficacy: number;
  levelIndex: number;
  solvedLevels: Set<string>;
  controlValues: Record<string, Record<string, number>>;
  lastEval: LevelEvaluation | null;
  learnerQuestion: string;
  lastScaffold: ScaffoldResult | null;
  adoptionRecordedFor: string | null;
  busyScaffold: boolean;
  events: TimelineEvent[];
  session: SessionContext | null;
  resumableSession: SessionContext | null;
  statusMessage: string;
}

const storage = new IndexedDBStorageAdapter();

const client = OpenDGBLClient.init({
  studyId: STUDY_ID,
  gameId: GAME_ID,
  gameVersion: GAME_VERSION,
  schemaVersion: SCHEMA_VERSION,
  arms: ['control', 'static_hint', 'llm_adaptive'],
  assignmentStrategy: 'deterministic_hash',
  subjectSalt: 'photon-lab-salt-v1',
  codingMap: CODING_MAP,
  storage,
});

let forceSpoilerNextCall = false;
let scaffoldEngine: ScaffoldEngine | null = null;

function initialControlValues(): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  for (const level of LEVELS) {
    const map: Record<string, number> = {};
    for (const ctrl of level.controls) {
      map[ctrl.key] = ctrl.initial;
    }
    out[level.id] = map;
  }
  return out;
}

const state: AppState = {
  screen: 'setup',
  subjectSeed: 'learner-demo-01',
  armChoice: 'llm_adaptive',
  llmMode: 'mock',
  byoBaseUrl: 'https://api.openai.com/v1',
  byoApiKey: '',
  byoModelId: 'gpt-4o-mini',
  preAnswers: {},
  preEfficacy: 3,
  postAnswers: {},
  postEfficacy: 4,
  levelIndex: 0,
  solvedLevels: new Set(),
  controlValues: initialControlValues(),
  lastEval: null,
  learnerQuestion: '',
  lastScaffold: null,
  adoptionRecordedFor: null,
  busyScaffold: false,
  events: [],
  session: null,
  resumableSession: null,
  statusMessage: '',
};

function currentLevel(): LevelSpec {
  return LEVELS[state.levelIndex] ?? LEVELS[0]!;
}

function buildProvider(): LLMProvider {
  if (state.llmMode === 'byo' && state.byoBaseUrl.trim() && state.byoModelId.trim()) {
    const byo = new OpenAICompatibleProvider({
      baseUrl: state.byoBaseUrl.trim(),
      apiKey: state.byoApiKey.trim() || undefined,
      modelId: state.byoModelId.trim(),
      defaultParams: { temperature: 0.3, maxTokens: 160 },
    });
    return {
      modelId: byo.modelId,
      async generate(req) {
        if (forceSpoilerNextCall) {
          forceSpoilerNextCall = false;
          return {
            text: currentLevel().spoilerTestResponse,
            modelId: `${byo.modelId}-spoiler-sim`,
            latencyMs: 5,
          };
        }
        return byo.generate(req);
      },
    };
  }

  return new MockLLMProvider({
    modelId: 'mock-socratic-photon-v1',
    simulatedLatencyMs: 60,
    tokenUsage: { promptTokens: 96, completionTokens: 28, totalTokens: 124 },
    handler: () => {
      const level = currentLevel();
      if (forceSpoilerNextCall) {
        forceSpoilerNextCall = false;
        return level.spoilerTestResponse;
      }
      const vals = state.controlValues[level.id] ?? {};
      return level.socraticMockReply(vals, state.learnerQuestion);
    },
  });
}

function initScaffoldEngine(): void {
  scaffoldEngine = createScaffoldEngine({
    client,
    hintBank: HINT_BANK,
    provider: buildProvider(),
    modelParams: { temperature: 0.3, maxTokens: 160, seed: 42 },
    guardrails: [
      createPIIGuardrail(),
      createSpoilerGuardrail(),
      createLengthAndToneGuardrail({ maxChars: 280, requireQuestionPrompt: true }),
    ],
  });
}

function saveCursor(): void {
  if (!state.session) {
    return;
  }
  if (state.screen === 'play' || state.screen === 'post') {
    const cursor: DemoCursor = {
      sessionId: state.session.sessionId,
      screen: state.screen,
      levelIndex: state.levelIndex,
      solvedLevels: Array.from(state.solvedLevels),
    };
    try {
      localStorage.setItem(CURSOR_STORAGE_KEY, JSON.stringify(cursor));
    } catch {
      // Ignore storage quota errors in restricted frames
    }
  } else {
    clearCursor();
  }
}

function clearCursor(): void {
  try {
    localStorage.removeItem(CURSOR_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

function loadCursor(): DemoCursor | null {
  try {
    const raw = localStorage.getItem(CURSOR_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    return JSON.parse(raw) as DemoCursor;
  } catch {
    return null;
  }
}

async function detectResumableSession(): Promise<void> {
  const sessions = await storage.listSessions(STUDY_ID);
  const incomplete = sessions.filter((s) => !s.endedAtIso);
  if (incomplete.length > 0) {
    state.resumableSession = incomplete[incomplete.length - 1] ?? null;
  } else {
    state.resumableSession = null;
  }
}

async function refreshEvents(): Promise<void> {
  state.events = await client.getEvents();
}

async function handleStartNewSession(): Promise<void> {
  const preAnswered = PRE_SURVEY_QUESTIONS.every((q) => Boolean(state.preAnswers[q.id]));
  if (!preAnswered) {
    state.statusMessage = 'Please answer all 3 pre-test items before entering the lab.';
    render();
    return;
  }

  state.statusMessage = '';
  const forcedArm: ExperimentalArm | undefined =
    state.armChoice === 'auto' ? undefined : state.armChoice;

  const session = await client.startSession({
    subjectSeed: state.subjectSeed.trim() || `learner-${Date.now()}`,
    forcedArm,
    locale: navigator.language || 'en-US',
    metadata: {
      demoApp: 'photon-lab',
      llmMode: state.llmMode,
    },
  });

  state.session = session;
  state.resumableSession = null;
  state.levelIndex = 0;
  state.solvedLevels = new Set();
  state.controlValues = initialControlValues();
  state.lastEval = null;
  state.lastScaffold = null;
  state.adoptionRecordedFor = null;
  state.learnerQuestion = '';

  const preScore = scoreSurvey(PRE_SURVEY_QUESTIONS, state.preAnswers);
  await client.logSurvey('pre', 'optics_knowledge', preScore);
  await client.logSurvey('pre', 'self_efficacy', state.preEfficacy);

  initScaffoldEngine();
  await client.logGameplay(
    'level_start',
    { title: LEVELS[0]!.title },
    { levelId: LEVELS[0]!.id, stanzaId: LEVELS[0]!.stanzaId },
  );

  state.screen = 'play';
  saveCursor();
  await refreshEvents();
  render();
}

async function handleResumeSession(): Promise<void> {
  if (!state.resumableSession) {
    return;
  }
  const resumed = await client.resumeSession(state.resumableSession.sessionId);
  if (!resumed) {
    state.resumableSession = null;
    render();
    return;
  }

  state.session = resumed;
  state.resumableSession = null;
  initScaffoldEngine();
  await refreshEvents();

  // Reconstruct solved levels from timeline events + saved UI cursor
  const solved = new Set<string>();
  for (const ev of state.events) {
    if (ev.eventType === 'puzzle_solved' && ev.levelId) {
      solved.add(ev.levelId);
    }
  }
  state.solvedLevels = solved;

  const cursor = loadCursor();
  if (cursor && cursor.sessionId === resumed.sessionId) {
    state.levelIndex = Math.min(Math.max(cursor.levelIndex, 0), LEVELS.length - 1);
    state.screen = cursor.screen;
  } else {
    const firstUnsolved = LEVELS.findIndex((l) => !solved.has(l.id));
    if (firstUnsolved === -1) {
      state.screen = 'post';
    } else {
      state.levelIndex = firstUnsolved;
      state.screen = 'play';
    }
  }

  state.lastEval = null;
  state.lastScaffold = null;
  state.statusMessage = `Resumed session ${resumed.sessionId} at event seq #${state.events.length}.`;
  render();
}

async function handleSubmitAttempt(): Promise<void> {
  const level = currentLevel();
  const vals = state.controlValues[level.id] ?? {};
  const evaluation = level.evaluate(vals);
  state.lastEval = evaluation;

  await client.logGameplay(
    'attempt_submit',
    {
      ...vals,
      scorePct: evaluation.scorePct,
      correct: evaluation.solved,
    },
    { levelId: level.id, stanzaId: level.stanzaId },
  );

  if (evaluation.solved) {
    state.solvedLevels.add(level.id);
    await client.logGameplay(
      'puzzle_solved',
      { scorePct: evaluation.scorePct },
      { levelId: level.id, stanzaId: level.stanzaId },
    );
  } else {
    await client.logGameplay(
      'error',
      { scorePct: evaluation.scorePct, reading: evaluation.readingLabel },
      { levelId: level.id, stanzaId: level.stanzaId },
    );
  }

  saveCursor();
  await refreshEvents();
  render();
}

async function handleNextLevel(): Promise<void> {
  if (state.levelIndex + 1 < LEVELS.length) {
    state.levelIndex += 1;
    state.lastEval = null;
    state.lastScaffold = null;
    state.adoptionRecordedFor = null;
    state.learnerQuestion = '';
    const lvl = currentLevel();
    await client.logGameplay(
      'level_start',
      { title: lvl.title },
      { levelId: lvl.id, stanzaId: lvl.stanzaId },
    );
  } else {
    state.screen = 'post';
  }
  saveCursor();
  await refreshEvents();
  render();
}

async function handleRequestScaffold(simulateSpoiler: boolean): Promise<void> {
  if (!scaffoldEngine || state.busyScaffold) {
    return;
  }
  state.busyScaffold = true;
  forceSpoilerNextCall = simulateSpoiler;
  render();

  try {
    const level = currentLevel();
    const vals = state.controlValues[level.id] ?? {};
    const result = await scaffoldEngine.requestScaffold({
      levelId: level.id,
      stanzaId: level.stanzaId,
      learnerInput: state.learnerQuestion.trim() || undefined,
      gameState: vals,
      forbiddenAnswers: level.forbiddenAnswers,
      metadata: simulateSpoiler ? { simulatedSpoilerTest: true } : undefined,
    });
    state.lastScaffold = result;
    state.adoptionRecordedFor = null;
    await refreshEvents();
  } finally {
    forceSpoilerNextCall = false;
    state.busyScaffold = false;
    render();
  }
}

async function handleRecordAdoption(adopted: boolean): Promise<void> {
  if (!scaffoldEngine || !state.lastScaffold) {
    return;
  }
  const level = currentLevel();
  await scaffoldEngine.recordScaffoldAdoption(state.lastScaffold.audit.requestId, adopted, {
    levelId: level.id,
    stanzaId: level.stanzaId,
  });
  state.adoptionRecordedFor = state.lastScaffold.audit.requestId;
  await refreshEvents();
  render();
}

async function handleCompletePostTest(): Promise<void> {
  const postAnswered = POST_SURVEY_QUESTIONS.every((q) => Boolean(state.postAnswers[q.id]));
  if (!postAnswered) {
    state.statusMessage = 'Please answer all 3 post-test items to finish the session.';
    render();
    return;
  }
  state.statusMessage = '';
  const postScore = scoreSurvey(POST_SURVEY_QUESTIONS, state.postAnswers);
  await client.logSurvey('post', 'optics_knowledge', postScore);
  await client.logSurvey('post', 'self_efficacy', state.postEfficacy);
  const ended = await client.endSession({
    levelsSolved: state.solvedLevels.size,
    totalLevels: LEVELS.length,
  });
  state.session = ended;
  state.screen = 'summary';
  clearCursor();
  await refreshEvents();
  render();
}

function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

async function handleDownloadBundle(anonymized: boolean): Promise<void> {
  const records = await storage.listSessionRecords(STUDY_ID);
  if (anonymized) {
    const bundle = exportAnonymizedBundle(records);
    downloadJson(`photon-lab-anonymized-bundle.json`, bundle);
  } else {
    downloadJson(`photon-lab-raw-sessions.json`, records);
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderTopbar(): string {
  const session = state.session;
  const armClass = session ? `arm-${session.arm}` : '';
  return `<header class="topbar">
    <div class="brand">
      <h1>Photon Lab · OpenDGBL-Kit Reference Micro-Game</h1>
      <span>Zero-backend 3-arm science inquiry experiment (IndexedDB: <code>opendgbl_kit_v1</code>)</span>
    </div>
    <div class="meta-strip">
      ${
        session
          ? `<span class="pill mono" data-testid="subject-id">${escapeHtml(session.subjectId)}</span>
             <span class="pill ${armClass}" data-testid="active-arm">Arm: ${escapeHtml(session.arm)}</span>
             <span class="pill mono" data-testid="event-count">seq #${state.events.length}</span>
             <button class="btn small" id="btn-reset-setup" type="button">New Session / Switch Arm</button>`
          : `<span class="pill">Local-First · Zero Backend</span>`
      }
    </div>
  </header>`;
}

function renderSetupScreen(): string {
  const resumeBanner = state.resumableSession
    ? `<div class="banner" data-testid="resume-banner">
        <div>
          <strong>Unfinished local session found in IndexedDB</strong>
          <div class="muted">
            Subject <code>${escapeHtml(state.resumableSession.subjectId)}</code> · Arm <strong>${escapeHtml(state.resumableSession.arm)}</strong> · Started ${escapeHtml(state.resumableSession.startedAtIso)}
          </div>
        </div>
        <button class="btn primary" id="btn-resume" type="button" data-testid="btn-resume">Resume Saved Session</button>
      </div>`
    : '';

  const armOptions: Array<{ id: ArmChoice; title: string; desc: string }> = [
    { id: 'control', title: 'control', desc: 'No hints; logs help-seeking suppression cleanly' },
    { id: 'static_hint', title: 'static_hint', desc: 'Progressive curated hint bank (levels 1–3)' },
    { id: 'llm_adaptive', title: 'llm_adaptive', desc: 'Socratic LLM + spoiler & PII guardrail pipeline' },
    { id: 'auto', title: 'Auto (hash)', desc: 'Deterministic salted assignment by subject ID' },
  ];

  return `${resumeBanner}
  <section class="card">
    <h2>1. Experiment Setup &amp; Pre-Test</h2>
    <p class="muted">All identifiers are pseudonymized client-side into <code>subj_...</code> before storage. Events persist directly in browser IndexedDB.</p>

    <div class="form-grid">
      <div class="field">
        <label for="input-seed">Participant Seed (Pseudonymized Locally)</label>
        <input id="input-seed" type="text" value="${escapeHtml(state.subjectSeed)}" placeholder="e.g., student-2026-01" />
      </div>
      <div class="field">
        <label for="select-llm-mode">LLM Provider (used in <code>llm_adaptive</code> arm)</label>
        <select id="select-llm-mode">
          <option value="mock" ${state.llmMode === 'mock' ? 'selected' : ''}>Offline Mock Socratic Tutor (Zero API Key)</option>
          <option value="byo" ${state.llmMode === 'byo' ? 'selected' : ''}>BYO OpenAI-Compatible Endpoint</option>
        </select>
      </div>
    </div>

    ${
      state.llmMode === 'byo'
        ? `<div class="form-grid">
            <div class="field">
              <label for="input-byo-url">Base URL</label>
              <input id="input-byo-url" type="url" value="${escapeHtml(state.byoBaseUrl)}" placeholder="https://api.openai.com/v1" />
            </div>
            <div class="field">
              <label for="input-byo-model">Model ID</label>
              <input id="input-byo-model" type="text" value="${escapeHtml(state.byoModelId)}" placeholder="gpt-4o-mini" />
            </div>
            <div class="field">
              <label for="input-byo-key">API Key (Memory Only)</label>
              <input id="input-byo-key" type="password" value="${escapeHtml(state.byoApiKey)}" placeholder="sk-..." />
            </div>
          </div>`
        : ''
    }

    <div class="field" style="margin-top: 14px;">
      <label>Experimental Arm</label>
      <div class="arm-selector">
        ${armOptions
          .map(
            (opt) => `<button type="button" class="arm-option ${state.armChoice === opt.id ? 'active' : ''}" data-arm="${opt.id}">
              <strong>${opt.title}</strong>
              <small>${opt.desc}</small>
            </button>`,
          )
          .join('')}
      </div>
    </div>

    <h3 style="margin-top: 18px;">Pre-Test Mini-Survey (3 Items)</h3>
    <div class="survey-list">
      ${PRE_SURVEY_QUESTIONS.map(
        (q) => `<div class="survey-item">
          <p>${escapeHtml(q.prompt)}</p>
          <div class="radio-row">
            ${q.options
              .map(
                (o) => `<label class="radio-label">
                  <input type="radio" name="pre_${q.id}" value="${o.value}" ${state.preAnswers[q.id] === o.value ? 'checked' : ''} />
                  ${escapeHtml(o.label)}
                </label>`,
              )
              .join('')}
          </div>
        </div>`,
      ).join('')}
      <div class="survey-item">
        <div class="slider-head">
          <span>Confidence solving science lab puzzles (1–5)</span>
          <output id="out-pre-eff">${state.preEfficacy} / 5</output>
        </div>
        <input id="range-pre-eff" type="range" min="1" max="5" step="1" value="${state.preEfficacy}" />
      </div>
    </div>

    ${state.statusMessage ? `<div class="feedback-box error">${escapeHtml(state.statusMessage)}</div>` : ''}

    <div class="btn-row">
      <button class="btn primary" id="btn-start-session" type="button" data-testid="btn-start-session">Start Lab Session →</button>
    </div>
  </section>`;
}

function renderPlayScreen(): string {
  const level = currentLevel();
  const vals = state.controlValues[level.id] ?? {};
  const liveEval = level.evaluate(vals);
  const isSolved = state.solvedLevels.has(level.id);
  const arm = state.session?.arm ?? 'control';
  const lastScaf = state.lastScaffold;

  const recentEvents = [...state.events].slice(-6).reverse();

  return `<div class="grid-2">
    <section class="card">
      <div class="meta-strip" style="margin-bottom: 8px;">
        <span class="pill">Puzzle ${state.levelIndex + 1} / ${LEVELS.length}</span>
        <span class="pill">${escapeHtml(level.concept)}</span>
        ${isSolved ? '<span class="pill ok">Solved</span>' : ''}
      </div>
      <h2>${escapeHtml(level.title)}</h2>
      <p class="muted">${escapeHtml(level.prompt)}</p>

      <div class="svg-stage" id="svg-stage">
        ${renderLevelSvg(level.id, vals)}
      </div>

      <div class="muted" id="live-reading" style="font-family: var(--mono); font-size: 0.82rem;">
        ${escapeHtml(liveEval.readingLabel)}
      </div>

      <div class="slider-group">
        ${level.controls
          .map(
            (ctrl) => `<div class="slider-row">
              <div class="slider-head">
                <label for="ctrl_${ctrl.key}">${escapeHtml(ctrl.label)}</label>
                <output id="out_${ctrl.key}">${vals[ctrl.key] ?? ctrl.initial}${escapeHtml(ctrl.unit)}</output>
              </div>
              <input
                id="ctrl_${ctrl.key}"
                data-ctrl="${ctrl.key}"
                type="range"
                min="${ctrl.min}"
                max="${ctrl.max}"
                step="${ctrl.step}"
                value="${vals[ctrl.key] ?? ctrl.initial}"
              />
            </div>`,
          )
          .join('')}
      </div>

      <div class="btn-row">
        <button class="btn primary" id="btn-submit-attempt" type="button" data-testid="btn-submit-attempt">
          Test Hypothesis (Submit)
        </button>
        ${
          isSolved
            ? `<button class="btn" id="btn-next-level" type="button" data-testid="btn-next-level">
                ${state.levelIndex + 1 < LEVELS.length ? 'Next Level →' : 'Proceed to Post-Test →'}
              </button>`
            : ''
        }
      </div>

      ${
        state.lastEval
          ? `<div class="feedback-box ${state.lastEval.solved ? 'ok' : 'error'}" data-testid="attempt-feedback">
              <strong>${state.lastEval.solved ? 'Verified!' : 'Keep investigating:'}</strong> ${escapeHtml(state.lastEval.feedback)}
            </div>`
          : ''
      }
    </section>

    <aside class="card">
      <h2>Experimental Scaffold Panel</h2>
      <p class="muted">
        Active arm: <strong>${escapeHtml(arm)}</strong>.
        ${
          arm === 'control'
            ? 'Control condition suppresses hints while logging help-seeking attempts.'
            : arm === 'static_hint'
              ? 'Delivers deterministic progressive hints from the study hint bank.'
              : 'Calls Socratic LLM through PII + Spoiler + Tone guardrails with automatic static fallback.'
        }
      </p>

      <div class="field" style="margin-top: 10px;">
        <label for="input-question">Ask the tutor a question (optional)</label>
        <textarea id="input-question" placeholder="e.g., Why does the reading drop when I raise this slider?">${escapeHtml(state.learnerQuestion)}</textarea>
      </div>

      <div class="btn-row">
        <button class="btn primary" id="btn-request-scaffold" type="button" data-testid="btn-request-scaffold" ${state.busyScaffold ? 'disabled' : ''}>
          ${state.busyScaffold ? 'Requesting...' : 'Request Scaffold / Hint'}
        </button>
        <button class="btn small" id="btn-insert-pii" type="button" title="Inserts realistic test PII to demonstrate automatic scrubbing on export">
          Insert Sample PII
        </button>
      </div>

      ${
        arm === 'llm_adaptive'
          ? `<div class="btn-row">
              <button class="btn warn small" id="btn-spoiler-test" type="button" data-testid="btn-spoiler-test" ${state.busyScaffold ? 'disabled' : ''}>
                Simulate AI Spoiler Leak (Test Guardrail)
              </button>
            </div>`
          : ''
      }

      ${
        lastScaf
          ? `<div class="scaffold-response ${lastScaf.audit.fallbackUsed ? 'blocked' : ''}" data-testid="scaffold-response">
              <div class="meta-strip" style="margin-bottom: 6px;">
                <span class="pill ${lastScaf.audit.guardrailAction === 'block_fallback' ? 'danger' : lastScaf.delivered ? 'ok' : ''}" data-testid="guardrail-action">
                  guardrail: ${escapeHtml(lastScaf.audit.guardrailAction)}
                </span>
                ${lastScaf.audit.fallbackUsed ? '<span class="pill warn" data-testid="fallback-badge">Static Fallback Triggered</span>' : ''}
              </div>
              <p style="margin: 6px 0;" data-testid="scaffold-text">
                ${
                  lastScaf.delivered
                    ? escapeHtml(lastScaf.response)
                    : '<em>[Control condition] No scaffold delivered. Your help-seeking request was recorded for experimental comparison.</em>'
                }
              </p>
              <div class="audit-meta">
                <span>model=${escapeHtml(lastScaf.audit.modelId)}</span>
                <span>hash=${escapeHtml(lastScaf.audit.promptHash.slice(0, 12))}</span>
                <span>latency=${lastScaf.audit.latencyMs}ms</span>
                ${
                  lastScaf.audit.guardrailFindings.length > 0
                    ? `<span>findings=${escapeHtml(lastScaf.audit.guardrailFindings.map((f) => f.ruleId).join(','))}</span>`
                    : ''
                }
              </div>
              ${
                lastScaf.delivered
                  ? `<div class="btn-row" style="margin-top: 8px;">
                      ${
                        state.adoptionRecordedFor === lastScaf.audit.requestId
                          ? '<span class="pill ok">Adoption feedback logged</span>'
                          : `<button class="btn small" id="btn-adopt-yes" type="button">Helpful — I'll apply this</button>
                             <button class="btn small" id="btn-adopt-no" type="button">Not helpful</button>`
                      }
                    </div>`
                  : ''
              }
            </div>`
          : ''
      }

      <div class="timeline-strip">
        <h3>Live Unified Timeline (Recent Events)</h3>
        <div class="timeline-list">
          ${recentEvents
            .map(
              (ev) => `<div class="timeline-row">
                <span class="seq">#${ev.seq}</span>
                <span class="pill">${escapeHtml(ev.category)}</span>
                <strong>${escapeHtml(ev.eventType)}</strong>
                ${ev.levelId ? `<span class="muted">${escapeHtml(ev.levelId)}</span>` : ''}
                ${ev.scaffoldAudit ? `<span class="pill ${ev.scaffoldAudit.fallbackUsed ? 'warn' : ''}">${escapeHtml(ev.scaffoldAudit.guardrailAction)}</span>` : ''}
              </div>`,
            )
            .join('')}
        </div>
      </div>
    </aside>
  </div>`;
}

function renderPostScreen(): string {
  return `<section class="card">
    <h2>Post-Test Mini-Survey</h2>
    <p class="muted">You completed all 3 Photon Lab puzzles! Complete these parallel check items to finalize your session.</p>
    <div class="survey-list">
      ${POST_SURVEY_QUESTIONS.map(
        (q) => `<div class="survey-item">
          <p>${escapeHtml(q.prompt)}</p>
          <div class="radio-row">
            ${q.options
              .map(
                (o) => `<label class="radio-label">
                  <input type="radio" name="post_${q.id}" value="${o.value}" ${state.postAnswers[q.id] === o.value ? 'checked' : ''} />
                  ${escapeHtml(o.label)}
                </label>`,
              )
              .join('')}
          </div>
        </div>`,
      ).join('')}
      <div class="survey-item">
        <div class="slider-head">
          <span>Post-lab confidence solving science lab puzzles (1–5)</span>
          <output id="out-post-eff">${state.postEfficacy} / 5</output>
        </div>
        <input id="range-post-eff" type="range" min="1" max="5" step="1" value="${state.postEfficacy}" />
      </div>
    </div>
    ${state.statusMessage ? `<div class="feedback-box error">${escapeHtml(state.statusMessage)}</div>` : ''}
    <div class="btn-row">
      <button class="btn primary" id="btn-finish-post" type="button" data-testid="btn-finish-post">Finish &amp; Save Session</button>
    </div>
  </section>`;
}

function renderSummaryScreen(): string {
  const fidelity = computeFidelitySummary(state.events);
  const preScore = scoreSurvey(PRE_SURVEY_QUESTIONS, state.preAnswers);
  const postScore = scoreSurvey(POST_SURVEY_QUESTIONS, state.postAnswers);
  const gain = postScore - preScore;

  return `<section class="card" data-testid="session-summary">
    <h2>Session Completed &amp; Stored in IndexedDB</h2>
    <p class="muted">
      Session <code>${escapeHtml(state.session?.sessionId ?? '')}</code> is saved locally. Open the <strong>Local Browser Inspector</strong> (<code>pnpm dev:inspector</code>) or download the anonymized bundle below.
    </p>

    <div class="kpi-grid">
      <div class="kpi"><span>Experimental Arm</span><strong>${escapeHtml(state.session?.arm ?? '')}</strong></div>
      <div class="kpi"><span>Timeline Events</span><strong>${state.events.length}</strong></div>
      <div class="kpi"><span>Pre → Post Knowledge</span><strong>${preScore}% → ${postScore}% (${gain >= 0 ? '+' : ''}${gain})</strong></div>
      <div class="kpi"><span>Scaffold Requests</span><strong>${fidelity.totalScaffoldRequests}</strong></div>
      <div class="kpi"><span>Spoiler Blocks</span><strong>${fidelity.spoilerBlockCount}</strong></div>
      <div class="kpi"><span>Arm Adherence</span><strong>${Math.round(fidelity.armAdherenceRate * 100)}%</strong></div>
    </div>

    <div class="btn-row">
      <button class="btn primary" id="btn-dl-anon" type="button">Download Anonymized Bundle (.json)</button>
      <button class="btn" id="btn-dl-raw" type="button">Download Local Sessions (.json for Inspector)</button>
      <button class="btn" id="btn-play-again" type="button">Start Another Participant</button>
    </div>
  </section>`;
}

function render(): void {
  const root = document.getElementById('app');
  if (!root) {
    return;
  }

  let body = '';
  if (state.screen === 'setup') {
    body = renderSetupScreen();
  } else if (state.screen === 'play') {
    body = renderPlayScreen();
  } else if (state.screen === 'post') {
    body = renderPostScreen();
  } else {
    body = renderSummaryScreen();
  }

  root.innerHTML = `<main class="shell">${renderTopbar()}${body}</main>`;
  bindEvents();
}

function bindEvents(): void {
  document.getElementById('btn-reset-setup')?.addEventListener('click', async () => {
    state.screen = 'setup';
    state.session = null;
    state.lastEval = null;
    state.lastScaffold = null;
    await detectResumableSession();
    render();
  });

  document.getElementById('btn-resume')?.addEventListener('click', () => {
    void handleResumeSession();
  });

  const seedInput = document.getElementById('input-seed') as HTMLInputElement | null;
  seedInput?.addEventListener('input', () => {
    state.subjectSeed = seedInput.value;
  });

  const llmSelect = document.getElementById('select-llm-mode') as HTMLSelectElement | null;
  llmSelect?.addEventListener('change', () => {
    state.llmMode = llmSelect.value === 'byo' ? 'byo' : 'mock';
    render();
  });

  const byoUrl = document.getElementById('input-byo-url') as HTMLInputElement | null;
  byoUrl?.addEventListener('input', () => {
    state.byoBaseUrl = byoUrl.value;
  });
  const byoModel = document.getElementById('input-byo-model') as HTMLInputElement | null;
  byoModel?.addEventListener('input', () => {
    state.byoModelId = byoModel.value;
  });
  const byoKey = document.getElementById('input-byo-key') as HTMLInputElement | null;
  byoKey?.addEventListener('input', () => {
    state.byoApiKey = byoKey.value;
  });

  document.querySelectorAll<HTMLButtonElement>('[data-arm]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const arm = btn.dataset.arm as ArmChoice | undefined;
      if (arm) {
        state.armChoice = arm;
        render();
      }
    });
  });

  for (const q of PRE_SURVEY_QUESTIONS) {
    document.querySelectorAll<HTMLInputElement>(`input[name="pre_${q.id}"]`).forEach((radio) => {
      radio.addEventListener('change', () => {
        state.preAnswers[q.id] = radio.value;
      });
    });
  }

  const preEff = document.getElementById('range-pre-eff') as HTMLInputElement | null;
  preEff?.addEventListener('input', () => {
    state.preEfficacy = Number(preEff.value);
    const out = document.getElementById('out-pre-eff');
    if (out) {
      out.textContent = `${state.preEfficacy} / 5`;
    }
  });

  document.getElementById('btn-start-session')?.addEventListener('click', () => {
    void handleStartNewSession();
  });

  // Gameplay sliders: update SVG and reading live without tearing down DOM focus
  document.querySelectorAll<HTMLInputElement>('input[data-ctrl]').forEach((slider) => {
    slider.addEventListener('input', () => {
      const key = slider.dataset.ctrl;
      if (!key) {
        return;
      }
      const level = currentLevel();
      const map = state.controlValues[level.id] ?? {};
      map[key] = Number(slider.value);
      state.controlValues[level.id] = map;

      const spec = level.controls.find((c) => c.key === key);
      const out = document.getElementById(`out_${key}`);
      if (out && spec) {
        out.textContent = `${map[key]}${spec.unit}`;
      }
      const stage = document.getElementById('svg-stage');
      if (stage) {
        stage.innerHTML = renderLevelSvg(level.id, map);
      }
      const reading = document.getElementById('live-reading');
      if (reading) {
        reading.textContent = level.evaluate(map).readingLabel;
      }
    });
  });

  document.getElementById('btn-submit-attempt')?.addEventListener('click', () => {
    void handleSubmitAttempt();
  });

  document.getElementById('btn-next-level')?.addEventListener('click', () => {
    void handleNextLevel();
  });

  const questionEl = document.getElementById('input-question') as HTMLTextAreaElement | null;
  questionEl?.addEventListener('input', () => {
    state.learnerQuestion = questionEl.value;
  });

  document.getElementById('btn-insert-pii')?.addEventListener('click', () => {
    state.learnerQuestion =
      'Hi, my name is Alice Chen (alice.chen@school.edu, 13812345678, Student ID: 20260042). Why is output low?';
    render();
  });

  document.getElementById('btn-request-scaffold')?.addEventListener('click', () => {
    void handleRequestScaffold(false);
  });

  document.getElementById('btn-spoiler-test')?.addEventListener('click', () => {
    void handleRequestScaffold(true);
  });

  document.getElementById('btn-adopt-yes')?.addEventListener('click', () => {
    void handleRecordAdoption(true);
  });

  document.getElementById('btn-adopt-no')?.addEventListener('click', () => {
    void handleRecordAdoption(false);
  });

  for (const q of POST_SURVEY_QUESTIONS) {
    document.querySelectorAll<HTMLInputElement>(`input[name="post_${q.id}"]`).forEach((radio) => {
      radio.addEventListener('change', () => {
        state.postAnswers[q.id] = radio.value;
      });
    });
  }

  const postEff = document.getElementById('range-post-eff') as HTMLInputElement | null;
  postEff?.addEventListener('input', () => {
    state.postEfficacy = Number(postEff.value);
    const out = document.getElementById('out-post-eff');
    if (out) {
      out.textContent = `${state.postEfficacy} / 5`;
    }
  });

  document.getElementById('btn-finish-post')?.addEventListener('click', () => {
    void handleCompletePostTest();
  });

  document.getElementById('btn-dl-anon')?.addEventListener('click', () => {
    void handleDownloadBundle(true);
  });

  document.getElementById('btn-dl-raw')?.addEventListener('click', () => {
    void handleDownloadBundle(false);
  });

  document.getElementById('btn-play-again')?.addEventListener('click', async () => {
    state.screen = 'setup';
    state.session = null;
    state.preAnswers = {};
    state.postAnswers = {};
    state.subjectSeed = `learner-demo-${Math.floor(10 + Math.random() * 89)}`;
    await detectResumableSession();
    render();
  });
}

async function bootstrap(): Promise<void> {
  await detectResumableSession();
  render();
}

void bootstrap();
