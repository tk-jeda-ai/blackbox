import { useId, useState } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'motion/react'
import { Plus, Trash2, Bot } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import type { Assignee, Priority, TestCase } from '@/mock/data'
import { dur, ease, spring } from '@/lib/motion'
import { cn } from '@/lib/utils'

// ── Static option sets (match the demo seed roster) ──────────────────────────

const PRIORITIES: { value: Priority; label: string }[] = [
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
]

const AI_AGENTS = ['Agent Atlas', 'Agent Beacon'] as const
const HUMANS = ['Priya N.', 'Sam K.'] as const

const DEFAULT_ASSIGNEE: Assignee = { type: 'ai', name: AI_AGENTS[0] }

interface CaseEditorValues {
  title: string
  steps: string[]
  acceptance: string[]
  priority: Priority
  assignee: Assignee
}

function initials(name: string) {
  return name
    .split(' ')
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

/** Seed a working draft from an existing case, or blank for a new one. */
function seedValues(initial?: TestCase | null): CaseEditorValues {
  if (!initial) {
    return { title: '', steps: [''], acceptance: [''], priority: 'medium', assignee: DEFAULT_ASSIGNEE }
  }
  return {
    title: initial.title,
    steps: initial.steps.length > 0 ? [...initial.steps] : [''],
    acceptance: initial.acceptance.length > 0 ? [...initial.acceptance] : [''],
    priority: initial.priority,
    assignee: { ...initial.assignee },
  }
}

export function CaseEditorDialog({
  open,
  onOpenChange,
  mode,
  initial,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  mode: 'create' | 'edit'
  initial?: TestCase | null
  onSubmit: (values: CaseEditorValues) => void
}): React.JSX.Element {
  const reduce = useReducedMotion()
  const titleId = useId()

  const [values, setValues] = useState<CaseEditorValues>(() => seedValues(initial))

  // Re-seed the draft whenever the identity/mode of what we're editing changes
  // (React's "adjust state during render when a prop changes" pattern).
  const seedKey = `${mode}:${initial?.id ?? 'new'}:${open}`
  const [prevSeedKey, setPrevSeedKey] = useState(seedKey)
  if (seedKey !== prevSeedKey) {
    setPrevSeedKey(seedKey)
    if (open) setValues(seedValues(initial))
  }

  const titleValid = values.title.trim().length > 0
  const steps = values.steps
  const acceptance = values.acceptance
  const hasStep = steps.some((s) => s.trim().length > 0)
  const hasCriterion = acceptance.some((a) => a.trim().length > 0)
  const valid = titleValid && hasStep && hasCriterion

  function patch(p: Partial<CaseEditorValues>) {
    setValues((v) => ({ ...v, ...p }))
  }

  function setListItem(key: 'steps' | 'acceptance', i: number, text: string) {
    patch({ [key]: values[key].map((item, idx) => (idx === i ? text : item)) } as Partial<CaseEditorValues>)
  }
  function addListItem(key: 'steps' | 'acceptance') {
    patch({ [key]: [...values[key], ''] } as Partial<CaseEditorValues>)
  }
  function removeListItem(key: 'steps' | 'acceptance', i: number) {
    const next = values[key].filter((_, idx) => idx !== i)
    patch({ [key]: next.length > 0 ? next : [''] } as Partial<CaseEditorValues>)
  }

  function handleSubmit() {
    if (!valid) return
    onSubmit({
      title: values.title.trim(),
      steps: steps.map((s) => s.trim()).filter(Boolean),
      acceptance: acceptance.map((a) => a.trim()).filter(Boolean),
      priority: values.priority,
      assignee: values.assignee,
    })
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-xl gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border p-5">
          <DialogTitle className="text-base">
            {mode === 'create' ? 'New test case' : 'Edit test case'}
          </DialogTitle>
          <DialogDescription>
            {mode === 'create'
              ? 'Define the steps, acceptance criteria, and who runs it.'
              : 'Update the steps, acceptance criteria, priority, or assignee.'}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            handleSubmit()
          }}
          className="flex max-h-[calc(90vh-9.5rem)] flex-col overflow-y-auto"
        >
          <div className="space-y-5 p-5">
            {/* Title */}
            <div className="space-y-1.5">
              <Label htmlFor={titleId}>Title</Label>
              <Input
                id={titleId}
                value={values.title}
                onChange={(e) => patch({ title: e.target.value })}
                placeholder="e.g. Add a product to the cart"
                autoComplete="off"
              />
            </div>

            {/* Steps */}
            <EditableList
              legend="Steps"
              hint="What the tester does, in order."
              addLabel="Add step"
              ordered
              items={steps}
              reduce={!!reduce}
              onChange={(i, text) => setListItem('steps', i, text)}
              onAdd={() => addListItem('steps')}
              onRemove={(i) => removeListItem('steps', i)}
              placeholder={(i) => `Step ${i + 1}`}
            />

            {/* Acceptance criteria */}
            <EditableList
              legend="Acceptance criteria"
              hint="What must be true to pass."
              addLabel="Add criterion"
              items={acceptance}
              reduce={!!reduce}
              onChange={(i, text) => setListItem('acceptance', i, text)}
              onAdd={() => addListItem('acceptance')}
              onRemove={(i) => removeListItem('acceptance', i)}
              placeholder={() => 'A condition that must hold'}
            />

            {/* Priority — segmented */}
            <fieldset className="space-y-1.5">
              <legend className="text-sm font-medium leading-none">Priority</legend>
              <div
                role="radiogroup"
                aria-label="Priority"
                className="inline-flex w-full rounded-lg border border-border bg-muted/40 p-0.5"
              >
                {PRIORITIES.map((p) => {
                  const selected = values.priority === p.value
                  return (
                    <button
                      key={p.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => patch({ priority: p.value })}
                      className={cn(
                        'relative flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
                        selected ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {selected && (
                        <motion.span
                          layoutId={reduce ? undefined : 'case-priority-active'}
                          transition={spring}
                          className="absolute inset-0 rounded-md bg-card shadow-sm ring-1 ring-inset ring-border"
                        />
                      )}
                      <span className="relative z-10">{p.label}</span>
                    </button>
                  )
                })}
              </div>
            </fieldset>

            {/* Assignee — two-step control */}
            <AssigneePicker
              value={values.assignee}
              reduce={!!reduce}
              onChange={(assignee) => patch({ assignee })}
            />
          </div>

          <DialogFooter className="gap-2 border-t border-border p-5 pt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!valid}>
              {mode === 'create' ? 'Add test case' : 'Save changes'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// ── Editable list (steps / criteria) ─────────────────────────────────────────

function EditableList({
  legend,
  hint,
  addLabel,
  items,
  ordered,
  reduce,
  onChange,
  onAdd,
  onRemove,
  placeholder,
}: {
  legend: string
  hint: string
  addLabel: string
  items: string[]
  ordered?: boolean
  reduce: boolean
  onChange: (i: number, text: string) => void
  onAdd: () => void
  onRemove: (i: number) => void
  placeholder: (i: number) => string
}) {
  const canRemove = items.length > 1
  return (
    <fieldset className="space-y-1.5">
      <div className="flex items-baseline justify-between">
        <legend className="text-sm font-medium leading-none">{legend}</legend>
        <span className="text-xs text-muted-foreground">{hint}</span>
      </div>
      <ul className="space-y-2">
        <AnimatePresence initial={false}>
          {items.map((item, i) => (
            <motion.li
              key={i}
              layout={!reduce}
              initial={reduce ? false : { opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -4 }}
              transition={{ duration: dur.fast, ease: ease.out }}
              className="flex items-center gap-2"
            >
              {ordered && (
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground tabular-nums">
                  {i + 1}
                </span>
              )}
              <Input
                value={item}
                onChange={(e) => onChange(i, e.target.value)}
                placeholder={placeholder(i)}
                aria-label={`${legend} item ${i + 1}`}
                autoComplete="off"
              />
              <button
                type="button"
                onClick={() => onRemove(i)}
                disabled={!canRemove}
                aria-label={`Remove ${legend.toLowerCase()} item ${i + 1}`}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-40"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      <Button type="button" variant="ghost" size="sm" onClick={onAdd} className="text-muted-foreground">
        <Plus className="h-4 w-4" />
        {addLabel}
      </Button>
    </fieldset>
  )
}

// ── Assignee picker (AI agent / human, then a name) ──────────────────────────

function AssigneePicker({
  value,
  reduce,
  onChange,
}: {
  value: Assignee
  reduce: boolean
  onChange: (assignee: Assignee) => void
}) {
  const isAi = value.type === 'ai'
  const names = isAi ? AI_AGENTS : HUMANS

  function setType(type: Assignee['type']) {
    if (type === value.type) return
    const roster = type === 'ai' ? AI_AGENTS : HUMANS
    onChange({ type, name: roster[0] })
  }

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium leading-none">Assignee</legend>

      {/* Step 1 — who runs it */}
      <div role="radiogroup" aria-label="Assignee type" className="grid grid-cols-2 gap-2">
        <TypeOption
          selected={isAi}
          onClick={() => setType('ai')}
          label="AI agent"
          detail="Runs in a browser"
          icon={<Bot className="h-4 w-4" />}
        />
        <TypeOption
          selected={!isAi}
          onClick={() => setType('human')}
          label="Human"
          detail="Manual tester"
          icon={
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-foreground/15 text-[9px] font-semibold leading-none">
              {initials(value.type === 'human' ? value.name : HUMANS[0])}
            </span>
          }
        />
      </div>

      {/* Step 2 — which one */}
      <div className="flex flex-wrap gap-1.5">
        {names.map((name) => {
          const selected = value.name === name
          return (
            <button
              key={name}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange({ type: value.type, name })}
              className={cn(
                'relative inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
                selected
                  ? isAi
                    ? 'border-agent/40 bg-agent/10 text-agent'
                    : 'border-foreground/25 bg-secondary text-secondary-foreground'
                  : 'border-border text-muted-foreground hover:text-foreground',
              )}
            >
              {selected && (
                <motion.span
                  layoutId={reduce ? undefined : 'case-assignee-active'}
                  transition={spring}
                  className={cn(
                    'absolute inset-0 rounded-full ring-1 ring-inset',
                    isAi ? 'ring-agent/40' : 'ring-foreground/25',
                  )}
                />
              )}
              <span className="relative z-10 inline-flex items-center gap-1.5">
                {isAi ? (
                  <Bot className="h-3.5 w-3.5" />
                ) : (
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-foreground/15 text-[9px] font-semibold leading-none">
                    {initials(name)}
                  </span>
                )}
                {name}
              </span>
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

function TypeOption({
  selected,
  onClick,
  label,
  detail,
  icon,
}: {
  selected: boolean
  onClick: () => void
  label: string
  detail: string
  icon: React.ReactNode
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={cn(
        'flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
        selected ? 'border-agent/50 bg-agent/5' : 'border-border hover:border-foreground/30',
      )}
    >
      <span
        className={cn(
          'grid h-8 w-8 shrink-0 place-items-center rounded-md',
          selected ? 'bg-agent/15 text-agent' : 'bg-muted text-muted-foreground',
        )}
      >
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium">{label}</span>
        <span className="block truncate text-xs text-muted-foreground">{detail}</span>
      </span>
    </button>
  )
}
