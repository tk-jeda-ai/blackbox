// ─────────────────────────────────────────────────────────────────────────────
// Opus service — the single Anthropic seam for the four model-driven steps:
//
//   discover(project)             → KnowledgeItem-shaped[]  (Discover phase)
//   generatePlan(knowledge,proj?) → GeneratedCase[]         (Plan phase, Rubric A)
//   nextAction(case, observation) → AgentAction             (Test phase, Rubric B intent)
//   adjudicate(case, transcript)  → Verdict                 (Test phase, Rubric B verdict)
//
// Two execution modes, picked at call time from `config.hasAnthropic`:
//
//  • REAL  — `claude-opus-4-8` via @anthropic-ai/sdk. Each step forces a single
//    structured-output tool call (`tool_choice: {type:'tool'}`), reads the typed
//    `block.input`, and validates it with zod. ANY error (network, refusal,
//    malformed output, validation) is caught and the call fails soft to the
//    deterministic stub, emitting a 'warn' notice so the run log shows it.
//
//  • STUB  — deterministic, canned-but-sensible results that mirror the seeded
//    demo so the whole app works fully offline. discover() returns the 6 seeded
//    features; generatePlan() shapes the 8 seeded cases from the knowledge;
//    nextAction() walks the case's steps then emits a terminal action; and
//    adjudicate() maps to the case's expectedOutcome (needs_human → escalate
//    with a humanBrief; pass/fail at ~0.9 / 0.88 confidence).
//
// `claude-opus-4-8` removes temperature / top_p / budget_tokens (all 400) — we
// never send them; adaptive thinking is the only on-mode. Structured output is
// via forced tool-use (the structured-JSON channel for @anthropic-ai/sdk 0.32),
// not output_config, per the lane contract.
//
// CONSUMER CONTRACT (server/src/routes/integrations.ts → OpusModule):
//   discover(project)                  → items each with included:boolean
//   generatePlan(knowledge, project?)  → GeneratedCase[] (expectedOutcome optional)
// The second arg to generatePlan is the Project (not a notice sink) so this
// module plugs straight into that shim.
// ─────────────────────────────────────────────────────────────────────────────

import Anthropic from '@anthropic-ai/sdk'
import { z } from 'zod'
import { config, OPUS_MODEL } from '../config.ts'
import type {
  AgentAction,
  EscalationReason,
  KnowledgeItem,
  Priority,
  Project,
  TestCase,
} from '@shared/types.ts'

// ── Public result shapes ─────────────────────────────────────────────────────

/**
 * A test case as produced by generation, before it's persisted. Carries the
 * seedable TestCase content minus server-assigned identity/runtime fields
 * (id/projectId/status/screenshot/actions) — the route layer fills those in.
 * `rubricScore` is additive over the consumer's GeneratedCase (ignored there).
 */
export type GeneratedCase = Pick<
  TestCase,
  'title' | 'steps' | 'acceptance' | 'priority' | 'assignee' | 'expectedOutcome'
> & {
  /** Rubric A score for this case (0–100). */
  rubricScore: number
}

/** A discovered feature/use-case, before the repo mints an id. */
export type DiscoveredItem = Omit<KnowledgeItem, 'id'>

/** The verdict half of Rubric B — what adjudicate() decides. */
export interface Verdict {
  verdict: 'pass' | 'fail' | 'escalate'
  confidence: number
  reasons: string[]
  humanBrief?: string
  /** present iff verdict === 'escalate' */
  escalationReason?: EscalationReason
}

/**
 * One observation snapshot the per-step decision reasons over. All fields are
 * optional so the stub (and early steps) work with minimal context.
 */
export interface Observation {
  /** 0-based index of the step the agent is about to attempt. */
  stepIndex: number
  /** current page URL, if known. */
  url?: string
  /** short text/DOM summary of the page state. */
  pageText?: string
  /** display offset (seconds from run start); defaults to stepIndex*2. */
  elapsed?: number
  /** true if the previous action could not be performed. */
  lastActionFailed?: boolean
  /** human-readable note about the last failure / context. */
  note?: string
}

/** A 'warn'/'info' notice the caller may forward to the run log. */
export interface OpusNotice {
  level: 'info' | 'warn'
  text: string
}

/** Optional per-call hook so a run can surface fallback notices on its WS feed. */
export type NoticeSink = (notice: OpusNotice) => void

