import { cn } from '@/lib/utils'

export function ConfidenceTag({ value, className }: { value?: number; className?: string }) {
  if (value === undefined) return <span className="text-xs text-muted-foreground">—</span>
  const pct = Math.round(value * 100)
  const tone = value >= 0.8 ? 'text-success' : value >= 0.6 ? 'text-warning' : 'text-destructive'
  return (
    <span className={cn('inline-flex items-baseline gap-1 text-xs font-medium', className)}>
      <span className={tone}>{pct}%</span>
      <span className="text-muted-foreground">conf.</span>
    </span>
  )
}
