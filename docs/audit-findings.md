# BlackBox — Prototype Audit Backlog

> Synthesized from a six-specialist audit of the live prototype (`localhost:518x`):
> adversarial QA, novice user (Priya), expert SDET (Marcus), exec/skim-judge (Dana),
> accessibility (Sam, WCAG 2.2 AA), and PM completeness. Findings are **deduped** and
> **ranked by severity × frequency (reporter count) × demo-impact**.
>
> Tags: `[bug]` broken behavior · `[missing]` absent feature/action · `[a11y]` accessibility ·
> `[ux]` confusing/risky flow · `[polish]` cosmetic/nice-to-have.
>
> "Hit by" = number of the six reporters who independently flagged it.

---

## P0 — Demo-breakers / must-fix

### P0-1. `[bug]` Closing/leaving the Live Run Theater mid-pause bricks the run forever
- **Hit by:** 4 (adversarial, novice, expert, a11y) — highest-frequency P0.
- **Screen / file:** `src/screens/board/LiveRunTheater.tsx` (X/Esc only call `onOpenChange`) + `src/hooks/useRunEngine.ts` (cleanup `clear()` on unmount) + `src/screens/Board.tsx`.
- **Issue:** Closing the theater (or navigating away) while a case is `running`/paused unmounts the engine and kills timers. The active case is stuck "Running" forever, downstream cases stay "Queued", the header button freezes on "Running…", and the only recovery is reopening "Watch live" — with no on-board cue that anything is wrong. The single most natural newcomer reflex (X / Esc) silently freezes the demo.
- **Fix:** Lift run state out of the Board component into the store/a ref that survives route changes; on mount reconcile any orphaned `running` case back to `queued`/terminal; never leave a case `running` when the engine is torn down. Don't tear the engine down on theater-close.

### P0-2. `[bug]` Human resolutions are laundered into "Agent passed @ 100% confidence" (provenance erased)
- **Hit by:** 1 (expert) — but it directly violates the product's sacred thesis, so demo-impact is maximal.
- **Screen / file:** `src/hooks/useRunEngine.ts` `respond()` (L283–311, hardcodes `confidence: 1`) + `src/screens/board/CaseDetailSheet.tsx` header (L126–128) + `src/screens/Report.tsx` "By assignee" (L210–231).
- **Issue:** When a human resolves a 0.42-confidence escalation as pass, the case is recorded as `Passed · Agent Atlas · 100% conf.` — the agent's low confidence is overwritten, the assignee chip still shows the AI, and the report counts it under "AI agents executed autonomously." This manufactures false greens and erases provenance at the exact moment it matters. A skeptical judge breaks the whole trust story here.
- **Fix:** On human resolution, preserve the original agent confidence, set source/assignee to the resolving human, and render as "Human-resolved (agent was 0.42)" — never overwrite to agent@100%.

### P0-3. `[missing]` Human-assigned (Manual) cases have NO way to record a verdict from the grid
- **Hit by:** 4 (adversarial, novice, expert/PM via dead-end, PM) — flagged by everyone who touched the human side.
- **Screen / file:** `src/screens/board/CaseDetailSheet.tsx` (resolve UI gated on `escalated` / `status === 'needs_human'` only).
- **Issue:** Open TC-08 (assignee Priya, status `manual`): Steps/Criteria/Log/Proof tabs and zero pass/fail controls. A human assigned a case from the start cannot do their job. Directly breaks the DoD line "Humans resolve from the same grid" for the non-escalated human path — the human half of "one shared board" has no action surface.
- **Fix:** Add a "Record result: Pass / Fail + note" control to the detail sheet for any human-owned non-terminal case (`manual` and human-owned `queued`), not just escalated ones.

