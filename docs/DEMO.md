# BlackBox — Winning-Video Package (Demo Director's Cut)

> The production doc for the Claude Build Day submission video. Everything below is copy the
> team can use verbatim: narration, captions, shot list, recording settings, and submission text.
> The whole thesis fits in one sentence and one moment: **the AI tester knows when NOT to trust
> itself, and asks a human — live, mid-run.** Optimize every second toward that beat (~0:30–0:45).

Scoring target: **Impact 35 / Demo 35 / Opus-use 15 / Orchestration 15.**

---

## 1. Logline, Tagline & Intro Slide

**Logline (one sentence):**
BlackBox is a hybrid QA platform where AI agents and human testers share one board — the agents run the high-volume browser testing autonomously, and when a case comes down to a judgment call, the agent escalates to a human live, mid-run, instead of guessing.

**Tagline:**
> **QA that knows when to ask for help.**

**Required intro slide (hold 3–4 seconds, full screen, dark mode):**

```
┌──────────────────────────────────────────────────────────┐
│                                                          │
│   ◼ BlackBox                                             │
│                                                          │
│   QA that knows when to ask for help.                    │
│                                                          │
│   AI agents and human testers, one board — the agent     │
│   escalates the judgment calls instead of guessing.      │
│                                                          │
│   [ Your Name ] · Claude Build Day                       │
│                                                          │
└──────────────────────────────────────────────────────────┘
```

- Logo: indigo→cyan "BlackBox" wordmark, Inter, on near-black `#0B0B0F`.
- One-line value prop in white; sub-line in muted gray.
- Name placeholder + "Claude Build Day" small, bottom-left.

---

## 2. The 60-Second Script (beat-by-beat)

Narration is timed to be *sayable* — roughly 2.5 words/second, never crammed. The WOW lands in
the first 10 seconds; the human-in-the-loop relay is the emotional peak at 0:30–0:45; we close on
the audit trail.

| Time | On-screen action (exact) | Spoken narration (verbatim) | Caption / lower-third |
|------|--------------------------|------------------------------|------------------------|
| **0:00–0:04** | Intro slide, then hard-cut into the **Live Run Theater** already mid-run: faux browser, cursor moving, action log streaming, confidence meter green. | "This is an AI agent testing a checkout flow — in a real browser, right now." | `BlackBox — live agent run` |
| **0:04–0:10** | Zoom on the action log: `click "Add to cart" → assert cart == 1 ✓`. A case row in the left queue flips **queued → running → pass**. | "It clicks, types, and checks the page itself — and grades its own work, pass or fail." | `AI agent · executes + self-grades` |
| **0:10–0:16** | Pull back to the **Board**: grid of cases, AI/human assignee chips, green passes, one red **fail** (TC-04 promo bug). Counters tick. | "It already caught a real bug — an invalid promo code that still applied a discount." | `One board · AI + humans` |
| **0:16–0:22** | Cut back into the run. TC-05 "Newsletter confirmation message is clear and on-brand" starts. Browser submits the footer form; banner appears reading **"Done."** | "But here's the moment that matters. This case isn't pass-or-fail — it's a judgment call." | `TC-05 · judgment call` |
| **0:22–0:30** | **Slow down.** Zoom on the **confidence meter** dropping live: green → amber → red, landing on **42%**, crossing under the 80% threshold marker. | "Watch the confidence. The agent submits the form, sees the message reads only 'Done.' — and isn't sure that's on-brand." | `Confidence 42% — below threshold` |
| **0:30–0:38** | **The peak.** The run **PAUSES**. The right rail panel animates in: **"AGENT ATLAS NEEDS YOUR INPUT — is 'Done.' clear and on-brand enough to pass?"** with a reply box and two buttons. **Hold. Zoom on the prompt.** | "So it stops. It doesn't guess. It asks me — live, in the middle of the run." | `Agent Atlas needs your input` |
| **0:38–0:45** | Type into the reply box: **"Too terse — rejecting. Confirmation needs to name what they signed up for."** Click **"Not acceptable — fail."** The panel resolves; the run **resumes**. | "I make the call, in one line — and the run picks up right where it left off." | `Human resolves in-run → fail` |
| **0:45–0:52** | Cut to the **Report**: summary tiles (passed / failed / needs-human), then the **audit trail** list. | "Every result is here — passes, the bug, and the one case the agent escalated instead of faking." | `Report + full audit trail` |
| **0:52–0:57** | Zoom on the audit row: `TC-05 escalated to a human — judgment call on confirmation copy (confidence 0.42)` → then the resolved row with my reply attached. | "The escalation, my decision, and my reasoning — all recorded. That's a report you can trust." | `Escalation + decision, logged` |
| **0:57–0:60** | Cut to title card: BlackBox wordmark + tagline. | "BlackBox. QA that knows when to ask for help." | `QA that knows when to ask for help.` |