// ── Module-level Anthropic client (lazily created, reused) ───────────────────

let client: Anthropic | null = null
function anthropic(): Anthropic {
  if (!client) client = new Anthropic({ apiKey: config.anthropicApiKey })
  return client
}

/** Cap on model output — these are small structured responses. */
const MAX_TOKENS = 4096

// ── zod schemas validating the model's structured tool input ─────────────────

const PriorityEnum = z.enum(['high', 'medium', 'low'])
const AssigneeTypeEnum = z.enum(['ai', 'human'])
const OutcomeEnum = z.enum(['pass', 'fail', 'needs_human'])
const ActionKindEnum = z.enum([
  'navigate',
  'click',
  'type',
  'assert',
  'screenshot',
  'escalate',
])
const VerdictEnum = z.enum(['pass', 'fail', 'escalate'])
const EscalationEnum = z.enum(['low_confidence', 'blocked', 'judgment_call'])

const DiscoverSchema = z.object({
  items: z
    .array(
      z.object({
        kind: z.enum(['feature', 'usecase']),
        title: z.string().min(1),
        detail: z.string().min(1),
        included: z.boolean().optional(),
      }),
    )
    .min(1),
})

const GenerateSchema = z.object({
  cases: z
    .array(
      z.object({
        title: z.string().min(1),
        steps: z.array(z.string().min(1)).min(1),
        acceptance: z.array(z.string().min(1)).min(1),
        priority: PriorityEnum,
        assigneeType: AssigneeTypeEnum,
        assigneeName: z.string().min(1),
        expectedOutcome: OutcomeEnum.optional(),
        rubricScore: z.number().min(0).max(100),
      }),
    )
    .min(1),
})

const ActionSchema = z.object({
  kind: ActionKindEnum,
  detail: z.string().min(1),
})

const VerdictSchema = z.object({
  verdict: VerdictEnum,
  confidence: z.number().min(0).max(1),
  reasons: z.array(z.string().min(1)).min(1),
  humanBrief: z.string().optional(),
  escalationReason: EscalationEnum.optional(),
})

// ── JSON Schemas for the forced tool calls (mirror the zod shapes) ───────────

const discoverTool: Anthropic.Tool = {
  name: 'record_features',
  description:
    'Record the discovered features and use-cases of the target web app.',
  input_schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      items: {
        type: 'array',
        minItems: 1,
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            kind: { type: 'string', enum: ['feature', 'usecase'] },
            title: { type: 'string' },
            detail: { type: 'string' },
            included: {
              type: 'boolean',
              description:
                'Whether this should be in the test plan by default (core flows true; clearly-optional false).',
            },
          },
          required: ['kind', 'title', 'detail'],
        },
      },
    },
    required: ['items'],
  },
}

const generateTool: Anthropic.Tool = {
  name: 'record_test_cases',
  description:
    'Record the generated test cases, each graded against Rubric A (0–100).',
  input_schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      cases: {
        type: 'array',
        minItems: 1,
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            title: { type: 'string' },
            steps: { type: 'array', items: { type: 'string' }, minItems: 1 },
            acceptance: {
              type: 'array',
              items: { type: 'string' },
              minItems: 1,
            },
            priority: { type: 'string', enum: ['high', 'medium', 'low'] },
            assigneeType: { type: 'string', enum: ['ai', 'human'] },
            assigneeName: { type: 'string' },
            expectedOutcome: {
              type: 'string',
              enum: ['pass', 'fail', 'needs_human'],
            },
            rubricScore: { type: 'number' },
          },
          required: [
            'title',
            'steps',
            'acceptance',
            'priority',
            'assigneeType',
            'assigneeName',
            'rubricScore',
          ],
        },
      },
    },
    required: ['cases'],
  },
}

const actionTool: Anthropic.Tool = {
  name: 'choose_action',
  description:
    'Choose the single next browser action for the agent to perform. ' +
    'Use kind="escalate" when blocked or when a confident verdict is unsafe.',
  input_schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      kind: {
        type: 'string',
        enum: ['navigate', 'click', 'type', 'assert', 'screenshot', 'escalate'],
      },
      detail: { type: 'string' },
    },
    required: ['kind', 'detail'],
  },
}

