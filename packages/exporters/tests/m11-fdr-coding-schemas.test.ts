import { describe, expect, it } from 'vitest';
import {
  MemoryStorageAdapter,
  OpenDGBLClient,
  SCHEMA_VERSION,
} from '@opendgbl/core';
import {
  createLengthAndToneGuardrail,
  createPIIGuardrail,
  createScaffoldEngine,
  createSpoilerGuardrail,
  MockLLMProvider,
} from '@opendgbl/scaffold';
import manifestSchemaJson from '../../../schemas/anonymized-bundle-manifest.schema.json';
import ogdEventSchemaJson from '../../../schemas/opengamedata-event.schema.json';
import sessionRecordSchemaJson from '../../../schemas/session-record.schema.json';
import {
  applyBenjaminiHochbergFDR,
  CODING_WORKSHEET_HEADERS,
  computeENAAdjacencyMatrix,
  computeLagTransitionMatrix,
  exportAnonymizedBundle,
  exportCodingWorksheetCSV,
  exportLSASequence,
  exportOpenGameDataJSONL,
  mergeAdjudicatedCodes,
  parseCSV,
  twoTailedNormalPValue,
} from '../src/index.js';

interface JsonSchemaNode {
  $ref?: string;
  $defs?: Record<string, JsonSchemaNode>;
  type?: string | string[];
  const?: unknown;
  enum?: unknown[];
  required?: string[];
  properties?: Record<string, JsonSchemaNode>;
  additionalProperties?: boolean | JsonSchemaNode;
  items?: JsonSchemaNode;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  pattern?: string;
  format?: string;
}

const ISO_DATE_TIME_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

function resolveJsonPointer(root: JsonSchemaNode, ref: string): JsonSchemaNode {
  if (!ref.startsWith('#/')) {
    throw new Error(`Unsupported external $ref: ${ref}`);
  }
  const parts = ref.slice(2).split('/');
  let current: unknown = root;
  for (const part of parts) {
    if (!current || typeof current !== 'object' || !(part in current)) {
      throw new Error(`Unresolvable JSON Schema $ref: ${ref}`);
    }
    current = (current as Record<string, unknown>)[part];
  }
  return current as JsonSchemaNode;
}

function matchesSchemaType(value: unknown, expectedType: string): boolean {
  switch (expectedType) {
    case 'null':
      return value === null;
    case 'boolean':
      return typeof value === 'boolean';
    case 'string':
      return typeof value === 'string';
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value);
    case 'array':
      return Array.isArray(value);
    case 'object':
      return typeof value === 'object' && value !== null && !Array.isArray(value);
    default:
      return false;
  }
}

function validateAgainstJsonSchema(
  value: unknown,
  schema: JsonSchemaNode,
  root: JsonSchemaNode = schema,
  instancePath = '$',
): string[] {
  const errors: string[] = [];
  const active = schema.$ref ? resolveJsonPointer(root, schema.$ref) : schema;

  if (active.const !== undefined && value !== active.const) {
    errors.push(`${instancePath}: expected const ${JSON.stringify(active.const)}, got ${JSON.stringify(value)}`);
    return errors;
  }

  if (active.enum !== undefined && !active.enum.includes(value)) {
    errors.push(`${instancePath}: value ${JSON.stringify(value)} is not in enum ${JSON.stringify(active.enum)}`);
    return errors;
  }

  if (active.type !== undefined) {
    const allowed = Array.isArray(active.type) ? active.type : [active.type];
    if (!allowed.some((t) => matchesSchemaType(value, t))) {
      errors.push(`${instancePath}: expected type ${allowed.join('|')}, got ${value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value}`);
      return errors;
    }
  }

  if (typeof value === 'string') {
    if (active.minLength !== undefined && value.length < active.minLength) {
      errors.push(`${instancePath}: string length ${value.length} < minLength ${active.minLength}`);
    }
    if (active.pattern !== undefined && !new RegExp(active.pattern).test(value)) {
      errors.push(`${instancePath}: string "${value}" does not match pattern ${active.pattern}`);
    }
    if (active.format === 'date-time' && !ISO_DATE_TIME_RE.test(value)) {
      errors.push(`${instancePath}: string "${value}" is not a valid ISO date-time`);
    }
  }

  if (typeof value === 'number') {
    if (active.minimum !== undefined && value < active.minimum) {
      errors.push(`${instancePath}: ${value} < minimum ${active.minimum}`);
    }
    if (active.maximum !== undefined && value > active.maximum) {
      errors.push(`${instancePath}: ${value} > maximum ${active.maximum}`);
    }
  }

  if (Array.isArray(value) && active.items) {
    for (let i = 0; i < value.length; i += 1) {
      errors.push(
        ...validateAgainstJsonSchema(value[i], active.items, root, `${instancePath}[${i}]`),
      );
    }
  }

  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    if (active.required) {
      for (const reqKey of active.required) {
        if (!(reqKey in obj) || obj[reqKey] === undefined) {
          errors.push(`${instancePath}: missing required property "${reqKey}"`);
        }
      }
    }

    const declaredProps = active.properties ?? {};
    for (const [key, propVal] of Object.entries(obj)) {
      if (propVal === undefined) {
        continue;
      }
      if (key in declaredProps) {
        errors.push(
          ...validateAgainstJsonSchema(propVal, declaredProps[key]!, root, `${instancePath}.${key}`),
        );
      } else if (active.additionalProperties === false) {
        errors.push(`${instancePath}: unexpected additional property "${key}"`);
      } else if (
        typeof active.additionalProperties === 'object' &&
        active.additionalProperties !== null
      ) {
        errors.push(
          ...validateAgainstJsonSchema(
            propVal,
            active.additionalProperties,
            root,
            `${instancePath}.${key}`,
          ),
        );
      }
    }
  }

  return errors;
}