### P0-4. `[bug]` Every new/edited AI case auto-passes — the agent never actually adjudicates
- **Hit by:** 1 (expert) — but it's a credibility-killer for any skeptical buyer.
- **Screen / file:** `src/lib/store.tsx` `createCase` (L291 hardcodes `expectedOutcome: 'pass'`) → `src/hooks/useRunEngine.ts` (L174–175 verdict = `cur.expectedOutcome`).
- **Issue:** An author-created "IMPOSSIBLE: teleport user to Mars" case assigned to an agent runs and **Passes**. The verdict is predetermined seed data, not an evaluation; confidence climbs to 90%+ on every case regardless of outcome. The whole verdict layer is decoration.
- **Fix (demo-honest):** Don't default new AI cases to `pass`; derive an outcome and surface "unverified/mock" so the demo never claims a pass it didn't earn. Don't show a bare green Pass with no evidence/reasons/screenshot (P0-4 ⇄ P1-9).

### P0-5. `[bug]` The money shot (agent→human escalation) is unreachable on the seeded happy path
- **Hit by:** 1 (exec) — but it's THE contest-winning moment, so demo-impact is decisive.
- **Screen / file:** `src/screens/Board.tsx` `runAgents()` (L86, only queues `status==='queued'`); seed in `src/mock/data.ts` (TC-05 pre-set to `needs_human`).
- **Issue:** Clicking the seeded "Demo Store" → "Run AI agents" only runs TC-06/TC-07 (both pass). The judgment case TC-05 is pre-`needs_human`, so the live run never streams it. A 30-second judge sees two passes and bails, never witnessing an escalation — concluding "polished but ordinary dashboard." Time-to-wow is ~31s even when reachable.
- **Fix:** Seed the headline project so the very first "Run AI agents" includes the judgment case (leave TC-05 `queued` with `expectedOutcome:'needs_human'`) and order it early; OR auto-route the judge to a fresh-discovery run that hits the pause.

### P0-6. `[a11y]` Live Run Theater is a fake modal — no focus trap, focus leaks to background controls
- **Hit by:** 1 (a11y) — but it locks the keyboard/SR user out of DoD #5/#6, the demo centerpiece.
- **Screen / file:** `src/screens/board/LiveRunTheater.tsx` (hand-rolled `role="dialog" aria-modal="true"` on a Framer `motion.div`, L128–137).
- **Issue:** On open, focus stays on `BODY`; tabbing walks out to the topbar's "Toggle sidebar / theme" behind the modal. `aria-modal="true"` lies to the screen reader about background inertness. A keyboard/SR user cannot operate the live run or reach the HITL reply controls.
- **Fix:** Swap to the Radix `Dialog` primitive the other modals already use (traps focus, moves focus in, restores on close, marks siblings inert); move initial focus to Close/heading, restore to the trigger on close.

### P0-7. `[a11y]` Live status flips and the HITL pause never announce — the board is silent to a screen reader
- **Hit by:** 1 (a11y) — blocks the core "statuses flip live" + relay experience for SR users.
- **Screen / file:** `src/screens/Board.tsx` grid + `src/components/shared/StatusCounters.tsx` + `src/components/shared/StatusPill.tsx` + `src/screens/board/live/HumanInLoopPanel.tsx`.
- **Issue:** The only `aria-live` region on the board is the offscreen toaster. Pills mutate Queued→Running→Passed and counters count up with no announcement; the "Paused — needs your input" overlay has no `role`/live region. SR users get dead air for the entire live run and the escalation.
- **Fix:** Add a visually-hidden `aria-live="polite"` board log announcing per-case transitions and the run-end summary; mark the pause `role="alert"` and move focus to the panel when `awaiting` is set.

---

## P1 — High value

### P1-1. `[missing]` No filter / search / sort on the board — counters look clickable but do nothing
- **Hit by:** 2 (expert, PM) — highest impact-per-effort gap.
- **Screen / file:** `src/screens/Board.tsx` (raw `<table>` over all cases, no controls) + `src/components/shared/StatusCounters.tsx` (display-only).
- **Issue:** No "show only failures / needs_human / Agent Beacon's cases", no title search, no sort by confidence/priority. The status counters look like filter chips but are inert — a discoverability trap. Survivable at 8 cases, unusable at 20+; a judge's first reflex is "show me the failures."
- **Fix:** Make the existing `StatusCounters` pills toggle client-side filters; add a title search box and a sort control (confidence/priority/status) over the already-loaded array.

