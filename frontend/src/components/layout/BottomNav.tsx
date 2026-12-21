import { NavLink } from 'react-router'
import { cn } from '@/lib/utils'
import { NAV_ITEMS } from './nav'

/** The phone menu, fixed to the bottom of the screen (narrower than md). */
export function BottomNav() {
  return (
    <nav
      aria-label="Main (mobile)"
      className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-6 border-t bg-background md:hidden"
    >
      {NAV_ITEMS.map(({ label, to, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) =>
            cn(
              'flex flex-col items-center gap-1 px-1 py-2 text-[11px] text-muted-foreground',
              isActive && 'font-medium text-foreground',
            )
          }
        >
          <Icon className="size-5" aria-hidden />
          <span className="max-w-full truncate">{label}</span>
        </NavLink>
      ))}
    </nav>
  )
}
