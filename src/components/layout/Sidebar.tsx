import { NavLink, useParams } from 'react-router-dom'
import { Compass, LayoutGrid, FileText, FolderKanban } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
}

export function Sidebar({ collapsed }: { collapsed: boolean }) {
  const { id } = useParams()
  const { getProject } = useStore()
  const project = id ? getProject(id) : undefined

  const topItems: NavItem[] = [{ to: '/', label: 'Projects', icon: FolderKanban, end: true }]
  const projectItems: NavItem[] = project
    ? [
        { to: `/p/${project.id}/discovery`, label: 'Discovery', icon: Compass },
        { to: `/p/${project.id}/board`, label: 'Board', icon: LayoutGrid },
        { to: `/p/${project.id}/report`, label: 'Report', icon: FileText },
      ]
    : []

  return (
    <aside
      className={cn(
        'shrink-0 border-r border-border bg-card/40 transition-[width] duration-200',
        collapsed ? 'w-[60px]' : 'w-56',
      )}
    >
      <nav className="flex flex-col gap-0.5 p-2.5">
        {topItems.map((item) => (
          <NavRow key={item.to} item={item} collapsed={collapsed} />
        ))}

        {project && (
          <>
            <div
              className={cn(
                'truncate px-3 pb-1 pt-5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground',
                collapsed && 'sr-only',
              )}
            >
              {project.name}
            </div>
            {projectItems.map((item) => (
              <NavRow key={item.to} item={item} collapsed={collapsed} />
            ))}
          </>
        )}
      </nav>
    </aside>
  )
}

function NavRow({ item, collapsed }: { item: NavItem; collapsed: boolean }) {
  const Icon = item.icon
  return (
    <NavLink
      to={item.to}
      end={item.end}
      title={collapsed ? item.label : undefined}
      className={({ isActive }) =>
        cn(
          'group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
          collapsed && 'justify-center px-0',
          isActive
            ? 'bg-primary/10 font-medium text-primary'
            : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
        )
      }
    >
      {({ isActive }) => (
        <>
          {/* active accent rail */}
          <span
            aria-hidden
            className={cn(
              'absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-primary transition-opacity',
              collapsed && 'hidden',
              isActive ? 'opacity-100' : 'opacity-0',
            )}
          />
          <Icon className="h-4 w-4 shrink-0" />
          {!collapsed && <span className="truncate">{item.label}</span>}
        </>
      )}
    </NavLink>
  )
}