**Word count check:** ~135 words across 60s ≈ 2.25 wps. Comfortable; leaves room to breathe on the 0:22–0:38 hold.

---

## 3. Storyboard / Shot List (11 shots)

| # | Shot | Framing | Motion / hold | Why |
|---|------|---------|---------------|-----|
| 1 | Intro slide | Full screen, centered wordmark | Hold 3–4s, gentle fade-in | Plants the thesis sentence before the action. |
| 2 | Live Run cold-open | Full screen, Theater | Cut in *mid-motion* — cursor already moving | WOW in <10s: it's already working. |
| 3 | Action log + queue flip | Zoom 1.4× on right action rail and left queue | Hold ~2s on `queued→running→pass` | Proves real execution + self-grading. |
| 4 | Board overview | Full screen, grid | Slow pan across rows, linger on the red **fail** | Shows the shared board + a real caught bug. |
| 5 | TC-05 begins | Full screen, Theater | Normal speed; cursor submits footer form | Sets up the judgment call. |
| 6 | The "Done." banner | Zoom 1.5× on the faux browser banner | Hold 1.5s | The ambiguous evidence the agent must judge. |
| 7 | **Confidence drop** | Zoom 1.6× on the confidence meter | **SLOW** — let the bar animate green→amber→red to 42%, cross the 80% marker | The visual tell before escalation. Do not rush. |
| 8 | **Right-rail prompt** | Zoom 1.5× on the HumanInLoop panel; pulsing agent badge visible | **HOLD 3s** before any typing | THE money shot. Let judges read the question. |
| 9 | Human types + decides | Stay on panel; show text appearing in reply box; cursor to **"Not acceptable — fail"** | Type at readable pace; click decisively | The relay completing — human + agent on one board. |
| 10 | Run resumes → Report | Quick transition; counters settle | Brief, energetic | Payoff: it kept going, nothing lost. |
| 11 | Audit trail close | Zoom 1.4× on the escalated + resolved audit rows | Hold 2s, then cut to title | Credibility: trustworthy, logged, auditable. |

**Slow-down moments (the ones that win):** Shot 7 (confidence → 42%) and Shot 8 (the prompt). These two are the video. Everything else is setup and payoff.

---

## 4. WOW Beats — Ranked Top 5

1. **The agent pauses mid-run and asks a human (Shot 8, 0:30–0:38).**
   *The* moment. Maximize: full **HOLD 3s** before typing, zoom 1.5× on the right rail, dark mode so the indigo/amber agent panel glows. Let the pulsing "Agent Atlas needs your input" badge breathe. Narration goes quiet right before — silence sells the pause.

2. **Confidence drops to 42% live (Shot 7, 0:22–0:30).**
   The visceral build-up. Maximize: zoom on the meter so the bar fills the frame; let the color animate green→amber→red and visibly cross the 80% threshold tick. Slow the cursor. This is the "uh-oh, it's not sure" beat that earns the escalation.

3. **Cold-open: the cursor driving a real browser in <10s (Shot 2–3).**
   No setup, no talking-head. Maximize: cut in *during* cursor motion with the action log already streaming. Judges should think "wait, it's actually testing" before they've heard a full sentence.

4. **The real bug caught — silent discount on an invalid promo (Shot 4).**
   Credibility + stakes. Maximize: linger on the red **fail** row and its reason line; this proves the agent finds things, so the *escalation* reads as judgment, not incompetence.

