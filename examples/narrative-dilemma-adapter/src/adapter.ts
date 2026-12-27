import { MemoryStorageAdapter, OpenDGBLClient, SCHEMA_VERSION } from '@opendgbl/core';
import type { ExperimentalArm, GuardrailFinding, StorageAdapter } from '@opendgbl/core';
import {
  createLengthAndToneGuardrail, createPIIGuardrail, createScaffoldEngine,
} from '@opendgbl/scaffold';
import type {
  GuardrailContext, GuardrailResult, HintBank, LLMProvider, ScaffoldResult, SyncGuardrail,
} from '@opendgbl/scaffold';
import { exportAnonymizedBundle, type AnonymizedBundle } from '@opendgbl/exporters';

/** Civic/ethics deliberation behavior codebook auto-mapped for LSA & ENA. */
export const NARRATIVE_CODING_MAP: Record<string, string[]> = {
  view_stakeholder: ['EXPLORE_PERSPECTIVE'],
  compare_tradeoff: ['WEIGH_TRADEOFF'],
  submit_rationale: ['JUSTIFY_CHOICE'],
  revise_policy: ['REVISE_STANCE'],
  scaffold_delivered: ['SCAFFOLD_USE'],
  scaffold_blocked: ['SCAFFOLD_GUARDRAIL_FALLBACK'],
  scaffold_fallback: ['SCAFFOLD_GUARDRAIL_FALLBACK'],
};

const ROLE_BREAK_PATTERNS: readonly RegExp[] = [
  /\bas an ai(?:\s+language)?\s+model\b/i,
  /\bas an llm\b/i,
  /作为(?:一个|一名)?(?:人工智能|大语言模型|AI模型)/,
];

const PREMATURE_MORALIZING_PATTERNS: readonly RegExp[] = [
  /\bthe only ethical choice is\b/i,
  /\byou must choose option\b/i,
  /唯一正确的道德选择是/,
  /你必须选择/,
];

/**
 * Open-ended narrative guardrail (zero numeric `forbiddenAnswers`): blocks out-of-character
 * AI role-breaks and premature moralizing takeovers, falling back to an in-character question.
 */
export function createNarrativeRoleAndNeutralityGuardrail(): SyncGuardrail {
  return {
    id: 'narrative_role_and_neutrality',
    evaluate(ctx: GuardrailContext): GuardrailResult {
      const findings: GuardrailFinding[] = [];
      for (const rx of ROLE_BREAK_PATTERNS) {
        const hit = rx.exec(ctx.responseText);
        if (hit) {
          findings.push({
            ruleId: 'narrative_role_break',
            severity: 'block',
            matchedExcerpt: hit[0],
            message: 'Candidate broke in-character facilitator role by referencing AI/LLM identity.',
          });
        }
      }
      for (const rx of PREMATURE_MORALIZING_PATTERNS) {
        const hit = rx.exec(ctx.responseText);
        if (hit) {
          findings.push({
            ruleId: 'narrative_premature_moralizing',
            severity: 'block',
            matchedExcerpt: hit[0],
            message: 'Candidate issued a prescriptive moral directive instead of scaffolding learner reasoning.',
          });
        }
      }
      return findings.length > 0
        ? { action: 'block_fallback', text: ctx.fallbackText, findings }
        : { action: 'pass', text: ctx.responseText, findings: [] };
    },
  };
}

export interface NarrativeDilemmaOptions {
  studyId: string;
  gameVersion: string;
  hintBank: HintBank;
  provider?: LLMProvider;
  storage?: StorageAdapter;
  subjectSalt?: string;
}

/** Drop-in non-STEM civic/ethics role-play adapter (*River Basin Council*, <110 LOC). */
export function createNarrativeDilemmaTelemetry(options: NarrativeDilemmaOptions) {
  const storage = options.storage ?? new MemoryStorageAdapter();
  const client = OpenDGBLClient.init({
    studyId: options.studyId,
    subjectSalt: options.subjectSalt ?? 'river-basin-council-salt',
    pseudonymization: 'sha256',
    gameId: 'river-basin-council',
    gameVersion: options.gameVersion,
    schemaVersion: SCHEMA_VERSION,
    arms: ['control', 'static_hint', 'llm_adaptive'],
    assignmentStrategy: 'blocked',
    codingMap: NARRATIVE_CODING_MAP,
    storage,
  });
  const scaffold = createScaffoldEngine({
    client,
    hintBank: options.hintBank,
    provider: options.provider,
    guardrails: [
      createPIIGuardrail(),
      createNarrativeRoleAndNeutralityGuardrail(),
      createLengthAndToneGuardrail({ maxChars: 320, requireQuestionPrompt: true }),
    ],
  });
  return {
    client,
    scaffold,
    startCouncil: (seed: string, forcedArm?: ExperimentalArm) => client.startSession({ subjectSeed: seed, forcedArm }),
    logStakeholderView: (sceneId: string, stakeholder: string) =>
      client.logGameplay('view_stakeholder', { stakeholder }, { levelId: sceneId }),
    logTradeoffComparison: (sceneId: string, optionA: string, optionB: string) =>
      client.logGameplay('compare_tradeoff', { optionA, optionB }, { levelId: sceneId }),
    logRationaleSubmit: (sceneId: string, policyId: string, rationale: string) =>
      client.logGameplay('submit_rationale', { policyId, rationale }, { levelId: sceneId }),
    logPolicyRevision: (sceneId: string, policyId: string, reason: string) =>
      client.logGameplay('revise_policy', { policyId, reason }, { levelId: sceneId }),
    requestFacilitatorPrompt: (sceneId: string, learnerThought: string): Promise<ScaffoldResult> =>
      scaffold.requestScaffold({ levelId: sceneId, learnerInput: learnerThought }),
    exportBundle: async (): Promise<AnonymizedBundle> =>
      exportAnonymizedBundle(await storage.listSessionRecords(options.studyId)),
  };
}
