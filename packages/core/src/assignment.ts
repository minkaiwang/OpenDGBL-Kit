import { fnv1a32 } from './hash.js';
import type { AssignmentStrategy, ExperimentalArm } from './types.js';

export interface ArmAssignerOptions {
  studyId: string;
  arms: readonly ExperimentalArm[];
  strategy?: AssignmentStrategy;
  blockSize?: number;
  /** Optional pre-generated offline roster mapping entry codes (subjectSeed) directly to arms. */
  roster?: Record<string, ExperimentalArm>;
  rng?: () => number;
}

export interface RosterEntry {
  code: string;
  arm: ExperimentalArm;
  blockIndex: number;
}

export interface GenerateBalancedRosterOptions {
  studyId: string;
  arms: readonly ExperimentalArm[];
  count: number;
  /** Entry code prefix (defaults to `'P'`, producing `P01`, `P02`, ...). */
  codePrefix?: string;
  /** Block size for permuted block randomization (defaults to `arms.length`). */
  blockSize?: number;
  rng?: () => number;
}

export interface BalancedRoster {
  studyId: string;
  arms: ExperimentalArm[];
  entries: RosterEntry[];
  lookup: Record<string, ExperimentalArm>;
  toCSV: () => string;
}

/**
 * Deterministically assigns a subject to an experimental arm using salted FNV-1a hashing.
 */
export function assignArmDeterministic(
  studyId: string,
  subjectId: string,
  arms: readonly ExperimentalArm[],
): ExperimentalArm {
  if (arms.length === 0) {
    throw new Error('At least one experimental arm must be configured.');
  }
  const hash = fnv1a32(`${studyId}:arm:${subjectId}`);
  const index = hash % arms.length;
  const arm = arms[index];
  if (arm === undefined) {
    throw new Error('Failed to resolve experimental arm.');
  }
  return arm;
}

/**
 * Pre-generates a globally block-balanced list of offline classroom entry codes
 * (e.g., `P01`..`P40`) so disconnected lab computers still achieve exact classroom arm balance.
 */
export function generateBalancedRoster(options: GenerateBalancedRosterOptions): BalancedRoster {
  if (options.arms.length === 0) {
    throw new Error('generateBalancedRoster requires at least one experimental arm.');
  }
  if (!Number.isInteger(options.count) || options.count <= 0) {
    throw new Error('generateBalancedRoster requires a positive integer count.');
  }

  const prefix = options.codePrefix ?? 'P';
  const blockSize = options.blockSize ?? options.arms.length;
  const padWidth = Math.max(2, String(options.count).length);

  const assigner = new ArmAssigner({
    studyId: options.studyId,
    arms: options.arms,
    strategy: 'blocked',
    blockSize,
    rng: options.rng,
  });

  const entries: RosterEntry[] = [];
  const lookup: Record<string, ExperimentalArm> = {};

  for (let i = 1; i <= options.count; i += 1) {
    const code = `${prefix}${String(i).padStart(padWidth, '0')}`;
    const arm = assigner.assign(code);
    const blockIndex = Math.floor((i - 1) / blockSize) + 1;
    entries.push({ code, arm, blockIndex });
    lookup[code] = arm;
  }

  return {
    studyId: options.studyId,
    arms: [...options.arms],
    entries,
    lookup,
    toCSV: () => {
      const lines = ['code,arm,block_index'];
      for (const entry of entries) {
        lines.push(`${entry.code},${entry.arm},${entry.blockIndex}`);
      }
      return lines.join('\n');
    },
  };
}

/**
 * Parses a roster CSV (`code,arm[,block_index]`) into a lookup map for `StudyConfig.roster`.
 */
export function parseRosterCSV(csv: string): Record<string, ExperimentalArm> {
  const lookup: Record<string, ExperimentalArm> = {};
  const lines = csv.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0);
  for (let i = 0; i < lines.length; i += 1) {
    const parts = lines[i]!.split(',').map((part) => part.trim());
    const code = parts[0];
    const arm = parts[1];
    if (!code || !arm) {
      continue;
    }
    if (i === 0 && code.toLowerCase() === 'code' && arm.toLowerCase() === 'arm') {
      continue;
    }
    lookup[code] = arm;
  }
  return lookup;
}

