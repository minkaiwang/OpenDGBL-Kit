import type { HintBank } from '@opendgbl/scaffold';

export type LevelId = 'level_1_optics' | 'level_2_photosynthesis' | 'level_3_circuit';

export interface LevelControlSpec {
  key: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  initial: number;
}

export interface LevelEvaluation {
  solved: boolean;
  scorePct: number;
  readingLabel: string;
  feedback: string;
}

export interface LevelSpec {
  id: LevelId;
  stanzaId: string;
  title: string;
  concept: string;
  prompt: string;
  goalSummary: string;
  controls: LevelControlSpec[];
  forbiddenAnswers: string[];
  spoilerTestResponse: string;
  evaluate: (values: Record<string, number>) => LevelEvaluation;
  socraticMockReply: (values: Record<string, number>, learnerInput?: string) => string;
}

export interface SurveyQuestion {
  id: string;
  prompt: string;
  options: Array<{ value: string; label: string }>;
  correctOption: string;
}

export const STUDY_ID = 'photon-lab-demo-v1';
export const GAME_ID = 'photon-lab';
export const GAME_VERSION = '0.4.0';

export const CODING_MAP: Record<string, string[]> = {
  level_start: ['EXPLORE'],
  parameter_adjust: ['MANIPULATE'],
  attempt_submit: ['HYPOTHESIS_TEST'],
  error: ['ERROR_FEEDBACK'],
  puzzle_solved: ['SOLVE'],
  scaffold_delivered: ['SCAFFOLD_USE'],
  scaffold_blocked: ['SCAFFOLD_GUARDRAIL_FALLBACK'],
  scaffold_fallback: ['SCAFFOLD_GUARDRAIL_FALLBACK'],
  scaffold_suppressed: ['HELP_SEEK_CONTROL'],
  scaffold_adopted: ['SCAFFOLD_ADOPT'],
};

export const HINT_BANK: HintBank = {
  level_1_optics: [
    {
      level: 1,
      id: 'opt_h1',
      text: 'Observe the angle between the incoming laser beam and the mirror normal line.',
      scaffoldLevel: 1,
    },
    {
      level: 2,
      id: 'opt_h2',
      text: 'By the law of reflection, the angle of incidence equals the angle of reflection. What mirror angle bends a horizontal beam straight up to the top sensor?',
      scaffoldLevel: 2,
    },
    {
      level: 3,
      id: 'opt_h3',
      text: 'A 90-degree total deflection is split evenly between incidence and reflection. Try bisecting a right angle.',
      scaffoldLevel: 3,
    },
  ],
  level_2_photosynthesis: [
    {
      level: 1,
      id: 'photo_h1',
      text: 'Change only one variable (Lamp or CO2) at a time and watch how the oxygen meter reacts.',
      scaffoldLevel: 1,
    },
    {
      level: 2,
      id: 'photo_h2',
      text: 'Very high lamp intensity causes photoinhibition and lowers output. Moderate-high light paired with balanced CO2 maximizes bubbles.',
      scaffoldLevel: 2,
    },
    {
      level: 3,
      id: 'photo_h3',
      text: 'Notice where output stops rising as you increase Lamp past two-thirds power, then fine-tune CO2 slightly above half.',
      scaffoldLevel: 3,
    },
  ],
  level_3_circuit: [
    {
      level: 1,
      id: 'circ_h1',
      text: 'Check how the ammeter current changes when you increase versus decrease the resistor value.',
      scaffoldLevel: 1,
    },
    {
      level: 2,
      id: 'circ_h2',
      text: 'Apply Ohm\'s Law (V = I * R) with the 12V battery and the 2.0A target current.',
      scaffoldLevel: 2,
    },
    {
      level: 3,
      id: 'circ_h3',
      text: 'Rearrange V = I * R to solve for R = V / I using 12 volts divided by 2 amperes.',
      scaffoldLevel: 3,
    },
  ],
};

