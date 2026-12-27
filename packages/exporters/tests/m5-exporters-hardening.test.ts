import { describe, expect, it } from 'vitest';
import {
  MemoryStorageAdapter,
  OpenDGBLClient,
  SCHEMA_VERSION,
} from '@opendgbl/core';
import {
  createScaffoldEngine,
  createSpoilerGuardrail,
  MockLLMProvider,
  type HintBank,
} from '@opendgbl/scaffold';
import {
  escapeCSVCell,
  exportAnonymizedBundle,
  exportOpenGameDataTSV,
  exportSPSSWideCSV,
  exportXAPISGStatements,
  OPENGAMEDATA_TSV_HEADERS,
  parseCSV,
  toCSV,
} from '@opendgbl/exporters';

const HINTS: HintBank = {
  level_1: [{ level: 1, text: 'Observe how the angle bisects 90 degrees.' }],
  level_2: [{ level: 1, text: 'Hold one factor steady while testing the other.' }],
};

async function buildSampleRecords() {
  let ts = 1_775_000_000_000;
  const storage = new MemoryStorageAdapter();
  const client = OpenDGBLClient.init({
    studyId: 'm5-exporter-study',
    subjectSalt: 'm5-private-salt',
    gameId: 'photon-lab',
    gameVersion: '0.2.0',
    schemaVersion: SCHEMA_VERSION,
    arms: ['control', 'static_hint', 'llm_adaptive'],
    codingMap: {
      attempt_submit: ['TRY'],
      error: ['ERR'],
      puzzle_solved: ['SOLVE'],
      scaffold_delivered: ['SCAF_OK'],
      scaffold_blocked: ['SCAF_BLK'],
      scaffold_suppressed: ['SCAF_CTRL'],
      scaffold_adopted: ['SCAF_ADOPT'],
    },
    storage,
    clock: () => {
      ts += 1000;
      return ts;
    },
  });

  let llmCall = 0;
  const engine = createScaffoldEngine({
    client,
    hintBank: HINTS,
    maxScaffoldsPerSession: 3,
    guardrails: [createSpoilerGuardrail()],
    provider: new MockLLMProvider({
      modelId: 'mock-m5-v1',
      simulatedLatencyMs: 12,
      handler: () => {
        llmCall += 1;
        if (llmCall === 1) {
          return 'Set mirror to **45** degrees!';
        }
        if (llmCall === 2) {
          throw new Error('Upstream 503');
        }
        return 'What happens if you adjust one slider slightly?';
      },
    }),
  });

  // Subject 1: control
  await client.startSession({ subjectSeed: 'S-CTRL-1', forcedArm: 'control' });
  await client.logGameplay('attempt_submit', { correct: false }, { levelId: 'level_1' });
  await client.logGameplay('error', { reason: 'miss' }, { levelId: 'level_1' });
  await engine.requestScaffold({ levelId: 'level_1', forbiddenAnswers: ['45'] });
  await client.logGameplay('attempt_submit', { correct: true }, { levelId: 'level_1' });
  await client.logGameplay('puzzle_solved', {}, { levelId: 'level_1' });
  await client.endSession();

  // Subject 2: llm_adaptive (triggers spoiler block, provider fallback, delivery, adoption, and rate limit)
  await client.startSession({ subjectSeed: 'S-LLM-2', forcedArm: 'llm_adaptive' });
  await client.logGameplay('attempt_submit', { correct: false }, { levelId: 'level_1' });
  await client.logGameplay('error', { reason: 'miss' }, { levelId: 'level_1' });
  const r1 = await engine.requestScaffold({ levelId: 'level_1', forbiddenAnswers: ['45'] }); // blocked
  await engine.recordScaffoldAdoption(r1.audit.requestId, true, { levelId: 'level_1' });
  const r2 = await engine.requestScaffold({ levelId: 'level_1', forbiddenAnswers: ['45'] }); // provider 503 fallback
  await engine.recordScaffoldAdoption(r2.audit.requestId, false, { levelId: 'level_1' });
  const r3 = await engine.requestScaffold({ levelId: 'level_2' }); // delivered
  await engine.recordScaffoldAdoption(r3.audit.requestId, true, { levelId: 'level_2' });
  await engine.requestScaffold({ levelId: 'level_2' }); // rate-limited!
  await client.logGameplay('attempt_submit', { correct: true }, { levelId: 'level_1' });
  await client.logGameplay('puzzle_solved', {}, { levelId: 'level_1' });
  await client.logGameplay('attempt_submit', { correct: true }, { levelId: 'level_2' });
  await client.logGameplay('puzzle_solved', {}, { levelId: 'level_2' });
  await client.endSession();

  return storage.listSessionRecords('m5-exporter-study');
}

