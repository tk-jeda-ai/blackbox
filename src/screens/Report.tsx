import { useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { toast } from 'sonner'
import {
  motion,
  useReducedMotion,
  useMotionValue,
  useSpring,
  useTransform,
} from 'motion/react'
import {
  Download,
  CheckCircle2,
  XCircle,
  UserCog,
  Bot,
  User,
  FileText,
  Sparkles,
  ClipboardList,
  Play,
  AlertTriangle,
  CircleCheck,
  Loader2,
  FileJson,
  ArrowDownRight,
  Pencil,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { useStore } from '@/lib/store'
import { countByStatus } from '@/lib/status'
import { dur, ease } from '@/lib/motion'
import type { AuditEvent } from '@/mock/data'
import { cn } from '@/lib/utils'

const auditIcon: Record<AuditEvent['kind'], LucideIcon> = {
  created: Sparkles,
  generated: ClipboardList,
  assigned: UserCog,
  ran: Play,
  passed: CircleCheck,
  failed: XCircle,
  escalated: AlertTriangle,
  resolved: CheckCircle2,
  updated: Pencil,
}

interface ToneMeta {
  /** node icon color */
  text: string
  /** node ring + soft fill */
  node: string
  /** connector segment color flowing *out* of this node */
  line: string
}

const neutralTone: ToneMeta = {
  text: 'text-muted-foreground',
  node: 'border-border bg-card',
  line: 'bg-border',
}

const auditTone: Partial<Record<AuditEvent['kind'], ToneMeta>> = {
  passed: { text: 'text-success', node: 'border-success/30 bg-success/10', line: 'bg-success/40' },
  resolved: { text: 'text-success', node: 'border-success/30 bg-success/10', line: 'bg-success/40' },
  failed: { text: 'text-destructive', node: 'border-destructive/30 bg-destructive/10', line: 'bg-destructive/40' },
  escalated: { text: 'text-warning', node: 'border-warning/40 bg-warning/15', line: 'bg-warning/50' },
  assigned: { text: 'text-info', node: 'border-info/30 bg-info/10', line: 'bg-info/30' },
}

function toneFor(kind: AuditEvent['kind']): ToneMeta {
  return auditTone[kind] ?? neutralTone
}

type ExportState = 'idle' | 'generating' | 'done'

export function Report() {
  const { id = '' } = useParams()
  const { getProject, getCases, getAudit } = useStore()
  const project = getProject(id)
  const cases = getCases(id)
  const audit = getAudit(id)
  const reduce = useReducedMotion()

  const [exportState, setExportState] = useState<ExportState>('idle')
  const [exportProgress, setExportProgress] = useState(0)
  const timers = useRef<number[]>([])

  useEffect(() => {
    return () => {
      timers.current.forEach((t) => window.clearTimeout(t))
    }
  }, [])

  const counts = countByStatus(cases.map((c) => c.status))
  const total = cases.length
  const aiCount = cases.filter((c) => c.assignee.type === 'ai').length
  const humanCount = cases.filter((c) => c.assignee.type === 'human').length

  // The relay story: link the escalated case to its later resolution so the
  // hand-off → human-resolve pair reads as one thread in the timeline.
  const relayLink = useMemo(() => {
    const escalatedIdx = audit.findIndex((e) => e.kind === 'escalated')
    if (escalatedIdx === -1) return null
    const escalated = audit[escalatedIdx]
    const resolvedIdx = audit.findIndex(
      (e, i) => i > escalatedIdx && e.kind === 'resolved' && (!escalated.caseId || e.caseId === escalated.caseId),
    )
    return { from: escalatedIdx, to: resolvedIdx === -1 ? null : resolvedIdx }
  }, [audit])

  function exportReport() {
    if (exportState === 'generating') return
    setExportState('generating')
    setExportProgress(0)
    timers.current.forEach((t) => window.clearTimeout(t))
    timers.current = []

    if (reduce) {
      setExportProgress(1)
      setExportState('done')
      toast.success('Report exported', {
        description: 'report.json · 14 KB (prototype — no file written).',
      })
      return
    }

    const steps = [0.18, 0.44, 0.72, 0.93, 1]
    steps.forEach((p, i) => {
      timers.current.push(
        window.setTimeout(() => {
          setExportProgress(p)
          if (i === steps.length - 1) {
            setExportState('done')
            toast.success('Report exported', {
              description: 'report.json · 14 KB (prototype — no file written).',
            })
          }
        }, 160 + i * 210),
      )
    })
  }

  if (!project) {
    return <div className="px-6 py-10 text-sm text-muted-foreground">Project not found.</div>
  }

  return (
    <div className="mx-auto max-w-4xl px-6 py-8">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Run report</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {project.name} · {project.targetUrl.replace(/^https?:\/\//, '')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {exportState === 'done' && (
            <motion.span
              initial={reduce ? false : { opacity: 0, x: 6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: dur.base, ease: ease.out }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/60 px-2.5 py-1.5 text-xs font-medium text-muted-foreground"
            >
              <FileJson className="h-3.5 w-3.5 text-info" aria-hidden />
              report.json <span className="text-muted-foreground/70">· 14 KB</span>
            </motion.span>
          )}
          <Button
            variant="outline"
            onClick={exportReport}
            disabled={exportState === 'generating'}
            className="relative overflow-hidden"
            aria-live="polite"
          >
            {exportState === 'generating' && (
              <motion.span
                className="absolute inset-y-0 left-0 bg-primary/10"
                style={{ width: `${Math.round(exportProgress * 100)}%` }}
                aria-hidden
              />
            )}
            <span className="relative inline-flex items-center gap-2">
              {exportState === 'generating' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Generating report…
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" />
                  {exportState === 'done' ? 'Re-export' : 'Export'}
                </>
              )}
            </span>
          </Button>
        </div>
      </header>

      {/* Summary tiles — count-up, status-tinted */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryTile icon={FileText} label="Total cases" value={total} delay={0} />
        <SummaryTile icon={CheckCircle2} label="Passed" value={counts.pass} tone="text-success" delay={0.06} />
        <SummaryTile icon={XCircle} label="Failed" value={counts.fail} tone="text-destructive" delay={0.12} />
        <SummaryTile icon={UserCog} label="Needs human" value={counts.needs_human} tone="text-warning" delay={0.18} />
      </div>

      {/* By assignee — compact AI vs human */}
      <Card className="mt-4">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">By assignee</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <AssigneeRow
            icon={Bot}
            label="AI agents"
            sub="executed autonomously"
            count={aiCount}
            iconClass="bg-agent/15 text-agent"
            countClass="text-agent"
          />
          <AssigneeRow
            icon={User}
            label="Humans"
            sub="handled by people"
            count={humanCount}
            iconClass="bg-secondary text-secondary-foreground"
          />
        </CardContent>
      </Card>

      {/* Audit trail — the hero: a self-drawing timeline */}
      <Card className="mt-4">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base">Audit trail</CardTitle>
              <p className="mt-1 text-xs text-muted-foreground">
                Every action, evidenced and time-stamped.
              </p>
            </div>
            <Badge variant="muted">{audit.length} events</Badge>
          </div>
        </CardHeader>
        <CardContent>
          {audit.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No events recorded yet.</p>
          ) : (
            <ol className="relative">
              {audit.map((e, i) => (
                <TimelineRow
                  key={e.id}
                  event={e}
                  index={i}
                  isLast={i === audit.length - 1}
                  reduce={!!reduce}
                  relayStart={relayLink?.from === i}
                  relayEnd={relayLink?.to === i}
                  withinRelay={
                    relayLink != null &&
                    relayLink.to != null &&
                    i > relayLink.from &&
                    i <= relayLink.to
                  }
                />
              ))}
            </ol>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

// ── Self-drawing timeline row ────────────────────────────────────────────────

function TimelineRow({
  event,
  index,
  isLast,
  reduce,
  relayStart,
  relayEnd,
  withinRelay,
}: {
  event: AuditEvent
  index: number
  isLast: boolean
  reduce: boolean
  relayStart: boolean
  relayEnd: boolean
  withinRelay: boolean
}) {
  const Icon = auditIcon[event.kind]
  const tone = toneFor(event.kind)
  // Stagger the top-down reveal so the trail "draws itself".
  const delay = reduce ? 0 : 0.12 + index * 0.085

  return (
    <motion.li
      className="relative flex gap-3"
      initial={reduce ? false : { opacity: 0, y: 8 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -10% 0px' }}
      transition={{ duration: dur.base, ease: ease.out, delay }}
    >
      {/* Node + connector rail */}
      <div className="flex flex-col items-center">
        <motion.span
          className={cn(
            'relative z-10 flex h-7 w-7 items-center justify-center rounded-full border',
            tone.node,
            tone.text,
          )}
          initial={reduce ? false : { scale: 0.6, opacity: 0 }}
          whileInView={{ scale: 1, opacity: 1 }}
          viewport={{ once: true, margin: '0px 0px -10% 0px' }}
          transition={
            reduce
              ? { duration: 0 }
              : { type: 'spring', stiffness: 480, damping: 26, delay: delay + 0.04 }
          }
        >
          <Icon className="h-3.5 w-3.5" aria-hidden />
          {/* Relay emphasis: a soft pulse where the hand-off begins */}
          {relayStart && !reduce && (
            <motion.span
              className="absolute inset-0 rounded-full ring-2 ring-warning/50"
              initial={{ opacity: 0.7, scale: 1 }}
              animate={{ opacity: 0, scale: 1.9 }}
              transition={{
                duration: 1.6,
                ease: 'easeOut',
                repeat: 1,
                delay: delay + 0.2,
              }}
            />
          )}
        </motion.span>

        {/* Connector segment — colored by THIS node's kind, drawn top→down */}
        {!isLast && (
          <span className="relative my-1 w-px flex-1">
            <span className="absolute inset-0 w-px bg-border" aria-hidden />
            <motion.span
              className={cn(
                'absolute inset-x-0 top-0 w-px origin-top',
                withinRelay ? 'bg-warning/45' : tone.line,
              )}
              style={{ bottom: 0 }}
              initial={reduce ? false : { scaleY: 0 }}
              whileInView={{ scaleY: 1 }}
              viewport={{ once: true, margin: '0px 0px -10% 0px' }}
              transition={{ duration: dur.slow, ease: ease.out, delay: delay + 0.1 }}
              aria-hidden
            />
          </span>
        )}
      </div>

      {/* Content */}
      <div className={cn('min-w-0 pb-5 pt-0.5', isLast && 'pb-1')}>
        <p className="text-sm leading-snug text-foreground">
          {event.caseId && (
            <span className="mr-1.5 rounded bg-muted px-1 py-0.5 font-mono text-[0.7rem] text-muted-foreground">
              {event.caseId}
            </span>
          )}
          {event.text}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          <time className="text-xs text-muted-foreground" dateTime={event.ts}>
            {new Date(event.ts).toLocaleString(undefined, {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </time>
          {relayStart && (
            <span className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-2 py-0.5 text-[0.7rem] font-medium text-warning">
              <AlertTriangle className="h-3 w-3" aria-hidden />
              Relayed to a human
            </span>
          )}
          {relayEnd && (
            <motion.span
              className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2 py-0.5 text-[0.7rem] font-medium text-success"
              initial={reduce ? false : { opacity: 0, x: -4 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: dur.base, ease: ease.out, delay }}
            >
              <ArrowDownRight className="h-3 w-3" aria-hidden />
              Resolved from relay
            </motion.span>
          )}
        </div>
      </div>
    </motion.li>
  )
}

// ── Count-up summary tile ────────────────────────────────────────────────────

function SummaryTile({
  icon: Icon,
  label,
  value,
  tone,
  delay = 0,
}: {
  icon: LucideIcon
  label: string
  value: number
  tone?: string
  delay?: number
}) {
  const reduce = useReducedMotion()
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: dur.slow, ease: ease.out, delay }}
    >
      <Card>
        <CardContent className="flex items-center gap-3 p-4">
          <span
            className={cn(
              'flex h-9 w-9 items-center justify-center rounded-lg bg-muted',
              tone ?? 'text-muted-foreground',
            )}
          >
            <Icon className="h-4 w-4" aria-hidden />
          </span>
          <div>
            <p className={cn('text-2xl font-semibold leading-none tabular-nums', tone)}>
              <CountUp value={value} delay={delay} />
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{label}</p>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  )
}

function CountUp({ value, delay = 0 }: { value: number; delay?: number }) {
  const reduce = useReducedMotion()
  const mv = useMotionValue(0)
  const spring = useSpring(mv, { stiffness: 90, damping: 18, mass: 0.7 })
  const rounded = useTransform(spring, (v) => Math.round(v))
  const [display, setDisplay] = useState(0)

  useEffect(() => {
    if (reduce) return
    const t = window.setTimeout(() => mv.set(value), Math.round(delay * 1000))
    const unsub = rounded.on('change', (v) => setDisplay(v))
    return () => {
      window.clearTimeout(t)
      unsub()
    }
  }, [value, delay, reduce, mv, rounded])

  return <span>{reduce ? value : display}</span>
}

// ── Assignee split row ───────────────────────────────────────────────────────

function AssigneeRow({
  icon: Icon,
  label,
  sub,
  count,
  iconClass,
  countClass,
}: {
  icon: LucideIcon
  label: string
  sub: string
  count: number
  iconClass: string
  countClass?: string
}) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-border px-4 py-3">
      <span className={cn('flex h-9 w-9 items-center justify-center rounded-lg', iconClass)}>
        <Icon className="h-4 w-4" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        <p className="truncate text-xs text-muted-foreground">
          <span className="tabular-nums">{count}</span> cases {sub}
        </p>
      </div>
      <span className={cn('ml-auto text-xl font-semibold tabular-nums', countClass)}>
        <CountUp value={count} />
      </span>
    </div>
  )
}
