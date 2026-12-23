/**
 * Offers back the edit draft left when a session ended mid-edit (spec D15b). Restore opens
 * the form on the latest data with the draft's fields applied; Discard deletes the draft.
 */
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { formatTime } from '@/lib/dates'

export function DraftNotice({
  savedAt,
  onRestore,
  onDiscard,
}: {
  savedAt: string
  onRestore: () => void
  onDiscard: () => void
}) {
  return (
    <Alert>
      <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
        <span>You have unsaved changes from {formatTime(savedAt)}.</span>
        <span className="flex gap-2">
          <Button size="sm" onClick={onRestore}>
            Restore
          </Button>
          <Button size="sm" variant="outline" onClick={onDiscard}>
            Discard
          </Button>
        </span>
      </AlertDescription>
    </Alert>
  )
}
