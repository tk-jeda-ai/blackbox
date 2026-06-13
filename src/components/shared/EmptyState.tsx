import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon
  title: string
  description?: string
  action?: React.ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card/40 px-6 py-16 text-center',
        className,
      )}
    >
      <div className="relative mb-4 flex h-14 w-14 items-center justify-center">
        {/* soft halo behind the glyph for a little depth */}
        <span
          aria-hidden
          className="absolute inset-0 rounded-full bg-muted-foreground/10 blur-md"
        />
        <span className="relative flex h-12 w-12 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-sm">
          <Icon className="h-5 w-5" />
        </span>
      </div>
      <p className="text-sm font-semibold text-foreground">{title}</p>
      {description && (
        <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">{description}</p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
