import { Link, useParams } from 'react-router-dom'
import { Box, PanelLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { ThemeToggle } from '@/components/shared/ThemeToggle'
import { useStore } from '@/lib/store'

export function TopBar({ onToggleSidebar }: { onToggleSidebar: () => void }) {
  const { id } = useParams()
  const { getProject } = useStore()
  const project = id ? getProject(id) : undefined

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-card/80 px-4 backdrop-blur">
      <Button variant="ghost" size="icon" onClick={onToggleSidebar} aria-label="Toggle sidebar">
        <PanelLeft className="h-4 w-4" />
      </Button>

      <Link to="/" className="group flex items-center gap-2.5" aria-label="BlackBox home">
        <span className="relative flex h-7 w-7 items-center justify-center overflow-hidden rounded-md bg-grad-agent text-white shadow-sm">
          {/* subtle inner top highlight for a glassy, raised feel */}
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-white/25"
            style={{ maskImage: 'linear-gradient(to bottom, black, transparent)' }}
          />
          <Box className="relative h-4 w-4" strokeWidth={2.25} />
        </span>
        <span className="text-sm font-semibold tracking-tight">BlackBox</span>
      </Link>

      {project && (
        <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <ChevronRight className="h-4 w-4" />
          <span className="font-medium text-foreground">{project.name}</span>
        </div>
      )}

      <div className="ml-auto flex items-center gap-1">
        <ThemeToggle />
        <Avatar>
          <AvatarFallback>QA</AvatarFallback>
        </Avatar>
      </div>
    </header>
  )
}
