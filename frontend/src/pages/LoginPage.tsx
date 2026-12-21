// STUB: Task 6 replaces the body with the login form; the notices stay.
import { useLocation } from 'react-router'
import type { LoginState } from '@/components/auth/loginState'
import { Alert, AlertDescription } from '@/components/ui/alert'

const NOTICES: Record<NonNullable<LoginState['reason']>, string> = {
  expired: 'Your session has expired. Please log in again.',
  'password-reset': 'Your password has been reset. Log in with your new password.',
}

export function LoginPage() {
  const state = useLocation().state as LoginState | null
  const notice = state?.reason ? NOTICES[state.reason] : null

  return (
    <main className="mx-auto max-w-sm space-y-4 p-8">
      <h1 className="text-2xl font-semibold">Log in</h1>
      {notice && (
        <Alert>
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}
    </main>
  )
}