const verdictTool: Anthropic.Tool = {
  name: 'record_verdict',
  description:
    'Record the Rubric B verdict for this run. Use "escalate" (never a guessed ' +
    'pass/fail) when confidence < 0.8, the agent is blocked, the result is ' +
    'ambiguous, or correctness needs human judgment. On escalate, write a clear ' +
    'humanBrief and set escalationReason.',
  input_schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      verdict: { type: 'string', enum: ['pass', 'fail', 'escalate'] },
      confidence: { type: 'number' },
      reasons: { type: 'array', items: { type: 'string' }, minItems: 1 },
      humanBrief: { type: 'string' },
      escalationReason: {
        type: 'string',
        enum: ['low_confidence', 'blocked', 'judgment_call'],
      },
    },
    required: ['verdict', 'confidence', 'reasons'],
  },
}

// ── Anthropic call helper: force ONE tool call, return its validated input ────

/**
 * Run a single Opus turn that MUST end in one call to `tool`, then validate the
 * tool input against `schema`. Adaptive thinking on; no sampling params (4.8).
 * Throws on any failure so callers can fall back to the stub.
 */
async function callTool<T>(
  system: string,
  user: string,
  tool: Anthropic.Tool,
  schema: z.ZodType<T>,
): Promise<T> {
  const params: Anthropic.MessageCreateParamsNonStreaming = {
    model: OPUS_MODEL,
    max_tokens: MAX_TOKENS,
    system,
    tools: [tool],
    tool_choice: { type: 'tool', name: tool.name },
    messages: [{ role: 'user', content: user }],
  }

  // Adaptive thinking is the only on-mode for claude-opus-4-8 (`budget_tokens`
  // 400s). The installed SDK's params type predates the `adaptive` variant, so
  // attach it as a wire passthrough field rather than via the typed param.
  const res = await anthropic().messages.create({
    ...params,
    thinking: { type: 'adaptive' },
  } as Anthropic.MessageCreateParamsNonStreaming)

  const block = res.content.find(
    (b): b is Anthropic.ToolUseBlock =>
      b.type === 'tool_use' && b.name === tool.name,
  )
  if (!block) {
    throw new Error(`Opus did not call ${tool.name}`)
  }
  // block.input is already a parsed object; zod gives us the typed, trusted value.
  return schema.parse(block.input)
}

// ─────────────────────────────────────────────────────────────────────────────
// DETERMINISTIC STUB DATA
//
// Mirrors the seed (which mirrors the frontend mock). discover() returns these
// 6 features; generatePlan() shapes the 8 cases from them; adjudicate() and
// nextAction() are driven by each case's expectedOutcome.
// ─────────────────────────────────────────────────────────────────────────────

const STUB_KNOWLEDGE: DiscoveredItem[] = [
  { kind: 'feature', title: 'Product catalog & detail', detail: 'Browse listing, open a product, view price and description.', included: true },
  { kind: 'feature', title: 'Cart & quantity management', detail: 'Add/remove items, change quantity, see running total.', included: true },
  { kind: 'usecase', title: 'Checkout & payment', detail: 'Enter email + shipping + card, place an order, see confirmation.', included: true },
  { kind: 'feature', title: 'Promo codes', detail: 'Apply a discount code on the cart; valid and invalid handling.', included: true },
  { kind: 'feature', title: 'Search', detail: 'Search products by keyword and view relevant results.', included: true },
  { kind: 'usecase', title: 'Newsletter signup', detail: 'Footer email capture with a confirmation message.', included: false },
]

const ATLAS = { type: 'ai' as const, name: 'Agent Atlas' }
const BEACON = { type: 'ai' as const, name: 'Agent Beacon' }
const PRIYA = { type: 'human' as const, name: 'Priya N.' }

