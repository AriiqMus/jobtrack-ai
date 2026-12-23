import { Link } from 'react-router'
import { cn } from '@/lib/utils'

export type ApplicationsView = 'board' | 'table'

/**
 * Board / Table switch. They're links, not buttons: each view has its own URL, so Back,
 * bookmarks and open-in-new-tab work. Board drops the table's filters (spec D10).
 */
export function ViewTabs({ view }: { view: ApplicationsView }) {
  const tabs = [
    { label: 'Board', to: '/applications', active: view === 'board' },
    { label: 'Table', to: '/applications?view=table', active: view === 'table' },
  ]

  return (
    <nav aria-label="View" className="inline-flex rounded-lg bg-muted p-1">
      {tabs.map((tab) => (
        <Link
          key={tab.label}
          to={tab.to}
          aria-current={tab.active ? 'page' : undefined}
          className={cn(
            'rounded-md px-3 py-1 text-sm text-muted-foreground transition-colors',
            tab.active && 'bg-background font-medium text-foreground shadow-sm',
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  )
}
