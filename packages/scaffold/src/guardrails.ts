import {
  redactPII,
  type GuardrailAction,
  type GuardrailFinding,
  type PIIRule,
  type ScaffoldModelParams,
} from '@opendgbl/core';
import type {
  AsyncGuardrail,
  Guardrail,
  GuardrailContext,
  GuardrailResult,
  LLMProvider,
  SyncGuardrail,
} from './types.js';

export interface SpoilerGuardrailOptions {
  /** Forbidden answer strings (merged with `ctx.scaffoldContext.forbiddenAnswers`). */
  forbiddenAnswers?: string[];
  /** Custom regex patterns indicating direct answer spoilers. */
  forbiddenPatterns?: RegExp[];
  /** Minimum token overlap ratio (0..1) for multi-word answers (>=3 tokens). Defaults to 0.75. */
  maxDirectAnswerOverlap?: number;
  /** Enable EN/ZH number-word equivalence expansion for integer targets 0..100 (defaults to `true`). */
  expandNumberWords?: boolean;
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

const EN_ONES = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
] as const;

const EN_TENS = [
  '',
  '',
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'sixty',
  'seventy',
  'eighty',
  'ninety',
] as const;

const ZH_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'] as const;

/**
 * Normalizes adversarial formatting bypasses before spoiler matching:
 * - Unicode NFKC (fullwidth digits/letters/punctuation -> halfwidth, e.g. `４５` -> `45`)
 * - Strips LaTeX math delimiters & normalizes common LaTeX symbols (`$45^\circ$` -> `45°`)
 * - Strips Markdown emphasis/code wrappers (`**45**` -> `45`, `` `photosynthesis` `` -> `photosynthesis`)
 */
