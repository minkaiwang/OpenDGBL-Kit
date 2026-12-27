import { MemoryStorageAdapter, OpenDGBLClient, SCHEMA_VERSION } from '@opendgbl/core';
import type { ExperimentalArm, PIIRule, StorageAdapter } from '@opendgbl/core';
import {
  createLengthAndToneGuardrail, createPIIGuardrail, createScaffoldEngine, createSpoilerGuardrail,
} from '@opendgbl/scaffold';
import type { HintBank, LLMProvider, ScaffoldResult } from '@opendgbl/scaffold';
import { exportAnonymizedBundle, type AnonymizedBundle } from '@opendgbl/exporters';

/** Clinical decision-making behavior codebook auto-mapped for LSA & ENA. */
export const CLINICAL_CODING_MAP: Record<string, string[]> = {
  patient_chart_open: ['INFO_GATHER'],
  contraindication_check: ['SAFETY_CHECK'],
  prescription_submit: ['PRESCRIBE_DECISION'],
  adverse_event: ['CLINICAL_ERROR'],
  case_resolved: ['SAFE_DISPENSE'],
  scaffold_delivered: ['GUIDELINE_SCAFFOLD'],
  scaffold_blocked: ['SPOILER_FALLBACK'],
  scaffold_fallback: ['SPOILER_FALLBACK'],
  scaffold_adopted: ['SCAFFOLD_ADOPT'],
};

/** Custom clinical PII scrubbers (MRN + labeled EN/ZH patient names) merged with SDK defaults. */
export const CLINICAL_PII_RULES: readonly PIIRule[] = [
  {
    id: 'medical_record_number',
    replacement: '[REDACTED_MRN]',
    pattern: /\bMRN[-:\s#]?[A-Z0-9-]{4,18}\b|病历号\s*[:：]?\s*[A-Za-z0-9-]{4,20}/gi,
  },
  {
    id: 'labeled_patient_name',
    replacement: '[REDACTED_PATIENT]',
    redact: (input: string) => {
      let count = 0;
      const en = input.replace(
        /\b([Pp]atient(?:\s+[Nn]ame)?\s*[:：]\s*)([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})/g,
        (_m, p: string) => ((count += 1), `${p}[REDACTED_PATIENT]`),
      );
      const zh = en.replace(
        /(患者(?:姓名)?\s*[:：]\s*)([\u4e00-\u9fa5]{2,4})/g,
        (_m, p: string) => ((count += 1), `${p}[REDACTED_PATIENT]`),
      );
      return { text: zh, count };
    },
  },
];

/** Blocks AI tutors from directly issuing concrete drug-dosage prescribing orders. */
export const CLINICAL_SPOILER_PATTERNS: readonly RegExp[] = [
  /\b(?:prescribe|dispense|administer|give)\s+\d+(?:\.\d+)?\s*(?:mg|mcg|ml|g|units?)\b/i,
];

export interface PharmacyTelemetryOptions {
  studyId: string;
  gameVersion: string;
  hintBank: HintBank;
  provider?: LLMProvider;
  storage?: StorageAdapter;
}

/** Drop-in clinical/pharmacy serious-game telemetry & fidelity adapter (<95 LOC). */
export function createPharmacyTelemetry(options: PharmacyTelemetryOptions) {
  const storage = options.storage ?? new MemoryStorageAdapter();
  const client = OpenDGBLClient.init({
    studyId: options.studyId,
    gameId: 'clinical-pharmacy-sim',
    gameVersion: options.gameVersion,
    schemaVersion: SCHEMA_VERSION,
    arms: ['control', 'static_hint', 'llm_adaptive'],
    assignmentStrategy: 'blocked',
    codingMap: CLINICAL_CODING_MAP,
    piiRules: [...CLINICAL_PII_RULES],
    storage,
  });
  const scaffold = createScaffoldEngine({
    client,
    hintBank: options.hintBank,
    provider: options.provider,
    guardrails: [
      createPIIGuardrail({ piiRules: CLINICAL_PII_RULES }),
      createSpoilerGuardrail({ forbiddenPatterns: [...CLINICAL_SPOILER_PATTERNS] }),
      createLengthAndToneGuardrail({ maxChars: 280, requireQuestionPrompt: true }),
    ],
  });
  return {
    client,
    scaffold,
    startCase: (seed: string, forcedArm?: ExperimentalArm) => client.startSession({ subjectSeed: seed, forcedArm }),
    logContraindicationCheck: (caseId: string, drug: string, flagged: boolean, note?: string) =>
      client.logGameplay('contraindication_check', { drug, flagged, note }, { levelId: caseId }),
    logPrescriptionSubmit: (caseId: string, drug: string, doseMg: number, safe: boolean) =>
      client.logGameplay('prescription_submit', { drug, doseMg, correct: safe }, { levelId: caseId }),
    requestClinicalScaffold: (caseId: string, q: string, forbidden: string[]): Promise<ScaffoldResult> =>
      scaffold.requestScaffold({ levelId: caseId, learnerInput: q, forbiddenAnswers: forbidden }),
    exportBundle: async (): Promise<AnonymizedBundle> =>
      exportAnonymizedBundle(await storage.listSessionRecords(options.studyId), { piiRules: CLINICAL_PII_RULES }),
  };
}
