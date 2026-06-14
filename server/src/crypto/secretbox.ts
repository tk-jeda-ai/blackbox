// ─────────────────────────────────────────────────────────────────────────────
// Secret box — AES-256-GCM encryption for credentials at rest. The repo is
// public, so passwords are NEVER stored in plaintext and NEVER returned to the
// client. The key (CRED_KEY) lives only in server/.env (gitignored), auto-
// generated on first boot by config.ts. Ciphertext format: base64(iv|tag|data).
// ─────────────────────────────────────────────────────────────────────────────

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { config } from '../config.ts'

const IV_LEN = 12 // GCM standard nonce length
const TAG_LEN = 16

/** Encrypt a UTF-8 secret. Returns base64(iv | authTag | ciphertext). */
export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(IV_LEN)
  const cipher = createCipheriv('aes-256-gcm', config.credKey, iv)
  const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return Buffer.concat([iv, tag, enc]).toString('base64')
}

/** Decrypt a base64(iv | authTag | ciphertext) blob back to UTF-8. */
export function decryptSecret(blob: string): string {
  const buf = Buffer.from(blob, 'base64')
  const iv = buf.subarray(0, IV_LEN)
  const tag = buf.subarray(IV_LEN, IV_LEN + TAG_LEN)
  const data = buf.subarray(IV_LEN + TAG_LEN)
  const decipher = createDecipheriv('aes-256-gcm', config.credKey, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
}
