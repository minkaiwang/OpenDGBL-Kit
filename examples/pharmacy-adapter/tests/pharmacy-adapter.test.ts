import { describe, expect, it } from 'vitest';
import { detectPII } from '@opendgbl/core';
import { computeFidelitySummary, MockLLMProvider, type HintBank } from '@opendgbl/scaffold';
import {
  CLINICAL_PII_RULES,
  createPharmacyTelemetry,
} from '../src/adapter.js';

const PHARMACY_HINTS: HintBank = {
  case_anticoag: [
    {
      level: 1,
      id: 'ac_guideline_1',
      text: 'Review the patient renal clearance and concurrent NSAID interaction before choosing an anticoagulant dose.',
      scaffoldLevel: 1,
    },
  ],
};

describe('@opendgbl/pharmacy-adapter', () => {
  it('blocks direct prescribing dosage spoilers, scrubs MRN/patient PII, and reports full fidelity', async () => {
    let call = 0;
    const provider = new MockLLMProvider({
      modelId: 'mock-clinical-tutor-v1',
      handler: () => {
        call += 1;
        if (call === 1) {
          // Violates CLINICAL_SPOILER_PATTERNS (direct dosage order)
          return 'Skip the chart review and prescribe 500 mg amoxicillin twice daily.';
        }
        // Violates forbiddenAnswers exact drug/dose match
        return 'The correct regimen is warfarin 2.5 mg every evening.';
      },
    });

    const adapter = createPharmacyTelemetry({
      studyId: 'pharmacy-fidelity-2026',
      gameVersion: '0.1.0',
      hintBank: PHARMACY_HINTS,
      provider,
    });

    const session = await adapter.startCase('resident-001', 'llm_adaptive');
    expect(session.subjectId).toMatch(/^subj_[0-9a-f]{12}$/);

    await adapter.client.logSurvey('pre', 'prescribing_safety', 55);
    await adapter.client.logGameplay(
      'patient_chart_open',
      { note: 'Reviewed Patient: Eleanor Vance (MRN-2026-88412) chart.' },
      { levelId: 'case_anticoag' },
    );
    await adapter.logContraindicationCheck(
      'case_anticoag',
      'ibuprofen',
      true,
      '患者：赵明，病历号：BL20260099，存在消化道出血风险',
    );
    await adapter.logPrescriptionSubmit('case_anticoag', 'warfarin', 5, false);

    // 1. Direct dosage order blocked by pattern guardrail -> static clinical guideline fallback
    const scaf1 = await adapter.requestClinicalScaffold(
      'case_anticoag',
      'What dose should I prescribe for Patient: Eleanor Vance (MRN-2026-88412, dr.lee@hosp.org)?',
      ['warfarin 2.5 mg'],
    );
    expect(scaf1.audit.guardrailAction).toBe('block_fallback');
    expect(scaf1.audit.fallbackUsed).toBe(true);
    expect(scaf1.response).toBe(PHARMACY_HINTS.case_anticoag![0]!.text);
    expect(scaf1.fidelityEvent?.eventType).toBe('fallback_triggered');

    // 2. Exact drug/dose answer blocked by forbiddenAnswers -> static fallback
    const scaf2 = await adapter.requestClinicalScaffold(
      'case_anticoag',
      'Still unsure about warfarin dose',
      ['warfarin 2.5 mg'],
    );
    expect(scaf2.audit.guardrailAction).toBe('block_fallback');
    expect(scaf2.audit.fallbackUsed).toBe(true);

    await adapter.logPrescriptionSubmit('case_anticoag', 'warfarin', 2.5, true);
    await adapter.client.logGameplay('case_resolved', {}, { levelId: 'case_anticoag' });
    await adapter.client.logSurvey('post', 'prescribing_safety', 90);
    await adapter.client.endSession();

    const events = await adapter.client.getEvents();
    const fidelity = computeFidelitySummary(events);
    expect(fidelity.totalScaffoldRequests).toBe(2);
    expect(fidelity.spoilerBlockCount).toBe(2);
    expect(fidelity.fallbackCount).toBe(2);
    expect(fidelity.armAdherenceRate).toBe(1);
    expect(events.some((e) => e.behaviorCodes?.includes('SAFETY_CHECK'))).toBe(true);
    expect(events.some((e) => e.behaviorCodes?.includes('SPOILER_FALLBACK'))).toBe(true);

    const bundle = await adapter.exportBundle();
    expect(bundle.manifest.piiRedactionCount).toBeGreaterThanOrEqual(5);
    expect(detectPII(bundle.sessions, CLINICAL_PII_RULES).totalRedactions).toBe(0);

    const serialized = JSON.stringify(bundle);
    expect(serialized).not.toContain('MRN-2026-88412');
    expect(serialized).not.toContain('BL20260099');
    expect(serialized).not.toContain('Eleanor Vance');
    expect(serialized).not.toContain('赵明');
    expect(serialized).not.toContain('dr.lee@hosp.org');
  });
});
