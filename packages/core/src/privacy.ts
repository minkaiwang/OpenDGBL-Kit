import { fnv1aHex, sha256Hex } from './hash.js';
import type { PIIRedactionHit, PIIRedactionReport, PIIRule } from './types.js';

const EN_STOPWORDS = new Set([
  'a',
  'an',
  'and',
  'at',
  'but',
  'can',
  'class',
  'confused',
  'could',
  'email',
  'for',
  'from',
  'grade',
  'help',
  'here',
  'i',
  'in',
  'is',
  'lost',
  'my',
  'need',
  'not',
  'on',
  'phone',
  'please',
  'ready',
  'so',
  'stuck',
  'student',
  'sure',
  'the',
  'trying',
  'unsure',
  'want',
  'with',
  'would',
]);

const ZH_SELF_INTRO_NON_NAMES = new Set([
  '新手',
  '学生',
  '玩家',
  '同学',
  '初学者',
  '小学生',
  '初中生',
  '高中生',
  '大学生',
  '研究生',
  '测试者',
  '实验者',
  '卡住了',
  '第一次',
  '不确定',
]);

/**
 * Generates a deterministic salted pseudonym of the form `subj_<12-hex>`.
 * Never embeds any substring of `rawId`.
 * Prefer `pseudonymizeSubjectSha256` with a private `studySalt` for high-sensitivity cohorts.
 */
export function pseudonymizeSubject(rawId: string, studySalt: string): string {
  const normalized = rawId.trim();
  const digest = fnv1aHex(`opendgbl:subject:v1:${studySalt}:${normalized}`);
  return `subj_${digest.slice(0, 12)}`;
}

/**
 * Generates a cryptographic SHA-256 salted pseudonym of the form `subj_<16-hex>`
 * via Web Crypto API (with deterministic FNV-1a fallback only when `crypto.subtle` is absent).
 */
export async function pseudonymizeSubjectSha256(
  rawId: string,
  studySalt: string,
): Promise<string> {
  const normalized = rawId.trim();
  const rawDigest = await sha256Hex(`opendgbl:subject:sha256:v1:${studySalt}:${normalized}`);
  const hexOnly = rawDigest.startsWith('fnv1a:') ? rawDigest.slice('fnv1a:'.length) : rawDigest;
  return `subj_${hexOnly.slice(0, 16)}`;
}

/**
 * Checks whether an identifier already conforms to the OpenDGBL pseudonym format
 * (`subj_<12..64 lowercase hex>`).
 */
export function isPseudonymizedSubjectId(value: string): boolean {
  return /^subj_[0-9a-f]{12,64}$/.test(value);
}