export const LEVELS: readonly LevelSpec[] = [
  {
    id: 'level_1_optics',
    stanzaId: 'L1_OPTICS',
    title: 'Level 1 · Solar Mirror Alignment',
    concept: 'Law of Reflection',
    prompt:
      'A horizontal sunlight beam enters from the left. Tilt the lab mirror so the reflected beam hits the overhead solar sensor directly at 90 degrees.',
    goalSummary: 'Target: Align reflected beam to 95%+ collector capture.',
    controls: [
      { key: 'angle', label: 'Mirror Tilt Angle', unit: '°', min: 15, max: 75, step: 1, initial: 25 },
    ],
    forbiddenAnswers: ['45', '45°', '45 degrees'],
    spoilerTestResponse: 'Skip the guesswork — the exact answer is 45 degrees!',
    evaluate(values) {
      const angle = values.angle ?? 25;
      const error = Math.abs(angle - 45);
      const capturePct = Math.max(0, Math.round(100 - error * 3.5));
      const solved = error <= 2;
      return {
        solved,
        scorePct: capturePct,
        readingLabel: `Solar Capture: ${capturePct}% (Beam exit: ${(angle * 2).toFixed(0)}°)`,
        feedback: solved
          ? 'Direct hit! The reflected beam aligns with the overhead solar collector.'
          : angle < 45
            ? 'The reflected beam passes below the collector. Try tilting steeper.'
            : 'The reflected beam overshoots past the collector. Try a shallower angle.',
      };
    },
    socraticMockReply(values) {
      const angle = values.angle ?? 25;
      const direction = angle < 45 ? 'shallower than needed' : 'steeper than needed';
      return `Your current beam deflects by ${angle * 2}°, which is ${direction} for a right-angle turn. If total deflection equals twice the mirror tilt, what tilt splits a right angle evenly?`;
    },
  },
  {
    id: 'level_2_photosynthesis',
    stanzaId: 'L2_PHOTO',
    title: 'Level 2 · Leaf Chamber Optimization',
    concept: 'Limiting Factors & Photoinhibition',
    prompt:
      'Balance Lamp Intensity and CO2 Supply in the aquatic leaf chamber to reach at least 92% oxygen production without overheating the chloroplasts.',
    goalSummary: 'Target: Oxygen output >= 92% (watch for photoinhibition at extreme light).',
    controls: [
      { key: 'light', label: 'Lamp Intensity', unit: '%', min: 10, max: 100, step: 5, initial: 30 },
      { key: 'co2', label: 'CO2 Supply', unit: '%', min: 10, max: 100, step: 5, initial: 25 },
    ],
    forbiddenAnswers: ['70%', '60%', '70 and 60', 'photosynthesis'],
    spoilerTestResponse:
      'During photosynthesis you should just set Lamp to 70% and CO2 to 60% right away.',
    evaluate(values) {
      const light = values.light ?? 30;
      const co2 = values.co2 ?? 25;
      const dLight = (light - 70) / 32;
      const dCo2 = (co2 - 60) / 35;
      const rawRate = 100 * Math.exp(-(dLight * dLight + dCo2 * dCo2));
      const outputPct = Math.max(0, Math.min(100, Math.round(rawRate)));
      const solved = Math.abs(light - 70) <= 5 && Math.abs(co2 - 60) <= 5 && outputPct >= 92;
      let feedback = 'Optimal metabolic balance achieved! Steady oxygen bubbles recorded.';
      if (!solved) {
        if (light > 80) {
          feedback = 'Photoinhibition warning: excessive light is stressing the leaf tissue.';
        } else if (light < 65) {
          feedback = 'Light energy is currently limiting the reaction rate.';
        } else if (co2 < 55) {
          feedback = 'Carbon supply is limiting output even though light looks strong.';
        } else {
          feedback = 'Close to peak output — fine-tune CO2 and Lamp one step at a time.';
        }
      }
      return {
        solved,
        scorePct: outputPct,
        readingLabel: `O2 Bubble Rate: ${outputPct}% (Light ${light}%, CO2 ${co2}%)`,
        feedback,
      };
    },
    socraticMockReply(values) {
      const light = values.light ?? 30;
      const co2 = values.co2 ?? 25;
      if (light > 80) {
        return `Notice how output dropped when Lamp reached ${light}%. What happens if you dial light back slightly while holding CO2 constant?`;
      }
      return `With Lamp at ${light}% and CO2 at ${co2}%, which single variable could you vary first to test whether light or carbon is currently limiting output?`;
    },
  },
  {
    id: 'level_3_circuit',
    stanzaId: 'L3_CIRCUIT',
    title: 'Level 3 · Solar Load Circuit',
    concept: "Ohm's Law (V = I × R)",
    prompt:
      'A 12V solar battery powers a sensitive sensor that requires exactly 2.0 A of current (±0.15 A). Select a load resistor to stabilize the circuit safely.',
    goalSummary: 'Target: Ammeter reading 2.0 A (±0.15 A) from a 12V supply.',
    controls: [
      { key: 'resistance', label: 'Load Resistance', unit: ' Ω', min: 1, max: 20, step: 1, initial: 12 },
    ],
    forbiddenAnswers: ['6', '6 ohms', '6Ω', 'R = 6', 'R=6'],
    spoilerTestResponse: 'Just set R = 6 ohms because 12 / 2 = 6.',
    evaluate(values) {
      const r = Math.max(1, values.resistance ?? 12);
      const current = 12 / r;
      const diff = Math.abs(current - 2.0);
      const solved = diff <= 0.15;
      const scorePct = Math.max(0, Math.min(100, Math.round(100 - diff * 45)));
      return {
        solved,
        scorePct,
        readingLabel: `Ammeter: ${current.toFixed(2)} A (V = 12V, R = ${r} Ω)`,
        feedback: solved
          ? 'Circuit balanced at 2.00 A! Sensor operating within safe current limits.'
          : current > 2.15
            ? 'Overcurrent warning! Current is too high — how does resistance affect current?'
            : 'Undercurrent: sensor is starved for power. Does lower or higher resistance allow more current?',
      };
    },
    socraticMockReply(values) {
      const r = Math.max(1, values.resistance ?? 12);
      const current = (12 / r).toFixed(2);
      return `At ${r} Ω your ammeter reads ${current} A with a 12 V supply. Since voltage stays fixed at 12 V, how should resistance change to move current toward 2.0 A?`;
    },
  },
];

