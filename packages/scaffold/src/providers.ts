import type { ScaffoldModelParams, ScaffoldTokenUsage } from '@opendgbl/core';
import type { LLMProvider, LLMRequest, LLMResponse } from './types.js';

export type MockLLMHandler = (
  request: LLMRequest,
) => string | LLMResponse | Promise<string | LLMResponse>;

export interface MockLLMProviderOptions {
  modelId?: string;
  response?: string;
  handler?: MockLLMHandler;
  simulatedLatencyMs?: number;
  tokenUsage?: ScaffoldTokenUsage;
  failWithError?: Error | ((request: LLMRequest) => Error | null);
}

/**
 * Deterministic mock LLM provider for offline testing, spoiler guardrail verification,
 * and simulated classroom experiments.
 */
export class MockLLMProvider implements LLMProvider {
  readonly modelId: string;
  private readonly response: string;
  private readonly handler?: MockLLMHandler;
  private readonly simulatedLatencyMs: number;
  private readonly tokenUsage?: ScaffoldTokenUsage;
  private readonly failWithError?: Error | ((request: LLMRequest) => Error | null);

  constructor(options?: MockLLMProviderOptions) {
    this.modelId = options?.modelId ?? 'mock-tutor-v1';
    this.response =
      options?.response ??
      'Consider which variable changes when you adjust this parameter. What pattern do you notice?';
    this.handler = options?.handler;
    this.simulatedLatencyMs = options?.simulatedLatencyMs ?? 0;
    this.tokenUsage = options?.tokenUsage;
    this.failWithError = options?.failWithError;
  }

  async generate(request: LLMRequest): Promise<LLMResponse> {
    if (request.signal?.aborted) {
      throw new Error('MockLLMProvider request was aborted.');
    }

    if (this.simulatedLatencyMs > 0) {
      await delayWithAbort(this.simulatedLatencyMs, request.signal);
    }

    if (this.failWithError) {
      const err =
        typeof this.failWithError === 'function' ? this.failWithError(request) : this.failWithError;
      if (err) {
        throw err;
      }
    }

    if (this.handler) {
      const handled = await this.handler(request);
      if (typeof handled === 'string') {
        return {
          text: handled,
          modelId: this.modelId,
          latencyMs: this.simulatedLatencyMs,
          ...(this.tokenUsage ? { tokenUsage: this.tokenUsage } : {}),
        };
      }
      return {
        ...handled,
        modelId: handled.modelId || this.modelId,
        latencyMs: handled.latencyMs ?? this.simulatedLatencyMs,
      };
    }

    return {
      text: this.response,
      modelId: this.modelId,
      latencyMs: this.simulatedLatencyMs,
      ...(this.tokenUsage ? { tokenUsage: this.tokenUsage } : {}),
    };
  }
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export type SleepFn = (ms: number, signal?: AbortSignal) => Promise<void>;

export interface OpenAICompatibleProviderOptions {
  /** Base URL such as `https://api.openai.com/v1` or a local vLLM/Ollama compatible endpoint. */
  baseUrl: string;
  apiKey?: string;
  modelId: string;
  defaultParams?: ScaffoldModelParams;
  extraHeaders?: Record<string, string>;
  fetchFn?: FetchLike;
  /** Retry count for transient HTTP (429/500/502/503/504) and network TypeError failures (defaults to `2`). */
  maxRetries?: number;
  /** Base delay in ms for capped exponential backoff (defaults to `300`). */
  retryBaseDelayMs?: number;
  /** Injectable sleep function for deterministic retry unit tests. */
  sleepFn?: SleepFn;
  /** Strip `<think>...</think>` and `<reasoning>...</reasoning>` chain-of-thought tags (defaults to `true`). */
  stripReasoningTags?: boolean;
}

const RETRYABLE_HTTP_STATUSES = new Set([429, 500, 502, 503, 504]);
const MAX_RETRY_DELAY_MS = 30_000;

/**
 * Strips `<think>...</think>` and `<reasoning>...</reasoning>` chain-of-thought blocks
 * emitted by reasoning LLMs (case-insensitive, multiline). Also safely strips an unclosed
 * leading `<think>`/`<reasoning>` block (e.g., truncated by `max_tokens`) without altering
 * benign prose or comparison operators like `<` / `>`.
 */
export function stripReasoningTags(text: string): string {
  let cleaned = text.replace(/<(think|reasoning)(?:\s[^>]*)?>[\s\S]*?<\/\1\s*>/gi, '');
  if (/^\s*<(?:think|reasoning)(?:\s[^>]*)?>/i.test(cleaned)) {
    cleaned = '';
  }
  return cleaned.trim();
}

function parseRetryAfterMs(headerValue: string | null | undefined): number | null {
  if (!headerValue) {
    return null;
  }
  const trimmed = headerValue.trim();
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(MAX_RETRY_DELAY_MS, Math.round(seconds * 1000));
    }
  }
  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate)) {
    return Math.min(MAX_RETRY_DELAY_MS, Math.max(0, parsedDate - Date.now()));
  }
  return null;
}

