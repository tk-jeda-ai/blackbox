// ─────────────────────────────────────────────────────────────────────────────
// Config — loads server/.env (no dotenv dependency), derives runtime settings,
// and self-heals the CRED_KEY (AES-256-GCM key) by generating + persisting one
// the first time the server boots without it.
// ─────────────────────────────────────────────────────────────────────────────

import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, appendFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))

/** server/ root (one level up from src/). */
export const SERVER_ROOT = join(__dirname, '..')
export const ENV_PATH = join(SERVER_ROOT, '.env')
export const DATA_DIR = join(SERVER_ROOT, 'data')
export const DB_PATH = join(DATA_DIR, 'blackbox.db')
export const WEB_SAMPLE_DIR = join(SERVER_ROOT, 'web-sample')

/** Minimal .env parser — `KEY=value`, ignores blanks/comments, strips quotes. */
function parseEnvFile(path: string): Record<string, string> {
  if (!existsSync(path)) return {}
  const out: Record<string, string> = {}
  for (const raw of readFileSync(path, 'utf8').split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq === -1) continue
    const key = line.slice(0, eq).trim()
    let val = line.slice(eq + 1).trim()
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1)
    }
    if (key) out[key] = val
  }
  return out
}

const fileEnv = parseEnvFile(ENV_PATH)

/** process.env wins over the .env file. */
function read(key: string): string {
  const fromProc = process.env[key]
  if (fromProc !== undefined && fromProc !== '') return fromProc
  return fileEnv[key] ?? ''
}

/**
 * Ensure a base64 AES-256-GCM key exists. Generates + persists to server/.env on
 * first boot if absent so credentials encrypt deterministically across restarts.
 */
function ensureCredKey(): Buffer {
  const existing = read('CRED_KEY')
  if (existing) {
    const buf = Buffer.from(existing, 'base64')
    if (buf.length === 32) return buf
    console.warn('[config] CRED_KEY is not 32 bytes — regenerating.')
  }

  const key = randomBytes(32)
  const b64 = key.toString('base64')
  const line = `CRED_KEY=${b64}\n`

  try {
    if (!existsSync(ENV_PATH)) {
      writeFileSync(ENV_PATH, line, 'utf8')
    } else {
      const current = readFileSync(ENV_PATH, 'utf8')
      if (/^CRED_KEY=.*$/m.test(current)) {
        writeFileSync(
          ENV_PATH,
          current.replace(/^CRED_KEY=.*$/m, line.trimEnd()),
          'utf8',
        )
      } else {
        appendFileSync(
          ENV_PATH,
          (current.endsWith('\n') ? '' : '\n') + line,
          'utf8',
        )
      }
    }
    console.log('[config] Generated CRED_KEY and persisted to server/.env')
  } catch (err) {
    console.warn(
      '[config] Could not persist CRED_KEY to .env (using in-memory key):',
      (err as Error).message,
    )
  }
  return key
}

const PORT_RAW = read('PORT')
const port = PORT_RAW ? Number.parseInt(PORT_RAW, 10) : 8787

export interface Config {
  port: number
  anthropicApiKey: string
  /** true when a real Anthropic key is present; otherwise the stub is used. */
  hasAnthropic: boolean
  credKey: Buffer
  /** Vite dev origins allowed by CORS. */
  corsOrigins: string[]
}

export const config: Config = {
  port: Number.isFinite(port) ? port : 8787,
  anthropicApiKey: read('ANTHROPIC_API_KEY'),
  hasAnthropic: read('ANTHROPIC_API_KEY').length > 0,
  credKey: ensureCredKey(),
  corsOrigins: ['http://localhost:5173', 'http://localhost:5180'],
}

/** Anthropic model id — the single place this string lives server-side. */
export const OPUS_MODEL = 'claude-opus-4-8'
