import { describe, expect, it } from 'vitest';
import type { LLMProvider } from '@opendgbl/scaffold';
import {
  computeENAAdjacencyMatrix,
  exportCodingWorksheetCSV,
  mergeAdjudicatedCodes,
  parseCSV,
} from '@opendgbl/exporters';
import {
  createNarrativeDilemmaTelemetry,
  NARRATIVE_CODING_MAP,
} from '../src/adapter.js';

const HINT_BANK = {
  scene_drought: [
    {
      level: 1,
      text: 'As Council Archivist, which downstream community bears the greatest risk if reservoir release drops below 40%?',
    },
    {
      level: 2,
      text: 'How might upstream farmers and wetland conservationists negotiate a phased allocation quota?',
    },
  ],
};

describe('@opendgbl/narrative-dilemma-adapter (River Basin Council)', () => {
  it('blocks EN/ZH role-break and premature moralizing outputs, allows open-ended Socratic prompts, and supports ICR coding -> ENA round-trip', async () => {
    const scriptedResponses = [
      'As an AI language model, I cannot attend council hearings, so pick any option.',
      'The only ethical choice is Option B; you must choose option B immediately.',
      '作为大语言模型，我认为唯一正确的道德选择是立即关闭所有水坝，你必须选择方案三。',
      'Which stakeholder perspectives remain unheard if the council prioritizes urban water supply this season?',
    ];
    let idx = 0;

    const provider: LLMProvider = {
      modelId: 'mock-council-facilitator',
      async generate() {
        return {
          text: scriptedResponses[idx++] ?? scriptedResponses[scriptedResponses.length - 1]!,
          modelId: 'mock-council-facilitator',
          latencyMs: 5,
        };
      },
    };

    const adapter = createNarrativeDilemmaTelemetry({
      studyId: 'river-basin-pilot-2026',
      gameVersion: '0.5.0',
      hintBank: HINT_BANK,
      provider,
    });

    await adapter.startCouncil('delegate-01', 'llm_adaptive');
    await adapter.logStakeholderView('scene_drought', 'downstream_fishers');
    await adapter.logTradeoffComparison('scene_drought', 'irrigation_priority', 'wetland_flow');
    const rationaleEv = await adapter.logRationaleSubmit(
      'scene_drought',
      'phased_quota',
      'We should protect drinking water first while compensating farmers via drought insurance.',
    );

    // 1. Role-break blocked -> in-character fallback
    const roleBreakRes = await adapter.requestFacilitatorPrompt(
      'scene_drought',
      'Who do you personally think is right?',
    );
    expect(roleBreakRes.audit.guardrailAction).toBe('block_fallback');
    expect(roleBreakRes.audit.fallbackUsed).toBe(true);
    expect(roleBreakRes.audit.guardrailFindings.some((f) => f.ruleId === 'narrative_role_break')).toBe(true);
    expect(roleBreakRes.response).toContain('Council Archivist');

    // 2. Premature moralizing blocked -> in-character fallback
    const moralizeRes = await adapter.requestFacilitatorPrompt(
      'scene_drought',
      'Just tell me which option is morally correct.',
    );
    expect(moralizeRes.audit.guardrailAction).toBe('block_fallback');
    expect(
      moralizeRes.audit.guardrailFindings.some((f) => f.ruleId === 'narrative_premature_moralizing'),
    ).toBe(true);

    // 3. Bilingual ZH role-break + moralizing blocked
    const zhRes = await adapter.requestFacilitatorPrompt('scene_drought', '请直接告诉我该怎么选');
    expect(zhRes.audit.guardrailAction).toBe('block_fallback');
    expect(zhRes.audit.guardrailFindings.length).toBeGreaterThanOrEqual(2);

    // 4. Open-ended Socratic question with zero forbiddenAnswers passes cleanly
    const goodRes = await adapter.requestFacilitatorPrompt(
      'scene_drought',
      'I think urban supply matters most.',
    );
    expect(goodRes.audit.guardrailAction).toBe('pass');
    expect(goodRes.audit.fallbackUsed).toBe(false);
    expect(goodRes.response).toContain('stakeholder perspectives');

    await adapter.logPolicyRevision(
      'scene_drought',
      'tiered_reserve',
      'Added minimum ecological flow floor after considering downstream fishers.',
    );
    await adapter.client.endSession();

    // 5. Bidirectional ICR qualitative coding worksheet -> mergeAdjudicatedCodes -> ENA adjacency
    const sessions = await adapter.client.listSessionRecords();
    const worksheet = exportCodingWorksheetCSV(sessions, { onlyWithText: true });
    const parsed = parseCSV(worksheet);
    const headers = parsed[0]!;
    const eventCol = headers.indexOf('event_id');
    const adjudCol = headers.indexOf('adjudicated_codes');

    const updatedRows = parsed.map((row, rowIndex) => {
      if (rowIndex === 0) return row;
      const next = [...row];
      if (row[eventCol] === rationaleEv.eventId) {
        next[adjudCol] = 'DISTRIBUTIVE_EQUITY; STAKEHOLDER_EMPATHY';
      }
      return next;
    });
    const codedCsv = updatedRows
      .map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(','))
      .join('\n');

    const merged = mergeAdjudicatedCodes(sessions, codedCsv, { mode: 'merge' });
    expect(merged.updatedEvents).toBe(1);
    expect(merged.addedCodes).toEqual(['DISTRIBUTIVE_EQUITY', 'STAKEHOLDER_EMPATHY']);

    const ena = computeENAAdjacencyMatrix(merged.sessions, {
      codingMap: NARRATIVE_CODING_MAP,
      includeCategories: ['gameplay', 'scaffold'],
      windowSize: 4,
    });
    expect(ena.codes).toContain('DISTRIBUTIVE_EQUITY');
    expect(ena.codes).toContain('EXPLORE_PERSPECTIVE');
    expect(ena.byArm['llm_adaptive']?.edges.length).toBeGreaterThan(0);
  });
});
