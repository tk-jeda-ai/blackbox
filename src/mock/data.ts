// ─────────────────────────────────────────────────────────────────────────────
// BlackBox — single mock data source.
//
// This is the ONLY place dummy data lives. The app reads everything through the
// store (src/lib/store.tsx), which today returns this in-memory data. To go to
// production, swap the store's bodies for real API calls — the UI and these types
// stay exactly the same.
// ─────────────────────────────────────────────────────────────────────────────

import { fakeScreenshot } from './screenshots'

// ── Domain types ─────────────────────────────────────────────────────────────

export type AssigneeType = 'ai' | 'human'

export interface Assignee {
  type: AssigneeType
  name: string
}

export type CaseStatus =
  | 'queued'
  | 'running'
  | 'pass'
  | 'fail'
  | 'needs_human'
  | 'manual'

export type Priority = 'high' | 'medium' | 'low'

export type EscalationReason = 'low_confidence' | 'blocked' | 'judgment_call'

export type AgentActionKind = 'navigate' | 'click' | 'type' | 'assert' | 'screenshot' | 'escalate'

export interface AgentAction {
  kind: AgentActionKind
  detail: string
  /** offset in seconds from run start — purely for display */
  at: number
}

export interface Project {
  id: string
  name: string
  targetUrl: string
  createdAt: string
  seeded?: boolean
  /** short summary of the most recent run, shown on the home cards */
  lastRun?: string
}

export interface KnowledgeItem {
  id: string
  kind: 'feature' | 'usecase'
  title: string
  detail: string
  included: boolean
}

export interface TestCase {
  id: string
  projectId: string
  title: string
  steps: string[]
  acceptance: string[]
  priority: Priority
  assignee: Assignee
  status: CaseStatus
  /**
   * The CURRENT verdict confidence shown on the board. For an AI-decided case
   * this is the agent's confidence; for a human-resolved relay it stays at the
   * agent's original confidence (the human verdict is sourced separately via
   * `resolvedBy`), so we never mislabel a human call as "Agent @100%".
   */
  confidence?: number
  /**
   * Who produced the terminal verdict. Absent (or 'ai') means the agent decided;
   * 'human' means a person resolved an escalation. Lets the assignee chip / report
   * read "Resolved by human" instead of claiming an agent verdict.
   */
  resolvedBy?: 'ai' | 'human'
  /**
   * The agent's own confidence at the moment it escalated, preserved when a human
   * later resolves the case. Surfaced as context ("agent was @42%") next to the
   * human verdict.
   */
  agentConfidence?: number
  reasons?: string[]
  humanBrief?: string
  escalationReason?: EscalationReason
  screenshot?: string
  actions?: AgentAction[]
  /**
   * Mock-only: what a faked agent run should resolve this case to. Drives the
   * deterministic "Run AI agents" animation. Never sent to a real backend.
   */
  expectedOutcome?: 'pass' | 'fail' | 'needs_human'
  /**
   * Mock-only marker: a case the agent ran but could not earn a verdict on (e.g.
   * a freshly authored case with no authored expectedOutcome). The verdict layer
   * must not paint this green — it's an honest "no verdict earned" state.
   */
  unverified?: boolean
}

export interface AuditEvent {
  id: string
  ts: string
  kind: 'generated' | 'assigned' | 'ran' | 'passed' | 'failed' | 'escalated' | 'resolved' | 'created' | 'updated'
  caseId?: string
  text: string
}

// ── Discovery stream (faked) ─────────────────────────────────────────────────

export const discoveryLog: string[] = [
  'GET / — home page (200)',
  'Parsing navigation: Shop, Cart, Account, Support',
  'GET /products — product listing (200)',
  'GET /products/aurora-lamp — product detail (200)',
  'Detected "Add to cart" control',
  'GET /cart — cart page (200)',
  'Detected promo-code input on cart',
  'GET /checkout — checkout form (200)',
  'Detected fields: email, address, card',
  'GET /account/login — login form (200)',
  'GET /search?q=lamp — search results (200)',
  'Detected newsletter signup in footer',
  'Discovery complete — 6 features identified',
]

export function seedKnowledge(): KnowledgeItem[] {
  return [
    { id: 'k1', kind: 'feature', title: 'Product catalog & detail', detail: 'Browse listing, open a product, view price and description.', included: true },
    { id: 'k2', kind: 'feature', title: 'Cart & quantity management', detail: 'Add/remove items, change quantity, see running total.', included: true },
    { id: 'k3', kind: 'usecase', title: 'Checkout & payment', detail: 'Enter email + shipping + card, place an order, see confirmation.', included: true },
    { id: 'k4', kind: 'feature', title: 'Promo codes', detail: 'Apply a discount code on the cart; valid and invalid handling.', included: true },
    { id: 'k5', kind: 'feature', title: 'Search', detail: 'Search products by keyword and view relevant results.', included: true },
    { id: 'k6', kind: 'usecase', title: 'Newsletter signup', detail: 'Footer email capture with a confirmation message.', included: false },
  ]
}

