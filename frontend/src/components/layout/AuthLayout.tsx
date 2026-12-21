import { Outlet } from 'react-router'

/** Login, register and reset password: a centred column, no sidebar. Each page brings its own card. */
export function AuthLayout() {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-6 bg-muted/40 p-4">
      <div className="text-lg font-semibold">JobTrack AI</div>
      <div className="w-full max-w-sm">
        <Outlet />
      </div>
    </div>
  )
}