const STUB_CASES: GeneratedCase[] = [
  {
    title: 'Add a product to the cart',
    priority: 'high',
    assignee: ATLAS,
    expectedOutcome: 'pass',
    rubricScore: 92,
    steps: [
      'Navigate to https://app.demo.store/products',
      'Open the "Aurora desk lamp" product',
      'Click "Add to cart"',
      'Open the cart',
    ],
    acceptance: [
      'Cart count increments to 1',
      'Cart line shows "Aurora desk lamp" at the listed price',
    ],
  },
  {
    title: 'Complete checkout with a valid card',
    priority: 'high',
    assignee: ATLAS,
    expectedOutcome: 'pass',
    rubricScore: 90,
    steps: [
      'Add any product to the cart',
      'Go to checkout',
      'Fill email, shipping address, and test card 4242…',
      'Click "Place order"',
    ],
    acceptance: [
      'Order confirmation page is shown',
      'A confirmation number is displayed',
    ],
  },
  {
    title: 'Empty cart shows an empty state',
    priority: 'low',
    assignee: BEACON,
    expectedOutcome: 'pass',
    rubricScore: 88,
    steps: ['Navigate to the cart with no items', 'Observe the cart page'],
    acceptance: [
      'An empty-cart message is shown',
      '"Continue shopping" link is present',
    ],
  },
  {
    title: 'Applying an invalid promo code shows an error',
    priority: 'medium',
    assignee: BEACON,
    expectedOutcome: 'fail',
    rubricScore: 89,
    steps: [
      'Add a product to the cart',
      'Enter promo code "NOTREAL99"',
      'Click "Apply"',
    ],
    acceptance: [
      'An inline error explains the code is invalid',
      'The cart total is unchanged',
    ],
  },
  {
    title: 'Newsletter confirmation message is clear and on-brand',
    priority: 'medium',
    assignee: ATLAS,
    expectedOutcome: 'needs_human',
    rubricScore: 84,
    steps: [
      'Scroll to the footer newsletter form',
      'Enter "qa@demo.test" and submit',
      'Observe the confirmation state',
    ],
    acceptance: [
      'A confirmation message appears',
      'The message is clear, friendly, and consistent with the brand voice',
    ],
  },
  {
    title: 'Search returns relevant results for "lamp"',
    priority: 'medium',
    assignee: BEACON,
    expectedOutcome: 'pass',
    rubricScore: 87,
    steps: [
      'Open the search box',
      'Type "lamp" and submit',
      'Inspect the result list',
    ],
    acceptance: [
      'At least one result is returned',
      'Top result title contains "lamp"',
    ],
  },
  {
    title: 'Checkout form rejects an invalid card number',
    priority: 'high',
    assignee: ATLAS,
    expectedOutcome: 'pass',
    rubricScore: 90,
    steps: [
      'Go to checkout with an item in the cart',
      'Enter card number "1111 1111 1111 1111"',
      'Attempt to place the order',
    ],
    acceptance: [
      'An inline validation error is shown for the card field',
      'The order is not placed',
    ],
  },
  {
    title: 'Mobile navigation drawer opens and is usable',
    priority: 'low',
    assignee: PRIYA,
    expectedOutcome: 'needs_human',
    rubricScore: 86,
    steps: [
      'Open the site at a 390px viewport',
      'Tap the hamburger menu',
      'Tap through to a category',
    ],
    acceptance: [
      'The drawer opens and traps focus',
      'Category navigation works by touch',
    ],
  },
]

// ── Stub helpers ──────────────────────────────────────────────────────────────

/** Map a free-text step to an AgentAction kind + cleaned-up detail. */
function stepToAction(step: string, at: number): AgentAction {
  const lower = step.toLowerCase()
  let kind: AgentAction['kind'] = 'assert'
  if (
    lower.startsWith('navigate') ||
    lower.startsWith('go to') ||
    lower.startsWith('open the site')
  ) {
    kind = 'navigate'
  } else if (
    lower.startsWith('click') ||
    lower.startsWith('tap') ||
    lower.startsWith('apply')
  ) {
    kind = 'click'
  } else if (
    lower.startsWith('type') ||
    lower.startsWith('enter') ||
    lower.startsWith('fill') ||
    lower.startsWith('search')
  ) {
    kind = 'type'
  } else if (lower.startsWith('open')) {
    kind = 'click'
  } else if (
    lower.startsWith('observe') ||
    lower.startsWith('inspect') ||
    lower.startsWith('scroll')
  ) {
    kind = 'navigate'
  }
  return { kind, detail: step, at }
}