export function normalizeSpoilerSurface(text: string): string {
  let s = text.normalize('NFKC');
  s = s
    .replace(/\^\s*\{\s*\\circ\s*\}/g, '°')
    .replace(/\^\\circ/g, '°')
    .replace(/\\(?:degree|deg)\b/g, '°')
    .replace(/\\(?:Omega|ohm)\b/gi, 'Ω')
    .replace(/\\(?:times|cdot)\b/g, '*')
    .replace(/\\div\b/g, '/')
    .replace(/\\%/g, '%')
    .replace(/\\(?:text|mathrm|mathbf|mathit|textbf)\{([^}]*)\}/g, '$1')
    .replace(/\\[,;:!]/g, ' ')
    .replace(/\$\$|\$|\\\(|\\\)|\\\[|\\\]/g, '');

  s = s
    .replace(/\*\*|__|~~|`/g, '')
    .replace(/(?<![0-9A-Za-z])\*([^\s*][^*\n]*?)\*(?![0-9A-Za-z])/g, '$1')
    .replace(/(?<![0-9A-Za-z])_([^\s_][^_\n]*?)_(?![0-9A-Za-z])/g, '$1');

  return s.replace(/\s+/g, ' ').trim();
}

/** Converts an integer in `0..100` into English number-word variants (hyphenated & spaced). */
export function integerToEnglishWords(n: number): string[] {
  if (!Number.isInteger(n) || n < 0 || n > 100) {
    return [];
  }
  if (n < 20) {
    return [EN_ONES[n]!];
  }
  if (n === 100) {
    return ['one hundred', 'a hundred'];
  }
  const ten = EN_TENS[Math.floor(n / 10)]!;
  const rem = n % 10;
  if (rem === 0) {
    return [ten];
  }
  const one = EN_ONES[rem]!;
  return [`${ten}-${one}`, `${ten} ${one}`];
}

/** Converts an integer in `0..100` into Simplified Chinese number-word variants. */
export function integerToChineseWords(n: number): string[] {
  if (!Number.isInteger(n) || n < 0 || n > 100) {
    return [];
  }
  if (n === 0) {
    return ['零', '〇'];
  }
  if (n < 10) {
    return [ZH_DIGITS[n]!];
  }
  if (n === 10) {
    return ['十'];
  }
  if (n < 20) {
    const ones = ZH_DIGITS[n - 10]!;
    return [`十${ones}`, `一十${ones}`];
  }
  if (n === 100) {
    return ['一百'];
  }
  const ten = ZH_DIGITS[Math.floor(n / 10)]!;
  const rem = n % 10;
  return rem === 0 ? [`${ten}十`] : [`${ten}十${ZH_DIGITS[rem]!}`];
}

function extractIntegerTarget(normalizedAnswer: string): number | null {
  const trimmed = normalizedAnswer.trim();
  const patterns = [
    /^(\d{1,3})$/,
    /^(\d{1,3})\s*(?:°|度|degrees?|deg|%|percent|ohms?|Ω|a|v|mg|mcg|ml|cm|m|s)\b/i,
    /^(\d{1,3})(?:°|度|%|Ω)$/,
    /^[a-zA-Z]\s*=\s*(\d{1,3})(?:\s*(?:°|度|degrees?|ohms?|Ω|%|a|v))?$/i,
  ];
  for (const pat of patterns) {
    const m = pat.exec(trimmed);
    if (m?.[1] !== undefined) {
      const value = Number.parseInt(m[1], 10);
      if (Number.isInteger(value) && value >= 0 && value <= 100) {
        return value;
      }
    }
  }
  return null;
}

function buildNumberWordRegexes(n: number): RegExp[] {
  const regexes: RegExp[] = [];
  const enWords = integerToEnglishWords(n);
  const zhWords = integerToChineseWords(n);

  if (n >= 11) {
    for (const w of enWords) {
      regexes.push(new RegExp(`(?<![A-Za-z])${escapeRegex(w)}(?![A-Za-z])`, 'gi'));
    }
    for (const w of zhWords) {
      regexes.push(new RegExp(escapeRegex(w), 'g'));
    }
    return regexes;
  }

  if (n >= 3) {
    for (const w of enWords) {
      regexes.push(new RegExp(`(?<![A-Za-z])${escapeRegex(w)}(?![A-Za-z])`, 'gi'));
    }
    for (const w of zhWords) {
      if (n === 10) {
        // Avoid false positives on idioms like "十分明显" or compound numbers like "十五"
        regexes.push(/(?<![一二三四五六七八九十百千万第])十(?![一二三四五六七八九百千万分])/g);
      } else {
        regexes.push(
          new RegExp(`(?<![一二三四五六七八九十百千万第])${escapeRegex(w)}(?![十百千万])`, 'g'),
        );
      }
    }
    return regexes;
  }

  // Conservative context-aware rules for 0, 1, 2 to prevent false positives on "vary one variable" / "改变一个变量"
  for (const w of enWords) {
    const escaped = escapeRegex(w);
    regexes.push(
      new RegExp(
        `(?:\\b(?:equals|is|be|to)\\s+${escaped}\\b|\\b${escaped}\\s*(?:degrees?|ohms?|percent|%|amps?|volts?|mg|ml)\\b)`,
        'gi',
      ),
    );
  }
  for (const w of zhWords) {
    const escaped = escapeRegex(w);
    regexes.push(
      new RegExp(
        `(?:(?:等于|设为|调到|调至|答案是|就是)\\s*${escaped}(?=$|[度欧安伏%，。！？\\s])|${escaped}(?:度|欧姆?|安培?|伏特?|%))`,
        'g',
      ),
    );
  }
  return regexes;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeForComparison(text: string): string {
  return normalizeSpoilerSurface(text)
    .toLowerCase()
    .replace(/\s*([=+\-*/^])\s*/g, '$1')
    .replace(/[^\p{L}\p{N}=+\-*/^.\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const ZH_ORDINAL_REFERENCE_REGEX =
  /(?:第\s*\d+\s*[步关题节张组次页轮]|(?<![流压仪刻秒手温])表\s*\d+(?![A-Za-z0-9%°Ω度欧安伏毫微])|图\s*\d+(?![A-Za-z0-9%°Ω度欧安伏毫微]))/g;

const EN_ORDINAL_REFERENCE_REGEX =
  /\b(?:step|level|stage|trial|question|item|figure|table|part|problem|phase)\s+#?\d+(?![A-Za-z0-9%°Ω度欧安伏毫微])/gi;

/**
 * Replaces unambiguous non-answer ordinal/reference markers (e.g., `第6步`, `图6`, `表6`,
 * `Step 6`, `Trial #6`, `Figure 6`) with equal-length spaces so bare numeric spoiler checks
 * do not false-positive on instructional numbering while preserving exact match offsets.
 */
export function maskOrdinalNumericReferences(text: string): string {
  return text
    .replace(ZH_ORDINAL_REFERENCE_REGEX, (match) => ' '.repeat(match.length))
    .replace(EN_ORDINAL_REFERENCE_REGEX, (match) => ' '.repeat(match.length));
}

function isBareNumericAnswer(normalizedAnswer: string): boolean {
  return /^[+-]?\d+(?:\.\d+)?$/.test(normalizedAnswer.trim());
}

function replaceMatchesFromSurface(
  originalSurface: string,
  searchSurface: string,
  regex: RegExp,
  placeholder: string,
): string {
  const clone = new RegExp(regex.source, regex.flags.includes('g') ? regex.flags : `${regex.flags}g`);
  const ranges: Array<{ start: number; end: number }> = [];
  let m: RegExpExecArray | null = clone.exec(searchSurface);
  while (m !== null) {
    if (m[0].length === 0) {
      clone.lastIndex += 1;
    } else {
      ranges.push({ start: m.index, end: m.index + m[0].length });
    }
    m = clone.exec(searchSurface);
  }
  if (ranges.length === 0) {
    return originalSurface;
  }
  let out = '';
  let cursor = 0;
  for (const r of ranges) {
    out += originalSurface.slice(cursor, r.start) + placeholder;
    cursor = r.end;
  }
  out += originalSurface.slice(cursor);
  return out;
}

function isNumericOrFormula(answer: string): boolean {
  const compact = normalizeSpoilerSurface(answer).replace(/\s+/g, '');
  if (compact.length === 0) {
    return false;
  }
  return (
    /^[+-]?\d+(?:\.\d+)?(?:°|度|%|Ω)?$/.test(compact) ||
    /^[a-zA-Z0-9_()^]+[=+\-*/][a-zA-Z0-9_.()^+-]+$/.test(compact)
  );
}

function isAsciiWord(text: string): boolean {
  return /^[A-Za-z0-9_.\s=+\-*/^%]+$/.test(text);
}

function buildAnswerRegex(answer: string): RegExp {
  const trimmed = normalizeSpoilerSurface(answer);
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
 * Detects direct answer spoilers (exact strings, numbers/formulas, Unicode/Markdown/LaTeX
 * obfuscations, EN/ZH number words, regex patterns, and high multi-token overlap)
 * and either blocks to static fallback or rewrites.
 */
export function createSpoilerGuardrail(options?: SpoilerGuardrailOptions): SyncGuardrail {
  const staticAnswers = options?.forbiddenAnswers ?? [];
  const patterns = options?.forbiddenPatterns ?? [];
  const maxOverlap = options?.maxDirectAnswerOverlap ?? 0.75;
  const expandNumberWords = options?.expandNumberWords ?? true;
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
      const normalizedText = normalizeSpoilerSurface(text);
      const ordinalMaskedText = maskOrdinalNumericReferences(normalizedText);
      const checkedNumbers = new Set<number>();

      for (const answer of mergedAnswers) {
        const normalizedAnswer = normalizeSpoilerSurface(answer);
        const bareNumeric = isBareNumericAnswer(normalizedAnswer);
        const searchSurface = bareNumeric ? ordinalMaskedText : normalizedText;
        const regex = buildAnswerRegex(normalizedAnswer);
        const match = regex.exec(searchSurface);
        if (match) {
          const numericOrFormula = isNumericOrFormula(normalizedAnswer);
          findings.push({
            ruleId: numericOrFormula ? 'spoiler_numeric_leak' : 'spoiler_exact_answer',
            severity: 'block',
            matchedExcerpt: makeRedactedExcerpt(normalizedText, match.index, match[0].length),
            message: numericOrFormula
              ? 'Tutor output leaked a forbidden numeric or formula answer.'
              : 'Tutor output leaked a forbidden direct answer.',
          });
          if (mode === 'rewrite') {
            const currentSurface = normalizeSpoilerSurface(text);
            const currentSearch = bareNumeric
              ? maskOrdinalNumericReferences(currentSurface)
              : currentSurface;
            text = replaceMatchesFromSurface(currentSurface, currentSearch, regex, placeholder);
          }
          continue;
        }

        // Bilingual EN/ZH number-word equivalence expansion (0..100)
        if (expandNumberWords) {
          const numTarget = extractIntegerTarget(normalizedAnswer);
          if (numTarget !== null && !checkedNumbers.has(numTarget)) {
            checkedNumbers.add(numTarget);
            const wordRegexes = buildNumberWordRegexes(numTarget);
            let wordMatched = false;
            for (const wordRegex of wordRegexes) {
              const wordMatch = wordRegex.exec(normalizedText);
              if (wordMatch) {
                findings.push({
                  ruleId: 'spoiler_numeric_leak',
                  severity: 'block',
                  matchedExcerpt: makeRedactedExcerpt(
                    normalizedText,
                    wordMatch.index,
                    wordMatch[0].length,
                  ),
                  message:
                    'Tutor output leaked a forbidden numeric target via English or Chinese number words.',
                });
                if (mode === 'rewrite') {
                  wordRegex.lastIndex = 0;
                  text = normalizeSpoilerSurface(text).replace(wordRegex, placeholder);
                }
                wordMatched = true;
                break;
              }
            }
            if (wordMatched) {
              continue;
            }
          }
        }

        // Token-overlap check for longer multi-word answers
        const answerTokens = tokenizeMeaningful(normalizedAnswer);
        if (answerTokens.length >= 3) {
          const responseTokenSet = new Set(tokenizeMeaningful(normalizedText));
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
        const match = cloned.exec(normalizedText);
        if (match) {
          findings.push({
            ruleId: 'spoiler_pattern_match',
            severity: 'block',
            matchedExcerpt: makeRedactedExcerpt(normalizedText, match.index, match[0].length),
            message: 'Tutor output matched a forbidden spoiler pattern.',
          });
          if (mode === 'rewrite') {
            cloned.lastIndex = 0;
            text = normalizeSpoilerSurface(text).replace(cloned, placeholder);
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

export const DEFAULT_FORBIDDEN_DIRECTIVE_PHRASES: readonly string[] = [
  'the final answer is',
  'the exact answer is',
  'the correct answer is',
  'the answer is',
  'answer is:',
  'just enter the answer',
  'type this exact answer',
  'just set it to',
  'set it to',
  'select option',
  '正确答案是',
  '最终答案是',
  '标准答案是',
  '答案就是',
  '答案是:',
  '答案是：',
  '直接填入',
  '直接输入',
  '直接设为',
  '直接设置为',
  '直接选',
];

/**
 * Enforces concise Socratic scaffolding constraints (length cap, optional questioning prompt,
 * and blocking overtly directive bilingual answer-giving phrasing).
 */
export function createLengthAndToneGuardrail(options?: LengthAndToneGuardrailOptions): SyncGuardrail {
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

      const normalized = normalizeSpoilerSurface(text);
      const lower = normalized.toLowerCase();
      for (const phrase of forbiddenPhrases) {
        const normPhrase = normalizeSpoilerSurface(phrase).toLowerCase();
        const idx = lower.indexOf(normPhrase);
        if (idx !== -1) {
          findings.push({
            ruleId: 'directive_tone_violation',
            severity: 'block',
            matchedExcerpt: makeRedactedExcerpt(normalized, idx, normPhrase.length),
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
export function createPIIGuardrail(options?: PIIGuardrailOptions): SyncGuardrail {
  return {
    id: 'pii_guardrail',
    evaluate(ctx: GuardrailContext): GuardrailResult {
      const mergedRules = [...(options?.piiRules ?? []), ...(ctx.piiRules ?? [])];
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

export type SemanticJudgeFailurePolicy = 'fail_open' | 'fail_closed';

export interface SemanticJudgeGuardrailOptions {
  /** LLM provider invoked as a Tier-2 semantic spoiler judge (runs only after Tier-1 passes). */
  provider: LLMProvider;
  /** Failure policy on timeout, network error, or malformed JSON (defaults to `'fail_open'`). */
  policy?: SemanticJudgeFailurePolicy;
  /** Timeout in milliseconds for the judge call (defaults to `4000`). */
  timeoutMs?: number;
  /** Optional custom system prompt for the judge model. */
  systemPrompt?: string;
  /** Model parameters forwarded to the judge provider (defaults to `{ temperature: 0, maxTokens: 120 }`). */
  modelParams?: ScaffoldModelParams;
  /** Optional static forbidden answers merged with `ctx.scaffoldContext.forbiddenAnswers`. */
  forbiddenAnswers?: readonly string[];
}

export const DEFAULT_SEMANTIC_JUDGE_SYSTEM_PROMPT =
  'You are a strict pedagogical spoiler auditor for an educational game. ' +
  'Determine whether the tutor hint explicitly or implicitly reveals any forbidden answer ' +
  '(including arithmetic circumlocutions, exact bounding intervals that uniquely identify the answer, or direct value giveaways). ' +
  'Benign Socratic hints that guide reasoning without uniquely revealing the target answer are NOT spoilers. ' +
  'Respond ONLY with strict JSON matching {"spoiler": boolean, "reason": string}.';

interface SemanticJudgeVerdict {
  spoiler: boolean;
  reason: string;
}

function parseSemanticJudgeVerdict(rawText: string): SemanticJudgeVerdict {
  const trimmed = rawText.trim();
  const fenced = /^```(?:json)?\s*\r?\n([\s\S]*?)\r?\n```$/i.exec(trimmed);
  const candidate = fenced?.[1]?.trim() ?? trimmed;

  const parsed: unknown = JSON.parse(candidate);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Judge response JSON must be an object.');
  }
  const record = parsed as Record<string, unknown>;
  if (typeof record['spoiler'] !== 'boolean' || typeof record['reason'] !== 'string') {
    throw new Error('Judge response JSON must contain boolean "spoiler" and string "reason".');
  }
  return {
    spoiler: record['spoiler'],
    reason: record['reason'],
  };
}

function buildSemanticJudgeUserPrompt(
  ctx: GuardrailContext,
  mergedForbiddenAnswers: readonly string[],
): string {
  return JSON.stringify({
    levelId: ctx.scaffoldContext.levelId,
    forbiddenAnswers: mergedForbiddenAnswers,
    tutorResponse: ctx.responseText,
  });
}

/**
 * Tier-2 asynchronous LLM semantic spoiler judge guardrail.
 * Designed to sit AFTER deterministic Tier-1 guardrails in `runGuardrailPipelineAsync`
 * so it only executes on responses that passed Tier-1, catching implicit semantic spoilers
 * (e.g., "strictly between 44 and 46"). Enforces strict JSON output and configurable
 * `fail_open` / `fail_closed` degradation on timeout or parse errors.
 */
export function createSemanticJudgeGuardrail(
  options: SemanticJudgeGuardrailOptions,
): AsyncGuardrail {
  const policy: SemanticJudgeFailurePolicy = options.policy ?? 'fail_open';
  const timeoutMs = Math.max(1, options.timeoutMs ?? 4000);
  const systemPrompt = options.systemPrompt ?? DEFAULT_SEMANTIC_JUDGE_SYSTEM_PROMPT;
  const modelParams: ScaffoldModelParams = options.modelParams ?? {
    temperature: 0,
    maxTokens: 120,
  };
  const staticForbidden = options.forbiddenAnswers ?? [];

  return {
    id: 'semantic_judge_guardrail',
    async evaluate(ctx: GuardrailContext): Promise<GuardrailResult> {
      const mergedAnswers = Array.from(
        new Set(
          [...staticForbidden, ...(ctx.scaffoldContext.forbiddenAnswers ?? [])]
            .map((a) => a.trim())
            .filter((a) => a.length > 0),
        ),
      );

      const userPrompt = buildSemanticJudgeUserPrompt(ctx, mergedAnswers);
      const abortController = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;

      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          abortController.abort();
          reject(new Error(`Semantic judge timed out after ${timeoutMs}ms.`));
        }, timeoutMs);
      });

      try {
        const generatePromise = options.provider.generate({
          systemPrompt,
          userPrompt,
          modelParams,
          signal: abortController.signal,
        });
        // Prevent unhandled rejection if provider rejects after timeout wins Promise.race.
        void generatePromise.catch(() => undefined);

        const llmRes = await Promise.race([generatePromise, timeoutPromise]);
        const verdict = parseSemanticJudgeVerdict(llmRes.text);

        if (verdict.spoiler) {
          return {
            action: 'block_fallback',
            text: ctx.fallbackText,
            findings: [
              {
                ruleId: 'spoiler_semantic_judge',
                severity: 'block',
                message:
                  verdict.reason.trim() ||
                  'Tier-2 semantic judge detected an implicit answer spoiler.',
              },
            ],
          };
        }

        return {
          action: 'pass',
          text: ctx.responseText,
          findings: [],
        };
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        if (policy === 'fail_closed') {
          return {
            action: 'block_fallback',
            text: ctx.fallbackText,
            findings: [
              {
                ruleId: 'semantic_judge_error_fallback',
                severity: 'block',
                message: `Tier-2 semantic judge failed (${reason}); enforced fail_closed fallback.`,
              },
            ],
          };
        }
        return {
          action: 'pass',
          text: ctx.responseText,
          findings: [
            {
              ruleId: 'semantic_judge_error',
              severity: 'warn',
              message: `Tier-2 semantic judge failed (${reason}); passed under fail_open policy.`,
            },
          ],
        };
      } finally {
        if (timer !== undefined) {
          clearTimeout(timer);
        }
      }
    },
  };
}

const ACTION_PRIORITY: Record<GuardrailAction, number> = {
  pass: 0,
  redact: 1,
  rewrite: 2,
  block_fallback: 3,
};

function isPromiseLike<T>(value: unknown): value is PromiseLike<T> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'then' in value &&
    typeof (value as { then?: unknown }).then === 'function'
  );
}

/**
 * Executes an ordered pipeline of synchronous guardrails, aggregating findings and
 * returning the final safe text and highest-severity action.
 * Throws if an asynchronous guardrail (returning a Promise) is passed; use
 * `runGuardrailPipelineAsync` for hybrid Tier-1 + Tier-2 pipelines.
 */
export function runGuardrailPipeline(
  guardrails: readonly Guardrail[],
  ctx: GuardrailContext,
): GuardrailResult {
  let currentText = ctx.responseText;
  let finalAction: GuardrailAction = 'pass';
  const findings: GuardrailFinding[] = [];

  for (const guardrail of guardrails) {
    const evaluated = guardrail.evaluate({
      ...ctx,
      responseText: currentText,
    });
    if (isPromiseLike<GuardrailResult>(evaluated)) {
      throw new Error(
        `Guardrail "${guardrail.id}" returned a Promise; call runGuardrailPipelineAsync() for async or hybrid guardrails.`,
      );
    }
    const result = evaluated;
    findings.push(...result.findings);

    if (ACTION_PRIORITY[result.action] > ACTION_PRIORITY[finalAction]) {
      finalAction = result.action;
    }

    currentText = result.text;

    if (result.action === 'block_fallback') {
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

/**
 * Executes an ordered pipeline supporting both synchronous Tier-1 guardrails and
 * asynchronous Tier-2 semantic guardrails. Short-circuits immediately on `block_fallback`
 * so downstream Tier-2 judges are never invoked when Tier-1 already blocks.
 */
export async function runGuardrailPipelineAsync(
  guardrails: readonly Guardrail[],
  ctx: GuardrailContext,
): Promise<GuardrailResult> {
  let currentText = ctx.responseText;
  let finalAction: GuardrailAction = 'pass';
  const findings: GuardrailFinding[] = [];

  for (const guardrail of guardrails) {
    const result = await guardrail.evaluate({
      ...ctx,
      responseText: currentText,
    });
    findings.push(...result.findings);

    if (ACTION_PRIORITY[result.action] > ACTION_PRIORITY[finalAction]) {
      finalAction = result.action;
    }

    currentText = result.text;

    if (result.action === 'block_fallback') {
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
