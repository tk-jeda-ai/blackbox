import { Bot } from 'lucide-react'
import type { Assignee } from '@/mock/data'
import { cn } from '@/lib/utils'

function initials(name: string) {
  return name
    .split(' ')
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

export function AssigneeChip({
  assignee,
  className,
  interactive,
}: {
  assignee: Assignee
  className?: string
  interactive?: boolean
}) {
  const isAi = assignee.type === 'ai'
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium',
        // The brand purple can't reach 4.5:1 as text on its own 10% tint, so the
        // label stays --foreground and the colour rides the icon only (P1-4).
        isAi
          ? 'border-primary/30 bg-primary/10 text-foreground'
          : 'border-border bg-secondary text-secondary-foreground',
        interactive && 'cursor-pointer transition-colors hover:border-primary/50',
        className,
      )}
    >
      {isAi ? (
        <Bot className="h-3.5 w-3.5 text-primary" />
      ) : (
        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-foreground/15 text-[9px] font-semibold leading-none">
          {initials(assignee.name)}
        </span>
      )}
      {assignee.name}
    </span>
  )
}
