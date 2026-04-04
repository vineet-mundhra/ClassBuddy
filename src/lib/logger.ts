/**
 * Structured logger for server-side code.
 *
 * All output goes to console.error/warn/info, which Vercel captures automatically
 * in Deployments → Functions → View Logs.
 *
 * Sensitive fields are redacted before logging so phone numbers, API keys,
 * account SIDs, and auth tokens never appear in log output.
 */

import * as Sentry from "@sentry/nextjs"

const SENSITIVE_KEY_PATTERN = /phone|sid|token|key|secret|password|auth|credential/i
const E164_PHONE_PATTERN = /\+\d{7,15}/g

function redactValue(key: string, value: unknown): unknown {
  if (SENSITIVE_KEY_PATTERN.test(key)) return "[REDACTED]"
  if (typeof value === "string" && E164_PHONE_PATTERN.test(value)) {
    return value.replace(E164_PHONE_PATTERN, "[REDACTED_PHONE]")
  }
  return value
}

function sanitize(meta: Record<string, unknown>): Record<string, unknown> {
  try {
    return JSON.parse(JSON.stringify(meta, (key, value) => redactValue(key, value))) as Record<string, unknown>
  } catch {
    return { _sanitizeError: "Could not serialize metadata" }
  }
}

function extractMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === "string") return error
  return String(error)
}

export function logError(
  operation: string,
  error: unknown,
  meta?: Record<string, unknown>,
): void {
  try {
    const msg = extractMessage(error)
    const safe = meta ? sanitize(meta) : {}
    console.error(`[ERROR] ${operation} | ${msg}`, Object.keys(safe).length > 0 ? safe : "")
    if (process.env.SENTRY_DSN) {
      Sentry.captureException(error, {
        tags: { operation },
        extra: safe,
      })
    }
  } catch {
    // Logger must never throw
  }
}

export function logWarn(
  operation: string,
  message: string,
  meta?: Record<string, unknown>,
): void {
  try {
    const safe = meta ? sanitize(meta) : {}
    console.warn(`[WARN]  ${operation} | ${message}`, Object.keys(safe).length > 0 ? safe : "")
  } catch {
    // Logger must never throw
  }
}

export function logInfo(
  operation: string,
  message: string,
  meta?: Record<string, unknown>,
): void {
  try {
    const safe = meta ? sanitize(meta) : {}
    console.info(`[INFO]  ${operation} | ${message}`, Object.keys(safe).length > 0 ? safe : "")
  } catch {
    // Logger must never throw
  }
}
