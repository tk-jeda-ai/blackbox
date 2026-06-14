// ─────────────────────────────────────────────────────────────────────────────
// Credentials repo — encrypted-at-rest login secrets for auth'd targets. The
// password is encrypted (AES-256-GCM) into `ciphertext` and NEVER returned: list
// endpoints expose CredentialMeta (label/username/loginUrl) only. The run lane
// pulls the plaintext via `getSecretForRun` to drive a login, in-process only.
// ─────────────────────────────────────────────────────────────────────────────

import { nanoid } from 'nanoid'
import { all, get, run } from '../db/index.ts'
import { encryptSecret, decryptSecret } from '../crypto/secretbox.ts'
import { mapCredential, type CredentialRow } from './rows.ts'
import type { CredentialMeta } from '@shared/types.ts'

export interface CreateCredential {
  projectId: string
  label: string
  username: string
  password: string
  loginUrl?: string
}

/** Metadata (no secret) for every credential of a project. */
export function listCredentials(projectId: string): CredentialMeta[] {
  return all<CredentialRow>(
    `SELECT * FROM credentials WHERE project_id = ? ORDER BY created_at DESC`,
    [projectId],
  ).map(mapCredential)
}

export function getCredentialMeta(id: string): CredentialMeta | undefined {
  const row = get<CredentialRow>(`SELECT * FROM credentials WHERE id = ?`, [id])
  return row ? mapCredential(row) : undefined
}

/** Create a credential (encrypting the password). Returns metadata only. */
export function createCredential(input: CreateCredential): CredentialMeta {
  const id = `cred_${nanoid(10)}`
  const createdAt = new Date().toISOString()
  const ciphertext = encryptSecret(input.password)
  run(
    `INSERT INTO credentials
      (id, project_id, label, username, ciphertext, login_url, active, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
    [id, input.projectId, input.label, input.username, ciphertext, input.loginUrl ?? null, createdAt],
  )
  const meta: CredentialMeta = {
    id,
    projectId: input.projectId,
    label: input.label,
    username: input.username,
    createdAt,
    active: false,
  }
  if (input.loginUrl) meta.loginUrl = input.loginUrl
  return meta
}

/** Mark one credential active and deactivate the rest for its project. */
export function activateCredential(id: string): CredentialMeta | undefined {
  const meta = getCredentialMeta(id)
  if (!meta) return undefined
  run(`UPDATE credentials SET active = 0 WHERE project_id = ?`, [meta.projectId])
  run(`UPDATE credentials SET active = 1 WHERE id = ?`, [id])
  return getCredentialMeta(id)
}

export function deleteCredential(id: string): boolean {
  const res = run(`DELETE FROM credentials WHERE id = ?`, [id])
  return res.changes > 0
}

/**
 * Decrypt and return the plaintext secret for a credential — RUN LANE ONLY,
 * never exposed over HTTP. Returns undefined if the credential is missing or
 * decryption fails (fail-soft so a bad key never crashes a run).
 */
export function getSecretForRun(
  id: string,
): { username: string; password: string; loginUrl?: string } | undefined {
  const row = get<CredentialRow>(`SELECT * FROM credentials WHERE id = ?`, [id])
  if (!row) return undefined
  try {
    const out: { username: string; password: string; loginUrl?: string } = {
      username: row.username,
      password: decryptSecret(row.ciphertext),
    }
    if (row.login_url) out.loginUrl = row.login_url
    return out
  } catch {
    return undefined
  }
}
