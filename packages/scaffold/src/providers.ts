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

export interface OpenAICompatibleProviderOptions {
  /** Base URL such as `https://api.openai.com/v1` or a local vLLM/Ollama compatible endpoint. */
  baseUrl: string;
  apiKey?: string;
  modelId: string;
  defaultParams?: ScaffoldModelParams;
  extraHeaders?: Record<string, string>;
  fetchFn?: FetchLike;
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
 * Zero-dependency OpenAI-compatible Chat Completions provider using standard Web `fetch`.
 */
export class OpenAICompatibleProvider implements LLMProvider {
  readonly modelId: string;
  private readonly endpoint: string;
  private readonly apiKey?: string;
  private readonly defaultParams?: ScaffoldModelParams;
  private readonly extraHeaders?: Record<string, string>;
  private readonly fetchFn: FetchLike;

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
  }

  async generate(request: LLMRequest): Promise<LLMResponse> {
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

    const response = await this.fetchFn(this.endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(bodyPayload),
      signal: request.signal,
    });

    if (!response.ok) {
      const errorText = await safeReadText(response);
      throw new Error(
        `OpenAICompatibleProvider HTTP ${response.status}: ${errorText.slice(0, 200)}`,
      );
    }

    const json = (await response.json()) as OpenAIChatCompletionResponse;
    const text = extractMessageContent(json);
    if (text === null) {
      throw new Error('OpenAICompatibleProvider response missing choices[0].message.content.');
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
  return typeof content === 'string' ? content : null;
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