### P1-2. `[bug]` Re-running AI agents silently destroys the prior report & audit — no confirm, no run boundary
- **Hit by:** 2 (PM, expert) — plus exec/adversarial overlap on the all-or-nothing cost.
- **Screen / file:** `src/screens/Board.tsx` `rerunAgents()` (L92–103) + `src/lib/store.tsx` (no run-boundary audit event).
- **Issue:** Re-run loops `updateCase(status:'queued', confidence:undefined, reasons:[])` over every AI case, wiping verdicts/confidence/screenshots in place with no confirmation. The Report tiles zero out mid-rerun; the audit trail can't distinguish runs or explain why a passed case reverted. Project-delete confirms, but this equally-destructive action does not.
- **Fix:** Confirm before re-run ("This clears current verdicts and evidence"); emit a `ran` audit event with a run number; keep prior screenshots until the new verdict lands.

### P1-3. `[missing]` Re-run is all-or-nothing — no "re-run failed" / "re-run this row"
- **Hit by:** 3 (expert, novice, adversarial) — directly fights the "conserve browser sessions" guardrail.
- **Screen / file:** `src/screens/Board.tsx` `rerunAgents()` (L92–103, `for (const c of aiCases)`) + row `RowActions` menu (Edit/Delete only).
- **Issue:** Re-checking 3 fixed failures in a 200-case suite re-burns all 200 browser sessions — explicitly against CLAUDE.md's conserve guardrail. No per-row "Run this case" exists either.
- **Fix:** Add "Re-run this case" to the AI-row ⋯ menu and a "Re-run failed (N)" button; scope the engine `start()` to a passed-in id set.

### P1-4. `[a11y]` Light-mode status colors fail WCAG contrast (the colors used to read pass/fail/needs-human)
- **Hit by:** 1 (a11y) — app defaults to light, so this is the floor that fails.
- **Screen / file:** `src/index.css` tokens + `src/lib/status.ts` pill classes + `src/components/shared/ConfidenceTag.tsx` + `src/components/shared/AssigneeChip.tsx`.
- **Issue:** Measured light-mode sRGB: "Needs human" pill 2.29:1, Running 3.42:1, Passed 3.03–3.63:1, AI chip 2.66:1 — all below 4.5:1. Dark mode passes, but the app defaults to light, exactly the high-contrast mode a low-vision lead relies on.
- **Fix:** Darken light-mode `--success`/`--warning`/`--info`/`--agent` (~oklch L 0.45–0.5) until text-on-tint clears 4.5:1, or render status text in `--foreground` and keep color only as the dot; re-measure pills, not raw tokens.

### P1-5. `[bug]` Reassigning a paused (HITL) case orphans the run and corrupts assignee/verdict integrity
- **Hit by:** 1 (adversarial) — but it violates the assignee-integrity thesis.
- **Screen / file:** `src/hooks/useRunEngine.ts` `respond()` (L283–311, missing the assignee/status guard the auto-verdict path has at L213/237).
- **Issue:** Reassigning a paused case to a human leaves a stale "needs your input" panel on a now-human-owned case; the run sticks (downstream cases queued forever); and clicking the stale pass/fail writes an AI verdict onto the human-assigned case.
- **Fix:** In `respond()`, re-read the case and bail if it's no longer `ai`/`running`; on reassignment of a paused case clear `awaiting`, audit the abandonment, and advance the queue (`resumeRef.current?.()`).

