import { describe, expect, it, vi } from 'vitest';
import { MemoryStorageAdapter, OpenDGBLClient, SCHEMA_VERSION } from '@opendgbl/core';
import { createSpoilerGuardrail } from '@opendgbl/scaffold';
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
} from '../src/puzzles.js';
import {
  createDebouncedParameterLogger,
  DEFAULT_DEMO_ROSTER,
  parseCustomRosterCsv,
  resolveRosterEntry,
  type ParameterAdjustment,
} from '../src/session-helpers.js';

describe('@opendgbl/microgame-demo puzzles, guardrails, roster & debounced MANIPULATE logging', () => {
  it('evaluates all 3 levels accurately for both unsolved and solved states', () => {
    const l1 = LEVELS[0]!;
    expect(l1.evaluate({ angle: 25 }).solved).toBe(false);
    expect(l1.evaluate({ angle: 45 }).solved).toBe(true);

    const l2 = LEVELS[1]!;
    expect(l2.evaluate({ light: 30, co2: 25 }).solved).toBe(false);
    expect(l2.evaluate({ light: 95, co2: 60 }).solved).toBe(false);
    expect(l2.evaluate({ light: 70, co2: 60 }).solved).toBe(true);

    const l3 = LEVELS[2]!;
    expect(l3.evaluate({ resistance: 12 }).solved).toBe(false);
    expect(l3.evaluate({ resistance: 6 }).solved).toBe(true);
  });

  it('guarantees every level spoilerTestResponse is intercepted by createSpoilerGuardrail', () => {
    const guardrail = createSpoilerGuardrail();
    for (const level of LEVELS) {
      const fallbackText = HINT_BANK[level.id]![0]!.text;
      const result = guardrail.evaluate({
        scaffoldContext: {
          levelId: level.id,
          forbiddenAnswers: level.forbiddenAnswers,
        },
        responseText: level.spoilerTestResponse,
        fallbackText,
      });
      expect(result.action).toBe('block_fallback');
      expect(result.text).toBe(fallbackText);
      expect(result.findings.length).toBeGreaterThan(0);
    }
  });

  it('scores pre and post surveys deterministically', () => {
    expect(
      scoreSurvey(PRE_SURVEY_QUESTIONS, {
        q1_reflection: '35',
        q2_limiting: 'inhibit',
        q3_ohms: 'doubles',
      }),
    ).toBe(100);
    expect(
      scoreSurvey(POST_SURVEY_QUESTIONS, {
        q1_reflection_post: 'equal',
        q2_limiting_post: 'both',
        q3_ohms_post: 'halve_r',
      }),
    ).toBe(67);
  });

  it('provides a block-balanced P01..P12 demo roster, case-insensitive lookup, and CSV parser', async () => {
    expect(DEFAULT_DEMO_ROSTER.entries).toHaveLength(12);
    const armCounts: Record<string, number> = {};
    for (const entry of DEFAULT_DEMO_ROSTER.entries) {
      armCounts[entry.arm] = (armCounts[entry.arm] ?? 0) + 1;
    }
    expect(armCounts).toEqual({ control: 4, static_hint: 4, llm_adaptive: 4 });

    const first = DEFAULT_DEMO_ROSTER.entries[0]!;
    const resolved = resolveRosterEntry(DEFAULT_DEMO_ROSTER.lookup, first.code.toLowerCase());
    expect(resolved.matched).toBe(true);
    expect(resolved.normalizedCode).toBe(first.code);
    expect(resolved.arm).toBe(first.arm);
    expect(resolveRosterEntry(DEFAULT_DEMO_ROSTER.lookup, 'NOPE99').matched).toBe(false);

    const parsed = parseCustomRosterCsv('code,arm\nC01,control\nC02,llm_adaptive\n');
    expect(parsed.error).toBeUndefined();
    expect(parsed.count).toBe(2);
    expect(parsed.roster['C02']).toBe('llm_adaptive');

    // Verify OpenDGBLClient honors roster lookup offline
    const storage = new MemoryStorageAdapter();
    const client = OpenDGBLClient.init({
      studyId: STUDY_ID,
      subjectSalt: 'test-salt',
      gameId: GAME_ID,
      gameVersion: GAME_VERSION,
      schemaVersion: SCHEMA_VERSION,
      arms: ['control', 'static_hint', 'llm_adaptive'],
      roster: parsed.roster,
      codingMap: CODING_MAP,
      storage,
    });
    const session = await client.startSession({ subjectSeed: 'C02' });
    expect(session.arm).toBe('llm_adaptive');
  });

  it('debounces rapid slider drags and flushes parameter_adjust (MANIPULATE) cleanly on demand', async () => {
    vi.useFakeTimers();
    try {
      const emitted: ParameterAdjustment[] = [];
      const logger = createDebouncedParameterLogger((adj) => {
        emitted.push(adj);
      }, 250);

      // Simulate rapid drag across 4 intermediate values
      logger.schedule({ levelId: 'level_1_optics', stanzaId: 'L1_OPTICS', control: 'angle', value: 28 });
      logger.schedule({ levelId: 'level_1_optics', stanzaId: 'L1_OPTICS', control: 'angle', value: 34 });
      logger.schedule({ levelId: 'level_1_optics', stanzaId: 'L1_OPTICS', control: 'angle', value: 40 });
      logger.schedule({ levelId: 'level_1_optics', stanzaId: 'L1_OPTICS', control: 'angle', value: 45 });
      expect(logger.pendingCount()).toBe(1);
      expect(emitted).toHaveLength(0);

      // Advance 250ms -> emits only final coalesced value 45
      await vi.advanceTimersByTimeAsync(250);
      expect(emitted).toHaveLength(1);
      expect(emitted[0]!.value).toBe(45);

      // Releasing slider at the already-emitted value (change after >250ms pause) must NOT emit a duplicate
      logger.schedule({ levelId: 'level_1_optics', stanzaId: 'L1_OPTICS', control: 'angle', value: 45 });
      expect(await logger.flush('level_1_optics', 'angle')).toBe(0);
      expect(emitted).toHaveLength(1);

      // Immediate flush on slider change/submit emits without waiting
      logger.schedule({ levelId: 'level_2_photosynthesis', stanzaId: 'L2_PHOTO', control: 'light', value: 70 });
      const flushed = await logger.flush('level_2_photosynthesis', 'light');
      expect(flushed).toBe(1);
      expect(emitted).toHaveLength(2);
      expect(emitted[1]!.control).toBe('light');
      expect(emitted[1]!.value).toBe(70);

      // Verify CODING_MAP maps parameter_adjust -> MANIPULATE
      expect(CODING_MAP['parameter_adjust']).toEqual(['MANIPULATE']);
    } finally {
      vi.useRealTimers();
    }
  });
});
