import { useAuth } from '@/hooks/useAuth'

// Placeholder until the dashboard feature (spec §10, page 4). Only rendered behind RequireAuth.
export function DashboardPage() {
  const { user } = useAuth()

  return (
    <main className="space-y-2 p-8">
      <h1 className="text-2xl font-semibold">Hi, {user?.full_name}</h1>
      <p className="text-muted-foreground">Your dashboard is coming soon.</p>
    </main>
  )
}
