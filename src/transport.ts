import {HttpMethod} from './constants.js';
import type {AepRequest, AepResponse, AepTransport, JsonValue} from './types.js';

export interface FetchTransportOptions {
  defaultTimeoutMs?: number;
  maxRetries?: number;
  fetch?: typeof globalThis.fetch;
}

const RETRYABLE_STATUS = new Set([429, 502, 503, 504]);

function isBodyInit(value: BodyInit | JsonValue): value is BodyInit {
  return (
    typeof value === 'string' ||
    value instanceof ArrayBuffer ||
    ArrayBuffer.isView(value) ||
    value instanceof Blob ||
    value instanceof FormData ||
    value instanceof URLSearchParams ||
    value instanceof ReadableStream
  );
}

function delay(milliseconds: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(signal.reason ?? new DOMException('The operation was aborted.', 'AbortError'));
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, milliseconds);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new DOMException('The operation was aborted.', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, {once: true});
  });
}

export class FetchTransport implements AepTransport {
  readonly #defaultTimeoutMs: number;
  readonly #maxRetries: number;
  readonly #fetch: typeof globalThis.fetch;

  constructor(options: FetchTransportOptions = {}) {
    this.#defaultTimeoutMs = options.defaultTimeoutMs ?? 15_000;
    this.#maxRetries = options.maxRetries ?? 2;
    this.#fetch = options.fetch ?? globalThis.fetch;
  }

  async request<T>(baseUrl: string, request: AepRequest): Promise<AepResponse<T>> {
    const retryAllowed = request.retry ?? request.method === HttpMethod.Get;
    const callerSignal = request.signal;
    if (callerSignal?.aborted) {
      throw callerSignal.reason ?? new DOMException('The operation was aborted.', 'AbortError');
    }
    let attempt = 0;

    while (true) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), request.timeoutMs ?? this.#defaultTimeoutMs);
      const signal = callerSignal ? AbortSignal.any([controller.signal, callerSignal]) : controller.signal;
      const headers = new Headers(request.headers);
      let body: BodyInit | undefined;
      if (request.body !== undefined) {
        if (isBodyInit(request.body)) {
          body = request.body;
        } else {
          headers.set('Content-Type', 'application/json');
          body = JSON.stringify(request.body);
        }
      }

      try {
        const response = await this.#fetch(new URL(request.path, ensureTrailingSlash(baseUrl)), {
          method: request.method,
          headers,
          body,
          redirect: 'error',
          signal,
        });
        const parsed = await parseResponse<T>(response, request.responseType);
        if (retryAllowed && RETRYABLE_STATUS.has(response.status) && attempt < this.#maxRetries) {
          await delay(retryDelay(response, attempt), callerSignal);
          attempt += 1;
          continue;
        }
        return {status: response.status, headers: response.headers, data: parsed};
      } catch (error) {
        if (!retryAllowed || attempt >= this.#maxRetries || controller.signal.aborted || callerSignal?.aborted) throw error;
        await delay(jitteredBackoff(attempt), callerSignal);
        attempt += 1;
      } finally {
        clearTimeout(timeout);
      }
    }
  }
}

function ensureTrailingSlash(value: string): string {
  return value.endsWith('/') ? value : `${value}/`;
}

function jitteredBackoff(attempt: number): number {
  const base = 50 * 2 ** attempt;
  return Math.round(base * (0.5 + Math.random() * 0.5));
}

function retryDelay(response: Response, attempt: number): number {
  const raw = response.headers.get('Retry-After')?.trim();
  if (raw) {
    const seconds = Number(raw);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(seconds * 1000, 2_000);
    }
    const timestamp = Date.parse(raw);
    if (Number.isFinite(timestamp)) {
      return Math.min(Math.max(timestamp - Date.now(), 0), 2_000);
    }
  }
  return jitteredBackoff(attempt);
}

async function parseResponse<T>(response: Response, responseType?: AepRequest['responseType']): Promise<T> {
  if (response.status === 204 || response.status === 304) {
    return undefined as T;
  }
  if (!response.ok) {
    const text = await response.text();
    if (!text) return undefined as T;
    const contentType = response.headers.get('Content-Type') ?? '';
    if (contentType.includes('json')) {
      try {
        return JSON.parse(text) as T;
      } catch {
        return text as T;
      }
    }
    return text as T;
  }
  if (responseType === 'empty') return undefined as T;
  if (responseType === 'bytes') return new Uint8Array(await response.arrayBuffer()) as T;
  const text = await response.text();
  if (!text) return undefined as T;
  const contentType = response.headers.get('Content-Type') ?? '';
  return (contentType.includes('json') ? JSON.parse(text) : text) as T;
}
