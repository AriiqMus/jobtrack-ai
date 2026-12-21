import { Link } from 'react-router'

export function NotFoundPage() {
  return (
    <main className="mx-auto max-w-sm space-y-2 p-8">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="text-muted-foreground">There's nothing at this address.</p>
      <Link to="/" className="text-sm font-medium underline underline-offset-4">
        Go home
      </Link>
    </main>
  )
}
