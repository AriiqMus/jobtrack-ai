import { Outlet } from 'react-router'
import { BottomNav } from './BottomNav'
import { LogoutButton } from './LogoutButton'
import { Sidebar } from './Sidebar'

/**
 * The frame around every logged-in page (spec §10): a sidebar from md up; on phones, a top
 * bar plus a bottom menu. The page itself renders in <Outlet/>.
 */
export function AppLayout() {
  return (
    <div className="flex min-h-svh">
      <Sidebar />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b px-4 py-2 md:hidden">
          <span className="font-semibold">JobTrack AI</span>
          <LogoutButton />
        </header>

        {/* Bottom padding on phones keeps content clear of the fixed bottom menu. */}
        <div className="flex-1 pb-20 md:pb-0">
          <Outlet />
        </div>
      </div>

      <BottomNav />
    </div>
  )
}
