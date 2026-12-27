import type { SyncBatchPayload, SyncBatchResult, SyncTransport } from './types.js';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface HttpSyncTransportOptions {
  /** Collector ingestion URL (e.g., `http://192.168.1.10:8787/api/v1/ingest`). */
  endpoint: string;
  /** Optional classroom collector auth token sent via `X-OpenDGBL-Token`. */
  classroomToken?: string;
  /** Optional extra HTTP headers merged with `Content-Type: application/json`. */
  headers?: Record<string, string>;
  /** Pass `keepalive: true` to `fetch` for reliable delivery during `pagehide` (defaults to `true`). */
  keepalive?: boolean;
  /** Request timeout in milliseconds (defaults to `8000`). */
  timeoutMs?: number;
  /** Injectable `fetch` implementation for deterministic unit testing or custom runtimes. */
  fetchFn?: FetchLike;
}

function hasHeaderCaseInsensitive(headers: Record<string, string>, targetName: string): boolean {
  const lower = targetName.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) {
      return true;
    }
  }
  return false;
}

/**
 * Creates a zero-dependency Web `fetch`-based `SyncTransport` for posting
 * `SyncBatchPayload` JSON batches to a classroom LAN collector or research endpoint.
 * Never throws uncaught rejections so `OfflineSyncQueue` can buffer and retry cleanly.
 */
export function createHttpSyncTransport(options: HttpSyncTransportOptions): SyncTransport {
  const endpoint = options.endpoint.trim();
  if (endpoint.length === 0) {
    throw new RangeError('HttpSyncTransport requires a non-empty endpoint URL.');
  }

  const keepalive = options.keepalive ?? true;
  const timeoutMs = Math.max(0, Math.floor(options.timeoutMs ?? 8000));
  const classroomToken = options.classroomToken?.trim();
  const customHeaders = options.headers ? { ...options.headers } : {};
  const injectedFetch = options.fetchFn;

  return {
    async sendBatch(batch: SyncBatchPayload): Promise<SyncBatchResult> {
      const fetchImpl: FetchLike | undefined =
        injectedFetch ??
        (typeof globalThis !== 'undefined' && typeof globalThis.fetch === 'function'
          ? (input: string, init?: RequestInit) => globalThis.fetch(input, init)
          : undefined);

      if (!fetchImpl) {
        return {
          ok: false,
          error: 'Fetch API is not available in this runtime.',
        };
      }

      const headers: Record<string, string> = { ...customHeaders };
      if (!hasHeaderCaseInsensitive(headers, 'content-type')) {
        headers['Content-Type'] = 'application/json';
      }
      if (classroomToken && classroomToken.length > 0) {
        headers['X-OpenDGBL-Token'] = classroomToken;
      }

      const controller =
        timeoutMs > 0 && typeof AbortController === 'function' ? new AbortController() : undefined;
      let timedOut = false;
      let timer: ReturnType<typeof setTimeout> | undefined;

      if (controller && timeoutMs > 0) {
        timer = setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs);
      }

      try {
        const response = await fetchImpl(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify(batch),
          keepalive,
          ...(controller ? { signal: controller.signal } : {}),
        });

        if (response.ok) {
          return { ok: true };
        }

        let detail = '';
        try {
          detail = (await response.text()).trim().slice(0, 200);
        } catch {
          // Ignore body read failures on error responses
        }
        const suffix = detail || response.statusText || 'Request failed';
        return {
          ok: false,
          error: `HTTP ${response.status}: ${suffix}`,
        };
      } catch (err) {
        if (timedOut) {
          return {
            ok: false,
            error: `HTTP timeout after ${timeoutMs}ms`,
          };
        }
        return {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        };
      } finally {
        if (timer !== undefined) {
          clearTimeout(timer);
        }
      }
    },
  };
}