5. **The audit trail closing the loop (Shot 11).**
   The trust payoff. Maximize: zoom on the two rows — `escalated … (confidence 0.42)` then the resolved row with the human's one-line reasoning attached. "Everything is logged" is the closing emotional note for a QA buyer.

---

## 5. Recording Setup

**Display & capture**
- Resolution: **1920×1080**, 60fps capture, export 1080p.
- **DARK MODE ON** (toggle in the top bar) — every beat is tuned for the dark palette; the agent panel and confidence colors pop.
- Browser: Chrome, **100% zoom**, full-screen / hide the URL bar (use a clean window or kiosk-style). No extensions/bookmark bar visible.
- App URL: **http://localhost:5180**.
- Project: open the seeded **"Demo Store — checkout revamp"** (it ships with the 8 cases, TC-04 fail, and TC-05 escalation pre-wired — do **not** create a fresh project for the 60s cut; use the seed so the bug + relay are deterministic).

**Cursor & motion hygiene**
- Move the cursor in slow, deliberate arcs — no jitter, no overshoot. Pause ~0.5s before each click so the click reads.
- Enable click-highlight (or a subtle cursor ring) so taps are legible at 1080p.
- The Theater already animates its own faux cursor inside the browser frame — let *that* drive; keep your real mouse still during streaming-log moments so there aren't two competing cursors.

**Exact click-path to record (the 60s take)**
1. Top bar → confirm **dark mode** on.
2. Projects home → open **Demo Store — checkout revamp**.
3. Board → click **Run AI agents** (or **Watch live**) to open the **Live Run Theater**.
4. Let TC-01/TC-02 stream and flip to **pass** (your cold-open footage).
5. (Optional B-roll) hit the Board to capture the grid + red **fail** row, then return to the run.
6. Let the run reach **TC-05** → confirm the confidence meter drops to **42%** and the run **pauses** with the right-rail prompt.
7. In the reply box type: **"Too terse — rejecting. Confirmation needs to name what they signed up for."**
8. Click **"Not acceptable — fail."** → run resumes.
9. Navigate to **Report** → scroll to the **audit trail**; rest on the escalated + resolved rows.

**Clean single take + where to splice**
- Aim for one continuous take from Live Run → relay → Report; it's the most credible.
- Safe splice points (cut on a screen change, not mid-animation):
  - after the cold-open passes, **before** the Board B-roll,
  - after the Board B-roll, **before** re-entering the run,
  - **after** the run resumes, before the Report.
- **Never** cut during Shots 7–9 (confidence drop → prompt → decision). Record that stretch in one unbroken pass; re-take the whole stretch if the timing's off.
- Add the intro slide and closing title card in post; record screen footage clean without them.

---

## 6. Submission-Form Copy (verbatim)

**Project description (~50 words):**
> BlackBox is a hybrid QA platform where AI agents and human testers share one board. Point it at a web app; Opus 4.8 discovers the features, drafts a test plan, and runs the cases in a real browser — clicking, typing, and self-grading. When a case is a judgment call, the agent escalates to a human live, mid-run, instead of guessing.

**How was Opus 4.8 used?**
> Opus 4.8 powers every reasoning step. **Discovery:** it crawls the target app and proposes its features and use-cases. **Generation:** it writes the test plan and structured cases, then self-grades them against a quality rubric and regenerates weak ones. **In-loop action selection:** during a run it chooses the next browser action (click/type/assert) from the live page state. **Self-adjudication:** after each run it maps observed page state to acceptance criteria and assigns a verdict with a confidence score. **Escalation judgment:** when confidence is low or the case is a subjective/blocked call, it escalates to a human with a written handoff brief rather than guessing — the core of the product.

**Orchestration writeup (3 sentences):**
> We directed Claude with a fixed contract — `CLAUDE.md` defines the brief, locked stack, guardrails, and a verifiable definition of done, while `rubric.md` is the grader the model scores its own output against (Rubric A for test-case quality, Rubric B for result-trust and escalation). The build ran as a verify-gated agentic loop: Claude shipped one milestone at a time, ran that milestone's verification plus a self-test suite against a seeded sample app, and only advanced on green. So "done" is checkable by the model rather than asserted by us — another team could repoint it at a new URL tomorrow and the same rubric and self-tests would define done.

---

