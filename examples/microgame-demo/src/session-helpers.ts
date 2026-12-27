import {
  generateBalancedRoster,
  parseRosterCSV,
  type BalancedRoster,
  type ExperimentalArm,
} from '@opendgbl/core';
import { STUDY_ID } from './puzzles.js';

export const SCAFFOLD_BUDGET_CONFIG = {
  maxHistoryTurns: 6,
  maxScaffoldsPerLevel: 4,
  maxScaffoldsPerSession: 10,
  cooldownMs: 1500,
} as const;

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

/**
 * Deterministic 12-student offline balanced classroom roster (`P01..P12`:
 * 4 control, 4 static_hint, 4 llm_adaptive) ready for zero-backend lab trials.
 */
export const DEFAULT_DEMO_ROSTER: BalancedRoster = generateBalancedRoster({
  studyId: STUDY_ID,
  arms: ['control', 'static_hint', 'llm_adaptive'],
  count: 12,
  codePrefix: 'P',
  rng: createSeededRng(20260303),
});

export interface RosterLookupResolution {
  matched: boolean;
  normalizedCode: string;
  arm?: ExperimentalArm;
}

/**
 * Resolves a learner's offline classroom roster code against a roster lookup map
 * (exact match first, then case-insensitive uppercase trim fallback).
 */
export function resolveRosterEntry(
  rosterMap: Readonly<Record<string, ExperimentalArm>>,
  rawCode: string,
): RosterLookupResolution {
  const trimmed = rawCode.trim();
  if (!trimmed) {
    return { matched: false, normalizedCode: '' };
  }
  if (trimmed in rosterMap) {
    return { matched: true, normalizedCode: trimmed, arm: rosterMap[trimmed] };
  }
  const upper = trimmed.toUpperCase();
  if (upper in rosterMap) {
    return { matched: true, normalizedCode: upper, arm: rosterMap[upper] };
  }
  for (const [key, arm] of Object.entries(rosterMap)) {
    if (key.toUpperCase() === upper) {
      return { matched: true, normalizedCode: key, arm };
    }
  }
  return { matched: false, normalizedCode: upper };
}

export interface ParsedRosterResult {
  roster: Record<string, ExperimentalArm>;
  count: number;
  error?: string;
}

/**
 * Parses a researcher-pasted `code,arm` CSV roster (exported from Inspector) with friendly error reporting.
 */
export function parseCustomRosterCsv(csvText: string): ParsedRosterResult {
  const trimmed = csvText.trim();
  if (!trimmed) {
    return { roster: { ...DEFAULT_DEMO_ROSTER.lookup }, count: DEFAULT_DEMO_ROSTER.entries.length };
  }
  try {
    const parsed = parseRosterCSV(trimmed);
    const count = Object.keys(parsed).length;
    if (count === 0) {
      return {
        roster: {},
        count: 0,
        error: 'No valid code,arm rows found. Expected CSV lines such as "P01,control".',
      };
    }
    return { roster: parsed, count };
  } catch (err) {
    return {
      roster: {},
      count: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export interface ParameterAdjustment {
  levelId: string;
  stanzaId: string;
  control: string;
  value: number;
}

export interface DebouncedParameterLogger {
  /** Schedules a debounced parameter adjustment event for `(levelId, control)`. */
  schedule(adj: ParameterAdjustment): void;
  /** Immediately flushes a specific control or all pending adjustments. */
  flush(levelId?: string, control?: string): Promise<number>;
  /** Returns number of currently buffered (unflushed) adjustments. */
  pendingCount(): number;
  /** Cancels all pending timers without emitting events. */
  cancel(): void;
}

/**
 * Coalesces rapid HTML slider `input` drags into clean debounced `parameter_adjust`
 * (`MANIPULATE`) telemetry events while supporting immediate flush on `change` / submit.
 */
export function createDebouncedParameterLogger(
  onEmit: (adj: ParameterAdjustment) => Promise<void> | void,
  delayMs = 250,
): DebouncedParameterLogger {
  const pending = new Map<string, ParameterAdjustment>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const lastEmittedValue = new Map<string, number>();

  const makeKey = (levelId: string, control: string): string => `${levelId}::${control}`;

  async function emitKey(key: string): Promise<boolean> {
    const timer = timers.get(key);
    if (timer !== undefined) {
      clearTimeout(timer);
      timers.delete(key);
    }
    const item = pending.get(key);
    if (!item) {
      return false;
    }
    pending.delete(key);
    if (lastEmittedValue.get(key) === item.value) {
      return false;
    }
    lastEmittedValue.set(key, item.value);
    await onEmit(item);
    return true;
  }

  return {
    schedule(adj: ParameterAdjustment): void {
      const key = makeKey(adj.levelId, adj.control);
      pending.set(key, { ...adj });
      const prevTimer = timers.get(key);
      if (prevTimer !== undefined) {
        clearTimeout(prevTimer);
      }
      const handle = setTimeout(() => {
        timers.delete(key);
        void emitKey(key);
      }, delayMs);
      timers.set(key, handle);
    },

    async flush(levelId?: string, control?: string): Promise<number> {
      if (levelId !== undefined && control !== undefined) {
        return (await emitKey(makeKey(levelId, control))) ? 1 : 0;
      }
      const keys = Array.from(pending.keys()).filter((k) =>
        levelId !== undefined ? k.startsWith(`${levelId}::`) : true,
      );
      let count = 0;
      for (const key of keys) {
        if (await emitKey(key)) {
          count += 1;
        }
      }
      return count;
    },

    pendingCount(): number {
      return pending.size;
    },

    cancel(): void {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
      pending.clear();
      lastEmittedValue.clear();
    },
  };
}
