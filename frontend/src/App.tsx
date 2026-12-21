/**
 * The route table (spec §10). Providers (router, query cache) live in main.tsx, so tests can
 * render <App/> inside their own.
 *
 *   /                 → /dashboard or /login, depending on whether a token is stored
 *   /login, /register → only for guests (GuestOnly)
 *   /reset-password   → anyone: a reset link must work even if this browser is logged in
 *   everything else in the sidebar → only for logged-in users (RequireAuth)
 */
import { Navigate, Route, Routes } from 'react-router'
import { getToken } from '@/api/token'
import { AuthEvents } from '@/components/auth/AuthEvents'
import { GuestOnly } from '@/components/auth/GuestOnly'
import { RequireAuth } from '@/components/auth/RequireAuth'
import { ComingSoonPage } from '@/pages/ComingSoonPage'
import { DashboardPage } from '@/pages/DashboardPage'
import { LoginPage } from '@/pages/LoginPage'
import { NotFoundPage } from '@/pages/NotFoundPage'

function App() {
  return (
    <>
      <AuthEvents />
      <Routes>
        <Route path="/" element={<Navigate to={getToken() ? '/dashboard' : '/login'} replace />} />

        <Route element={<GuestOnly />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<ComingSoonPage title="Create your account" />} />
        </Route>

        <Route path="/reset-password" element={<ComingSoonPage title="Reset your password" />} />

        <Route element={<RequireAuth />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/applications" element={<ComingSoonPage title="Applications" />} />
          <Route path="/resumes" element={<ComingSoonPage title="Resumes" />} />
          <Route path="/matcher" element={<ComingSoonPage title="Job Matcher" />} />
          <Route path="/reminders" element={<ComingSoonPage title="Reminders" />} />
          <Route path="/settings" element={<ComingSoonPage title="Settings" />} />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  )
}

export default App