/**
 * Routes subjects into experimental arms via offline roster lookup, deterministic hashing,
 * uniform random, or permuted block randomization (guaranteeing balanced group sizes per block).
 */
export class ArmAssigner {
  private readonly studyId: string;
  private readonly arms: readonly ExperimentalArm[];
  private readonly strategy: AssignmentStrategy;
  private readonly blockSize: number;
  private readonly rng: () => number;
  private readonly rosterNormalized = new Map<string, ExperimentalArm>();
  private readonly assignedBySubject = new Map<string, ExperimentalArm>();
  private blockQueue: ExperimentalArm[] = [];

  constructor(options: ArmAssignerOptions) {
    if (options.arms.length === 0) {
      throw new Error('ArmAssigner requires at least one experimental arm.');
    }
    this.studyId = options.studyId;
    this.arms = [...options.arms];
    this.strategy = options.strategy ?? 'deterministic_hash';
    const rawBlockSize = options.blockSize ?? this.arms.length;
    if (rawBlockSize < this.arms.length || rawBlockSize % this.arms.length !== 0) {
      throw new Error(
        `blockSize (${rawBlockSize}) must be a positive multiple of arms.length (${this.arms.length}).`,
      );
    }
    this.blockSize = rawBlockSize;
    this.rng = options.rng ?? Math.random;

    if (options.roster) {
      for (const [code, arm] of Object.entries(options.roster)) {
        const key = code.trim().toUpperCase();
        if (key.length > 0) {
          this.rosterNormalized.set(key, arm);
        }
      }
    }
  }

  /**
   * Assigns an arm for the given pseudonymized `subjectId` (and optional `rawSubjectSeed` for roster lookup).
   * Priority: `forcedArm` > `roster` match > prior cached assignment > configured strategy.
   */
  assign(
    subjectId: string,
    forcedArm?: ExperimentalArm,
    rawSubjectSeed?: string,
  ): ExperimentalArm {
    if (forcedArm !== undefined) {
      this.assignedBySubject.set(subjectId, forcedArm);
      return forcedArm;
    }

    const rosterArm = this.lookupRosterArm(rawSubjectSeed) ?? this.lookupRosterArm(subjectId);
    if (rosterArm !== undefined) {
      this.assignedBySubject.set(subjectId, rosterArm);
      return rosterArm;
    }

    const existing = this.assignedBySubject.get(subjectId);
    if (existing !== undefined) {
      return existing;
    }

    let arm: ExperimentalArm;
    switch (this.strategy) {
      case 'deterministic_hash':
        arm = assignArmDeterministic(this.studyId, subjectId, this.arms);
        break;
      case 'random': {
        const index = Math.floor(this.rng() * this.arms.length) % this.arms.length;
        arm = this.arms[index] ?? this.arms[0]!;
        break;
      }
      case 'blocked':
        arm = this.nextBlockedArm();
        break;
    }

    this.assignedBySubject.set(subjectId, arm);
    return arm;
  }

  private lookupRosterArm(candidate?: string): ExperimentalArm | undefined {
    if (!candidate || this.rosterNormalized.size === 0) {
      return undefined;
    }
    return this.rosterNormalized.get(candidate.trim().toUpperCase());
  }

  private nextBlockedArm(): ExperimentalArm {
    if (this.blockQueue.length === 0) {
      const repeats = this.blockSize / this.arms.length;
      const block: ExperimentalArm[] = [];
      for (let r = 0; r < repeats; r += 1) {
        for (const arm of this.arms) {
          block.push(arm);
        }
      }
      // Fisher-Yates shuffle
      for (let i = block.length - 1; i > 0; i -= 1) {
        const j = Math.floor(this.rng() * (i + 1));
        const tmp = block[i]!;
        block[i] = block[j]!;
        block[j] = tmp;
      }
      this.blockQueue = block;
    }
    const next = this.blockQueue.shift();
    if (next === undefined) {
      return this.arms[0]!;
    }
    return next;
  }
}