/** Deterministic stub for nextAction: walk the steps, then a terminal action. */
function stubNextAction(testCase: TestCase, obs: Observation): AgentAction {
  const at = obs.elapsed ?? obs.stepIndex * 2
  const steps = testCase.steps
  if (obs.stepIndex < steps.length) {
    // noUncheckedIndexedAccess: stepIndex < length guarantees a defined element.
    const step = steps[obs.stepIndex] ?? ''
    return stepToAction(step, at)
  }

  // Past the last step → terminal action keyed off the expected outcome.
  if (testCase.expectedOutcome === 'needs_human') {
    return {
      kind: 'escalate',
      detail: 'Confidence below 0.8 on a judgment call → relay to human',
      at,
    }
  }
  return {
    kind: 'assert',
    detail:
      testCase.expectedOutcome === 'fail'
        ? `Acceptance NOT met — ${testCase.acceptance[0] ?? 'expected result missing'}`
        : `Acceptance met — ${testCase.acceptance[0] ?? 'expected result observed'}`,
    at,
  }
}

/** Deterministic stub for adjudicate: map the case's expectedOutcome → Verdict. */
function stubAdjudicate(testCase: TestCase): Verdict {
  const acc = testCase.acceptance
  switch (testCase.expectedOutcome) {
    case 'needs_human':
      return {
        verdict: 'escalate',
        confidence: 0.42,
        escalationReason: testCase.escalationReason ?? 'judgment_call',
        reasons: [
          'Submission succeeded — not a functional failure',
          'Acceptance criterion is subjective (brand/visual judgment) — confidence 0.42',
        ],
        humanBrief:
          testCase.humanBrief ??
          `I completed "${testCase.title}" and the flow worked, but one acceptance ` +
            `criterion ("${acc[acc.length - 1] ?? acc[0] ?? 'the expected result'}") ` +
            `depends on subjective/brand judgment I should not score alone. Please ` +
            `confirm whether the observed result is acceptable.`,
      }
    case 'fail':
      return {
        verdict: 'fail',
        confidence: 0.88,
        reasons: [
          `Expected result not observed — "${acc[0] ?? 'acceptance criterion'}"`,
          'Page state contradicts the case acceptance criteria',
        ],
      }
    case 'pass':
    default:
      return {
        verdict: 'pass',
        confidence: 0.9,
        reasons: [
          `Observed page state satisfies "${acc[0] ?? 'acceptance criterion'}"`,
          'All steps completed; evidence captured',
        ],
      }
  }
}

// ── Prompt builders (REAL mode) ──────────────────────────────────────────────

const DISCOVER_SYSTEM =
  'You are BlackBox, a QA discovery agent. Given a target web app, enumerate its ' +
  'distinct user-facing features and key use-cases. Be concrete and in-scope; do ' +
  'not invent functionality. Mark obviously-core flows included:true and clearly-' +
  'optional ones included:false. Call record_features exactly once.'

const GENERATE_SYSTEM =
  'You are BlackBox, a QA test-plan author. Turn the included features/use-cases ' +
  'into concrete, executable browser test cases and grade each against Rubric A. ' +
  'Rubric A hard gates: schema-valid; each step is a concrete unambiguous browser ' +
  'action (no vague "verify it works"); at least one objectively checkable ' +
  'acceptance criterion; in-scope; safe (no destructive actions). Soft gates: ' +
  'coverage (happy path + edge + error/empty states), independence, right-sized ' +
  '(one scenario, ≤ ~8 steps). Score 0–100; aim for a batch average ≥ 80. Assign ' +
  'most cases to an AI agent ("Agent Atlas" or "Agent Beacon"); assign cases that ' +
  'need device/visual human judgment to a human ("Priya N.") with expectedOutcome ' +
  'needs_human. Set expectedOutcome to pass/fail/needs_human. Call record_test_cases once.'

const ACTION_SYSTEM =
  'You are BlackBox, a QA execution agent driving a real browser. Given a test ' +
  'case and your current observation, choose the SINGLE next action. Follow the ' +
  "case's steps in order. Per Rubric B, if you are blocked (auth wall, CAPTCHA, " +
  'missing element, broken flow) or a confident verdict would require subjective ' +
  'judgment, choose kind="escalate" rather than guessing. Call choose_action once.'

const ADJUDICATE_SYSTEM =
  'You are BlackBox, grading your OWN run against Rubric B. Record pass/fail ONLY ' +
  'if ALL hold: acceptance criteria unambiguously met/unmet; evidence captured; ' +
  'confidence ≥ 0.8; no blocker. ESCALATE (never guess) if ANY hold: judgment ' +
  'call; ambiguity; blocked; confidence < 0.8. On escalate, set escalationReason ' +
  '(low_confidence | blocked | judgment_call) and write a clear humanBrief: what ' +
  'you tried, where you stopped, what the human should check. A guessed verdict on ' +
  'a case that should escalate is the worst failure mode — when in doubt, escalate. ' +
  'Call record_verdict once.'

