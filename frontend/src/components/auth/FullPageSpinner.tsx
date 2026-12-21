import { LoaderCircle } from 'lucide-react'

/** Shown while we find out who is logged in (GET /me). role="status" lets screen readers announce it. */
export function FullPageSpinner() {
  return (
    <div role="status" aria-label="Loading" className="flex min-h-svh items-center justify-center">
      <LoaderCircle className="size-6 animate-spin text-muted-foreground" aria-hidden />
    </div>
  )
}
