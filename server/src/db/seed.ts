// ─────────────────────────────────────────────────────────────────────────────
// Seed — idempotent first-boot population that MIRRORS the frontend mock at
// src/mock/data.ts: the 'demo-store' project, its 6 knowledge items, 8 test
// cases (TC-01..TC-08 with identical titles/steps/acceptance/assignees/outcomes),
// and the seed audit trail.
//
// One deliberate divergence from the mock, per the backend contract: the seeded
// project's target_url points at the locally-served sample store
// (http://localhost:8787/sample/) so the agent lane can drive a real browser.
// The case step strings keep the mock's literal text verbatim.
// ─────────────────────────────────────────────────────────────────────────────

import { get, run, tx } from './index.ts'
import type {
  AgentAction,
  AuditEvent,
  CaseStatus,
  EscalationReason,
  KnowledgeItem,
  Priority,
} from '@shared/types.ts'

const SEED_PROJECT_ID = 'demo-store'
const SAMPLE_URL = 'http://localhost:8787/sample/'

/**
 * Tiny self-contained screenshot placeholder: a labeled SVG as a data-URL. Stands
 * in for the frontend's fakeScreenshot() so seeded cases carry visible evidence
 * without depending on the frontend's (untracked) screenshots helper.
 */
type Tone = 'success' | 'error' | 'warning' | 'neutral'
function sc(label: string, tone: Tone): string {
  const bg: Record<Tone, string> = {
    success: '#0f291d',
    error: '#2c1416',
    warning: '#2b2410',
    neutral: '#1a1d24',
  }
  const fg: Record<Tone, string> = {
    success: '#4ade80',
    error: '#f87171',
    warning: '#fbbf24',
    neutral: '#94a3b8',
  }
  const safe = label.replace(/[<>&]/g, (c) =>
    c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&amp;',
  )
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360"><rect width="640" height="360" fill="${bg[tone]}"/><rect x="16" y="16" width="608" height="328" rx="10" fill="none" stroke="${fg[tone]}" stroke-opacity="0.35"/><circle cx="44" cy="48" r="6" fill="${fg[tone]}"/><text x="64" y="54" font-family="ui-monospace,monospace" font-size="16" fill="${fg[tone]}">evidence</text><text x="40" y="190" font-family="ui-sans-serif,system-ui" font-size="22" fill="#e2e8f0">${safe}</text></svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

interface SeedCase {
  id: string
  title: string
  priority: Priority
  assigneeType: 'ai' | 'human'
  assigneeName: string
  status: CaseStatus
  confidence?: number
  expectedOutcome?: 'pass' | 'fail' | 'needs_human'
  escalationReason?: EscalationReason
  steps: string[]
  acceptance: string[]
  reasons: string[]
  humanBrief?: string
  screenshot?: string
  actions?: AgentAction[]
}

const KNOWLEDGE: KnowledgeItem[] = [
  { id: 'k1', kind: 'feature', title: 'Product catalog & detail', detail: 'Browse listing, open a product, view price and description.', included: true },
  { id: 'k2', kind: 'feature', title: 'Cart & quantity management', detail: 'Add/remove items, change quantity, see running total.', included: true },
  { id: 'k3', kind: 'usecase', title: 'Checkout & payment', detail: 'Enter email + shipping + card, place an order, see confirmation.', included: true },
  { id: 'k4', kind: 'feature', title: 'Promo codes', detail: 'Apply a discount code on the cart; valid and invalid handling.', included: true },
  { id: 'k5', kind: 'feature', title: 'Search', detail: 'Search products by keyword and view relevant results.', included: true },
  { id: 'k6', kind: 'usecase', title: 'Newsletter signup', detail: 'Footer email capture with a confirmation message.', included: false },
]

const CASES: SeedCase[] = [
  {
    id: 'TC-01',
    title: 'Add a product to the cart',
    priority: 'high',
    assigneeType: 'ai',
    assigneeName: 'Agent Atlas',
    status: 'pass',
    confidence: 0.97,
    expectedOutcome: 'pass',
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
    reasons: ['Cart badge updated to 1', 'Line item and price matched the product page'],
    screenshot: sc('Cart shows 1 item — Aurora desk lamp', 'success'),
    actions: [
      { kind: 'navigate', detail: '/products', at: 0 },
      { kind: 'click', detail: 'Product card "Aurora desk lamp"', at: 2 },
      { kind: 'click', detail: 'Button "Add to cart"', at: 4 },
      { kind: 'navigate', detail: '/cart', at: 5 },
      { kind: 'assert', detail: 'Cart count == 1 ✓', at: 6 },
      { kind: 'screenshot', detail: 'cart.png', at: 7 },
    ],
  },
  {
    id: 'TC-02',
    title: 'Complete checkout with a valid card',
    priority: 'high',
    assigneeType: 'ai',
    assigneeName: 'Agent Atlas',
    status: 'pass',
    confidence: 0.91,
    expectedOutcome: 'pass',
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
    reasons: ['Reached /checkout/success', 'Confirmation #DS-10293 rendered'],
    screenshot: sc('Order confirmed — #DS-10293', 'success'),
    actions: [
      { kind: 'navigate', detail: '/checkout', at: 0 },
      { kind: 'type', detail: 'email = qa@demo.test', at: 2 },
      { kind: 'type', detail: 'card = 4242 4242 4242 4242', at: 4 },
      { kind: 'click', detail: 'Button "Place order"', at: 6 },
      { kind: 'assert', detail: 'URL contains /success ✓', at: 8 },
    ],
  },
  {
    id: 'TC-03',
    title: 'Empty cart shows an empty state',
    priority: 'low',
    assigneeType: 'ai',
    assigneeName: 'Agent Beacon',
    status: 'pass',
    confidence: 0.99,
    expectedOutcome: 'pass',
    steps: [
      'Navigate to the cart with no items',
      'Observe the cart page',
    ],
    acceptance: [
      'An empty-cart message is shown',
      '"Continue shopping" link is present',
    ],
    reasons: ['Empty-state copy present', 'Continue shopping link found'],
    screenshot: sc('Your cart is empty', 'neutral'),
  },
  {
    id: 'TC-04',
    title: 'Applying an invalid promo code shows an error',
    priority: 'medium',
    assigneeType: 'ai',
    assigneeName: 'Agent Beacon',
    status: 'fail',
    confidence: 0.88,
    expectedOutcome: 'fail',
    steps: [
      'Add a product to the cart',
      'Enter promo code "NOTREAL99"',
      'Click "Apply"',
    ],
    acceptance: [
      'An inline error explains the code is invalid',
      'The cart total is unchanged',
    ],
    reasons: [
      'No error message appeared after applying an invalid code',
      'Cart total silently dropped by 10% — discount applied for a non-existent code',
    ],
    screenshot: sc('Total changed with no validation — bug', 'error'),
    actions: [
      { kind: 'navigate', detail: '/cart', at: 0 },
      { kind: 'type', detail: 'promo = NOTREAL99', at: 2 },
      { kind: 'click', detail: 'Button "Apply"', at: 3 },
      { kind: 'assert', detail: 'Expected error message — NOT found ✗', at: 5 },
    ],
  },
  {
    id: 'TC-05',
    title: 'Newsletter confirmation message is clear and on-brand',
    priority: 'medium',
    assigneeType: 'ai',
    assigneeName: 'Agent Atlas',
    status: 'needs_human',
    confidence: 0.42,
    expectedOutcome: 'needs_human',
    escalationReason: 'judgment_call',
    steps: [
      'Scroll to the footer newsletter form',
      'Enter "qa@demo.test" and submit',
      'Observe the confirmation state',
    ],
    acceptance: [
      'A confirmation message appears',
      'The message is clear, friendly, and consistent with the brand voice',
    ],
    humanBrief:
      'I submitted the newsletter form and a banner appeared reading "Done." — the form did accept the email (network succeeded), so it is not technically broken. But whether "Done." is clear enough and on-brand is a copy/brand judgment I should not score on my own. Please confirm: is this confirmation acceptable, or should it be rejected for unclear/off-brand copy?',
    reasons: [
      'Submission succeeded — not a functional failure',
      'Acceptance criterion #2 is subjective (brand voice) — confidence 0.42',
    ],
    screenshot: sc('Confirmation reads only: "Done."', 'warning'),
    actions: [
      { kind: 'navigate', detail: '/ (footer)', at: 0 },
      { kind: 'type', detail: 'email = qa@demo.test', at: 2 },
      { kind: 'click', detail: 'Button "Subscribe"', at: 3 },
      { kind: 'assert', detail: 'Banner appeared, text = "Done." — ambiguous', at: 5 },
      { kind: 'escalate', detail: 'Confidence 0.42 < 0.8 → relay to human', at: 6 },
    ],
  },
  {
    id: 'TC-06',
    title: 'Search returns relevant results for "lamp"',
    priority: 'medium',
    assigneeType: 'ai',
    assigneeName: 'Agent Beacon',
    status: 'queued',
    confidence: 0.93,
    expectedOutcome: 'pass',
    steps: [
      'Open the search box',
      'Type "lamp" and submit',
      'Inspect the result list',
    ],
    acceptance: [
      'At least one result is returned',
      'Top result title contains "lamp"',
    ],
    reasons: ['3 results returned', 'Top result "Aurora desk lamp" matched the query'],
    screenshot: sc('Search results for "lamp"', 'success'),
  },
  {
    id: 'TC-07',
    title: 'Checkout form rejects an invalid card number',
    priority: 'high',
    assigneeType: 'ai',
    assigneeName: 'Agent Atlas',
    status: 'queued',
    confidence: 0.9,
    expectedOutcome: 'pass',
    steps: [
      'Go to checkout with an item in the cart',
      'Enter card number "1111 1111 1111 1111"',
      'Attempt to place the order',
    ],
    acceptance: [
      'An inline validation error is shown for the card field',
      'The order is not placed',
    ],
    reasons: ['Inline "invalid card number" error shown', 'Stayed on /checkout — order not placed'],
    screenshot: sc('Invalid card — inline error', 'success'),
  },
  {
    id: 'TC-08',
    title: 'Mobile navigation drawer opens and is usable',
    priority: 'low',
    assigneeType: 'human',
    assigneeName: 'Priya N.',
    status: 'manual',
    steps: [
      'Open the site at a 390px viewport',
      'Tap the hamburger menu',
      'Tap through to a category',
    ],
    acceptance: [
      'The drawer opens and traps focus',
      'Category navigation works by touch',
    ],
    reasons: [],
  },
]

const AUDIT: AuditEvent[] = [
  { id: 'a1', ts: '2026-06-12T09:01:10Z', kind: 'created', text: 'Project created and pointed at app.demo.store' },
  { id: 'a2', ts: '2026-06-12T09:04:32Z', kind: 'generated', text: 'Discovery found 6 features; 8 test cases generated (Rubric A avg 87)' },
  { id: 'a3', ts: '2026-06-12T09:05:00Z', kind: 'assigned', caseId: 'TC-08', text: 'TC-08 assigned to Priya N. (human)' },
  { id: 'a4', ts: '2026-06-12T09:10:21Z', kind: 'ran', caseId: 'TC-01', text: 'Agent Atlas ran TC-01' },
  { id: 'a5', ts: '2026-06-12T09:10:48Z', kind: 'passed', caseId: 'TC-01', text: 'TC-01 passed (confidence 0.97)' },
  { id: 'a6', ts: '2026-06-12T09:12:03Z', kind: 'failed', caseId: 'TC-04', text: 'TC-04 failed — invalid promo code applied a discount (confidence 0.88)' },
  { id: 'a7', ts: '2026-06-12T09:13:30Z', kind: 'escalated', caseId: 'TC-05', text: 'TC-05 escalated to a human — judgment call on confirmation copy (confidence 0.42)' },
]

/**
 * Seed the database. Idempotent: keyed on the presence of the demo-store project,
 * so repeated boots leave existing data untouched.
 */
export function seedIfEmpty(): void {
  const existing = get<{ id: string }>('SELECT id FROM projects WHERE id = ?', [
    SEED_PROJECT_ID,
  ])
  if (existing) return

  tx(() => {
    run(
      `INSERT INTO projects (id, name, target_url, created_at, seeded, requires_auth)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        SEED_PROJECT_ID,
        'Demo Store — checkout revamp',
        SAMPLE_URL,
        '2026-06-12T09:00:00Z',
        1,
        0,
      ],
    )

    for (const k of KNOWLEDGE) {
      run(
        `INSERT INTO knowledge_items (id, project_id, kind, title, detail, included)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [k.id, SEED_PROJECT_ID, k.kind, k.title, k.detail, k.included ? 1 : 0],
      )
    }

    CASES.forEach((c, idx) => {
      run(
        `INSERT INTO test_cases
          (id, project_id, title, steps_json, acceptance_json, priority,
           assignee_type, assignee_name, status, confidence, reasons_json,
           human_brief, escalation_reason, screenshot, actions_json,
           expected_outcome, position)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          c.id,
          SEED_PROJECT_ID,
          c.title,
          JSON.stringify(c.steps),
          JSON.stringify(c.acceptance),
          c.priority,
          c.assigneeType,
          c.assigneeName,
          c.status,
          c.confidence ?? null,
          JSON.stringify(c.reasons ?? []),
          c.humanBrief ?? null,
          c.escalationReason ?? null,
          c.screenshot ?? null,
          JSON.stringify(c.actions ?? []),
          c.expectedOutcome ?? null,
          idx,
        ],
      )
    })

    for (const a of AUDIT) {
      run(
        `INSERT INTO audit_events (id, project_id, ts, kind, case_id, text)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [a.id, SEED_PROJECT_ID, a.ts, a.kind, a.caseId ?? null, a.text],
      )
    }
  })

  console.log('[seed] demo-store seeded (6 knowledge, 8 cases, 7 audit events)')
}