function knowledgeBlock(items: KnowledgeItem[]): string {
  return items
    .filter((k) => k.included)
    .map((k) => `- [${k.kind}] ${k.title}: ${k.detail}`)
    .join('\n')
}

function caseBlock(testCase: TestCase): string {
  return [
    `Title: ${testCase.title}`,
    `Priority: ${testCase.priority}`,
    `Steps:`,
    ...testCase.steps.map((s, i) => `  ${i + 1}. ${s}`),
    `Acceptance criteria:`,
    ...testCase.acceptance.map((a) => `  - ${a}`),
  ].join('\n')
}

// ─────────────────────────────────────────────────────────────────────────────
// PUBLIC API
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Discover the target app's features/use-cases (Discover phase).
 * REAL: asks Opus to enumerate them. STUB: returns the 6 seeded features.
 */
async function discover(
  project: Pick<Project, 'name' | 'targetUrl' | 'requiresAuth'>,
  notify?: NoticeSink,
): Promise<DiscoveredItem[]> {
  if (!config.hasAnthropic) return STUB_KNOWLEDGE.map((k) => ({ ...k }))

  try {
    const user =
      `Target app: ${project.name}\nURL: ${project.targetUrl}\n` +
      `${project.requiresAuth ? 'The app requires authentication.\n' : ''}` +
      `Enumerate its user-facing features and key use-cases.`
    const out = await callTool(DISCOVER_SYSTEM, user, discoverTool, DiscoverSchema)
    return out.items.map((i) => ({
      kind: i.kind,
      title: i.title,
      detail: i.detail,
      included: i.included ?? true,
    }))
  } catch (err) {
    notify?.({
      level: 'warn',
      text: `Opus discovery failed (${(err as Error).message}); using offline stub.`,
    })
    return STUB_KNOWLEDGE.map((k) => ({ ...k }))
  }
}

/**
 * Generate Rubric-A-graded test cases from the included knowledge (Plan phase).
 * REAL: asks Opus to author + grade. STUB: shapes the 8 seeded cases.
 *
 * The second arg is the project (per the integrations.ts contract); the optional
 * third is a notice sink so a run can surface a fallback on its WS feed.
 */
async function generatePlan(
  knowledge: KnowledgeItem[],
  project?: Pick<Project, 'name' | 'targetUrl'>,
  notify?: NoticeSink,
): Promise<GeneratedCase[]> {
  const included = knowledge.filter((k) => k.included)
  if (included.length === 0) return []
  if (!config.hasAnthropic) return shapeStubCases(knowledge)

  try {
    const header = project
      ? `Project: ${project.name}\nTarget URL: ${project.targetUrl}\n\n`
      : ''
    const user =
      `${header}Included features and use-cases:\n${knowledgeBlock(knowledge)}\n\n` +
      `Author one coherent, executable test case per important scenario ` +
      `(happy path, edge cases, and error/empty states). Grade each with Rubric A.`
    const out = await callTool(GENERATE_SYSTEM, user, generateTool, GenerateSchema)
    return out.cases.map((c) => ({
      title: c.title,
      steps: c.steps,
      acceptance: c.acceptance,
      priority: c.priority as Priority,
      assignee: { type: c.assigneeType, name: c.assigneeName },
      expectedOutcome: c.expectedOutcome,
      rubricScore: c.rubricScore,
    }))
  } catch (err) {
    notify?.({
      level: 'warn',
      text: `Opus generation failed (${(err as Error).message}); using offline stub.`,
    })
    return shapeStubCases(knowledge)
  }
}

/**
 * Stub plan: the 8 seeded cases, but only for knowledge that's still included.
 * The newsletter case (TC-05) is gated on the "Newsletter signup" item, mirroring
 * the seed where that item ships excluded by default.
 */
function shapeStubCases(knowledge: KnowledgeItem[]): GeneratedCase[] {
  const newsletterIncluded = knowledge.some(
    (k) => k.title.toLowerCase().includes('newsletter') && k.included,
  )
  return STUB_CASES.filter((c) => {
    const isNewsletter = c.title.toLowerCase().includes('newsletter')
    return isNewsletter ? newsletterIncluded : true
  }).map((c) => ({ ...c }))
}

