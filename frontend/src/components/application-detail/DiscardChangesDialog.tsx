import { useRef } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'

/**
 * "Discard your changes?" (spec D15): the one dialog for Cancel, a blocked navigation and
 * Log out. Escape or a click outside counts as Keep editing.
 *
 * Radix also closes the dialog after Discard, and that close must not count as Keep editing:
 * for a blocked browser Back, a reset() straight after proceed() would cancel the navigation.
 */
export function DiscardChangesDialog({
  open,
  label,
  onKeep,
  onDiscard,
}: {
  open: boolean
  label: string
  onKeep: () => void
  onDiscard: () => void
}) {
  const discarding = useRef(false)

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !discarding.current) onKeep()
        discarding.current = false
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Discard your changes?</AlertDialogTitle>
          <AlertDialogDescription>
            Your changes to {label} haven't been saved.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep editing</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              discarding.current = true
              onDiscard()
            }}
          >
            Discard
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
