import { MoreHorizontal } from 'lucide-react'
import type { ApplicationListItem, ApplicationStatus } from '@/api/types'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { STATUSES } from '@/lib/applicationStatus'
import { STOP_CARD_EVENTS } from './stopCardEvents'

/** The "⋯" menu on a card: Move to each other status, then Open. For phones and keyboards. */
export function MoveToMenu({
  card,
  disabled,
  onMove,
  onOpen,
}: {
  card: ApplicationListItem
  disabled: boolean
  onMove: (to: ApplicationStatus) => void
  onOpen: () => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild {...STOP_CARD_EVENTS}>
        <Button
          variant="ghost"
          size="icon"
          className="size-7 shrink-0"
          aria-label={`Actions for ${card.company}`}
          disabled={disabled}
        >
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44" {...STOP_CARD_EVENTS}>
        {STATUSES.filter((status) => status !== card.status).map((status) => (
          <DropdownMenuItem key={status} onSelect={() => onMove(status)}>
            Move to {status}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onOpen}>Open</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
