import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from '@/hooks/useAuth'
import { FullPageSpinner } from './FullPageSpinner'
import type { LoginState } from './loginState'
import { ServerErrorCard } from './ServerErrorCard'

/**
 * Wraps /login and /register: someone logged in has no business there.
 *
 * This is also how a successful login or registration moves on. The form only stores the
 * token; this component then sees 'authenticated' and goes to the page the user originally
 * wanted (state.from, set by RequireAuth), or /dashboard. Keeping that redirect in one place
 * stops two navigations from racing.
 */
export function GuestOnly() {
  const { status, retry } = useAuth()
  const from = (useLocation().state as LoginState | null)?.from

  switch (status) {
    case 'loading':
      return <FullPageSpinner />
    case 'error':
      return <ServerErrorCard onRetry={retry} />
    case 'authenticated':
      return <Navigate to={from ? from.pathname + from.search : '/dashboard'} replace />
    case 'guest':
      return <Outlet />
  }
}
