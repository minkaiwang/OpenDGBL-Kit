import { describe, expect, it } from 'vitest';
import { createSpoilerGuardrail } from '@opendgbl/scaffold';
import {
  HINT_BANK,
  LEVELS,
  POST_SURVEY_QUESTIONS,
  PRE_SURVEY_QUESTIONS,
  scoreSurvey,
} from '../src/puzzles.js';

describe('@opendgbl/microgame-demo puzzles & guardrails', () => {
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
});