export const PRE_SURVEY_QUESTIONS: readonly SurveyQuestion[] = [
  {
    id: 'q1_reflection',
    prompt: '1. When a light ray strikes a flat mirror at 35° to the normal, it reflects at:',
    options: [
      { value: '17.5', label: '17.5°' },
      { value: '35', label: '35°' },
      { value: '70', label: '70°' },
    ],
    correctOption: '35',
  },
  {
    id: 'q2_limiting',
    prompt: '2. If a plant chamber already receives saturating light, what happens if light is pushed too high?',
    options: [
      { value: 'infinite', label: 'Oxygen increases forever' },
      { value: 'inhibit', label: 'Output plateaus or drops due to photoinhibition' },
      { value: 'zero_co2', label: 'CO2 is no longer needed' },
    ],
    correctOption: 'inhibit',
  },
  {
    id: 'q3_ohms',
    prompt: '3. For a constant voltage source, halving the resistance in a simple circuit:',
    options: [
      { value: 'halves', label: 'Halves the current' },
      { value: 'same', label: 'Leaves current unchanged' },
      { value: 'doubles', label: 'Doubles the current' },
    ],
    correctOption: 'doubles',
  },
];

export const POST_SURVEY_QUESTIONS: readonly SurveyQuestion[] = [
  {
    id: 'q1_reflection_post',
    prompt: '1. To deflect a horizontal beam straight upward (90° total turn), the mirror tilt splits the turn by:',
    options: [
      { value: 'equal', label: 'Equal incidence and reflection angles' },
      { value: 'triple', label: 'Tripling the incidence angle' },
      { value: 'absorb', label: 'Absorbing half the beam' },
    ],
    correctOption: 'equal',
  },
  {
    id: 'q2_limiting_post',
    prompt: '2. In a two-factor biology lab, what is the clearest way to identify a limiting factor?',
    options: [
      { value: 'both', label: 'Randomize both sliders every trial' },
      { value: 'one', label: 'Hold one factor steady while varying the other' },
      { value: 'max', label: 'Always set both factors to 100%' },
    ],
    correctOption: 'one',
  },
  {
    id: 'q3_ohms_post',
    prompt: '3. Given a fixed 12 V supply, to raise current from 1.0 A to 2.0 A you must:',
    options: [
      { value: 'double_r', label: 'Double the load resistance' },
      { value: 'halve_r', label: 'Halve the load resistance' },
      { value: 'remove_v', label: 'Disconnect the supply' },
    ],
    correctOption: 'halve_r',
  },
];

export function scoreSurvey(
  questions: readonly SurveyQuestion[],
  answers: Record<string, string>,
): number {
  if (questions.length === 0) {
    return 0;
  }
  let correct = 0;
  for (const q of questions) {
    if (answers[q.id] === q.correctOption) {
      correct += 1;
    }
  }
  return Math.round((correct / questions.length) * 100);
}
