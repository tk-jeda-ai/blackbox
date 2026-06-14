// ─────────────────────────────────────────────────────────────────────────────
// DB — better-sqlite3 connection (synchronous, single-file at server/data).
// Applies schema.sql on open and exposes a tiny typed query surface the rest of
// the server builds on. SQLite is the swappable adapter (→ D1 later).
// ─────────────────────────────────────────────────────────────────────────────

import Database from 'better-sqlite3'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DATA_DIR, DB_PATH } from '../config.ts'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SCHEMA_PATH = join(__dirname, 'schema.sql')

if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true })

export const db = new Database(DB_PATH)
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

/** Apply the schema (idempotent — every statement is IF NOT EXISTS). */
export function applySchema(): void {
  const sql = readFileSync(SCHEMA_PATH, 'utf8')
  db.exec(sql)
}

// ── Typed query helpers ──────────────────────────────────────────────────────

type Params = unknown[] | Record<string, unknown>

/** All rows for a SELECT. */
export function all<T = Record<string, unknown>>(
  sql: string,
  params: Params = [],
): T[] {
  return db.prepare(sql).all(params as never) as T[]
}

/** First row (or undefined) for a SELECT. */
export function get<T = Record<string, unknown>>(
  sql: string,
  params: Params = [],
): T | undefined {
  return db.prepare(sql).get(params as never) as T | undefined
}

/** Run an INSERT/UPDATE/DELETE. */
export function run(sql: string, params: Params = []): Database.RunResult {
  return db.prepare(sql).run(params as never)
}

/** Wrap a function in a synchronous transaction. */
export function tx<T>(fn: () => T): T {
  return db.transaction(fn)()
}