const sessionSchema = sessionRecordSchemaJson as unknown as JsonSchemaNode;
const manifestSchema = manifestSchemaJson as unknown as JsonSchemaNode;
const ogdSchema = ogdEventSchemaJson as unknown as JsonSchemaNode;

describe('M11 LSA BH-FDR, bidirectional ICR coding bridge & Draft 2020-12 JSON Schemas', () => {
  it('computes accurate two-tailed normal p-values and Benjamini-Hochberg FDR q-values', () => {
    expect(twoTailedNormalPValue(0)).toBe(1);
    expect(Math.abs(twoTailedNormalPValue(1.959964) - 0.05)).toBeLessThan(1e-6);
    expect(Math.abs(twoTailedNormalPValue(-2.575829) - 0.01)).toBeLessThan(1e-6);
    expect(Math.abs(twoTailedNormalPValue(3.290527) - 0.001)).toBeLessThan(1e-6);

    // Reference values verified against R p.adjust(c(0.001, 0.008, 0.039, 0.041, 0.23), method = "BH")
    const q = applyBenjaminiHochbergFDR([0.001, 0.008, 0.039, 0.041, 0.23]);
    expect(q[0]).toBeCloseTo(0.005, 6);
    expect(q[1]).toBeCloseTo(0.02, 6);
    expect(q[2]).toBeCloseTo(0.05125, 6);
    expect(q[3]).toBeCloseTo(0.05125, 6);
    expect(q[4]).toBeCloseTo(0.23, 6);

    // Verify step-up monotonicity and [0, 1] clamping on unsorted inputs
    const unsortedP = [0.8, 0.002, 0.04, 0.015, 0.5];
    const unsortedQ = applyBenjaminiHochbergFDR(unsortedP);
    expect(unsortedQ.every((val) => val >= 0 && val <= 1)).toBe(true);
    expect(unsortedQ[1]!).toBeLessThanOrEqual(unsortedQ[3]!);
    expect(unsortedQ[3]!).toBeLessThanOrEqual(unsortedQ[2]!);
    expect(unsortedQ[2]!).toBeLessThanOrEqual(unsortedQ[4]!);
    expect(unsortedQ[4]!).toBeLessThanOrEqual(unsortedQ[0]!);
  });

  it('populates pValue, qValueFdr, significantFdr, and excludes IPF structural zeros from BH family', () => {
    const repeatedPattern = ['A', 'B', 'C', 'A', 'B', 'C', 'A', 'B', 'C', 'A', 'B', 'C'];
    const matrixWithSelf = computeLagTransitionMatrix([repeatedPattern], ['A', 'B', 'C'], {
      allowSelfTransitions: true,
      fdrAlpha: 0.05,
    });
    const matrixNoSelf = computeLagTransitionMatrix([repeatedPattern], ['A', 'B', 'C'], {
      allowSelfTransitions: false,
      fdrAlpha: 0.05,
    });

    expect(matrixWithSelf.fdrAlpha).toBe(0.05);
    expect(matrixWithSelf.significantTransitions.length).toBeGreaterThan(0);
    expect(matrixWithSelf.fdrSignificantTransitions.length).toBeGreaterThan(0);

    for (const cell of matrixWithSelf.significantTransitions) {
      expect(cell.pValue).toBeGreaterThanOrEqual(0);
      expect(cell.pValue).toBeLessThanOrEqual(1);
      expect(cell.qValueFdr).toBeGreaterThanOrEqual(cell.pValue);
      expect(cell.qValueFdr).toBeLessThanOrEqual(1);
      expect(cell.significantFdr).toBe(cell.qValueFdr <= 0.05);
    }

    // With allowSelfTransitions: false, K(K-1) = 6 evaluated cells instead of K^2 = 9.
    // Verify structural diagonal zeros are excluded from the BH family and never reported.
    expect(matrixNoSelf.significantTransitions.every((c) => c.given !== c.target)).toBe(true);
    expect(matrixNoSelf.fdrSignificantTransitions.every((c) => c.given !== c.target)).toBe(true);

    // On a perfectly symmetric 4-code cyclic sequence A->B->C->D->A (16 transitions: 4 each),
    // all 4 positive cells tie at rank 4 with identical z-scores:
    // - allowSelf=true has m = 4*4 = 16 evaluated cells -> exact BH q = p * 16 / 4 = 4 * p
    // - allowSelf=false excludes the 4 IPF structural diagonal zeros -> m = 4*3 = 12 -> exact BH q = p * 12 / 4 = 3 * p
    const cycle4 = [
      'A', 'B', 'C', 'D', 'A', 'B', 'C', 'D',
      'A', 'B', 'C', 'D', 'A', 'B', 'C', 'D', 'A',
    ];
    const mSelf = computeLagTransitionMatrix([cycle4], ['A', 'B', 'C', 'D'], {
      allowSelfTransitions: true,
    });
    const mNoSelf = computeLagTransitionMatrix([cycle4], ['A', 'B', 'C', 'D'], {
      allowSelfTransitions: false,
    });
    const topSelf = mSelf.significantTransitions[0]!;
    const topNoSelf = mNoSelf.significantTransitions[0]!;
    expect(topSelf.qValueFdr).toBeCloseTo(Math.min(1, topSelf.pValue * (16 / 4)), 5);
    expect(topNoSelf.qValueFdr).toBeCloseTo(Math.min(1, topNoSelf.pValue * (12 / 4)), 5);
    // Confirm the excluded structural zeros really lowered qValueFdr compared to an m=16 denominator
    expect(topNoSelf.qValueFdr).toBeLessThan(topNoSelf.pValue * (16 / 4));
  });

  it('exports PII-scrubbed ICR coding worksheets and merges adjudicated codes cleanly into LSA & ENA', async () => {
    const storage = new MemoryStorageAdapter();
    const client = OpenDGBLClient.init({
      studyId: 'm11-icr-study',
      subjectSalt: 'm11-salt',
      gameId: 'optics-lab',
      gameVersion: '0.5.0',
      schemaVersion: SCHEMA_VERSION,
      arms: ['llm_adaptive'],
      storage,
      codingMap: {
        parameter_adjust: ['MANIPULATE'],
      },
    });

    await client.startSession({ subjectSeed: 'coder-subj-1', forcedArm: 'llm_adaptive' });
    const evSlider = await client.logGameplay(
      'parameter_adjust',
      { angle: 35 },
      { levelId: 'level_1' },
    );
    const evFormulaNote = await client.logGameplay(
      'learner_reflection',
      { note: '=HYPERLINK("http://evil.invalid","click") My email is alice@example.com' },
      { levelId: 'level_1' },
    );

    const engine = createScaffoldEngine({
      client,
      hintBank: {
        level_1: [{ level: 1, text: 'Try observing how the reflected beam moves.' }],
      },
      provider: new MockLLMProvider({
        modelId: 'mock-tutor',
        response: 'What happens to the beam when you change only the mirror angle?',
      }),
      guardrails: [createPIIGuardrail(), createSpoilerGuardrail(), createLengthAndToneGuardrail()],
    });

    const scaffoldRes = await engine.requestScaffold({
      levelId: 'level_1',
      learnerInput: 'Hi I am bob@school.edu, why did the light miss?',
      forbiddenAnswers: ['45'],
    });
    const noInputScaffold = await engine.requestScaffold({
      levelId: 'level_1',
      forbiddenAnswers: ['45'],
    });
    await client.endSession();

    const sessions = await client.listSessionRecords();
    const worksheetAll = exportCodingWorksheetCSV(sessions);
    const parsedAll = parseCSV(worksheetAll);
    expect(parsedAll[0]).toEqual([...CODING_WORKSHEET_HEADERS]);
    // Excludes session_start/session_end (only scaffold + gameplay by default)
    expect(parsedAll.length).toBe(5);
    // Scaffold event without learnerInput must NOT populate learner_input with internal payload keys like guardrailAction
    const learnerInputIdx = CODING_WORKSHEET_HEADERS.indexOf('learner_input');
    const eventIdColIdx = CODING_WORKSHEET_HEADERS.indexOf('event_id');
    const noInputRow = parsedAll.find((r) => r[eventIdColIdx] === noInputScaffold.event.eventId)!;
    expect(noInputRow[learnerInputIdx]).toBe('');
    // Zero raw PII and zero unescaped formula injection
    expect(worksheetAll).not.toContain('alice@example.com');
    expect(worksheetAll).not.toContain('bob@school.edu');
    expect(worksheetAll).toContain('[REDACTED_EMAIL]');
    expect(worksheetAll).toContain("'=HYPERLINK");

    // onlyWithText: true filters out purely numeric gameplay events (evSlider)
    const worksheetTextOnly = exportCodingWorksheetCSV(sessions, { onlyWithText: true });
    const parsedTextOnly = parseCSV(worksheetTextOnly);
    expect(parsedTextOnly.length).toBe(4);
    expect(worksheetTextOnly).not.toContain(evSlider.eventId);
    expect(worksheetTextOnly).toContain(evFormulaNote.eventId);
    expect(worksheetTextOnly).toContain(scaffoldRes.event.eventId);
    expect(worksheetTextOnly).toContain(noInputScaffold.event.eventId);

    // Simulate blind dual coders + adjudication filled into `adjudicated_codes`
    const adjudIdx = CODING_WORKSHEET_HEADERS.indexOf('adjudicated_codes');
    const eventIdIdx = CODING_WORKSHEET_HEADERS.indexOf('event_id');
    const codedRows = parsedAll.map((row, rowIdx) => {
      if (rowIdx === 0) {
        return row;
      }
      const next = [...row];
      if (row[eventIdIdx] === evSlider.eventId) {
        next[adjudIdx] = 'HYPOTHESIS_EXPLORE; MANIPULATE';
      } else if (row[eventIdIdx] === evFormulaNote.eventId) {
        next[adjudIdx] = 'METACOG_REFLECT; CONCEPT_REASON';
      } else if (row[eventIdIdx] === scaffoldRes.event.eventId) {
        next[adjudIdx] = 'HELP_SEEK_CONCEPTUAL';
      }
      return next;
    });
    // Append an unmatched row to verify unmatchedRows tracking
    codedRows.push([
      'sess_nonexistent',
      'subj_none',
      'llm_adaptive',
      'evt_missing',
      '99',
      'level_1',
      'gameplay',
      'unknown',
      '',
      '',
      '',
      '',
      '',
      'ORPHAN_CODE',
      '',
    ]);

    const codedCsv = codedRows
      .map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(','))
      .join('\n');

    // Merge mode preserves immutability of input sessions and merges deduplicated codes
    const originalSliderCodes = [...(sessions[0]!.events.find((e) => e.eventId === evSlider.eventId)?.behaviorCodes ?? [])];
    const merged = mergeAdjudicatedCodes(sessions, codedCsv, { mode: 'merge' });

    expect(sessions[0]!.events.find((e) => e.eventId === evSlider.eventId)?.behaviorCodes).toEqual(
      originalSliderCodes,
    );
    expect(merged.matchedEvents).toBe(4);
    expect(merged.updatedEvents).toBe(3);
    expect(merged.unmatchedRows).toBe(1);
    expect(merged.addedCodes).toEqual([
      'CONCEPT_REASON',
      'HELP_SEEK_CONCEPTUAL',
      'HYPOTHESIS_EXPLORE',
      'METACOG_REFLECT',
    ]);

    const mergedSlider = merged.sessions[0]!.events.find((e) => e.eventId === evSlider.eventId);
    expect(mergedSlider?.behaviorCodes).toEqual(['MANIPULATE', 'HYPOTHESIS_EXPLORE']);

    // Replace mode overwrites existing codes cleanly
    const replaced = mergeAdjudicatedCodes(sessions, codedCsv, { mode: 'replace' });
    const replacedSlider = replaced.sessions[0]!.events.find((e) => e.eventId === evSlider.eventId);
    expect(replacedSlider?.behaviorCodes).toEqual(['HYPOTHESIS_EXPLORE', 'MANIPULATE']);

    // Feed merged sessions directly into LSA and ENA pipelines
    const lsa = exportLSASequence(merged.sessions, { includeCategories: ['gameplay', 'scaffold'] });
    expect(lsa.transitionMatrix.codes).toContain('METACOG_REFLECT');
    expect(lsa.transitionMatrix.codes).toContain('HELP_SEEK_CONCEPTUAL');

    const ena = computeENAAdjacencyMatrix(merged.sessions, {
      includeCategories: ['gameplay', 'scaffold'],
      windowSize: 4,
    });
    expect(ena.codes).toContain('CONCEPT_REASON');
    expect(ena.byArm['llm_adaptive']?.edges.length).toBeGreaterThan(0);
  });

  it('validates live OpenDGBLClient, AnonymizedBundleManifest & OpenGameData JSONL outputs against Draft 2020-12 JSON Schemas', async () => {
    const storage = new MemoryStorageAdapter();
    const client = OpenDGBLClient.init({
      studyId: 'm11-schema-validation',
      subjectSalt: 'm11-private-salt',
      pseudonymization: 'sha256',
      gameId: 'photon-lab',
      gameVersion: '0.5.0',
      schemaVersion: SCHEMA_VERSION,
      arms: ['control', 'static_hint', 'llm_adaptive'],
      storage,
      codingMap: {
        parameter_adjust: ['MANIPULATE'],
        puzzle_solved: ['SOLVE'],
        scaffold_delivered: ['SCAFFOLD_USE'],
      },
    });

    await client.startSession({
      subjectSeed: 'schema-learner-01',
      forcedArm: 'llm_adaptive',
      locale: 'en-US',
      metadata: { cohort: 'pilot-a', grade: 8, consented: true },
    });
    await client.logSurvey('pre', 'optics', { score: 2, q1: true });
    await client.logGameplay('parameter_adjust', { angle: 40 }, { levelId: 'L1', stanzaId: 'S1' });

    const engine = createScaffoldEngine({
      client,
      hintBank: {
        L1: [{ level: 1, text: 'Compare the angle of incidence and reflection.' }],
      },
      provider: new MockLLMProvider({
        modelId: 'mock-socratic-v1',
        response: 'The exact answer is 45 degrees!',
      }),
      guardrails: [createPIIGuardrail(), createSpoilerGuardrail(), createLengthAndToneGuardrail()],
    });
    await engine.requestScaffold({
      levelId: 'L1',
      stanzaId: 'S1',
      learnerInput: 'Email me at student@zju.edu.cn for the answer',
      forbiddenAnswers: ['45'],
    });
    await client.logGameplay('puzzle_solved', { angle: 45 }, { levelId: 'L1', stanzaId: 'S1' });
    await client.logSurvey('post', 'optics', 3);
    await client.logSurvey('delayed', 'optics', 3);
    await client.endSession({ completedLevels: 1 });

    const records = await client.listSessionRecords();
    const bundle = exportAnonymizedBundle(records, {
      rePseudonymizeOnExport: 'sequential',
      rePseudonymizeShuffleSeed: 42,
    });
    const ogdJsonl = exportOpenGameDataJSONL(bundle.sessions);

    // 1. Validate raw & anonymized SessionRecord against session-record.schema.json
    for (const rec of [...records, ...bundle.sessions]) {
      expect(validateAgainstJsonSchema(rec, sessionSchema)).toEqual([]);
    }

    // 2. Validate AnonymizedBundleManifest against anonymized-bundle-manifest.schema.json
    expect(validateAgainstJsonSchema(bundle.manifest, manifestSchema)).toEqual([]);

    // 3. Validate every OpenGameData JSONL line against opengamedata-event.schema.json
    const ogdLines = ogdJsonl.split('\n').filter((line) => line.trim().length > 0);
    expect(ogdLines.length).toBeGreaterThan(0);
    for (const line of ogdLines) {
      const parsed = JSON.parse(line) as unknown;
      expect(validateAgainstJsonSchema(parsed, ogdSchema)).toEqual([]);
    }

    // 4. Negative checks: verify schemas catch contract violations
    const badManifest = { ...bundle.manifest, schemaVersion: '9.9.9', extraField: true };
    const manifestErrors = validateAgainstJsonSchema(badManifest, manifestSchema);
    expect(manifestErrors.length).toBeGreaterThanOrEqual(2);

    const badSession = {
      session: { ...bundle.sessions[0]!.session, startedAtIso: 'not-a-timestamp' },
      events: [{ ...bundle.sessions[0]!.events[0]!, seq: 0, category: 'invalid_cat' }],
    };
    const sessionErrors = validateAgainstJsonSchema(badSession, sessionSchema);
    expect(sessionErrors.length).toBeGreaterThanOrEqual(3);

    const badOgd = {
      ...(JSON.parse(ogdLines[0]!) as Record<string, unknown>),
      event_sequence_index: 0,
      unexpected_root_key: 123,
    };
    const ogdErrors = validateAgainstJsonSchema(badOgd, ogdSchema);
    expect(ogdErrors.length).toBeGreaterThanOrEqual(2);
  });
});