interface OpenAIChatChoice {
  message?: {
    content?: unknown;
  };
}

interface OpenAIChatCompletionResponse {
  model?: unknown;
  choices?: unknown;
  usage?: {
    prompt_tokens?: unknown;
    completion_tokens?: unknown;
    total_tokens?: unknown;
  };
}

/**
 * Zero-dependency production-hardened OpenAI-compatible Chat Completions provider
 * using standard Web `fetch` with transient HTTP/network exponential backoff retries,
 * `Retry-After` support, structured array-part content parsing, and reasoning-tag stripping.
 */
export class OpenAICompatibleProvider implements LLMProvider {
  readonly modelId: string;
  private readonly endpoint: string;
  private readonly apiKey?: string;
  private readonly defaultParams?: ScaffoldModelParams;
  private readonly extraHeaders?: Record<string, string>;
  private readonly fetchFn: FetchLike;
  private readonly maxRetries: number;
  private readonly retryBaseDelayMs: number;
  private readonly sleepFn: SleepFn;
  private readonly shouldStripReasoningTags: boolean;

  constructor(options: OpenAICompatibleProviderOptions) {
    this.modelId = options.modelId;
    const trimmedBase = options.baseUrl.replace(/\/+$/, '');
    this.endpoint = trimmedBase.endsWith('/chat/completions')
      ? trimmedBase
      : `${trimmedBase}/chat/completions`;
    this.apiKey = options.apiKey;
    this.defaultParams = options.defaultParams;
    this.extraHeaders = options.extraHeaders;
    this.fetchFn =
      options.fetchFn ??
      ((input: string, init?: RequestInit) => globalThis.fetch(input, init));
    this.maxRetries = Math.max(0, Math.floor(options.maxRetries ?? 2));
    this.retryBaseDelayMs = Math.max(0, options.retryBaseDelayMs ?? 300);
    this.sleepFn = options.sleepFn ?? delayWithAbort;
    this.shouldStripReasoningTags = options.stripReasoningTags ?? true;
  }

  async generate(request: LLMRequest): Promise<LLMResponse> {
    if (request.signal?.aborted) {
      throw new Error('OpenAICompatibleProvider request was aborted.');
    }

    const startedAt = Date.now();
    const mergedParams: ScaffoldModelParams = {
      ...this.defaultParams,
      ...request.modelParams,
    };

    const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
      { role: 'system', content: request.systemPrompt },
      ...(request.history ?? []).map((turn) => ({
        role: turn.role,
        content: turn.content,
      })),
      { role: 'user', content: request.userPrompt },
    ];

    const bodyPayload: Record<string, unknown> = {
      model: this.modelId,
      messages,
    };

    if (mergedParams.temperature !== undefined) {
      bodyPayload.temperature = mergedParams.temperature;
    }
    if (mergedParams.maxTokens !== undefined) {
      bodyPayload.max_tokens = mergedParams.maxTokens;
    }
    if (mergedParams.seed !== undefined) {
      bodyPayload.seed = mergedParams.seed;
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...this.extraHeaders,
    };
    if (this.apiKey) {
      headers.Authorization = `Bearer ${this.apiKey}`;
    }

    const serializedBody = JSON.stringify(bodyPayload);
    let response: Response | null = null;

    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      if (request.signal?.aborted) {
        throw new Error('OpenAICompatibleProvider request was aborted.');
      }

