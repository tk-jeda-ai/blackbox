// ─────────────────────────────────────────────────────────────────────────────
// Projects repo — CRUD for the projects table. A project is a target app under
// test (URL + name + auth flag); everything else (knowledge, cases, runs) hangs
// off it via foreign keys.
// ─────────────────────────────────────────────────────────────────────────────

import { nanoid } from 'nanoid'
import { all, get, run } from '../db/index.ts'
import { mapProject, type ProjectRow } from './rows.ts'
import type { Project } from '@shared/types.ts'

export interface CreateProject {
  name: string
  targetUrl: string
  seeded?: boolean
  requiresAuth?: boolean
}

/** All projects, newest first. */
export function listProjects(): Project[] {
  return all<ProjectRow>(
    `SELECT * FROM projects ORDER BY created_at DESC`,
  ).map(mapProject)
}

/** One project by id, or undefined. */
export function getProject(id: string): Project | undefined {
  const row = get<ProjectRow>(`SELECT * FROM projects WHERE id = ?`, [id])
  return row ? mapProject(row) : undefined
}

/** Create a project and return it. */
export function createProject(input: CreateProject): Project {
  const id = `proj_${nanoid(10)}`
  const createdAt = new Date().toISOString()
  run(
    `INSERT INTO projects (id, name, target_url, created_at, seeded, requires_auth)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.name,
      input.targetUrl,
      createdAt,
      input.seeded ? 1 : 0,
      input.requiresAuth ? 1 : 0,
    ],
  )
  return {
    id,
    name: input.name,
    targetUrl: input.targetUrl,
    createdAt,
    seeded: Boolean(input.seeded),
    requiresAuth: Boolean(input.requiresAuth),
  }
}