### P1-6. `[ux]` No justification required to override a low-confidence escalation to PASS
- **Hit by:** 1 (expert) — guards the integrity of the product's single most consequential action.
- **Screen / file:** `src/screens/board/live/HumanInLoopPanel.tsx` (L25, L76–89) + `src/screens/board/CaseDetailSheet.tsx` `resolve()` (L88–95).
- **Issue:** "Looks good — pass" accepts an empty rationale instantly and is never disabled — less friction than deleting a row. A fatigued lead clears the amber queue and ships a real defect with a bare "Resolved live by a human" audit line.
- **Fix:** Require a non-empty rationale to resolve an escalated/low-confidence case as **pass** (fail can stay frictionless); persist confidence + rationale + human identity on the verdict.

### P1-7. `[ux]` "Restart discovery" wipes a finished run/board with no confirmation (delete-project does confirm)
- **Hit by:** 3 (novice, PM, adversarial) — inconsistent destructive-action guarding.
- **Screen / file:** `src/screens/ProjectsHome.tsx` `restart()` (L66) → `src/lib/store.tsx` `restartDiscovery` (L212–221) — and it never resets `project.lastRun`.
- **Issue:** Restart drops straight to setup and discards the existing plan + run with no warning, while the less-destructive delete-project asks "are you sure?" Compounding bug: after restart the home card still shows the old run because `deriveCounts` falls back to the stale `lastRun` string.
- **Fix:** Add a confirm dialog to Restart ("This replaces the current plan and run history"); set/clear `project.lastRun` in `restartDiscovery`.

### P1-8. `[bug]` Home cards lie about results — `lastRun` string disagrees with the empty store; reload erases non-seeded projects
- **Hit by:** 2 (adversarial, PM) — judge clicks a card promising "8 Passed" and lands on an empty board.
- **Screen / file:** `src/screens/ProjectsHome.tsx` `deriveCounts`/`parseLastRun` (L627–648) + `src/lib/store.tsx` (in-memory, no persistence).
- **Issue:** "Acme Docs portal" card shows "8 Passed" but its board/report are empty — the card parses the seed `lastRun` string while board/report read the empty store. Separately, a hard reload of any non-seeded project shows "Project not found" (only `demo-store` is re-seeded), so created/shared projects vanish in a live demo.
- **Fix:** Source card counts from the same store the board uses (drop the `lastRun`-string fallback, or seed real cases). Persist projects to `localStorage` so reload/share-URL survive.

### P1-9. `[bug]` New AI cases show a green Pass with no confidence, reasons, or screenshot
- **Hit by:** 1 (expert) — paired with P0-4; a green with no proof reads as verified.
- **Screen / file:** `src/screens/Board.tsx` Result/Proof cells (L322–333) + `src/screens/board/CaseDetailSheet.tsx`.
- **Issue:** A freshly-run author case shows Pass with no evidence in its detail sheet — worse than no green.
- **Fix:** Don't render a bare Pass without evidence; show "Pass (no evidence captured)" distinctly, or block the verdict (resolved together with P0-4).

### P1-10. `[missing]` No bulk select / bulk assign / run-selected / delete-selected
- **Hit by:** 2 (expert, PM) — the headline "assign each case to AI or human" is N dropdowns.
- **Screen / file:** `src/screens/Board.tsx` (per-row `ReassignMenu`/`RowActions` only; zero checkboxes).
- **Issue:** Triaging 200 cases ("assign all high-priority checkout to a human") is 200 individual dropdowns. Same CRUD-gap class the lead keeps catching, applied to the assign verb.
- **Fix:** Row checkboxes + a sticky bulk bar (Assign to… / Run selected / Delete selected) looping the existing `reassign`/`updateCase`/`deleteCase` over selected ids.

### P1-11. `[ux]` Thesis is invisible on the home screen — the "knows when to ask for help" line is hidden behind the empty state
- **Hit by:** 1 (exec) — but it's the first impression a skim-judge forms in 10 seconds.
- **Screen / file:** `src/screens/ProjectsHome.tsx` first-run hero (L254–258), only renders when there are zero projects.
- **Issue:** The app ships with 3 seeded projects, so the killer tagline "QA that knows when to ask for help / escalating judgment calls to a human" never shows. A judge sees only the muted subtitle and files it as "another QA dashboard."
- **Fix:** Surface that one line as a persistent subhead/banner above the project grid, not just first-run.

