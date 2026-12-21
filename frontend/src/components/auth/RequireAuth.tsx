import { Navigate, Outlet, useLocation } from 'react-router'
import { getSessionEndReason } from '@/api/token'
import { useAuth } from '@/hooks/useAuth'
import { FullPageSpinner } from './FullPageSpinner'
import type { LoginState } from './loginState'
import { ServerErrorCard } from './ServerErrorCard'

/**
 * Wraps every page that needs a logged-in user (a "layout route": its child routes render
 * in <Outlet/>). A guest is sent to /login, which remembers where they were going.
 */
export function RequireAuth() {
  const { status, retry } = useAuth()
  const { pathname, search } = useLocation()

  switch (status) {
    case 'loading':
      return <FullPageSpinner />
    case 'error':
      return <ServerErrorCard onRetry={retry} />
    case 'guest': {
      // This is the one place that sends a user to /login when a session ends, whatever
      // ended it: a 401 (reason 'expired'), a logout in another tab, or never logging in.
      const reason = getSessionEndReason()
      const state: LoginState = { from: { pathname, search }, ...(reason && { reason }) }
      return <Navigate to="/login" replace state={state} />
    }
    case 'authenticated':
      return <Outlet />
  }
}
