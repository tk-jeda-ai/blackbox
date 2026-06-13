import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import {
  KeyRound,
  ShieldCheck,
  Compass,
  FileUp,
  Plus,
  Check,
  Trash2,
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { useStore } from '@/lib/store'
import { dur, ease, spring, springSoft } from '@/lib/motion'

interface CredSet {
  id: string
  label: string
  username: string
}

type Source = 'explore' | 'doc'
type AuthMode = 'none' | 'login'

export function ProjectSetup() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { getProject, runDiscovery } = useStore()
  const project = getProject(id)
  const reduce = useReducedMotion()

  const [url, setUrl] = useState(project?.targetUrl ?? 'https://app.demo.store')
  // Seeded sample app needs no login → lead with the secure-by-default choice.
  const [authMode, setAuthMode] = useState<AuthMode>('none')
  const [creds, setCreds] = useState<CredSet[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [draft, setDraft] = useState({ label: '', username: '', password: '' })
  const [showPassword, setShowPassword] = useState(false)
  // The freshly-saved set id drives the one-shot "Secured" lock + ring-ping.
  const [justSaved, setJustSaved] = useState<string | null>(null)
  const [source, setSource] = useState<Source>('explore')
  const [docName, setDocName] = useState<string | null>(null)
  const credId = useState(() => {
    let n = 0
    return () => `cred-${++n}`
  })[0]

  // Clear the "Secured" flourish shortly after it plays.
  useEffect(() => {
    if (!justSaved) return
    const t = setTimeout(() => setJustSaved(null), 1400)
    return () => clearTimeout(t)
  }, [justSaved])

  if (!project) return <NotFound />

  const draftReady = Boolean(draft.label && draft.username && draft.password)

  function addCred() {
    if (!draft.label || !draft.username || !draft.password) return
    const newId = credId()
    setCreds((prev) => [...prev, { id: newId, label: draft.label, username: draft.username }])
    setActiveId(newId)
    setDraft({ label: '', username: '', password: '' })
    setShowPassword(false)
    setJustSaved(newId)
  }

  function removeCred(targetId: string) {
    setCreds((prev) => {
      const next = prev.filter((c) => c.id !== targetId)
      if (activeId === targetId) setActiveId(next.length ? next[next.length - 1].id : null)
      return next
    })
  }

  function start() {
    runDiscovery(id)
    navigate(`/p/${id}/discovery`)
  }

  return (
    <div className="mx-auto max-w-3xl px-6 py-8">
      <div className="mb-6">
        <h1 className="text-xl font-semibold tracking-tight">Project setup</h1>
        <p className="mt-1 text-sm text-muted-foreground">Confirm the target, add credentials if needed, then start discovery.</p>
      </div>

      <div className="grid gap-5">
        {/* Target */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Target</CardTitle>
            <CardDescription>The product BlackBox will explore and test.</CardDescription>
          </CardHeader>
          <CardContent>
            <Label htmlFor="url" className="mb-1.5 block">Target URL</Label>
            <Input id="url" value={url} onChange={(e) => setUrl(e.target.value)} />
          </CardContent>
        </Card>

        {/* Credentials */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">Credentials</CardTitle>
                <CardDescription>Tell BlackBox how to reach the app.</CardDescription>
              </div>
              <Badge variant="muted">
                <Lock className="h-3 w-3" />
                Encrypted at rest
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Segmented auth choice */}
            <div role="radiogroup" aria-label="Authentication" className="grid gap-3 sm:grid-cols-2">
              <AuthOption
                icon={ShieldCheck}
                title="No login required"
                detail="The app is reachable without signing in."
                selected={authMode === 'none'}
                tone="success"
                badge="Default"
                onClick={() => setAuthMode('none')}
              />
              <AuthOption
                icon={KeyRound}
                title="This app needs sign-in"
                detail="Add one or more credential sets below."
                selected={authMode === 'login'}
                tone="agent"
                onClick={() => setAuthMode('login')}
              />
            </div>

            {/* Vault — revealed only when sign-in is required */}
            <AnimatePresence initial={false}>
              {authMode === 'login' && (
                <motion.div
                  key="vault"
                  initial={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
                  animate={reduce ? { opacity: 1 } : { opacity: 1, height: 'auto' }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
                  transition={{ duration: dur.base, ease: ease.out }}
                  className="overflow-hidden"
                >
                  <div className="space-y-3 pt-1">
                    {/* Saved key cards */}
                    <AnimatePresence initial={false}>
                      {creds.length > 0 && (
                        <motion.ul
                          key="keycards"
                          initial={reduce ? false : { opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
                          transition={{ duration: dur.fast, ease: ease.out }}
                          className="space-y-2"
                        >
                          <AnimatePresence initial={false}>
                            {creds.map((c) => {
                              const active = c.id === activeId
                              const secured = c.id === justSaved
                              return (
                                <motion.li
                                  key={c.id}
                                  layout={!reduce}
                                  initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
                                  animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
                                  exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
                                  transition={reduce ? { duration: dur.fast } : springSoft}
                                >
                                  <KeyCard
                                    cred={c}
                                    active={active}
                                    secured={secured}
                                    reduce={Boolean(reduce)}
                                    onActivate={() => setActiveId(c.id)}
                                    onRemove={() => removeCred(c.id)}
                                  />
                                </motion.li>
                              )
                            })}
                          </AnimatePresence>
                        </motion.ul>
                      )}
                    </AnimatePresence>

                    {/* Add-set form */}
                    <div className="rounded-lg border border-dashed border-border p-3">
                      <div className="grid gap-2 sm:grid-cols-3">
                        <Input
                          aria-label="Credential label"
                          placeholder="Label (e.g. Test buyer)"
                          value={draft.label}
                          onChange={(e) => setDraft({ ...draft, label: e.target.value })}
                        />
                        <Input
                          aria-label="Username"
                          autoComplete="off"
                          placeholder="Username"
                          value={draft.username}
                          onChange={(e) => setDraft({ ...draft, username: e.target.value })}
                        />
                        <div className="relative">
                          <Input
                            aria-label="Password"
                            autoComplete="new-password"
                            type={showPassword ? 'text' : 'password'}
                            placeholder="Password"
                            value={draft.password}
                            className="pr-9"
                            onChange={(e) => setDraft({ ...draft, password: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && draftReady) addCred()
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((v) => !v)}
                            disabled={!draft.password}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            aria-pressed={showPassword}
                            className="absolute inset-y-0 right-0 grid w-9 place-items-center text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40 disabled:hover:text-muted-foreground focus-visible:outline-none focus-visible:text-foreground"
                          >
                            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>
                      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                        <Button variant="outline" size="sm" onClick={addCred} disabled={!draftReady}>
                          <Plus className="h-3.5 w-3.5" />
                          Add credential set
                        </Button>
                        <AnimatePresence mode="wait" initial={false}>
                          {justSaved ? (
                            <motion.p
                              key="reassure"
                              initial={reduce ? { opacity: 0 } : { opacity: 0, x: -4 }}
                              animate={reduce ? { opacity: 1 } : { opacity: 1, x: 0 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: dur.base, ease: ease.out }}
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-success"
                            >
                              <ShieldCheck className="h-3.5 w-3.5" />
                              Encrypted at rest. Never shown again, never sent to the model in plaintext.
                            </motion.p>
                          ) : (
                            <motion.p
                              key="hint"
                              initial={reduce ? { opacity: 0 } : { opacity: 0 }}
                              animate={{ opacity: 1 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: dur.fast }}
                              className="text-xs text-muted-foreground"
                            >
                              Passwords are masked on entry and never shown again. (Prototype — nothing is stored.)
                            </motion.p>
                          )}
                        </AnimatePresence>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Secure-by-default reassurance when no login is needed */}
            <AnimatePresence initial={false}>
              {authMode === 'none' && (
                <motion.div
                  key="noauth"
                  initial={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
                  animate={reduce ? { opacity: 1 } : { opacity: 1, height: 'auto' }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
                  transition={{ duration: dur.base, ease: ease.out }}
                  className="overflow-hidden"
                >
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <ShieldCheck className="h-3.5 w-3.5 text-success" />
                    BlackBox will explore as an anonymous visitor — no credentials needed.
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </CardContent>
        </Card>

        {/* Knowledge source */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Knowledge source</CardTitle>
            <CardDescription>How BlackBox learns what to test.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            <SourceOption
              icon={Compass}
              title="AI explores"
              detail="Opus crawls the app and lists its features."
              selected={source === 'explore'}
              onClick={() => setSource('explore')}
              badge="Default"
            />
            <SourceOption
              icon={FileUp}
              title="Upload doc"
              detail="Provide a user guide as the source instead."
              selected={source === 'doc'}
              onClick={() => setSource('doc')}
            />
            <AnimatePresence initial={false}>
              {source === 'doc' && (
                <motion.div
                  key="doc-upload"
                  initial={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
                  animate={reduce ? { opacity: 1 } : { opacity: 1, height: 'auto' }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
                  transition={{ duration: dur.base, ease: ease.out }}
                  className="overflow-hidden sm:col-span-2"
                >
                  <div className="pt-1">
                    <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-border px-3 py-3 text-sm transition-colors hover:bg-accent">
                      <FileUp className="h-4 w-4 text-muted-foreground" />
                      <span className="text-muted-foreground">{docName ?? 'Choose a file (PDF, Markdown…)'}</span>
                      <input
                        type="file"
                        className="hidden"
                        onChange={(e) => setDocName(e.target.files?.[0]?.name ?? null)}
                      />
                    </label>
                    <p className="mt-1.5 text-xs text-muted-foreground">Prototype: the file is not parsed; discovery uses sample data.</p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button onClick={start} size="lg">
            Start discovery
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  )
}

function KeyCard({
  cred,
  active,
  secured,
  reduce,
  onActivate,
  onRemove,
}: {
  cred: CredSet
  active: boolean
  secured: boolean
  reduce: boolean
  onActivate: () => void
  onRemove: () => void
}) {
  return (
    <div
      className={cn(
        'relative flex items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors',
        active ? 'border-agent/40 bg-agent/5' : 'border-border',
      )}
    >
      {/* Green ring-ping on the freshly-secured set */}
      <AnimatePresence>
        {secured && !reduce && (
          <motion.span
            aria-hidden
            initial={{ opacity: 0.5, scale: 1 }}
            animate={{ opacity: 0, scale: 1.04 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.6, ease: ease.out }}
            className="pointer-events-none absolute inset-0 rounded-lg ring-2 ring-success"
          />
        )}
      </AnimatePresence>

      {/* Radio-style active affordance with sliding indicator */}
      <button
        type="button"
        role="radio"
        aria-checked={active}
        aria-label={active ? `${cred.label} is the active credential set` : `Use ${cred.label}`}
        onClick={onActivate}
        className="relative grid h-5 w-5 shrink-0 place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
      >
        <span
          className={cn(
            'h-5 w-5 rounded-full border transition-colors',
            active ? 'border-agent' : 'border-border',
          )}
        />
        {active && (
          <motion.span
            layoutId={reduce ? undefined : 'active-cred'}
            transition={spring}
            className="absolute inset-0 grid place-items-center rounded-full bg-agent text-agent-foreground"
          >
            <Check className="h-3 w-3" strokeWidth={3} />
          </motion.span>
        )}
      </button>

      {/* Lock flourish: KeyRound → ShieldCheck on save, then settles */}
      <div className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
        <AnimatePresence mode="wait" initial={false}>
          {secured ? (
            <motion.span
              key="secured"
              initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6, rotate: -12 }}
              animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1, rotate: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.8 }}
              transition={reduce ? { duration: dur.fast } : { duration: 0.15, ease: ease.out }}
              className="text-success"
            >
              <ShieldCheck className="h-4 w-4" />
            </motion.span>
          ) : (
            <motion.span
              key="key"
              initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.8 }}
              animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.8 }}
              transition={{ duration: dur.fast }}
            >
              <KeyRound className="h-4 w-4" />
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 truncate text-sm font-medium">
          {cred.label}
          {active && (
            <span className="inline-flex items-center rounded-full bg-agent/10 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-agent">
              Active
            </span>
          )}
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {cred.username} · <span className="tracking-tight">••••••••</span>
        </p>
      </div>

      <button
        type="button"
        onClick={onRemove}
        className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
        aria-label={`Remove ${cred.label}`}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}

function AuthOption({
  icon: Icon,
  title,
  detail,
  selected,
  tone,
  badge,
  onClick,
}: {
  icon: typeof ShieldCheck
  title: string
  detail: string
  selected: boolean
  tone: 'success' | 'agent'
  badge?: string
  onClick: () => void
}) {
  const accent =
    tone === 'success'
      ? { border: 'border-success/50', bg: 'bg-success/5', ring: 'ring-success/30', icon: 'text-success' }
      : { border: 'border-agent/50', bg: 'bg-agent/5', ring: 'ring-agent/30', icon: 'text-agent' }
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={cn(
        'flex flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
        selected ? cn(accent.border, accent.bg, 'ring-1', accent.ring) : 'border-border hover:bg-accent',
      )}
    >
      <div className="flex w-full items-center gap-2">
        <Icon className={cn('h-4 w-4', selected ? accent.icon : 'text-muted-foreground')} />
        <span className="text-sm font-medium">{title}</span>
        {badge && <Badge variant="muted" className="ml-auto">{badge}</Badge>}
      </div>
      <span className="text-xs text-muted-foreground">{detail}</span>
    </button>
  )
}

function SourceOption({
  icon: Icon,
  title,
  detail,
  selected,
  onClick,
  badge,
}: {
  icon: typeof Compass
  title: string
  detail: string
  selected: boolean
  onClick: () => void
  badge?: string
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={cn(
        'flex flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
        selected ? 'border-primary bg-primary/5 ring-1 ring-primary/30' : 'border-border hover:bg-accent',
      )}
    >
      <div className="flex w-full items-center gap-2">
        <Icon className={cn('h-4 w-4', selected ? 'text-primary' : 'text-muted-foreground')} />
        <span className="text-sm font-medium">{title}</span>
        {badge && <Badge variant="muted" className="ml-auto">{badge}</Badge>}
      </div>
      <span className="text-xs text-muted-foreground">{detail}</span>
    </button>
  )
}

function NotFound() {
  return <div className="px-6 py-10 text-sm text-muted-foreground">Project not found.</div>
}
