import { CircleAlert } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import type { MoveError } from '@/hooks/useMoveApplication'

/**
 * The latest failed move (spec D8). Alert has role="alert", so screen readers announce it as
 * soon as it appears. The card itself has already gone back to its column (or been removed).
 */
export function MoveErrorBanner({ error, onDismiss }: { error: MoveError; onDismiss: () => void }) {
  return (
    <Alert variant="destructive">
      <CircleAlert aria-hidden />
      <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
        <span>
          Couldn't move {error.company} to {error.to}. {error.message}
        </span>
        <Button size="sm" variant="outline" onClick={onDismiss}>
          Dismiss
        </Button>
      </AlertDescription>
    </Alert>
  )
}
