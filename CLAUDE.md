# BlackBox — Build Brief & Conventions

> A hybrid QA platform where **AI agents and human testers share one board.** Feed it a
> product (URL + what changed), and Opus 4.8 generates a test plan → test cases. A lead
> assigns each case to an AI agent or a human. AI agents execute cases in a real browser
> (Cloudflare Browser Rendering + Playwright) and mark pass/fail with evidence. When an
> agent **can't confidently complete a case, it escalates and relays it to a human** with
> full context. Humans resolve from the same grid. Output: a trustworthy report + audit trail.

This file is the contract for the build, and `rubric.md` is the self-grader — both live in
this public repo. The detailed working specs (scope, architecture, milestones, prototype) live
in the private planning workspace at `../planning/` (`SCOPE.md` is authoritative for what's
in/out, plus `ARCHITECTURE.md`, `TASKS.md`, `PROTOTYPE.md`); read them before writing code. Build
milestone-by-milestone (see `../planning/TASKS.md`); after each milestone, run the verification
step. Do not advance with a failing verification.

The flow is **Discover → Plan → Test**: Opus first explores the target app and lists its
features/use-cases, the user edits that list, then the test plan is generated from it (a doc
upload is a SHOULD alternate source).

## Who it's for & the problem
QA teams are stuck between slow/expensive manual testing and brittle automated scripts that
can't handle judgment calls. BlackBox lets AI agents do the high-volume mechanical testing
autonomously, while **gracefully handing judgment-call and blocked cases to a human** — all on
one shared board. The agent knowing *when to ask for help* is the core idea and the demo's
money shot.

## Definition of done (demo MVP)
1. Public live URL that responds (Cloudflare).
2. Create a project + URL → Opus discovers features/use-cases → user edits the list → Opus generates a test plan + structured cases.
3. Grid/board view: status · test case · assignee (AI agent / human) · result+confidence · proof.
4. Assign a case to an AI agent or a human.
5. AI agent executes ≥3 cases in a real browser; statuses flip live (queued→running→pass/fail) with screenshots.
6. One agent→human **relay**: low-confidence/blocked case escalates with a handoff brief + screenshot; a human resolves it inline.
7. Report + audit trail.
8. Self-test suite proves the generate→execute→adjudicate→escalate loop (meta-verification).
9. `session-log.md` exported and committed; orchestration writeup links brief + rubric + workflow.

## Stack (locked — see ARCHITECTURE.md for detail)
- Cloudflare Workers (Hono API) + static assets for the React SPA (Vite).
- Cloudflare Agents SDK (`agents`) — one `TestRunAgent` Durable Object per run for orchestration + live WebSocket updates (`useAgent()` on the client).
- Cloudflare Browser Rendering + `@cloudflare/playwright` for agent browser execution.
- Cloudflare D1 (SQLite) — canonical store: projects, test_cases, runs, results, audit_events.
- Anthropic `claude-opus-4-8` via API for generation, agent action selection, and adjudication.
- Wrangler for dev/deploy. TypeScript throughout.

## Hard constraints / guardrails
- **Browser Rendering needs the Workers Paid plan** (free tier = 3 sessions / 10 min per day). Conserve: ONE browser, one page per case; always `close()` in `finally`.
- Keep test cases short (≤ ~8 steps) — session keep-alive caps at 10 min, and each step costs an Opus call.
- The escalation rule (rubric.md, Rubric B) is sacred: **when confidence is low or the agent is blocked, escalate — never guess a verdict.**
- DQ guardrails: not a dashboard-as-main-feature (the product is the agent execution + relay workflow); no image/camera analysis; no chatbot; no basic RAG. All demo code in this public repo; only show what's built during the event.
- **Security (non-negotiable):** the repo is public — NO real credentials, customer data, or company IP anywhere in it. Demo runs only against the seeded sample app with throwaway creds. Credentials entered at runtime are encrypted at rest (Secrets Store or AES-in-D1), never committed/logged/returned to the client. See `SCOPE.md` Security.

## Coding conventions
- TypeScript, strict mode. Small modules. No dead code.
- Secrets (`ANTHROPIC_API_KEY`) via Wrangler secrets / `.dev.vars` — never commit them.
- Every milestone ships behind a working `wrangler dev` and an updated deploy.
- Write the self-test suite as you go, not at the end — it IS the definition of done.
- Prefer Playwright role/text/test-id selectors over brittle CSS.
- Keep the grid UI clean and legible (see the agreed prototype): status pills, AI/human assignee chips, live updates, amber "needs human" relay rows.
