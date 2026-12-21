import { Navigate, Outlet } from 'react-router'
import { useAuth } from '@/hooks/useAuth'
import { FullPageSpinner } from './FullPageSpinner'
import { ServerErrorCard } from './ServerErrorCard'

/** Wraps /login and /register: someone already logged in has no business there. */
export function GuestOnly() {
  const { status, retry } = useAuth()

  switch (status) {
    case 'loading':
      return <FullPageSpinner />
    case 'error':
      return <ServerErrorCard onRetry={retry} />
    case 'authenticated':
      return <Navigate to="/dashboard" replace />
    case 'guest':
      return <Outlet />
  }
}