### P1-12. `[bug]` First-run "Watch the 60-second demo" CTA dead-ends to "Project not found"
- **Hit by:** 1 (adversarial) — breaks the hero's primary marketing CTA whenever the seed is gone.
- **Screen / file:** `src/screens/ProjectsHome.tsx` (L118, `onWatch` hardcodes `/p/demo-store/board`).
- **Issue:** Delete the seeded project, then click the hero's "Watch the 60-second demo" → "Project not found."
- **Fix:** Hide/disable the demo CTA when the seeded project is absent, or re-seed a throwaway demo project on click.

### P1-13. `[ux]` Empty "Your own URL" silently falls back to the seeded demo store; no URL validation anywhere
- **Hit by:** 3 (adversarial, novice, exec) — junk URLs are accepted on every entry point.
- **Screen / file:** `src/screens/ProjectsHome.tsx` `submit()` (L96, `targetUrl: url.trim() || SAMPLE_URL`) + `src/screens/ProjectSetup.tsx` + `src/screens/ProjectEditorDialog.tsx`.
- **Issue:** Choosing "Your own URL" and leaving it blank creates a project silently pointed at `app.demo.store`; `not a url !!!` is accepted with Create/Start-discovery still enabled. No empty-check and no format validation.
- **Fix:** When "Your own URL" is selected, require a non-empty, well-formed `http(s)://` URL before enabling Create / Start discovery.

### P1-14. `[ux]` "App needs sign-in" with zero credential sets still proceeds; seeded-creds story is contradictory
- **Hit by:** 1 (novice) — confusing/scary on a newcomer's very first task.
- **Screen / file:** `src/screens/ProjectSetup.tsx` (`start()` has no validation; "Start discovery" never disabled) + `src/screens/ProjectsHome.tsx` new-project `SourceCard` ("throwaway creds", ~L508).
- **Issue:** Selecting "This app needs sign-in" with no credentials proceeds anyway (a real run would silently fail to log in). Separately, the new-project dialog advertises "throwaway creds" but setup defaults to "No login required" with none shown — mixed messages.
- **Fix:** If "needs sign-in" is selected with no credential set, disable/warn on "Start discovery"; make the seeded-creds copy and the setup default agree.

### P1-15. `[a11y]` Reflow, focus-return, table semantics, and unnamed controls break the grid for keyboard/SR users
- **Hit by:** 1 (a11y) — consolidated barriers that make the grid hard to operate non-visually.
- **Screen / file:** `src/screens/Board.tsx` (fixed-px `<th>` widths overflow at 200% zoom; `<tr role="button">` wrapping 3 focusable buttons; `<th>` missing `scope`; Sheet opened via state so Esc dumps focus to `BODY`) + `src/components/shared/EvidenceThumb.tsx` (empty accessible name).
- **Issue:** At 200% zoom the grid overflows and clips Result/Proof/Actions; the row's `role="button"` with nested controls is invalid ARIA and destroys table semantics; closing the detail Sheet returns focus to `BODY` (lost place); the evidence thumbnail button has an empty accessible name.
- **Fix:** Responsive grid (stacked cards under a breakpoint, no fixed-px columns); put the "open detail" affordance on the title cell as a real `<button>` and keep `<tr>` a row with `scope="col"` headers; restore focus to the triggering row on Sheet close; add `aria-label="Open evidence for {caseId}"`.

---

## P2 — Polish / nice-to-have

### P2-1. `[polish]` Board subtitle is hardcoded for every project
- **Hit by:** 4 (adversarial, novice, exec, PM) — high frequency, low severity.
- **Screen / file:** `src/screens/Board.tsx` (L161–163, literal "Testing the checkout, cart, promo, and search flows…").
- **Issue:** Every board — including a SkyHop booking app or an empty project — reads the same demo-store string, claiming flows were "discovered" that weren't.
- **Fix:** Derive the subtitle from the project's discovered features/case count, or hide it until a plan exists.

