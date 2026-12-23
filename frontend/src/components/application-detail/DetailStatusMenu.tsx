import { ChevronDown, Loader2 } from 'lucide-react'
import type { Application, ApplicationStatus } from '@/api/types'
import { StatusBadge } from '@/components/applications/StatusBadge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { STATUSES } from '@/lib/applicationStatus'

/**
 * The status badge as a menu on the detail page (spec D5): "Move to {status}" for every other
 * status. Not optimistic here: the badge shows the cached detail, which changes only when the
 * server's answer (with the new history entry) is written in. Until then it reads "Saving…".
 * Disabled while saving, and in edit mode (status isn't part of the form).
 */
export function DetailStatusMenu({
  app,
  disabled,
  saving,
  onMove,
}: {
  app: Application
  disabled: boolean
  saving: boolean
  onMove: (to: ApplicationStatus) => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          aria-label={saving ? 'Saving…' : `Status: ${app.status}`}
          disabled={disabled || saving}
        >
          {saving ? (
            <>
              <Loader2 aria-hidden className="animate-spin" />
              Saving…
            </>
          ) : (
            <>
              <StatusBadge status={app.status} />
              <ChevronDown aria-hidden />
            </>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {STATUSES.filter((status) => status !== app.status).map((status) => (
          <DropdownMenuItem key={status} onSelect={() => onMove(status)}>
            Move to {status}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
