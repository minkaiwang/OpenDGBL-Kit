import { describe, expect, it } from 'vitest';
import {
  generateBalancedRoster,
  isPseudonymizedSubjectId,
  MemoryStorageAdapter,
  OpenDGBLClient,
  parseRosterCSV,
  pseudonymizeSubjectSha256,
  SCHEMA_VERSION,
} from '@opendgbl/core';

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe('@opendgbl/core M5 privacy & offline roster hardening', () => {
  it('pseudonymizeSubjectSha256 produces deterministic salted cryptographic pseudonyms', async () => {
    const a1 = await pseudonymizeSubjectSha256('2026010088', 'private-secret-salt-A');
    const a2 = await pseudonymizeSubjectSha256(' 2026010088 ', 'private-secret-salt-A');
    const b1 = await pseudonymizeSubjectSha256('2026010088', 'private-secret-salt-B');

    expect(a1).toBe(a2);
    expect(a1).not.toBe(b1);
    expect(a1).toMatch(/^subj_[0-9a-f]{16}$/);
    expect(isPseudonymizedSubjectId(a1)).toBe(true);
    expect(a1).not.toContain('2026');
  });

  it('flags usingDefaultStudySalt when private subjectSalt is omitted and clears it when provided', async () => {
    const defaultSaltClient = OpenDGBLClient.init({
      studyId: 'public-study-id',
      gameId: 'demo',
      gameVersion: '0.2.0',
      schemaVersion: SCHEMA_VERSION,
      arms: ['control'],
      storage: new MemoryStorageAdapter(),
    });
    expect(defaultSaltClient.isUsingDefaultStudySalt()).toBe(true);
    await defaultSaltClient.startSession({ subjectSeed: 'S001' });
    const startEv1 = (await defaultSaltClient.getEvents())[0]!;
    expect(startEv1.payload.usingDefaultStudySalt).toBe(true);

    const privateSaltClient = OpenDGBLClient.init({
      studyId: 'public-study-id',
      subjectSalt: 'private-classroom-salt-2026',
      gameId: 'demo',
      gameVersion: '0.2.0',
      schemaVersion: SCHEMA_VERSION,
      arms: ['control'],
      storage: new MemoryStorageAdapter(),
    });
    expect(privateSaltClient.isUsingDefaultStudySalt()).toBe(false);
    await privateSaltClient.startSession({ subjectSeed: 'S001' });
    const startEv2 = (await privateSaltClient.getEvents())[0]!;
    expect(startEv2.payload.usingDefaultStudySalt).toBe(false);
  });

  it('generates globally block-balanced offline roster codes and achieves exact arm balance across disconnected devices', async () => {
    const arms = ['control', 'static_hint', 'llm_adaptive'] as const;
    const roster = generateBalancedRoster({
      studyId: 'offline-lab-rct',
      arms,
      count: 30,
      codePrefix: 'LAB',
      rng: createSeededRng(99),
    });

    expect(roster.entries).toHaveLength(30);
    expect(roster.entries[0]!.code).toBe('LAB01');
    expect(roster.entries[29]!.code).toBe('LAB30');

    // Every block of 3 contains all 3 arms exactly once
    for (let b = 0; b < 10; b += 1) {
      const slice = roster.entries.slice(b * 3, b * 3 + 3).map((e) => e.arm);
      expect(new Set(slice).size).toBe(3);
    }

    // CSV round-trip
    const parsedLookup = parseRosterCSV(roster.toCSV());
    expect(parsedLookup).toEqual(roster.lookup);

    // Simulate 30 completely disconnected classroom machines using the same pre-generated roster
    const counts: Record<string, number> = { control: 0, static_hint: 0, llm_adaptive: 0 };
    for (let i = 1; i <= 30; i += 1) {
      const code = ` lab${String(i).padStart(2, '0')} `; // test case-insensitive & trimmed lookup
      const deviceClient = OpenDGBLClient.init({
        studyId: 'offline-lab-rct',
        subjectSalt: 'lab-private-salt',
        gameId: 'lab-game',
        gameVersion: '0.2.0',
        schemaVersion: SCHEMA_VERSION,
        arms: [...arms],
        roster: parsedLookup,
        storage: new MemoryStorageAdapter(),
      });
      const session = await deviceClient.startSession({ subjectSeed: code });
      expect(isPseudonymizedSubjectId(session.subjectId)).toBe(true);
      expect(session.arm).toBe(roster.lookup[`LAB${String(i).padStart(2, '0')}`]);
      counts[session.arm] = (counts[session.arm] ?? 0) + 1;
    }

    expect(counts).toEqual({ control: 10, static_hint: 10, llm_adaptive: 10 });
  });
});
