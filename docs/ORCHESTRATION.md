# Orchestration (writeup for judges)

> Fill in the bracketed bits during/after the build. This is the submission's orchestration writeup.

## Strategy
We directed Claude with a fixed contract and a verify-gated loop, so "done" is checkable by the
model rather than asserted by us:

- **`CLAUDE.md`** — the build contract: brief, locked stack, guardrails, and the definition of done.
- **`rubric.md`** — two rubrics the model grades against:
  - Rubric A (test-case quality) — generated cases are auto-graded and regenerated until they pass.
  - Rubric B (result trust & escalation) — after each run the agent grades its own result and either
    records a confident pass/fail or **escalates to a human** with a handoff brief.
- **Milestone loop** — Claude builds one milestone, runs that milestone's verification, and only
  advances on green (see the build plan).
- **Self-test suite** — the platform tests itself against a seeded sample app: generation quality,
  a known-good case → pass, a deliberately ambiguous/blocked case → escalate (not a guessed verdict),
  and the live URL responds. This is the human-free definition of done.

## How Claude verified its own work
[Describe a concrete moment: a self-test or rubric grade that failed, what Claude reported, and how
it fixed it before advancing. This is the "caught and fixed a failure on its own" beat.]

## Reproducibility
Another team could rerun this tomorrow on a new target: point at a URL, let discovery + generation
run, and the same rubric + self-test suite define done. [Link any workflow scripts here.]

## Artifacts
- Brief: `../CLAUDE.md`
- Rubrics: `../rubric.md`
- Workflow scripts: [paths, if any]
- Session log: `../session-log.md` (exported via `/export`)
