// ─────────────────────────────────────────────────────────────────────────────
// /api/projects router — projects CRUD plus the per-project sub-resources that
// hang off a project id: discover, knowledge (get/put), generate, cases (list/
// create), audit, and credentials (list/create). Handlers are thin: validate →
// repo → audit → respond. Registered under /projects via the foundation seam.
// ─────────────────────────────────────────────────────────────────────────────

import { Hono } from 'hono'
import { z } from 'zod'
import { registerRoutes } from './registry.ts'
import { handler, notFound, param, parseBody } from './_shared.ts'
import {
  createProject,
  getProject,
  listProjects,
} from '../repo/projects.ts'
import {
  listKnowledge,
  replaceKnowledge,
  setDiscovered,
} from '../repo/knowledge.ts'
import { createCase, listCases, type NewCase } from '../repo/cases.ts'
import { listAudit, appendAudit } from '../repo/audit.ts'
import {
  createCredential,
  listCredentials,
} from '../repo/credentials.ts'
import {
  discoverFeatures,
  generateCases,
} from './integrations.ts'
import type { KnowledgeItem } from '@shared/types.ts'

const router = new Hono()

// ── Schemas ──────────────────────────────────────────────────────────────────

const assigneeSchema = z.object({
  type: z.enum(['ai', 'human']),
  name: z.string().min(1),
})

const createProjectSchema = z.object({
  name: z.string().min(1),
  targetUrl: z.string().min(1),
  seeded: z.boolean().optional(),
  requiresAuth: z.boolean().optional(),
})

const knowledgeItemSchema = z.object({
  id: z.string().optional(),
  kind: z.enum(['feature', 'usecase']),
  title: z.string().min(1),
  detail: z.string().default(''),
  included: z.boolean(),
})

const putKnowledgeSchema = z.object({
  items: z.array(knowledgeItemSchema),
})

const createCaseSchema = z.object({
  title: z.string().min(1),
  steps: z.array(z.string()).default([]),
  acceptance: z.array(z.string()).default([]),
  priority: z.enum(['high', 'medium', 'low']).default('medium'),
  assignee: assigneeSchema,
})

const createCredentialSchema = z.object({
  label: z.string().min(1),
  username: z.string().min(1),
  password: z.string().min(1),
  loginUrl: z.string().optional(),
})

// ── Helper: load project or 404 ──────────────────────────────────────────────

function requireProject(id: string) {
  const project = getProject(id)
  if (!project) notFound('Project')
  return project!
}

// ── Projects CRUD ────────────────────────────────────────────────────────────

router.get(
  '/',
  handler((c) => c.json(listProjects())),
)

router.post(
  '/',
  handler(async (c) => {
    const body = await parseBody(c, createProjectSchema)
    const project = createProject(body)
    appendAudit({
      projectId: project.id,
      kind: 'created',
      text: `Project created and pointed at ${project.targetUrl}`,
    })
    return c.json(project, 201)
  }),
)

router.get(
  '/:id',
  handler((c) => c.json(requireProject(param(c, 'id')))),
)

// ── Discover → knowledge ─────────────────────────────────────────────────────

router.post(
  '/:id/discover',
  handler(async (c) => {
    const project = requireProject(param(c, 'id'))
    const discovered = await discoverFeatures(project)
    const saved = setDiscovered(project.id, discovered)
    appendAudit({
      projectId: project.id,
      kind: 'generated',
      text: `Discovery found ${saved.length} features/use-cases`,
    })
    return c.json(saved)
  }),
)

router.get(
  '/:id/knowledge',
  handler((c) => {
    const project = requireProject(param(c, 'id'))
    return c.json(listKnowledge(project.id))
  }),
)

router.put(
  '/:id/knowledge',
  handler(async (c) => {
    const project = requireProject(param(c, 'id'))
    const body = await parseBody(c, putKnowledgeSchema)
    const saved = replaceKnowledge(project.id, body.items as KnowledgeItem[])
    return c.json(saved)
  }),
)

// ── Generate test plan / cases ───────────────────────────────────────────────

router.post(
  '/:id/generate',
  handler(async (c) => {
    const project = requireProject(param(c, 'id'))
    const knowledge = listKnowledge(project.id)
    const generated = await generateCases(knowledge, project)
    const cases: NewCase[] = generated.map((g) => ({
      title: g.title,
      steps: g.steps,
      acceptance: g.acceptance,
      priority: g.priority,
      assignee: g.assignee,
      ...(g.expectedOutcome ? { expectedOutcome: g.expectedOutcome } : {}),
    }))
    // Generation is the authoritative producer of the board for the project.
    const { replaceCases } = await import('../repo/cases.ts')
    const saved = replaceCases(project.id, cases)
    appendAudit({
      projectId: project.id,
      kind: 'generated',
      text: `${saved.length} test cases generated from ${knowledge.filter((k) => k.included).length} included items`,
    })
    return c.json(saved)
  }),
)

// ── Cases (list / manual create) under a project ─────────────────────────────

router.get(
  '/:id/cases',
  handler((c) => {
    const project = requireProject(param(c, 'id'))
    return c.json(listCases(project.id))
  }),
)

router.post(
  '/:id/cases',
  handler(async (c) => {
    const project = requireProject(param(c, 'id'))
    const body = await parseBody(c, createCaseSchema)
    const created = createCase(project.id, {
      title: body.title,
      steps: body.steps,
      acceptance: body.acceptance,
      priority: body.priority,
      assignee: body.assignee,
    })
    appendAudit({
      projectId: project.id,
      kind: 'created',
      caseId: created.id,
      text: `${created.id} created manually — assigned to ${created.assignee.name} (${created.assignee.type})`,
    })
    return c.json(created, 201)
  }),
)

// ── Audit trail ──────────────────────────────────────────────────────────────

router.get(
  '/:id/audit',
  handler((c) => {
    const project = requireProject(param(c, 'id'))
    return c.json(listAudit(project.id))
  }),
)

// ── Credentials (list metadata / create) under a project ─────────────────────

router.get(
  '/:id/credentials',
  handler((c) => {
    const project = requireProject(param(c, 'id'))
    return c.json(listCredentials(project.id))
  }),
)

router.post(
  '/:id/credentials',
  handler(async (c) => {
    const project = requireProject(param(c, 'id'))
    const body = await parseBody(c, createCredentialSchema)
    const meta = createCredential({
      projectId: project.id,
      label: body.label,
      username: body.username,
      password: body.password,
      ...(body.loginUrl ? { loginUrl: body.loginUrl } : {}),
    })
    appendAudit({
      projectId: project.id,
      kind: 'created',
      text: `Credential "${meta.label}" stored (encrypted) for ${meta.username}`,
    })
    return c.json(meta, 201)
  }),
)

registerRoutes('/projects', router)
