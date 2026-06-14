import { forwardRef, useId, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { MessageSquare, Send, ShieldQuestion, ThumbsDown, ThumbsUp } from 'lucide-react'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { dur, springSoft } from '@/lib/motion'

// The agent stops mid-run and asks the human to make the call. This panel is the
// human end of the relay: the question framed as if the agent is speaking to YOU,
// a reply field, and two decisive verdict buttons. The typed message rides along
// with whichever verdict you pick — context the report keeps.
//
// Accessibility: the section is focusable (the Theater moves focus here the moment
// the run pauses) and carries role="alert" + aria-live so a screen reader is told
// the agent is asking, with a real heading as the accessible name.
export const HumanInLoopPanel = forwardRef<
  HTMLElement,
  {
    question: string
    agentName: string
    onRespond: (decision: 'pass' | 'fail', message: string) => void
  }
>(function HumanInLoopPanel({ question, agentName, onRespond }, ref): React.JSX.Element {
  const reduce = useReducedMotion()
  const [message, setMessage] = useState('')
  const fieldId = useId()
  const headingId = useId()

  const trimmed = message.trim()
  // A PASS needs a justifying note (it's the agent deferring to your judgment, so
  // the rationale matters for the audit trail). A FAIL can stay frictionless.
  const canPass = trimmed.length > 0

  const submit = (decision: 'pass' | 'fail') => {
    if (decision === 'pass' && !canPass) return
    onRespond(decision, trimmed)
  }

  return (
    <motion.section
      ref={ref}
      tabIndex={-1}
      role="alert"
      aria-live="assertive"
      aria-labelledby={headingId}
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={reduce ? { duration: dur.base } : springSoft}
      className="rounded-xl border border-agent/40 bg-grad-agent/[0.06] p-4 shadow-sm outline-none ring-1 ring-agent/10 focus-visible:ring-2 focus-visible:ring-ring"
    >
      {/* header — the agent is addressing you */}
      <header className="flex items-start gap-3">
        <span className="relative mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-agent/15 text-agent">
          {!reduce && (
            <motion.span
              aria-hidden
              className="absolute inset-0 rounded-full ring-1 ring-agent/40"
              animate={{ opacity: [0.6, 0, 0.6], scale: [1, 1.35, 1] }}
              transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
            />
          )}
          <ShieldQuestion className="relative h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium uppercase tracking-wide text-agent">
            {agentName} needs your input
          </p>
          <h3 id={headingId} className="mt-1 text-[15px] font-medium leading-snug text-foreground">
            {question}
          </h3>
        </div>
      </header>

      {/* reply */}
      <div className="mt-4">
        <label
          htmlFor={fieldId}
          className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground/80"
        >
          <MessageSquare className="h-3 w-3" />
          Your reply
        </label>
        <Textarea
          id={fieldId}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Tell the agent what you decided and why — this is saved with the verdict."
          aria-label={`Reply to ${agentName}`}
          className="mt-1.5 min-h-[88px] resize-none bg-background/70"
        />
      </div>

      {/* verdict buttons */}
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <Button
          type="button"
          onClick={() => submit('pass')}
          disabled={!canPass}
          aria-disabled={!canPass}
          title={canPass ? undefined : 'Add a note to resolve as pass'}
          className="bg-success text-white hover:bg-success/90 focus-visible:ring-success"
        >
          <ThumbsUp />
          Resolve as pass
        </Button>
        <Button type="button" variant="destructive" onClick={() => submit('fail')}>
          <ThumbsDown />
          Resolve as fail
        </Button>
      </div>

      <p className="mt-2.5 flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground/70">
        <Send className="h-3 w-3" />
        {canPass
          ? 'Your call resumes the run and is recorded in the audit trail.'
          : 'Add a note to pass — a fail can be recorded without one.'}
      </p>
    </motion.section>
  )
})
