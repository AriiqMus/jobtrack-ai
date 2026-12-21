import { NavLink } from 'react-router'
import { cn } from '@/lib/utils'
import { useAuth } from '@/hooks/useAuth'
import { LogoutButton } from './LogoutButton'
import { NAV_ITEMS } from './nav'

/** The desktop sidebar (md and wider). Hidden on phones, where BottomNav takes over. */
export function Sidebar() {
  const { user } = useAuth()

  return (
    <aside className="hidden w-60 shrink-0 flex-col border-r bg-muted/30 md:flex">
      <div className="px-5 py-5 text-lg font-semibold">JobTrack AI</div>

      <nav aria-label="Main" className="flex flex-1 flex-col gap-1 px-3">
        {NAV_ITEMS.map(({ label, to, icon: Icon }) => (
          // NavLink adds aria-current="page" to the link for the current page.
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
                isActive &&
                  'bg-primary font-medium text-primary-foreground hover:bg-primary hover:text-primary-foreground',
              )
            }
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </NavLink>
        ))}
      </nav>

      <div className="flex items-center justify-between gap-2 border-t px-5 py-4">
        <span className="truncate text-sm font-medium">{user?.full_name}</span>
        <LogoutButton />
      </div>
    </aside>
  )
}