      try {
        const res = await this.fetchFn(this.endpoint, {
          method: 'POST',
          headers,
          body: serializedBody,
          signal: request.signal,
        });

        if (res.ok) {
          response = res;
          break;
        }

        const errorText = await safeReadText(res);
        const httpErr = new Error(
          `OpenAICompatibleProvider HTTP ${res.status}: ${errorText.slice(0, 200)}`,
        );

        if (!RETRYABLE_HTTP_STATUSES.has(res.status) || attempt >= this.maxRetries) {
          throw httpErr;
        }

        const retryAfterHeader =
          typeof res.headers?.get === 'function' ? res.headers.get('retry-after') : null;
        const backoffMs = Math.min(
          MAX_RETRY_DELAY_MS,
          this.retryBaseDelayMs * Math.pow(2, attempt),
        );
        const waitMs = parseRetryAfterMs(retryAfterHeader) ?? backoffMs;
        if (waitMs > 0) {
          await this.sleepFn(waitMs, request.signal);
        }
      } catch (err) {
        if (request.signal?.aborted) {
          throw err instanceof Error ? err : new Error(String(err));
        }
        const isTransientNetworkError = err instanceof TypeError;
        if (!isTransientNetworkError || attempt >= this.maxRetries) {
          throw err;
        }
        const waitMs = Math.min(
          MAX_RETRY_DELAY_MS,
          this.retryBaseDelayMs * Math.pow(2, attempt),
        );
        if (waitMs > 0) {
          await this.sleepFn(waitMs, request.signal);
        }
      }
    }

    if (!response) {
      throw new Error('OpenAICompatibleProvider failed to obtain a response.');
    }

    const json = (await response.json()) as OpenAIChatCompletionResponse;
    const rawText = extractMessageContent(json);
    if (rawText === null) {
      throw new Error('OpenAICompatibleProvider response missing choices[0].message.content.');
    }

    const text = this.shouldStripReasoningTags ? stripReasoningTags(rawText) : rawText;
    if (this.shouldStripReasoningTags && text.length === 0 && rawText.trim().length > 0) {
      throw new Error(
        'OpenAICompatibleProvider returned empty content after stripping reasoning tags.',
      );
    }

    const resolvedModel =
      typeof json.model === 'string' && json.model.length > 0 ? json.model : this.modelId;

    const tokenUsage = extractTokenUsage(json.usage);

    return {
      text,
      modelId: resolvedModel,
      latencyMs: Math.max(0, Date.now() - startedAt),
      ...(tokenUsage ? { tokenUsage } : {}),
    };
  }
}

function extractMessageContent(data: OpenAIChatCompletionResponse): string | null {
  if (!Array.isArray(data.choices) || data.choices.length === 0) {
    return null;
  }
  const first = data.choices[0] as OpenAIChatChoice | undefined;
  const content = first?.message?.content;
  if (typeof content === 'string') {
    return content;
  }
  if (Array.isArray(content)) {
    const parts: string[] = [];
    for (const item of content) {
      if (typeof item === 'string') {
        parts.push(item);
      } else if (item && typeof item === 'object') {
        const part = item as Record<string, unknown>;
        const partType = part['type'];
        if (
          (partType === undefined || partType === 'text' || partType === 'output_text') &&
          typeof part['text'] === 'string'
        ) {
          parts.push(part['text']);
        }
      }
    }
    return parts.length > 0 ? parts.join('') : null;
  }
  return null;
}

function extractTokenUsage(
  usage: OpenAIChatCompletionResponse['usage'],
): ScaffoldTokenUsage | undefined {
  if (!usage || typeof usage !== 'object') {
    return undefined;
  }
  const promptTokens = typeof usage.prompt_tokens === 'number' ? usage.prompt_tokens : undefined;
  const completionTokens =
    typeof usage.completion_tokens === 'number' ? usage.completion_tokens : undefined;
  const totalTokens = typeof usage.total_tokens === 'number' ? usage.total_tokens : undefined;

  if (promptTokens === undefined && completionTokens === undefined && totalTokens === undefined) {
    return undefined;
  }

  return {
    ...(promptTokens !== undefined ? { promptTokens } : {}),
    ...(completionTokens !== undefined ? { completionTokens } : {}),
    ...(totalTokens !== undefined ? { totalTokens } : {}),
  };
}

async function safeReadText(response: Response): Promise<string> {
  try {
    return await response.text();
  } catch {
    return '';
  }
}

function delayWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Aborted'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