### P2-2. `[bug]` Live Run Theater never auto-closes, blocks the shell, and has no Abort
- **Hit by:** 2 (adversarial, expert) — traps navigation and leaves timers running.
- **Screen / file:** `src/screens/board/LiveRunTheater.tsx` (`z-50` backdrop; X/Esc only hide; no `reset()`).
- **Issue:** The modal stays open after the run completes (manual X required), covers the sidebar so you can't navigate without closing it, and "Close" just hides it while timers keep mutating state. No Abort exists, so a thrashing agent can't be killed (real money on Workers Paid).
- **Fix:** Auto-close or show a "Run complete — view report" CTA on finish; add an explicit Abort that calls `reset()` and cancels timers; show a persistent "run still executing" indicator when closed mid-run; don't let the modal block the whole shell.

### P2-3. `[missing]` Report can't separate trustworthy passes from rubber-stamped ones; export is theater
- **Hit by:** 2 (expert, PM) — the demo's closing beat is an animation, not an artifact.
- **Screen / file:** `src/screens/Report.tsx` (summary tiles L202–207, "By assignee" L210–231, fake `exportReport` L123/136).
- **Issue:** All passes are lumped together — no confidence distribution, no "low-confidence pass" or "human-overridden" callout, so a lead can't answer "which greens should I re-audit?" Export writes no file (toast: "prototype — no file written"); no CSV/JUnit/JSON, no share link.
- **Fix:** Add a confidence histogram + "passes below 0.85" and "human-overridden passes" callouts; make Export produce a real `Blob` download (cases + verdicts + audit).

### P2-4. `[ux]` Report renders fully for a 0-case project (live Export of an empty report)
- **Hit by:** 2 (PM, exec) — and the tile math reads as missing data (5 of 8 shown).
- **Screen / file:** `src/screens/Report.tsx` (renders at `total===0`; tiles omit Queued/Manual) + `src/components/shared/EmptyState.tsx` (exists, unused here).
- **Issue:** A brand-new project's Report shows all-zero tiles with a live Export that downloads an empty report; on the seeded project, "8 Total / 3 Passed / 1 Failed / 1 Needs human" leaves 3 cases (2 Queued + 1 Manual) unexplained.
- **Fix:** Guard the Report behind `EmptyState` and disable Export when `total===0`; show all six states or label "executed (5 of 8)".

### P2-5. `[missing]` No undo on destructive actions (delete case / credential / discovery feature)
- **Hit by:** 1 (PM) — `sonner` is already wired, so undo is near-free.
- **Screen / file:** `src/screens/Board.tsx` `handleDelete`, `src/screens/ProjectSetup.tsx` `removeCred`, `src/screens/Discovery.tsx` `remove`.
- **Issue:** Delete fires a toast with no Undo action; a fat-fingered row delete on a generated plan has no recovery.
- **Fix:** Add `toast(..., { action: { label: 'Undo', onClick } })` restoring the captured row.

### P2-6. `[a11y]` Status conveyed by color alone in the segmented bar and confidence gauges
- **Hit by:** 1 (a11y).
- **Screen / file:** `src/screens/ProjectsHome.tsx` `StatusBar` (L422–445) + `src/components/shared/StatusCounters.tsx` + `src/components/shared/ConfidenceTag.tsx`.
- **Issue:** The thin segmented bar and the confidence gauge tones differ only by color (pairs with the failing light-mode contrast in P1-4).
- **Fix:** Add a glyph/pattern per status to the bar and gauges, or rely on the always-present text label.