/**
 * Choose the single next browser action for a running case (Test phase).
 * REAL: asks Opus given the observation. STUB: walks the steps deterministically
 * then emits a terminal assert/escalate. Always returns a stamped AgentAction.
 */
async function nextAction(
  testCase: TestCase,
  observation: Observation,
  notify?: NoticeSink,
): Promise<AgentAction> {
  const at = observation.elapsed ?? observation.stepIndex * 2
  if (!config.hasAnthropic) return stubNextAction(testCase, observation)

  try {
    const user =
      `${caseBlock(testCase)}\n\nObservation:\n` +
      `  next step index: ${observation.stepIndex} of ${testCase.steps.length}\n` +
      `  current url: ${observation.url ?? 'unknown'}\n` +
      `  page state: ${observation.pageText ?? 'unknown'}\n` +
      `${observation.lastActionFailed ? `  last action failed: ${observation.note ?? 'unspecified'}\n` : ''}` +
      `\nChoose the single next action.`
    const out = await callTool(ACTION_SYSTEM, user, actionTool, ActionSchema)
    return { kind: out.kind, detail: out.detail, at }
  } catch (err) {
    notify?.({
      level: 'warn',
      text: `Opus action selection failed (${(err as Error).message}); using offline stub.`,
    })
    return stubNextAction(testCase, observation)
  }
}

/**
 * Adjudicate a completed run against Rubric B (Test phase).
 * REAL: asks Opus to grade its own run from the transcript. STUB: maps the case's
 * expectedOutcome to a verdict (needs_human → escalate; else pass/fail).
 *
 * Enforces the escalation invariant defensively: a sub-0.8 pass/fail returned by
 * the model is converted to an escalation — the agent never records a low-
 * confidence verdict (rubric.md Rubric B).
 */
async function adjudicate(
  testCase: TestCase,
  transcript: AgentAction[],
  notify?: NoticeSink,
): Promise<Verdict> {
  if (!config.hasAnthropic) return stubAdjudicate(testCase)

  try {
    const log = transcript
      .map((a) => `  [${a.at}s] ${a.kind}: ${a.detail}`)
      .join('\n')
    const user =
      `${caseBlock(testCase)}\n\nRun transcript:\n${log || '  (no actions recorded)'}\n\n` +
      `Grade this run against Rubric B and record the verdict.`
    const out = await callTool(ADJUDICATE_SYSTEM, user, verdictTool, VerdictSchema)

    // Invariant: never record a low-confidence pass/fail — escalate instead.
    if (out.verdict !== 'escalate' && out.confidence < 0.8) {
      return {
        verdict: 'escalate',
        confidence: out.confidence,
        escalationReason: 'low_confidence',
        reasons: out.reasons,
        humanBrief:
          out.humanBrief ??
          `Confidence ${out.confidence.toFixed(2)} is below the 0.8 bar for ` +
            `"${testCase.title}". Relaying to a human to confirm the verdict.`,
      }
    }

    const verdict: Verdict = {
      verdict: out.verdict,
      confidence: out.confidence,
      reasons: out.reasons,
    }
    if (out.humanBrief) verdict.humanBrief = out.humanBrief
    if (out.verdict === 'escalate') {
      verdict.escalationReason =
        out.escalationReason ??
        (out.confidence < 0.8 ? 'low_confidence' : 'judgment_call')
      if (!verdict.humanBrief) {
        verdict.humanBrief = `Escalating "${testCase.title}" — a human should confirm the result.`
      }
    }
    return verdict
  } catch (err) {
    notify?.({
      level: 'warn',
      text: `Opus adjudication failed (${(err as Error).message}); using offline stub.`,
    })
    return stubAdjudicate(testCase)
  }
}

/** The single typed Opus service module other lanes import. */
export const opus = {
  discover,
  generatePlan,
  nextAction,
  adjudicate,
  /** true when running against the real model; false → deterministic stub. */
  isLive: config.hasAnthropic,
}

export type OpusService = typeof opus

// Named exports too, so `import { discover, generatePlan } from '../opus/index.ts'`
// works alongside the `opus` namespace and the integrations.ts dynamic import.
export { discover, generatePlan, nextAction, adjudicate }
