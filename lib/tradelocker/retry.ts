// =============================================================================
// TradeLocker API — Retry with Exponential Backoff
// =============================================================================
// Generic retry wrapper that retries failed HTTP requests with increasing
// delays. Only retries on transient errors (5xx, 429, network failures).
// 4xx errors are NOT retried (they indicate bad input, not transient failure).
// =============================================================================

import { tradeLockerLogger } from './logger.js';

/** Configuration for the retry behavior. */
export interface RetryConfig {
  /** Maximum number of retry attempts (default: 3). */
  maxRetries: number;
  /** Initial delay in milliseconds before first retry (default: 1000). */
  initialDelayMs: number;
  /** Multiplier for each subsequent delay (default: 2 for exponential). */
  backoffMultiplier: number;
  /** Maximum delay cap in milliseconds (default: 10000). */
  maxDelayMs: number;
}

/** Default retry configuration. */
const DEFAULT_RETRY_CONFIG: RetryConfig = {
  maxRetries: 3,
  initialDelayMs: 1000,
  backoffMultiplier: 2,
  maxDelayMs: 10000,
};

/**
 * Determines if an error is retryable.
 * - HTTP 5xx (server errors) → retryable
 * - HTTP 429 (rate limited) → retryable
 * - Network errors (ECONNRESET, ETIMEDOUT, etc.) → retryable
 * - HTTP 4xx (client errors) → NOT retryable
 */
function isRetryableError(error: unknown): boolean {
  if (error instanceof Error) {
    const message = error.message.toLowerCase();

    // Network-level errors
    if (
      message.includes('econnreset') ||
      message.includes('etimedout') ||
      message.includes('econnrefused') ||
      message.includes('enotfound') ||
      message.includes('fetch failed') ||
      message.includes('network')
    ) {
      return true;
    }
  }

  // Check for HTTP status code on the error object
  const statusCode = (error as Record<string, unknown>)?.statusCode;
  if (typeof statusCode === 'number') {
    return statusCode >= 500 || statusCode === 429;
  }

  return false;
}

/**
 * Sleep for a given number of milliseconds.
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Execute an async function with retry logic and exponential backoff.
 *
 * @param fn        — The async function to execute.
 * @param operation — Human-readable name for logging (e.g. "createUser").
 * @param config    — Optional retry configuration overrides.
 * @returns         — The result of the successful function execution.
 * @throws          — The last error if all retries are exhausted.
 *
 * @example
 * ```ts
 * const result = await withRetry(
 *   () => tradeLockerService.createUser(userData),
 *   'TradeLocker.createUser'
 * );
 * ```
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  operation: string,
  config: Partial<RetryConfig> = {}
): Promise<T> {
  const cfg: RetryConfig = { ...DEFAULT_RETRY_CONFIG, ...config };
  let lastError: unknown;
  let delay = cfg.initialDelayMs;

  for (let attempt = 1; attempt <= cfg.maxRetries + 1; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;

      // If this was the last attempt, throw immediately
      if (attempt > cfg.maxRetries) {
        tradeLockerLogger.error(
          `${operation} failed after ${cfg.maxRetries} retries. Giving up.`,
          error,
          { attempt, maxRetries: cfg.maxRetries }
        );
        throw error;
      }

      // Only retry on transient errors
      if (!isRetryableError(error)) {
        tradeLockerLogger.warn(
          `${operation} failed with non-retryable error. Not retrying.`,
          {
            attempt,
            errorMessage: error instanceof Error ? error.message : String(error),
          }
        );
        throw error;
      }

      // Log the retry attempt and wait
      tradeLockerLogger.warn(
        `${operation} failed (attempt ${attempt}/${cfg.maxRetries + 1}). Retrying in ${delay}ms...`,
        {
          attempt,
          delay,
          errorMessage: error instanceof Error ? error.message : String(error),
        }
      );

      await sleep(delay);

      // Exponential backoff with cap
      delay = Math.min(delay * cfg.backoffMultiplier, cfg.maxDelayMs);
    }
  }

  // This should never be reached, but TypeScript needs it
  throw lastError;
}
