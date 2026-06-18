// =============================================================================
// TradeLocker API — Structured Logger
// =============================================================================
// Logs every outgoing API request and incoming response with:
// - Unique request IDs for tracing
// - Timing information (duration in ms)
// - Sanitized payloads (no secrets in logs)
// =============================================================================

import { randomUUID } from 'crypto';
import type { ApiLogEntry } from './types.js';

/** Fields that should never appear in logs. */
const SENSITIVE_FIELDS = [
  'password',
  'accessToken',
  'refreshToken',
  'apiKey',
  'secret',
  'authorization',
  'token',
  'SMTP_PASS',
  'STRIPE_SECRET_KEY',
];

/**
 * Deep-clone an object and replace sensitive field values with "[REDACTED]".
 * Prevents accidental credential leakage in log output.
 */
function sanitize(obj: unknown): unknown {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj !== 'object') return obj;

  if (Array.isArray(obj)) {
    return obj.map(sanitize);
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
    if (SENSITIVE_FIELDS.some((field) => key.toLowerCase().includes(field.toLowerCase()))) {
      sanitized[key] = '[REDACTED]';
    } else if (typeof value === 'object' && value !== null) {
      sanitized[key] = sanitize(value);
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

/**
 * TradeLockerLogger provides structured, production-grade logging for all
 * API interactions. Each log line is JSON-formatted for easy parsing by
 * log aggregation tools (CloudWatch, Datadog, etc.).
 */
export class TradeLockerLogger {
  private readonly prefix = '[TradeLocker]';

  /** Generate a unique request ID for correlation. */
  generateRequestId(): string {
    return randomUUID().slice(0, 8);
  }

  /** Log an outgoing API request. */
  logRequest(requestId: string, method: string, url: string, body?: unknown): void {
    const entry = {
      level: 'INFO',
      prefix: this.prefix,
      event: 'API_REQUEST',
      requestId,
      method,
      url,
      body: body ? sanitize(body) : undefined,
      timestamp: new Date().toISOString(),
    };
    console.log(JSON.stringify(entry));
  }

  /** Log an API response (success or error). */
  logResponse(
    requestId: string,
    method: string,
    url: string,
    statusCode: number,
    duration: number,
    responseBody?: unknown,
    error?: string
  ): void {
    const success = statusCode >= 200 && statusCode < 300;
    const entry: ApiLogEntry & { level: string; prefix: string; event: string; responseBody?: unknown } = {
      level: success ? 'INFO' : 'ERROR',
      prefix: this.prefix,
      event: 'API_RESPONSE',
      requestId,
      method,
      url,
      statusCode,
      duration,
      success,
      timestamp: new Date().toISOString(),
      responseBody: responseBody ? sanitize(responseBody) : undefined,
      errorMessage: error,
    };
    console.log(JSON.stringify(entry));
  }

  /** Log a general informational message. */
  info(message: string, data?: Record<string, unknown>): void {
    console.log(
      JSON.stringify({
        level: 'INFO',
        prefix: this.prefix,
        message,
        ...(data ? { data: sanitize(data) } : {}),
        timestamp: new Date().toISOString(),
      })
    );
  }

  /** Log a warning. */
  warn(message: string, data?: Record<string, unknown>): void {
    console.warn(
      JSON.stringify({
        level: 'WARN',
        prefix: this.prefix,
        message,
        ...(data ? { data: sanitize(data) } : {}),
        timestamp: new Date().toISOString(),
      })
    );
  }

  /** Log an error with optional stack trace. */
  error(message: string, error?: unknown, data?: Record<string, unknown>): void {
    const errorInfo =
      error instanceof Error
        ? { errorName: error.name, errorMessage: error.message, stack: error.stack }
        : { errorMessage: String(error) };

    console.error(
      JSON.stringify({
        level: 'ERROR',
        prefix: this.prefix,
        message,
        ...errorInfo,
        ...(data ? { data: sanitize(data) } : {}),
        timestamp: new Date().toISOString(),
      })
    );
  }
}

/** Singleton logger instance used across the TradeLocker service layer. */
export const tradeLockerLogger = new TradeLockerLogger();
