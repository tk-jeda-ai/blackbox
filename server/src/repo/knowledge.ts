// ─────────────────────────────────────────────────────────────────────────────
// Knowledge repo — the Discover-step output: the per-project list of features /
// use-cases the user edits before a plan is generated. `replaceKnowledge` is the
// canonical write the PUT /knowledge endpoint uses (full set replace, in a tx).
// ─────────────────────────────────────────────────────────────────────────────

import { nanoid } from 'nanoid'
import { all, run, tx } from '../db/index.ts'
import { mapKnowledge, type KnowledgeRow } from './rows.ts'
import type { KnowledgeItem } from '@shared/types.ts'

/** All knowledge items for a project, in insertion order. */
export function listKnowledge(projectId: string): KnowledgeItem[] {
  return all<KnowledgeRow>(
    `SELECT * FROM knowledge_items WHERE project_id = ? ORDER BY rowid ASC`,
    [projectId],
  ).map(mapKnowledge)
}

/**
 * Replace the entire knowledge set for a project. Ids are preserved when
 * provided (so the UI's edit round-trips), otherwise minted. Runs in one tx.
 */
export function replaceKnowledge(
  projectId: string,
  items: Array<Omit<KnowledgeItem, 'id'> & { id?: string }>,
): KnowledgeItem[] {
  return tx(() => {
    run(`DELETE FROM knowledge_items WHERE project_id = ?`, [projectId])
    const saved: KnowledgeItem[] = []
    for (const item of items) {
      const id = item.id ?? `k_${nanoid(8)}`
      const kind = item.kind === 'usecase' ? 'usecase' : 'feature'
      run(
        `INSERT INTO knowledge_items (id, project_id, kind, title, detail, included)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [id, projectId, kind, item.title, item.detail, item.included ? 1 : 0],
      )
      saved.push({ id, kind, title: item.title, detail: item.detail, included: item.included })
    }
    return saved
  })
}

/** Bulk-insert discovered items (replaces existing — discovery is the source). */
export function setDiscovered(
  projectId: string,
  items: Array<Omit<KnowledgeItem, 'id'> & { id?: string }>,
): KnowledgeItem[] {
  return replaceKnowledge(projectId, items)
}