### P2-7. `[a11y]` No skip link; unlabeled landmarks; card titles aren't real headings
- **Hit by:** 1 (a11y).
- **Screen / file:** `src/main.tsx`, `src/components/layout/AppShell.tsx`, `Sidebar.tsx`, `TopBar.tsx`.
- **Issue:** No skip-to-content (Sam tabs the whole topbar + sidebar on every page); `<nav>`/`<aside>`/`<header>` have no `aria-label`; "By assignee"/"Audit trail" are `CardTitle` divs, not `<h2>`/`<h3>`.
- **Fix:** Add a visually-hidden "Skip to main content" link; label the landmarks; promote card titles to headings.

### P2-8. `[a11y]` Discovery progressbar unnamed; crawl/feature stream has no live region; target sizes < 24px
- **Hit by:** 1 (a11y).
- **Screen / file:** `src/screens/Discovery.tsx` `DiscoveryRunning` (progressbar L188–195, crawl terminal L207–272) + `src/screens/Board.tsx` `ReassignMenu` chip (120×22px).
- **Issue:** `role="progressbar"` has no accessible name; the streaming crawl/feature count has no live region (SR users don't know when it finishes); the reassign chip is 22px tall (< WCAG 2.2 2.5.8 24px).
- **Fix:** Add `aria-label="Discovery progress"` + `aria-valuetext`, a polite live region for milestones, and pad the reassign chip to ≥24px tall.

### P2-9. `[missing]` Assignee roster is a hardcoded constant — no team management
- **Hit by:** 1 (PM).
- **Screen / file:** `src/screens/Board.tsx` (L58–59, `AI_AGENTS`/`HUMANS`) re-hardcoded in `src/screens/board/CaseEditorDialog.tsx`.
- **Issue:** For a tool whose pitch is "AI agents and humans share one board," there's no way to add/name a teammate or agent. CRUD-gap applied to people.
- **Fix:** A lightweight store-backed "team" list feeding both the reassign menu and the editor with inline "add teammate".

### P2-10. `[missing]` No error/loading/retry states for the coming real backend
- **Hit by:** 1 (PM) — P2 now, P0 the moment it's wired to a backend that can fail (Browser-Rendering 3-session cap is guaranteed to hit).
- **Screen / file:** `src/lib/store.tsx` (`generatePlan`/`runDiscovery` synchronous), `src/screens/Discovery.tsx` (fixed `setTimeout`), `src/hooks/useRunEngine.ts` (deterministic), `src/screens/Report.tsx` (fake progress).
- **Issue:** No "discovery failed, retry", "run crashed", or "browser session unavailable" branch anywhere; doc upload parses/validates nothing.
- **Fix:** Add error + retry states to discovery, run, and export now (cheap on the current timer scaffolding) so the backend swap is drop-in.

### P2-11. `[missing]` Escalation threshold (the sacred lever) is a hardcoded magic number with no UI
- **Hit by:** 1 (PM) — high narrative value: a visible threshold slider sells the core idea.
- **Screen / file:** `src/screens/board/CaseDetailSheet.tsx` (hardcoded "Below the 80% bar"); no settings route in `src/App.tsx`.
- **Issue:** The confidence threshold that decides escalate-vs-guess (rubric B, "sacred") has no UI; no settings home for default assignee, theme persistence, or run config.
- **Fix:** A minimal per-project settings panel exposing the escalation threshold (even read-only-with-explanation beats a buried string).

### P2-12. `[bug]` "Needs human" counter reads 0 while a case is mid-pause; `updateProject` mis-audits as "created"
- **Hit by:** 2 (adversarial, novice on counter; PM on audit) — row badge vs aggregate disagree.
- **Screen / file:** `src/components/shared/StatusCounters.tsx` + `src/hooks/useRunEngine.ts` (keeps paused case at `status:'running'`) + `src/lib/store.tsx` `updateProject` (L189, kind `'created'`).
- **Issue:** During the HITL pause the row says "Needs you" but the counter buckets it under "Running", so "Needs human" reads 0 exactly when a human is needed. Separately, every project edit audits as a generic "Project updated" with kind `created` (wrong icon/semantics).
- **Fix:** Count `awaiting` cases under "Needs human" (align badge and counter); give `updateProject` a correct `updated` audit kind.

### P2-13. `[missing]` Discovery is single-shot — can't re-explore or add a second source without nuking the board
- **Hit by:** 1 (PM) — P1 against the brief's own "feed it what changed" framing.
- **Screen / file:** `src/screens/Discovery.tsx` `DiscoverySummary` (L66–131, read-only once a plan exists).
- **Issue:** After a plan exists the only paths are full-wipe "Restart discovery" or a new project — no incremental re-discovery, no "add a doc as a second source".
- **Fix:** Allow "Discover again / merge new findings" that diffs into the existing knowledge list rather than clearing it.

### P2-14. `[polish]` Stale toasts linger after run/navigation; in-run vs post-run resolve UIs use different labels
- **Hit by:** 2 (adversarial, novice).
- **Screen / file:** `sonner` toasts from `runAgents()` + `src/screens/board/live/HumanInLoopPanel.tsx` ("Looks good — pass") vs `src/screens/board/CaseDetailSheet.tsx` ("Resolve as pass").
- **Issue:** The "agents dispatched" toast lingers on a bricked/finished board; two resolve surfaces for the same verdict use different labels, briefly confusing newcomers.
- **Fix:** Shorten toast duration / dismiss on navigation; align the resolve-button labels across both surfaces.

### P2-15. `[ux]` "Generate test plan" doesn't preview what happens next; decorative avatar invites a dead click
- **Hit by:** 1 (novice).
- **Screen / file:** `src/screens/Discovery.tsx` `DiscoveryReview` + `src/components/layout/TopBar.tsx` ("QA" avatar).
- **Issue:** A newcomer doesn't know "Generate test plan" will build cases and jump to a board; the TopBar "QA" avatar looks clickable but does nothing.
- **Fix:** Add a one-line "…then we'll create the test cases and open your board" hint; either wire a minimal menu to the avatar or make it visibly non-interactive.

---

## Top 8 to do next, in order (contest-optimized)

1. **P0-5 — Put the escalation on the seeded happy path.** The money shot is one fix away from being the first thing a 30-second judge sees; nothing else matters if they bail before the pause. (`src/mock/data.ts`, `src/screens/Board.tsx`)
2. **P0-1 — Stop the Live Run Theater from bricking the run on close/navigate.** 4 reporters hit it; the most natural reflex (X/Esc) silently freezes the entire demo. (`LiveRunTheater.tsx`, `useRunEngine.ts`, `Board.tsx`)
3. **P0-3 — Give human-assigned cases a verdict control in the grid.** 4 reporters; closes the DoD "humans resolve from the same grid" gap for the whole human half of the board. (`CaseDetailSheet.tsx`)
4. **P0-2 — Stop laundering human resolutions into "Agent @100%."** Preserve confidence/assignee/rationale; this is the trust story the demo is built to sell, and the easiest thing for a skeptic to break. (`useRunEngine.ts respond()`, `Report.tsx`)
5. **P1-11 — Surface the "knows when to ask for help" thesis on the home screen.** Cheap one-line move that fixes the 10-second first impression so it doesn't read as a generic dashboard. (`ProjectsHome.tsx`)
6. **P1-1 — Make the status counters filter + add board search/sort.** Highest impact-per-effort; directly answers the judge's reflex "show me the failures," all client-side. (`Board.tsx`, `StatusCounters.tsx`)
7. **P0-6 + P0-7 — Make the live run usable to keyboard/SR users.** Swap the theater to Radix `Dialog` and add a board-level polite live region; one change closes the three a11y P0s on the demo centerpiece. (`LiveRunTheater.tsx`, `Board.tsx`)
8. **P1-2 — Make Re-run safe: confirm + audit a run boundary so the Report stops zeroing out.** Prevents a judge clicking Re-run and watching the report blank, which reads as a hard bug. (`Board.tsx rerunAgents()`, `store.tsx`)
