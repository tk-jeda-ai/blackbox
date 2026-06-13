# BlackBox — Rubrics

Two rubrics the model grades against, plus the platform's self-test definition. These make
"done" verifiable by the model with no human in the loop.

---

## Rubric A — Test case quality (graded after generation, before execution)

Opus grades each generated case; weak cases are regenerated. Returns
`{ "pass": boolean, "failedGates": string[], "reasons": string[], "score": 0-100 }`.

**Hard gates (any failure → regenerate):**
1. **Schema-valid** — matches the test-case schema (id, title, preconditions, steps[], acceptanceCriteria[], priority).
2. **Executable steps** — each step is a concrete, unambiguous browser action (no vague "verify it works").
3. **Checkable acceptance criteria** — ≥1 objectively verifiable expected result per case.
4. **In-scope** — tests the feature/changes described in the brief, not unrelated surface area.
5. **Safe** — no destructive/irreversible/policy-violating actions against the target app unless explicitly allowed.

**Soft gates (shape quality):**
6. **Coverage** — the set spans happy path, edge cases, and error/empty states.
7. **Independence** — cases don't rely on each other's side effects unless explicitly ordered.
8. **Right-sized** — one coherent scenario per case, ≤ ~8 steps.

Target batch average `score` ≥ 80 to proceed.

---

## Rubric B — Result trust & escalation policy (graded after each agent run)

The agent grades its OWN run to decide: record a confident result, or **relay to a human**.
Returns `{ "verdict": "pass" | "fail" | "escalate", "confidence": 0-1, "reasons": string[], "humanBrief": string }`.

**Record a pass/fail ONLY if ALL hold:**
1. Acceptance criteria unambiguously met or unmet (observed page state clearly maps to criteria).
2. Evidence captured (screenshot / DOM state backs the verdict).
3. Confidence ≥ 0.8.
4. No blocker — all steps completed (not stopped by auth wall, CAPTCHA, missing element, broken flow).

**Escalate to a human (relay) if ANY hold:**
5. Judgment call — correctness depends on subjective/visual/brand judgment the agent shouldn't decide alone.
6. Ambiguity — the UI/result is unclear or contradicts the case's expectation unexplained.
7. Blocked — agent cannot proceed (auth, CAPTCHA, element not found, environment error).
8. Low confidence — below 0.8.

On escalation, the agent MUST produce a clear `humanBrief`: what it tried, where it stopped, what
the human should check, plus a screenshot. **A guessed verdict on a case that should have escalated
is the single worst failure mode — when in doubt, escalate.**

---

## Self-test (the platform's own "done" signal)

BlackBox ships with a test suite it runs against itself + a seeded sample target app, asserting:
- generation produces schema-valid cases that pass Rubric A (batch avg ≥ 80),
- an agent run against a known-good case yields a confident `pass`,
- an agent run against a deliberately ambiguous/blocked case yields `escalate` (not a guessed verdict),
- the live URL responds.

CI fails if any of these break. This is the verifiable, human-free definition of done the
orchestration is graded on.
