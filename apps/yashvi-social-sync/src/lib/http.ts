export class HttpRequestError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly retryAfterSeconds?: number;
  readonly bodyText?: string;

  constructor(
    message: string,
    options: {
      status: number;
      code?: string;
      retryAfterSeconds?: number;
      bodyText?: string;
    }
  ) {
    super(message);
    this.name = 'HttpRequestError';
    this.status = options.status;
    this.code = options.code;
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.bodyText = options.bodyText;
  }
}

export interface RetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  timeoutMs?: number;
  retryOnStatuses?: number[];
}

export function sanitizeErrorMessage(error: unknown): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : 'Unknown error';

  return raw
    .replace(/access_token=[^&\s]+/gi, 'access_token=[REDACTED]')
    .replace(/client_secret=[^&\s]+/gi, 'client_secret=[REDACTED]')
    .replace(/refresh_token=[^&\s]+/gi, 'refresh_token=[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]');
}

function parseRetryAfter(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined;
  const seconds = Number(headerValue);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds, 60);
  }
  const dateMs = Date.parse(headerValue);
  if (Number.isFinite(dateMs)) {
    const diffSec = Math.ceil((dateMs - Date.now()) / 1000);
    return diffSec > 0 ? Math.min(diffSec, 60) : 1;
  }
  return undefined;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Fetch wrapper with request timeout, rate-limit (429) handling, and exponential backoff.
 */
export async function fetchWithRetry(
  url: string,
  init: RequestInit = {},
  options: RetryOptions = {}
): Promise<Response> {
  const maxAttempts = options.maxAttempts ?? 3;
  const baseDelayMs = options.baseDelayMs ?? 800;
  const timeoutMs = options.timeoutMs ?? 25_000;
  const retryOn = new Set(options.retryOnStatuses ?? [429, 500, 502, 503, 504]);

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        ...init,
        signal: init.signal ?? AbortSignal.timeout(timeoutMs),
      });

      if (response.ok || !retryOn.has(response.status) || attempt === maxAttempts) {
        return response;
      }

      const retryAfterSec = parseRetryAfter(response.headers.get('retry-after'));
      const jitter = Math.floor(Math.random() * 250);
      const backoffMs = retryAfterSec
        ? retryAfterSec * 1000 + jitter
        : baseDelayMs * 2 ** (attempt - 1) + jitter;

      await response.body?.cancel().catch(() => undefined);
      await sleep(Math.min(backoffMs, 15_000));
    } catch (error) {
      lastError = error;
      if (attempt === maxAttempts) {
        throw new Error(sanitizeErrorMessage(error));
      }
      const jitter = Math.floor(Math.random() * 250);
      await sleep(baseDelayMs * 2 ** (attempt - 1) + jitter);
    }
  }

  throw new Error(sanitizeErrorMessage(lastError));
}
