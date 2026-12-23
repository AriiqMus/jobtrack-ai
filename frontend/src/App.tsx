/**
 * The route table (spec §10). Providers (the data router and the query cache) live in main.tsx,
 * so tests can render <App/> inside their own. These <Routes> are descendant routes of the
 * router's single catch-all route: they match exactly as they did under <BrowserRouter>.
 *
 *   /                 → /dashboard or /login, depending on whether a token is stored
 *   /login, /register → only for guests (GuestOnly)
 *   /reset-password   → anyone: a reset link must work even if this browser is logged in
 *   everything else in the sidebar → only for logged-in users (RequireAuth), in AppLayout
 *
 * Login, register and reset share AuthLayout (centred, no sidebar).
 */
import { Navigate, Route, Routes } from 'react-router'
import { getToken } from '@/api/token'
import { AuthEvents } from '@/components/auth/AuthEvents'
import { GuestOnly } from '@/components/auth/GuestOnly'
import { RequireAuth } from '@/components/auth/RequireAuth'
import { AppLayout } from '@/components/layout/AppLayout'
import { AuthLayout } from '@/components/layout/AuthLayout'
import { ApplicationDetailPage } from '@/pages/ApplicationDetailPage'
import { ApplicationsPage } from '@/pages/ApplicationsPage'
import { ComingSoonPage } from '@/pages/ComingSoonPage'
import { DashboardPage } from '@/pages/DashboardPage'
import { LoginPage } from '@/pages/LoginPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { RegisterPage } from '@/pages/RegisterPage'
import { ResetPasswordPage } from '@/pages/ResetPasswordPage'

function App() {
  return (
    <>
      <AuthEvents />
      <Routes>
        <Route path="/" element={<Navigate to={getToken() ? '/dashboard' : '/login'} replace />} />

        <Route element={<AuthLayout />}>
          <Route element={<GuestOnly />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
          </Route>
          <Route path="/reset-password" element={<ResetPasswordPage />} />
        </Route>

        <Route element={<RequireAuth />}>
          <Route element={<AppLayout />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/applications" element={<ApplicationsPage />} />
            {/* The detail page arrives with spec B. */}
            <Route path="/applications/:id" element={<ApplicationDetailPage />} />
            <Route path="/resumes" element={<ComingSoonPage title="Resumes" />} />
            <Route path="/matcher" element={<ComingSoonPage title="Job Matcher" />} />
            <Route path="/reminders" element={<ComingSoonPage title="Reminders" />} />
            <Route path="/settings" element={<ComingSoonPage title="Settings" />} />
          </Route>
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  )
}

export default App
