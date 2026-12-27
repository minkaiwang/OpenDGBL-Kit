import { describe, expect, it } from 'vitest';
import {
  OpenAICompatibleProvider,
  stripReasoningTags,
  type FetchLike,
} from '../src/index.js';

function makeJsonResponse(
  status: number,
  body: unknown,
  headers?: Record<string, string>,
): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

describe('M9 OpenAICompatibleProvider production hardening', () => {
  it('retries transient 429 (honoring Retry-After) and 503 responses with exponential backoff', async () => {
    const delays: number[] = [];
    let calls = 0;

    const fetchFn: FetchLike = async () => {
      calls += 1;
      if (calls === 1) {
        return makeJsonResponse(429, 'Rate limit exceeded', { 'Retry-After': '1.5' });
      }
      if (calls === 2) {
        return makeJsonResponse(503, 'Service temporarily unavailable');
      }
      return makeJsonResponse(200, {
        model: 'gpt-4o-mini-2026',
        choices: [{ message: { content: 'How does changing one variable shift the reading?' } }],
        usage: { prompt_tokens: 40, completion_tokens: 12, total_tokens: 52 },
      });
    };

    const provider = new OpenAICompatibleProvider({
      baseUrl: 'https://api.example.invalid/v1',
      apiKey: 'test-key',
      modelId: 'gpt-4o-mini',
      maxRetries: 3,
      retryBaseDelayMs: 200,
      sleepFn: async (ms) => {
        delays.push(ms);
      },
      fetchFn,
    });

    const res = await provider.generate({
      systemPrompt: 'Socratic tutor',
      userPrompt: 'Help me with level 1',
    });

    expect(calls).toBe(3);
    // Call 1 (429 Retry-After: 1.5s) -> 1500ms; Call 2 (503 attempt=1) -> 200 * 2^1 = 400ms
    expect(delays).toEqual([1500, 400]);
    expect(res.text).toBe('How does changing one variable shift the reading?');
    expect(res.modelId).toBe('gpt-4o-mini-2026');
    expect(res.tokenUsage?.totalTokens).toBe(52);
  });

  it('retries transient network TypeError failures and NEVER retries 401 client errors', async () => {
    // 1. 401 fails immediately on attempt 1
    let authCalls = 0;
    const authProvider = new OpenAICompatibleProvider({
      baseUrl: 'https://api.example.invalid/v1',
      modelId: 'gpt-4o-mini',
      maxRetries: 3,
      sleepFn: async () => undefined,
      fetchFn: async () => {
        authCalls += 1;
        return makeJsonResponse(401, 'Invalid API key');
      },
    });
    await expect(
      authProvider.generate({ systemPrompt: 's', userPrompt: 'u' }),
    ).rejects.toThrow(/HTTP 401/);
    expect(authCalls).toBe(1);

    // 2. Network TypeError retries and succeeds on 2nd attempt
    let netCalls = 0;
    const netDelays: number[] = [];
    const netProvider = new OpenAICompatibleProvider({
      baseUrl: 'https://api.example.invalid/v1',
      modelId: 'gpt-4o-mini',
      maxRetries: 2,
      retryBaseDelayMs: 150,
      sleepFn: async (ms) => {
        netDelays.push(ms);
      },
      fetchFn: async () => {
        netCalls += 1;
        if (netCalls === 1) {
          throw new TypeError('Failed to fetch');
        }
        return makeJsonResponse(200, {
          choices: [{ message: { content: 'Recovered hint?' } }],
        });
      },
    });
    const res = await netProvider.generate({ systemPrompt: 's', userPrompt: 'u' });
    expect(netCalls).toBe(2);
    expect(netDelays).toEqual([150]);
    expect(res.text).toBe('Recovered hint?');
  });

  it('aborts immediately during retry backoff when AbortSignal fires', async () => {
    const controller = new AbortController();
    let calls = 0;

    const provider = new OpenAICompatibleProvider({
      baseUrl: 'https://api.example.invalid/v1',
      modelId: 'gpt-4o-mini',
      maxRetries: 3,
      retryBaseDelayMs: 500,
      fetchFn: async () => {
        calls += 1;
        setTimeout(() => controller.abort(), 10);
        return makeJsonResponse(503, 'Busy');
      },
    });

    await expect(
      provider.generate({
        systemPrompt: 's',
        userPrompt: 'u',
        signal: controller.signal,
      }),
    ).rejects.toThrow(/Aborted/i);
    expect(calls).toBe(1);
  });

  it('parses structured content arrays and strips <think>/<reasoning> blocks safely', async () => {
    // Unit tests for stripReasoningTags
    expect(
      stripReasoningTags(
        '<think>The forbidden answer is 45 degrees.\nLet me phrase a Socratic hint.</think>\nWhat happens when you tilt the mirror steeper?',
      ),
    ).toBe('What happens when you tilt the mirror steeper?');

    expect(
      stripReasoningTags(
        '<REASONING>\nStep 1: V=12, I=2 -> R=6\n</REASONING>\nHow does Ohm\'s law connect voltage and current?',
      ),
    ).toBe("How does Ohm's law connect voltage and current?");

    // Unclosed leading <think> strips safely rather than leaking chain-of-thought
    expect(stripReasoningTags('<think>The answer is 45 degrees and I ran out of tokens...')).toBe('');

    // Unclosed trailing <think> preserves leading benign hint while stripping leaked reasoning tail
    expect(
      stripReasoningTags('Try adjusting resistance first. <think>Because 12 / 2 = 6 ohms...'),
    ).toBe('Try adjusting resistance first.');

    // Benign text with comparison operators or non-reasoning tags is preserved intact
    expect(stripReasoningTags('Compare angle < 45° and light > 70% while <thinking> aloud?')).toBe(
      'Compare angle < 45° and light > 70% while <thinking> aloud?',
    );

    // Array-part content + reasoning block stripping inside OpenAICompatibleProvider
    const provider = new OpenAICompatibleProvider({
      baseUrl: 'https://api.example.invalid/v1',
      modelId: 'deepseek-r1-distill',
      maxRetries: 0,
      fetchFn: async () =>
        makeJsonResponse(200, {
          choices: [
            {
              message: {
                content: [
                  { type: 'reasoning', text: 'Hidden internal reasoning part' },
                  { type: 'text', text: '<think>Exact value is 45°.</think> ' },
                  { type: 'text', text: 'How does the reflected ray shift when you rotate clockwise?' },
                ],
              },
            },
          ],
        }),
    });

    const res = await provider.generate({ systemPrompt: 's', userPrompt: 'u' });
    expect(res.text).toBe('How does the reflected ray shift when you rotate clockwise?');
    expect(res.text).not.toContain('45');
    expect(res.text).not.toContain('<think>');

    // Unclosed leading <think> with no surviving text rejects cleanly so ScaffoldEngine falls back to static hint
    const truncatedProvider = new OpenAICompatibleProvider({
      baseUrl: 'https://api.example.invalid/v1',
      modelId: 'deepseek-r1-distill',
      maxRetries: 0,
      fetchFn: async () =>
        makeJsonResponse(200, {
          choices: [{ message: { content: '<think>Truncated reasoning revealing 45 degrees' } }],
        }),
    });
    await expect(
      truncatedProvider.generate({ systemPrompt: 's', userPrompt: 'u' }),
    ).rejects.toThrow(/empty content after stripping reasoning tags/i);
  });
});
