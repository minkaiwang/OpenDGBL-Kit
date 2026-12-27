import { fnv1a32 } from './hash.js';
import type { AssignmentStrategy, ExperimentalArm } from './types.js';

export interface ArmAssignerOptions {
  studyId: string;
  arms: readonly ExperimentalArm[];
  strategy?: AssignmentStrategy;
  blockSize?: number;
  rng?: () => number;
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
 * Routes subjects into experimental arms via deterministic hashing, uniform random,
 * or permuted block randomization (guaranteeing balanced group sizes every block).
 */
export class ArmAssigner {
  private readonly studyId: string;
  private readonly arms: readonly ExperimentalArm[];
  private readonly strategy: AssignmentStrategy;
  private readonly blockSize: number;
  private readonly rng: () => number;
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
  }

  /**
   * Assigns an arm for the given pseudonymized `subjectId`.
   * Repeated calls with the same `subjectId` return the same arm unless `forcedArm` is given.
   */
  assign(subjectId: string, forcedArm?: ExperimentalArm): ExperimentalArm {
    if (forcedArm !== undefined) {
      this.assignedBySubject.set(subjectId, forcedArm);
      return forcedArm;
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
