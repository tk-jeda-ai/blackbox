// ─────────────────────────────────────────────────────────────────────────────
// Route helpers — shared zod-body parsing + uniform JSON error envelope so every
// handler stays thin. `parseBody` returns the validated value or throws an
// HttpError(400) the wrapper catches; `json`/`fail` standardise responses.
// ─────────────────────────────────────────────────────────────────────────────

import type { Context } from 'hono'
import type { z } from 'zod'

/** A handled HTTP error with a status the catch-wrapper turns into JSON. */
export class HttpError extends Error {
  constructor(
    public status: 400 | 401 | 403 | 404 | 409 | 422 | 500,
    message: string,
    public details?: unknown,
  ) {
    super(message)
    this.name = 'HttpError'
  }
}

/** Validate the JSON body with a zod schema; throws HttpError(422) on failure. */
export async function parseBody<S extends z.ZodTypeAny>(
  c: Context,
  schema: S,
): Promise<z.infer<S>> {
  let raw: unknown
  try {
    raw = await c.req.json()
  } catch {
    throw new HttpError(400, 'Invalid or missing JSON body')
  }
  const result = schema.safeParse(raw)
  if (!result.success) {
    throw new HttpError(422, 'Validation failed', result.error.flatten())
  }
  return result.data
}

/**
 * Wrap an async handler so thrown HttpErrors become `{ error, details }` JSON
 * with the right status and anything else becomes a 500 (logged, not leaked).
 */
export function handler(
  fn: (c: Context) => Promise<Response> | Response,
): (c: Context) => Promise<Response> {
  return async (c: Context) => {
    try {
      return await fn(c)
    } catch (err) {
      if (err instanceof HttpError) {
        return c.json(
          { error: err.message, ...(err.details ? { details: err.details } : {}) },
          err.status,
        )
      }
      console.error('[route] unhandled error:', err)
      return c.json({ error: 'Internal server error' }, 500)
    }
  }
}

/** Throw a 404 with a consistent message. */
export function notFound(what: string): never {
  throw new HttpError(404, `${what} not found`)
}

/**
 * Read a required path param as a guaranteed string. Hono types params as
 * `string | undefined` under noUncheckedIndexedAccess; for a route that declares
 * `:name` the value is always present, so a missing one is a 400 (malformed).
 */
export function param(c: Context, name: string): string {
  const value = c.req.param(name)
  if (value === undefined || value === '') {
    throw new HttpError(400, `Missing path parameter "${name}"`)
  }
  return value
}
