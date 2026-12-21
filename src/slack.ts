import type { SlackPayload } from './blocks.js';

const MAX_BACKOFF_MS = 10_000;
const MAX_RETRY_AFTER_MS = 30_000;
const MAX_ERROR_BODY_LENGTH = 200;

export interface SendSlackOptions {
  webhookUrl: string;
  payload: SlackPayload;
  maxRetries: number;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  onRetry?: (attempt: number, maxRetries: number, delayMs: number, reason: string) => void;
}

export interface SendSlackResult {
  statusCode: number;
  body: string;
  attempts: number;
}

export class SlackWebhookError extends Error {
  readonly statusCode?: number;
  readonly responseBody?: string;

  constructor(message: string, statusCode?: number, responseBody?: string) {
    super(message);
    this.name = 'SlackWebhookError';
    this.statusCode = statusCode;
    this.responseBody = responseBody;
  }
}

export function parseRetryAfterMs(headerValue: string | null): number | null {
  if (!headerValue) {
    return null;
  }

  const trimmed = headerValue.trim();
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number.parseInt(trimmed, 10);
    return Math.min(seconds * 1000, MAX_RETRY_AFTER_MS);
  }

  const targetDate = Date.parse(trimmed);
  if (!Number.isNaN(targetDate)) {
    const diff = targetDate - Date.now();
    return Math.max(0, Math.min(diff, MAX_RETRY_AFTER_MS));
  }

  return null;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function sanitizeResponseBody(body: string): string {
  const trimmed = body.trim();
  if (trimmed.length <= MAX_ERROR_BODY_LENGTH) {
    return trimmed;
  }
  return `${trimmed.slice(0, MAX_ERROR_BODY_LENGTH)}…`;
}

function isRetryableStatus(statusCode: number): boolean {
  return statusCode === 429 || statusCode >= 500;
}

function calculateBackoffMs(attempt: number): number {
  return Math.min(1000 * 2 ** attempt, MAX_BACKOFF_MS);
}

export async function sendSlackNotification(options: SendSlackOptions): Promise<SendSlackResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleepImpl = options.sleepImpl ?? defaultSleep;
  const bodyJson = JSON.stringify(options.payload);

  for (let attempt = 0; attempt <= options.maxRetries; attempt++) {
    try {
      const response = await fetchImpl(options.webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
        },
        body: bodyJson,
        signal: AbortSignal.timeout(options.timeoutMs),
      });

      const responseText = await response.text();

      if (response.ok) {
        return {
          statusCode: response.status,
          body: responseText,
          attempts: attempt + 1,
        };
      }

      const safeBody = sanitizeResponseBody(responseText);
      const detail = safeBody.length > 0 ? `: ${safeBody}` : '';
      const errorMessage = `Slack webhook request failed with HTTP ${response.status}${detail}`;

      if (!isRetryableStatus(response.status) || attempt === options.maxRetries) {
        throw new SlackWebhookError(errorMessage, response.status, safeBody);
      }

      const retryAfterMs =
        response.status === 429 ? parseRetryAfterMs(response.headers.get('retry-after')) : null;
      const delayMs = retryAfterMs ?? calculateBackoffMs(attempt);

      options.onRetry?.(attempt + 1, options.maxRetries, delayMs, `HTTP ${response.status}`);
      await sleepImpl(delayMs);
    } catch (error) {
      if (error instanceof SlackWebhookError) {
        throw error;
      }

      const reason = error instanceof Error ? error.message : String(error);
      if (attempt === options.maxRetries) {
        throw new SlackWebhookError(
          `Slack webhook request failed after ${attempt + 1} attempt(s): ${reason}`,
        );
      }

      const delayMs = calculateBackoffMs(attempt);
      options.onRetry?.(attempt + 1, options.maxRetries, delayMs, reason);
      await sleepImpl(delayMs);
    }
  }

  throw new SlackWebhookError('Slack webhook request failed unexpectedly.');
}
