import type { TimelineEvent } from '@opendgbl/core';
import type {
  FidelityArmSummary,
  FidelitySummary,
  FidelitySummaryOptions,
} from './types.js';

const DEFAULT_STATIC_MODELS = new Set(['control-none', 'static-bank-v1']);

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Computes session- or study-level Intervention Fidelity metrics from timeline events:
 * arm adherence rate, guardrail trigger rate, spoiler block rate, fallback rate,
 * mean latency, and prompt/model version drift detection.
 */
export function computeFidelitySummary(
  events: readonly TimelineEvent[],
  options?: FidelitySummaryOptions,
): FidelitySummary {
  const staticModels = new Set([
    ...DEFAULT_STATIC_MODELS,
    ...(options?.staticModelIds ?? []),
  ]);

  const scaffoldEvents = events.filter(
    (ev) => ev.category === 'scaffold' && ev.scaffoldAudit !== undefined,
  );
  const fidelityEvents = events.filter((ev) => ev.category === 'fidelity');

  let deliveredCount = 0;
  let suppressedCount = 0;
  let guardrailTriggeredCount = 0;
  let spoilerBlockCount = 0;
  let piiRedactionCount = 0;
  let fallbackCount = 0;
  let latencySum = 0;
  let armViolationCount = 0;
  let llmEvaluatedCount = 0;

  const promptHashes = new Set<string>();
  const promptTemplates = new Set<string>();
  const modelIds = new Set<string>();
  const llmTemplates = new Set<string>();
  const llmModels = new Set<string>();

  const armAccum = new Map<
    string,
    {
      requests: number;
      delivered: number;
      suppressed: number;
      guardrailTriggered: number;
      spoilerBlocks: number;
      fallbacks: number;
      rateLimited: number;
      latencySum: number;
    }
  >();

  for (const ev of scaffoldEvents) {
    const audit = ev.scaffoldAudit!;
    const armKey = String(ev.arm);
    const acc = armAccum.get(armKey) ?? {
      requests: 0,
      delivered: 0,
      suppressed: 0,
      guardrailTriggered: 0,
      spoilerBlocks: 0,
      fallbacks: 0,
      rateLimited: 0,
      latencySum: 0,
    };

    acc.requests += 1;
    acc.latencySum += audit.latencyMs;
    latencySum += audit.latencyMs;

    promptHashes.add(audit.promptHash);
    promptTemplates.add(audit.promptTemplateId);
    modelIds.add(audit.modelId);

    const isSuppressed = ev.eventType === 'scaffold_suppressed' || audit.modelId === 'control-none';
    if (isSuppressed) {
      suppressedCount += 1;
      acc.suppressed += 1;
    } else {
      deliveredCount += 1;
      acc.delivered += 1;
    }

    const isGuardrailTriggered =
      audit.guardrailAction !== 'pass' || audit.guardrailFindings.length > 0;
    if (isGuardrailTriggered) {
      guardrailTriggeredCount += 1;
      acc.guardrailTriggered += 1;
    }

    const hasSpoilerBlock =
      audit.guardrailAction === 'block_fallback' &&
      audit.guardrailFindings.some((f) => f.ruleId.startsWith('spoiler_'));
    if (hasSpoilerBlock) {
      spoilerBlockCount += 1;
      acc.spoilerBlocks += 1;
    }

    if (audit.guardrailFindings.some((f) => f.ruleId === 'pii_leak')) {
      piiRedactionCount += 1;
    }

    if (audit.fallbackUsed) {
      fallbackCount += 1;
      acc.fallbacks += 1;
    }

    // Check cross-arm protocol adherence
    if (ev.arm === 'control') {
      if (audit.modelId !== 'control-none' && audit.deliveredResponse.trim().length > 0) {
        armViolationCount += 1;
      }
    } else if (ev.arm === 'static_hint') {
      if (!staticModels.has(audit.modelId)) {
        armViolationCount += 1;
      }
    } else if (ev.arm === 'llm_adaptive') {
      llmEvaluatedCount += 1;
      llmTemplates.add(audit.promptTemplateId);
      if (!staticModels.has(audit.modelId)) {
        llmModels.add(audit.modelId);
      }
    }

    if (audit.arm !== ev.arm) {
      armViolationCount += 1;
    }

    armAccum.set(armKey, acc);
  }

  let protocolDeviationCount = armViolationCount;
  let offlineBufferedCount = 0;
  let rateLimitedCount = 0;

  for (const ev of fidelityEvents) {
    if (ev.eventType === 'protocol_deviation') {
      protocolDeviationCount += 1;
    } else if (ev.eventType === 'offline_buffered') {
      offlineBufferedCount += 1;
    } else if (ev.eventType === 'scaffold_rate_limited') {
      rateLimitedCount += 1;
      const armKey = String(ev.arm);
      const acc = armAccum.get(armKey) ?? {
        requests: 0,
        delivered: 0,
        suppressed: 0,
        guardrailTriggered: 0,
        spoilerBlocks: 0,
        fallbacks: 0,
        rateLimited: 0,
        latencySum: 0,
      };
      acc.rateLimited += 1;
      armAccum.set(armKey, acc);
    }
  }

  const totalScaffoldRequests = scaffoldEvents.length;
  const adherenceDenominator = Math.max(totalScaffoldRequests, protocolDeviationCount);
  const armAdherenceRate =
    adherenceDenominator === 0
      ? 1
      : round4(Math.max(0, (adherenceDenominator - protocolDeviationCount) / adherenceDenominator));

  const guardrailTriggerRate =
    totalScaffoldRequests === 0 ? 0 : round4(guardrailTriggeredCount / totalScaffoldRequests);

  const spoilerDenominator = llmEvaluatedCount > 0 ? llmEvaluatedCount : totalScaffoldRequests;
  const spoilerBlockRate =
    spoilerDenominator === 0 ? 0 : round4(spoilerBlockCount / spoilerDenominator);

  const fallbackRate =
    totalScaffoldRequests === 0 ? 0 : round4(fallbackCount / totalScaffoldRequests);

  const meanLatencyMs =
    totalScaffoldRequests === 0 ? 0 : round2(latencySum / totalScaffoldRequests);

  const byArm: Record<string, FidelityArmSummary> = {};
  for (const [arm, acc] of Array.from(armAccum.entries()).sort(([a], [b]) => a.localeCompare(b))) {
    byArm[arm] = {
      requests: acc.requests,
      delivered: acc.delivered,
      suppressed: acc.suppressed,
      guardrailTriggered: acc.guardrailTriggered,
      spoilerBlocks: acc.spoilerBlocks,
      fallbacks: acc.fallbacks,
      rateLimited: acc.rateLimited,
      meanLatencyMs: acc.requests === 0 ? 0 : round2(acc.latencySum / acc.requests),
    };
  }

  return {
    totalScaffoldRequests,
    deliveredCount,
    suppressedCount,
    guardrailTriggeredCount,
    spoilerBlockCount,
    piiRedactionCount,
    fallbackCount,
    rateLimitedCount,
    protocolDeviationCount,
    offlineBufferedCount,
    armAdherenceRate,
    guardrailTriggerRate,
    spoilerBlockRate,
    fallbackRate,
    meanLatencyMs,
    distinctPromptHashes: Array.from(promptHashes).sort(),
    distinctPromptTemplates: Array.from(promptTemplates).sort(),
    distinctModelIds: Array.from(modelIds).sort(),
    promptVersionDriftDetected: llmTemplates.size > 1,
    modelVersionDriftDetected: llmModels.size > 1,
    byArm,
  };
}