// ── Seeded project + its full board ──────────────────────────────────────────

const SEED_PROJECT_ID = 'demo-store'

export function seedProjects(): Project[] {
  return [
    {
      id: SEED_PROJECT_ID,
      name: 'Demo Store — checkout revamp',
      targetUrl: 'https://app.demo.store',
      createdAt: '2026-06-12T09:00:00Z',
      seeded: true,
      lastRun: 'Plan ready · 7 AI · 1 manual',
    },
    {
      id: 'acme-docs',
      name: 'Acme Docs portal',
      targetUrl: 'https://docs.acme.test',
      createdAt: '2026-06-10T14:30:00Z',
      lastRun: '8 passed · 0 failed',
    },
    {
      id: 'flights',
      name: 'SkyHop booking flow',
      targetUrl: 'https://book.skyhop.test',
      createdAt: '2026-06-08T11:15:00Z',
      lastRun: 'No runs yet',
    },
  ]
}

export const seededProjectId = SEED_PROJECT_ID

const sc = fakeScreenshot

export function seedCases(): TestCase[] {
  return [
    {
      id: 'TC-01',
      projectId: SEED_PROJECT_ID,
      title: 'Add a product to the cart',
      priority: 'high',
      assignee: { type: 'ai', name: 'Agent Atlas' },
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
      projectId: SEED_PROJECT_ID,
      title: 'Complete checkout with a valid card',
      priority: 'high',
      assignee: { type: 'ai', name: 'Agent Atlas' },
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
      projectId: SEED_PROJECT_ID,
      title: 'Empty cart shows an empty state',
      priority: 'low',
      assignee: { type: 'ai', name: 'Agent Beacon' },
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
      projectId: SEED_PROJECT_ID,
      title: 'Applying an invalid promo code shows an error',
      priority: 'medium',
      assignee: { type: 'ai', name: 'Agent Beacon' },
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
      id: 'TC-06',
      projectId: SEED_PROJECT_ID,
      title: 'Search returns relevant results for "lamp"',
      priority: 'medium',
      assignee: { type: 'ai', name: 'Agent Beacon' },
      status: 'queued',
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
      confidence: 0.93,
      reasons: ['3 results returned', 'Top result "Aurora desk lamp" matched the query'],
      screenshot: sc('Search results for "lamp"', 'success'),
    },
    // TC-05 sits EARLY among the queued AI cases (right after TC-06) so the very
    // first "Run AI agents" streams the escalation within the first case or two.
    // It starts 'queued' — the live run reaches its decision point and PAUSES,
    // surfacing the relay during the run rather than pre-asserting it in the seed.
    // `confidence` is intentionally undefined here; the engine derives the ~0.42
    // target for the pause from `expectedOutcome === 'needs_human'`.
    {
      id: 'TC-05',
      projectId: SEED_PROJECT_ID,
      title: 'Newsletter confirmation message is clear and on-brand',
      priority: 'medium',
      assignee: { type: 'ai', name: 'Agent Atlas' },
      status: 'queued',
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
      id: 'TC-07',
      projectId: SEED_PROJECT_ID,
      title: 'Checkout form rejects an invalid card number',
      priority: 'high',
      assignee: { type: 'ai', name: 'Agent Atlas' },
      status: 'queued',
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
      confidence: 0.9,
      reasons: ['Inline "invalid card number" error shown', 'Stayed on /checkout — order not placed'],
      screenshot: sc('Invalid card — inline error', 'success'),
    },
    {
      id: 'TC-08',
      projectId: SEED_PROJECT_ID,
      title: 'Mobile navigation drawer opens and is usable',
      priority: 'low',
      assignee: { type: 'human', name: 'Priya N.' },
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
}

export function seedAudit(): AuditEvent[] {
  // NOTE: TC-05 is no longer pre-asserted as escalated here — it is now a 'queued'
  // case whose escalation happens LIVE during the first "Run AI agents". The
  // engine emits the 'escalated' (and later 'resolved') events at run time.
  return [
    { id: 'a1', ts: '2026-06-12T09:01:10Z', kind: 'created', text: 'Project created and pointed at app.demo.store' },
    { id: 'a2', ts: '2026-06-12T09:04:32Z', kind: 'generated', text: 'Discovery found 6 features; 8 test cases generated (Rubric A avg 87)' },
    { id: 'a3', ts: '2026-06-12T09:05:00Z', kind: 'assigned', caseId: 'TC-08', text: 'TC-08 assigned to Priya N. (human)' },
    { id: 'a4', ts: '2026-06-12T09:10:21Z', kind: 'ran', caseId: 'TC-01', text: 'Agent Atlas ran TC-01' },
    { id: 'a5', ts: '2026-06-12T09:10:48Z', kind: 'passed', caseId: 'TC-01', text: 'TC-01 passed (confidence 0.97)' },
    { id: 'a6', ts: '2026-06-12T09:12:03Z', kind: 'failed', caseId: 'TC-04', text: 'TC-04 failed — invalid promo code applied a discount (confidence 0.88)' },
  ]
}