function redactEnglishSelfIntro(input: string): { text: string; count: number } {
  let count = 0;
  const triggerRegex = /\b(my\s+name\s+is|call\s+me|i\s+am\s+called|i'm\s+called)\s+([A-Za-z][A-Za-z'-]*(?:\s+[A-Za-z][A-Za-z'-]*){0,3})/gi;
  const text = input.replace(triggerRegex, (fullMatch, prefix: string, candidateSpan: string) => {
    const tokens = candidateSpan.split(/\s+/);
    const nameTokens: string[] = [];
    for (const token of tokens) {
      if (EN_STOPWORDS.has(token.toLowerCase())) {
        break;
      }
      if (nameTokens.length >= 3) {
        break;
      }
      nameTokens.push(token);
    }
    if (nameTokens.length === 0) {
      return fullMatch;
    }
    count += 1;
    const remainder = tokens.slice(nameTokens.length).join(' ');
    return remainder ? `${prefix} [REDACTED_NAME] ${remainder}` : `${prefix} [REDACTED_NAME]`;
  });
  return { text, count };
}

function redactChineseSelfIntro(input: string): { text: string; count: number } {
  let count = 0;
  // Explicit self-introduction markers
  const explicitRegex = /(我叫|我的名字是|姓名\s*[:：]\s*|我是学生\s*)([\u4e00-\u9fa5]{2,4})/g;
  let text = input.replace(explicitRegex, (_match, prefix: string) => {
    count += 1;
    return `${prefix}[REDACTED_NAME]`;
  });

  // Conservative "我是<Name>" when followed by clause boundary and not a generic role noun
  const woShiRegex = /(我是)([\u4e00-\u9fa5]{2,3})(?=$|[，。！？、；：\s,.;!?])/g;
  text = text.replace(woShiRegex, (fullMatch, prefix: string, candidate: string) => {
    if (ZH_SELF_INTRO_NON_NAMES.has(candidate)) {
      return fullMatch;
    }
    count += 1;
    return `${prefix}[REDACTED_NAME]`;
  });

  return { text, count };
}

/**
 * Built-in PII scrubbing rules covering emails, international & CN phones,
 * CN resident IDs, US SSNs, labeled student IDs, and EN/ZH self-introductions.
 */
export const BUILTIN_PII_RULES: readonly PIIRule[] = [
  {
    id: 'email',
    description: 'Email addresses',
    replacement: '[REDACTED_EMAIL]',
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  },
  {
    id: 'cn_national_id',
    description: 'Chinese 18-digit Resident Identity Card number',
    replacement: '[REDACTED_ID]',
    pattern: /(?<![0-9A-Za-z])[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx](?![0-9A-Za-z])/g,
  },
  {
    id: 'us_ssn',
    description: 'US Social Security Number',
    replacement: '[REDACTED_ID]',
    pattern: /(?<![0-9A-Za-z-])\d{3}-\d{2}-\d{4}(?![0-9A-Za-z-])/g,
  },
  {
    id: 'cn_mobile',
    description: 'Chinese 11-digit mobile phone number',
    replacement: '[REDACTED_PHONE]',
    pattern: /(?<![0-9A-Za-z-])(?:\+?86[-\s]?)?1[3-9]\d{9}(?![0-9A-Za-z-])/g,
  },
  {
    id: 'intl_phone',
    description: 'International and North American phone numbers',
    replacement: '[REDACTED_PHONE]',
    pattern: /(?<![0-9A-Za-z-])(?:\+\d{1,3}[-\s.]?)?(?:\(\d{2,4}\)[-\s.]?|\d{3}[-\s.])\d{3,4}[-\s.]\d{4}(?![0-9A-Za-z-])/g,
  },
  {
    id: 'student_id_label',
    description: 'Explicitly labeled student or participant IDs',
    replacement: '[REDACTED_STUDENT_ID]',
    redact: (input: string) => {
      let count = 0;
      const regex = /(student[\s_-]*id|学号|考生号)(\s*[:：=#]?\s*)([A-Za-z0-9_-]{4,24})/gi;
      const text = input.replace(regex, (_m, label: string, sep: string) => {
        count += 1;
        return `${label}${sep || ' '}[REDACTED_STUDENT_ID]`;
      });
      return { text, count };
    },
  },
  {
    id: 'self_intro_en',
    description: 'English self-introduction name disclosures',
    replacement: '[REDACTED_NAME]',
    redact: redactEnglishSelfIntro,
  },
  {
    id: 'self_intro_zh',
    description: 'Chinese self-introduction name disclosures',
    replacement: '[REDACTED_NAME]',
    redact: redactChineseSelfIntro,
  },
];

export interface RedactPIIResult {
  text: string;
  report: PIIRedactionReport;
}

/**
 * Redacts PII from a single string using built-in rules plus optional custom rules.
 */
export function redactPII(
  input: string,
  customRules?: readonly PIIRule[],
  fieldName = 'text',
): RedactPIIResult {
  const rules: readonly PIIRule[] = customRules
    ? [...BUILTIN_PII_RULES, ...customRules]
    : BUILTIN_PII_RULES;

  let current = input;
  const hitMap = new Map<string, number>();

  for (const rule of rules) {
    if (rule.redact) {
      const result = rule.redact(current);
      if (result.count > 0) {
        current = result.text;
        hitMap.set(rule.id, (hitMap.get(rule.id) ?? 0) + result.count);
      }
    } else if (rule.pattern) {
      const flags = rule.pattern.flags.includes('g')
        ? rule.pattern.flags
        : `${rule.pattern.flags}g`;
      const regex = new RegExp(rule.pattern.source, flags);
      let count = 0;
      current = current.replace(regex, () => {
        count += 1;
        return rule.replacement;
      });
      if (count > 0) {
        hitMap.set(rule.id, (hitMap.get(rule.id) ?? 0) + count);
      }
    }
  }

  const hits: PIIRedactionHit[] = [];
  let totalRedactions = 0;
  for (const [ruleId, count] of hitMap.entries()) {
    hits.push({ ruleId, count });
    totalRedactions += count;
  }

  return {
    text: current,
    report: {
      totalRedactions,
      hits,
      redactedFields: totalRedactions > 0 ? [fieldName] : [],
    },
  };
}

const DEFAULT_EXEMPT_KEYS = new Set([
  'eventId',
  'sessionId',
  'subjectId',
  'studyId',
  'gameId',
  'gameVersion',
  'startedAtIso',
  'endedAtIso',
  'promptHash',
  'promptTemplateId',
  'requestId',
  'modelId',
  'arm',
  'category',
  'eventType',
  'ruleId',
  'guardrailAction',
  'triggerType',
  'schemaVersion',
]);

export interface ScrubObjectOptions {
  customRules?: readonly PIIRule[];
  exemptKeys?: ReadonlySet<string>;
}

/**
 * Recursively clones and scrubs all string values in an object graph,
 * returning both the redacted clone and an aggregated `PIIRedactionReport`.
 */
export function scrubObjectPII<T>(
  value: T,
  options?: ScrubObjectOptions,
): { value: T; report: PIIRedactionReport } {
  const exemptKeys = options?.exemptKeys ?? DEFAULT_EXEMPT_KEYS;
  const hitTotals = new Map<string, number>();
  const redactedFields = new Set<string>();

  function walk(node: unknown, path: string, keyName?: string): unknown {
    if (typeof node === 'string') {
      if (keyName && exemptKeys.has(keyName)) {
        return node;
      }
      const { text, report } = redactPII(node, options?.customRules, path);
      if (report.totalRedactions > 0) {
        redactedFields.add(path);
        for (const hit of report.hits) {
          hitTotals.set(hit.ruleId, (hitTotals.get(hit.ruleId) ?? 0) + hit.count);
        }
      }
      return text;
    }

    if (Array.isArray(node)) {
      return node.map((item, idx) => walk(item, `${path}[${idx}]`));
    }

    if (node !== null && typeof node === 'object') {
      const record = node as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(record)) {
        const nextPath = path ? `${path}.${k}` : k;
        out[k] = walk(v, nextPath, k);
      }
      return out;
    }

    return node;
  }

  const scrubbed = walk(value, '') as T;
  const hits: PIIRedactionHit[] = [];
  let totalRedactions = 0;
  for (const [ruleId, count] of hitTotals.entries()) {
    hits.push({ ruleId, count });
    totalRedactions += count;
  }

  return {
    value: scrubbed,
    report: {
      totalRedactions,
      hits,
      redactedFields: Array.from(redactedFields).sort(),
    },
  };
}

/**
 * Scans an arbitrary value (string, object, or array) for any remaining PII hits.
 * Returns `totalRedactions === 0` when clean.
 */
export function detectPII(
  value: unknown,
  customRules?: readonly PIIRule[],
): PIIRedactionReport {
  return scrubObjectPII(value, { customRules }).report;
}