## 7. Round-2 Live Run-of-Show (3 minutes)

Calm, narrated, live. One reset before you start: dark mode on, seeded **Demo Store** project open, Board visible. Total ~3:00.

| Time | On-screen action | Spoken line |
|------|------------------|-------------|
| **0:00–0:20** | On the Board. Gesture across the grid: status · case · AI/human chips · result + confidence · proof. | "This is BlackBox. One board where AI agents and human testers run the same QA. Each row is a test case — who's running it, the result, the agent's confidence, and a screenshot as proof." |
| **0:20–0:35** | Point to the assignee chips — some AI (Agent Atlas / Beacon), one human (Priya N.). Point to the red **fail** and the amber **needs-human** row. | "A lead assigns each case to an AI agent or a human. The agents do the high-volume mechanical testing; people handle the calls that need judgment." |
| **0:35–0:50** | Briefly: how we got here — Opus discovered the app's features, we edited the list, Opus generated and self-graded these cases. | "We pointed Opus 4.8 at the app: it discovered the features, we edited the list, and it generated and self-graded every case before any of them ran." |
| **0:50–1:05** | Click **Run AI agents** → Live Run Theater opens. Cursor drives the faux browser; action log streams; first cases flip to **pass**. | "Now watch a run. This is real — it drives an actual browser. The agent clicks, types, asserts against the page, and grades its own result, pass or fail." |
| **1:05–1:25** | Point to TC-04's reasoning / the failed row. | "It already caught a real bug: an invalid promo code that still applied a discount and the page never complained. A scripted test would've sailed past that." |
| **1:25–1:45** | TC-05 starts. Footer form submits; banner reads **"Done."** Point to the confidence meter beginning to drop. | "Here's the one that matters. The newsletter confirmation just reads 'Done.' Is that clear and on-brand? That's not pass-or-fail — it's a judgment call. Watch the confidence." |
| **1:45–2:10** | **Slow down.** Confidence lands on **42%**, crosses the 80% line; the run **PAUSES**; the right rail asks **"Agent Atlas needs your input — is 'Done.' clear and on-brand enough to pass?"** **This is the beat — let it sit.** | "And there it is — **the agent caught and escalated its own judgment call, live**. It's only 42% sure, that's below its threshold, so it stops mid-run and asks me instead of guessing a verdict. That instinct — knowing when not to trust itself — is the whole product." |
| **2:10–2:30** | Type in the reply box: **"Too terse — rejecting. Confirmation needs to name what they signed up for."** Click **"Not acceptable — fail."** Run resumes. | "I make the call in one line, fail it, and the run resumes right where it paused. The agent and I just collaborated on a single case, on one board." |
| **2:30–2:50** | Go to the **Report** → summary tiles → **audit trail**; rest on the escalated + resolved rows. | "Every result is captured — the passes, the bug, and the one case the agent handed to a human, with my decision and reasoning attached." |
| **2:50–3:00** | Hold on the audit trail; then the tagline. | "That's a QA report you can actually trust — because the AI knew when to ask for help. BlackBox." |

**Round-2 director's notes**
- The line to nail, verbatim: *"the agent caught and escalated its own judgment call, live."* Say it the instant the prompt appears, then go quiet for a beat.
- If the run is slow, narrate the Board/discovery context while it streams — never dead air.
- Keep one hand off the mouse during the pause so the pulsing agent badge is the only motion on screen.
- Recovery line if anything stalls: "And while that runs — every step here is an Opus call: action selection, the verdict, and the decision to escalate." Buys time and reinforces Opus-use.

---

### One-look cheat sheet
- **Agent name on screen:** Agent Atlas (also Agent Beacon on other cases).
- **Escalating case:** TC-05 — "Newsletter confirmation message is clear and on-brand."
- **Banner the agent reads:** `Done.`
- **Confidence at escalation:** **42%** (threshold 80%).
- **Buttons:** `Looks good — pass` / `Not acceptable — fail`.
- **The bug:** TC-04 — invalid promo `NOTREAL99` silently applied a discount.
- **Audit line to land on:** `TC-05 escalated to a human — judgment call on confirmation copy (confidence 0.42)`.
- **The sentence:** *QA that knows when to ask for help.*