describe('@opendgbl/exporters M5 hardening', () => {
  it('neutralizes CSV formula injection while preserving pure numeric values', () => {
    expect(escapeCSVCell('=CMD|\' /C calc\'!A0')).toBe("'=CMD|' /C calc'!A0");
    expect(escapeCSVCell('+HYPERLINK("https://evil")')).toBe(`"'+HYPERLINK(""https://evil"")"`);
    expect(escapeCSVCell('-1+1')).toBe("'-1+1");
    expect(escapeCSVCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(escapeCSVCell('\t=2+2')).toBe("'\t=2+2");

    // Pure numbers (both JS numbers and numeric strings) remain untouched
    expect(escapeCSVCell(-3.5)).toBe('-3.5');
    expect(escapeCSVCell('-3.5')).toBe('-3.5');
    expect(escapeCSVCell('+12')).toBe('+12');
    expect(escapeCSVCell(42)).toBe('42');

    const csv = toCSV(['col1', 'col2'], [['=1+1', -4.25]]);
    const parsed = parseCSV(csv);
    expect(parsed[1]).toEqual(["'=1+1", '-4.25']);
  });

  it('exports the 5 new SPSS process columns accurately across arms', async () => {
    const records = await buildSampleRecords();
    const rows = parseCSV(exportSPSSWideCSV(records));
    const hdr = rows[0]!;
    for (const col of [
      'error_count',
      'levels_completed',
      'scaffold_adopted_count',
      'scaffold_adoption_rate',
      'mean_scaffold_latency_ms',
    ]) {
      expect(hdr).toContain(col);
    }

    const byArm = new Map<string, string[]>();
    for (let i = 1; i < rows.length; i += 1) {
      byArm.set(rows[i]![hdr.indexOf('arm')]!, rows[i]!);
    }

    const ctrl = byArm.get('control')!;
    expect(ctrl[hdr.indexOf('error_count')]).toBe('1');
    expect(ctrl[hdr.indexOf('levels_completed')]).toBe('1');
    expect(ctrl[hdr.indexOf('scaffold_adopted_count')]).toBe('0');
    expect(ctrl[hdr.indexOf('scaffold_adoption_rate')]).toBe('');
    expect(ctrl[hdr.indexOf('mean_scaffold_latency_ms')]).toBe('0');

    const llm = byArm.get('llm_adaptive')!;
    expect(llm[hdr.indexOf('error_count')]).toBe('1');
    expect(llm[hdr.indexOf('levels_completed')]).toBe('2');
    expect(llm[hdr.indexOf('scaffold_adopted_count')]).toBe('2');
    expect(Number(llm[hdr.indexOf('scaffold_adoption_rate')])).toBeCloseTo(2 / 3, 4);
    expect(Number(llm[hdr.indexOf('mean_scaffold_latency_ms')])).toBeGreaterThan(0);
  });

  it('exports UW-Madison ogd-core canonical TSV with 12 columns and no rawResponse', async () => {
    const records = await buildSampleRecords();
    const tsv = exportOpenGameDataTSV(records);
    const lines = tsv.split('\n');
    expect(lines[0]!.split('\t')).toEqual([...OPENGAMEDATA_TSV_HEADERS]);
    const totalEvents = records.reduce((sum, r) => sum + r.events.length, 0);
    expect(lines).toHaveLength(totalEvents + 1);

    for (let i = 1; i < lines.length; i += 1) {
      const cols = lines[i]!.split('\t');
      expect(cols).toHaveLength(12);
      const eventData = JSON.parse(cols[10]!) as Record<string, unknown>;
      const gameState = JSON.parse(cols[11]!) as Record<string, unknown>;
      expect(typeof eventData.category).toBe('string');
      expect(typeof gameState.arm).toBe('string');
      if (eventData.scaffold_audit) {
        expect((eventData.scaffold_audit as Record<string, unknown>).rawResponse).toBeUndefined();
      }
    }
  });

  it('maps distinct xAPI-SG verbs for scaffold_suppressed, delivered, blocked, fallback, adopted, and rate_limited', async () => {
    const records = await buildSampleRecords();
    const statements = exportXAPISGStatements(records);

    const findByEvent = (eventType: string) =>
      statements.find((s) => s.object.id.endsWith(`/${eventType}`));

    const suppressed = findByEvent('scaffold_suppressed');
    expect(suppressed?.verb.display['en-US']).toBe('requested');
    expect(suppressed?.result?.completion).toBe(false);
    expect(suppressed?.result?.extensions?.['https://opendgbl.org/xapi/extensions/suppressed']).toBe(true);

    const delivered = findByEvent('scaffold_delivered');
    expect(delivered?.verb.id).toBe('https://w3id.org/xapi/seriousgames/verbs/received');
    expect(delivered?.verb.display['en-US']).toBe('received');

    const blocked = findByEvent('scaffold_blocked');
    expect(blocked?.verb.display['en-US']).toBe('interrupted');
    expect(blocked?.result?.success).toBe(false);

    const fallback = findByEvent('scaffold_fallback');
    expect(fallback?.verb.display['en-US']).toBe('fallback');
    expect(fallback?.result?.success).toBe(false);

    const adopted = findByEvent('scaffold_adopted');
    expect(adopted?.verb.display['en-US']).toBe('applied');
    expect(adopted?.result?.success).toBe(true);

    const rateLimited = findByEvent('scaffold_rate_limited');
    expect(rateLimited?.verb.display['en-US']).toBe('interrupted');
    expect(rateLimited?.result?.extensions?.['https://opendgbl.org/xapi/extensions/rateLimited']).toBe(true);
  });

  it('re-pseudonymizes subjects unlinkably on export (sequential & ephemeral_hash) with 100% cross-file consistency', async () => {
    const records = await buildSampleRecords();
    const originalIds = new Set(records.map((r) => r.session.subjectId));

    // 1. Sequential mode: P001, P002
    const seqBundle = exportAnonymizedBundle(records, {
      rePseudonymizeOnExport: 'sequential',
      rePseudonymizeShuffleSeed: 42,
    });
    expect(seqBundle.manifest.rePseudonymizeMode).toBe('sequential');
    expect(seqBundle.manifest.reproducibilityHashes.openGameDataTsvHash).toBeTruthy();

    const seqIds = new Set(seqBundle.sessions.map((s) => s.session.subjectId));
    expect(seqIds).toEqual(new Set(['P001', 'P002']));
    for (const orig of originalIds) {
      expect(JSON.stringify(seqBundle)).not.toContain(orig);
    }

    // Cross-file consistency across SPSS, LSA CSV, GSEQ, ENA, OGD JSONL, OGD TSV, xAPI
    const spssRows = parseCSV(seqBundle.exports.spssWideCsv);
    const spssIds = new Set(spssRows.slice(1).map((r) => r[0]!));
    expect(spssIds).toEqual(seqIds);

    const lsaRows = parseCSV(seqBundle.exports.lsa.csv);
    const lsaIds = new Set(lsaRows.slice(1).map((r) => r[0]!));
    expect(lsaIds).toEqual(seqIds);
    expect(seqBundle.exports.lsa.gseqSds).toContain('<P001,');
    expect(seqBundle.exports.lsa.gseqSds).toContain('<P002,');

    const enaRows = parseCSV(seqBundle.exports.enaStanzaCsv);
    const enaIds = new Set(enaRows.slice(1).map((r) => r[1]!));
    expect(enaIds).toEqual(seqIds);

    const ogdJsonlIds = new Set(
      seqBundle.exports.openGameDataJsonl
        .split('\n')
        .map((line) => (JSON.parse(line) as { user_id: string }).user_id),
    );
    expect(ogdJsonlIds).toEqual(seqIds);

    const ogdTsvIds = new Set(
      seqBundle.exports.openGameDataTsv
        .split('\n')
        .slice(1)
        .map((line) => line.split('\t')[4]!),
    );
    expect(ogdTsvIds).toEqual(seqIds);

    const xapiIds = new Set(seqBundle.exports.xapiSgStatements.map((s) => s.actor.account.name));
    expect(xapiIds).toEqual(seqIds);

    // 2. Ephemeral hash mode: different irreversible hashes on each export, no salt in manifest
    const eph1 = exportAnonymizedBundle(records, { rePseudonymizeOnExport: 'ephemeral_hash' });
    const eph2 = exportAnonymizedBundle(records, { rePseudonymizeOnExport: 'ephemeral_hash' });
    const eph1Ids = new Set(eph1.sessions.map((s) => s.session.subjectId));
    const eph2Ids = new Set(eph2.sessions.map((s) => s.session.subjectId));
    for (const id of eph1Ids) {
      expect(id).toMatch(/^subj_[0-9a-f]{16}$/);
      expect(originalIds.has(id)).toBe(false);
      expect(eph2Ids.has(id)).toBe(false);
    }
    expect(JSON.stringify(eph1.manifest)).not.toContain('Salt');
    const eph1SpssIds = new Set(parseCSV(eph1.exports.spssWideCsv).slice(1).map((r) => r[0]!));
    expect(eph1SpssIds).toEqual(eph1Ids);
  });
});
