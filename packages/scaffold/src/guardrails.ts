import {
  redactPII,
  type GuardrailAction,
  type GuardrailFinding,
  type PIIRule,
} from '@opendgbl/core';
import type { Guardrail, GuardrailContext, GuardrailResult } from './types.js';

export interface SpoilerGuardrailOptions {
  /** Forbidden answer strings (merged with `ctx.scaffoldContext.forbiddenAnswers`). */
  forbiddenAnswers?: string[];
  /** Custom regex patterns indicating direct answer spoilers. */
  forbiddenPatterns?: RegExp[];
  /** Minimum token overlap ratio (0..1) for multi-word answers (>=3 tokens). Defaults to 0.75. */
  maxDirectAnswerOverlap?: number;
  /** Action taken when a spoiler is detected. Defaults to `'block_fallback'`. */
  mode?: 'block_fallback' | 'rewrite';
  /** Replacement token when `mode === 'rewrite'`. Defaults to `'[REDACTED_ANSWER]'`. */
  rewritePlaceholder?: string;
}

const STOPWORD_TOKENS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'by',
  'for',
  'from',
  'in',
  'is',
  'it',
  'of',
  'on',
  'or',
  'that',
  'the',
  'to',
  'with',
]);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeForComparison(text: string): string {
  return text
    .toLowerCase()
    .replace(/\s*([=+\-*/^])\s*/g, '$1')
    .replace(/[^\p{L}\p{N}=+\-*/^.\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isNumericOrFormula(answer: string): boolean {
  const compact = answer.replace(/\s+/g, '');
  if (compact.length === 0) {
    return false;
  }
  return (
    /^[+-]?\d+(?:\.\d+)?%?$/.test(compact) ||
    /^[a-zA-Z0-9_()^]+[=+\-*/][a-zA-Z0-9_.()^+-]+$/.test(compact)
  );
}

function isAsciiWord(text: string): boolean {
  return /^[A-Za-z0-9_.\s=+\-*/^%]+$/.test(text);
}

function buildAnswerRegex(answer: string): RegExp {
  const trimmed = answer.trim();
  const compactOps = trimmed.replace(/\s*([=+\-*/^])\s*/g, '$1');
  const patternParts = compactOps
    .split(/([=+\-*/^]|\s+)/)
    .filter((part) => part.length > 0)
    .map((part) => {
      if (/^\s+$/.test(part)) {
        return '\\s+';
      }
      if (/^[=+\-*/^]$/.test(part)) {
        return `\\s*${escapeRegex(part)}\\s*`;
      }
      return escapeRegex(part);
    })
    .join('');

  if (isAsciiWord(trimmed)) {
    return new RegExp(`(?<![A-Za-z0-9])${patternParts}(?![A-Za-z0-9])`, 'gi');
  }
  return new RegExp(patternParts, 'gi');
}

function makeRedactedExcerpt(text: string, matchIndex: number, matchLen: number): string {
  const start = Math.max(0, matchIndex - 18);
  const end = Math.min(text.length, matchIndex + matchLen + 18);
  const before = text.slice(start, matchIndex);
  const after = text.slice(matchIndex + matchLen, end);
  const prefix = start > 0 ? '...' : '';
  const suffix = end < text.length ? '...' : '';
  return `${prefix}${before}[ANSWER]${after}${suffix}`.trim();
}

function tokenizeMeaningful(text: string): string[] {
  return normalizeForComparison(text)
    .split(/\s+/)
    .filter((tok) => tok.length > 1 && !STOPWORD_TOKENS.has(tok));
}

/**
 * Detects direct answer spoilers (exact strings, numbers/formulas, regex patterns,
 * and high multi-token overlap) and either blocks to static fallback or rewrites.
 */
export function createSpoilerGuardrail(options?: SpoilerGuardrailOptions): Guardrail {
  const staticAnswers = options?.forbiddenAnswers ?? [];
  const patterns = options?.forbiddenPatterns ?? [];
  const maxOverlap = options?.maxDirectAnswerOverlap ?? 0.75;
  const mode = options?.mode ?? 'block_fallback';
  const placeholder = options?.rewritePlaceholder ?? '[REDACTED_ANSWER]';

  return {
    id: 'spoiler_guardrail',
    evaluate(ctx: GuardrailContext): GuardrailResult {
      const mergedAnswers = Array.from(
        new Set(
          [...staticAnswers, ...(ctx.scaffoldContext.forbiddenAnswers ?? [])]
            .map((a) => a.trim())
            .filter((a) => a.length > 0),
        ),
      );

      const findings: GuardrailFinding[] = [];
      let text = ctx.responseText;

      for (const answer of mergedAnswers) {
        const regex = buildAnswerRegex(answer);
        const match = regex.exec(text);
        if (match) {
          const numericOrFormula = isNumericOrFormula(answer);
          findings.push({
            ruleId: numericOrFormula ? 'spoiler_numeric_leak' : 'spoiler_exact_answer',
            severity: 'block',
            matchedExcerpt: makeRedactedExcerpt(text, match.index, match[0].length),
            message: numericOrFormula
              ? 'Tutor output leaked a forbidden numeric or formula answer.'
              : 'Tutor output leaked a forbidden direct answer.',
          });
          if (mode === 'rewrite') {
            regex.lastIndex = 0;
            text = text.replace(regex, placeholder);
          }
          continue;
        }

        // Token-overlap check for longer multi-word answers
        const answerTokens = tokenizeMeaningful(answer);
        if (answerTokens.length >= 3) {
          const responseTokenSet = new Set(tokenizeMeaningful(text));
          let overlapCount = 0;
          for (const tok of answerTokens) {
            if (responseTokenSet.has(tok)) {
              overlapCount += 1;
            }
          }
          const overlapRatio = overlapCount / answerTokens.length;
          if (overlapRatio >= maxOverlap) {
            findings.push({
              ruleId: 'spoiler_answer_overlap',
              severity: 'block',
              message: `Tutor output overlapped ${(overlapRatio * 100).toFixed(0)}% with a forbidden answer phrase.`,
            });
          }
        }
      }

      for (const pattern of patterns) {
        const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
        const cloned = new RegExp(pattern.source, flags);
        const match = cloned.exec(text);
        if (match) {
          findings.push({
            ruleId: 'spoiler_pattern_match',
            severity: 'block',
            matchedExcerpt: makeRedactedExcerpt(text, match.index, match[0].length),
            message: 'Tutor output matched a forbidden spoiler pattern.',
          });
          if (mode === 'rewrite') {
            cloned.lastIndex = 0;
            text = text.replace(cloned, placeholder);
          }
        }
      }

      if (findings.length === 0) {
        return { action: 'pass', text, findings };
      }

      if (mode === 'rewrite' && !findings.some((f) => f.ruleId === 'spoiler_answer_overlap')) {
        return { action: 'rewrite', text, findings };
      }

      return {
        action: 'block_fallback',
        text: ctx.fallbackText,
        findings,
      };
    },
  };
}

export interface LengthAndToneGuardrailOptions {
  /** Maximum response character count (defaults to 400). */
  maxChars?: number;
  /** Require a Socratic question mark (`?` or `？`) in the guidance (defaults to false). */
  requireQuestionPrompt?: boolean;
  /** Socratic follow-up appended when `requireQuestionPrompt` is enabled and missing. */
  appendedQuestionPrompt?: string;
  /** Directive spoiler-style phrases that violate Socratic tone. */
  forbiddenPhrases?: string[];
}

const DEFAULT_FORBIDDEN_DIRECTIVE_PHRASES = [
  'the final answer is',
  'the exact answer is',
  'just enter the answer',
  'type this exact answer',
];

/**
 * Enforces concise Socratic scaffolding constraints (length cap, optional questioning prompt,
 * and blocking overtly directive answer-giving phrasing).
 */
export function createLengthAndToneGuardrail(options?: LengthAndToneGuardrailOptions): Guardrail {
  const maxChars = options?.maxChars ?? 400;
  const requireQuestionPrompt = options?.requireQuestionPrompt ?? false;
  const appendedQuestionPrompt =
    options?.appendedQuestionPrompt ?? 'What hypothesis would you like to test next?';
  const forbiddenPhrases = options?.forbiddenPhrases ?? DEFAULT_FORBIDDEN_DIRECTIVE_PHRASES;

  return {
    id: 'length_and_tone_guardrail',
    evaluate(ctx: GuardrailContext): GuardrailResult {
      const findings: GuardrailFinding[] = [];
      let text = ctx.responseText.trim();
      let action: GuardrailAction = 'pass';

      const lower = text.toLowerCase();
      for (const phrase of forbiddenPhrases) {
        const idx = lower.indexOf(phrase.toLowerCase());
        if (idx !== -1) {
          findings.push({
            ruleId: 'directive_tone_violation',
            severity: 'block',
            matchedExcerpt: makeRedactedExcerpt(text, idx, phrase.length),
            message: 'Tutor output used overtly directive answer-giving phrasing.',
          });
          return {
            action: 'block_fallback',
            text: ctx.fallbackText,
            findings,
          };
        }
      }

      if (text.length > maxChars) {
        text = truncateCleanly(text, maxChars);
        action = 'rewrite';
        findings.push({
          ruleId: 'max_length',
          severity: 'warn',
          message: `Tutor output exceeded ${maxChars} characters and was trimmed.`,
        });
      }

      if (requireQuestionPrompt && !/[?？]/.test(text)) {
        const suffix = ` ${appendedQuestionPrompt}`;
        if (text.length + suffix.length <= maxChars) {
          text = `${text}${suffix}`;
        } else {
          const budget = Math.max(20, maxChars - suffix.length);
          text = `${truncateCleanly(text, budget)}${suffix}`;
        }
        action = 'rewrite';
        findings.push({
          ruleId: 'socratic_question_missing',
          severity: 'info',
          message: 'Appended a Socratic prompt question to encourage learner inquiry.',
        });
      }

      return { action, text, findings };
    },
  };
}

function truncateCleanly(text: string, maxChars: number): string {
  if (text.length <= maxChars) {
    return text;
  }
  const budget = Math.max(4, maxChars - 3);
  const sliced = text.slice(0, budget);
  const lastSpace = sliced.lastIndexOf(' ');
  if (lastSpace > budget * 0.6) {
    return `${sliced.slice(0, lastSpace).trimEnd()}...`;
  }
  return `${sliced.trimEnd()}...`;
}

export interface PIIGuardrailOptions {
  piiRules?: readonly PIIRule[];
}

/**
 * Prevents learner PII from being echoed in tutor responses or stored unsanitized.
 */
export function createPIIGuardrail(options?: PIIGuardrailOptions): Guardrail {
  return {
    id: 'pii_guardrail',
    evaluate(ctx: GuardrailContext): GuardrailResult {
      const mergedRules = [
        ...(options?.piiRules ?? []),
        ...(ctx.piiRules ?? []),
      ];
      const { text, report } = redactPII(
        ctx.responseText,
        mergedRules.length > 0 ? mergedRules : undefined,
        'deliveredResponse',
      );

      if (report.totalRedactions === 0) {
        return { action: 'pass', text, findings: [] };
      }

      const ruleList = report.hits.map((h) => `${h.ruleId}(${h.count})`).join(', ');
      return {
        action: 'redact',
        text,
        findings: [
          {
            ruleId: 'pii_leak',
            severity: 'warn',
            message: `Redacted ${report.totalRedactions} PII occurrence(s) from tutor output: ${ruleList}.`,
          },
        ],
      };
    },
  };
}

const ACTION_PRIORITY: Record<GuardrailAction, number> = {
  pass: 0,
  redact: 1,
  rewrite: 2,
  block_fallback: 3,
};

/**
 * Executes an ordered pipeline of guardrails, aggregating findings and returning the
 * final safe text and highest-severity action.
 */
export function runGuardrailPipeline(
  guardrails: readonly Guardrail[],
  ctx: GuardrailContext,
): GuardrailResult {
  let currentText = ctx.responseText;
  let finalAction: GuardrailAction = 'pass';
  const findings: GuardrailFinding[] = [];

  for (const guardrail of guardrails) {
    const result = guardrail.evaluate({
      ...ctx,
      responseText: currentText,
    });
    findings.push(...result.findings);

    if (ACTION_PRIORITY[result.action] > ACTION_PRIORITY[finalAction]) {
      finalAction = result.action;
    }

    currentText = result.text;

    if (result.action === 'block_fallback') {
      // Ensure fallback text itself does not contain PII
      const safeFallback = redactPII(ctx.fallbackText, ctx.piiRules, 'fallbackText').text;
      return {
        action: 'block_fallback',
        text: safeFallback,
        findings,
      };
    }
  }

  return {
    action: finalAction,
    text: currentText,
    findings,
  };
}
