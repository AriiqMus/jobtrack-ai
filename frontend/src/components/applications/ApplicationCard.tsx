import { useDraggable } from '@dnd-kit/core'
import { Loader2 } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import type { ApplicationListItem, ApplicationStatus } from '@/api/types'
import { fromHere } from '@/lib/backTarget'
import { formatDateOnly } from '@/lib/dates'
import { cn } from '@/lib/utils'
import { MoveToMenu } from './MoveToMenu'
import { STOP_CARD_EVENTS } from './stopCardEvents'

const detailOf = (card: ApplicationListItem) =>
  card.date_applied ? `Applied ${formatDateOnly(card.date_applied)}` : card.location

/**
 * One application on the board: company (a real link), job title, then the date applied or
 * the location, and the "⋯" menu. The whole card is draggable (spec D9).
 *
 * It's a role="group", not dnd-kit's default role="button": a button's contents are
 * presentational to screen readers, which would hide the link and the menu inside it.
 * Text is rendered by React, never as HTML, so "<b>Grab</b>" shows literally.
 */
export function ApplicationCard({
  card,
  locked,
  onMove,
  onOpen,
}: {
  card: ApplicationListItem
  locked: boolean
  onMove: (to: ApplicationStatus) => void
  onOpen: () => void
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: card.id,
    data: { status: card.status },
    disabled: locked,
    attributes: { role: 'group', roleDescription: 'draggable card' },
  })

  // Both refs on the card: setActivatorNodeRef makes dnd-kit ignore Space/Enter that come from
  // inside the card (the link, the menu), on top of STOP_CARD_EVENTS.
  const ref = (node: HTMLElement | null) => {
    setNodeRef(node)
    setActivatorNodeRef(node)
  }
  const detail = detailOf(card)
  const location = useLocation()

  return (
    <article
      ref={ref}
      {...attributes}
      {...listeners}
      aria-label={`${card.company}, ${card.job_title}`}
      aria-busy={locked || undefined}
      onClick={onOpen}
      className={cn(
        'cursor-grab touch-manipulation rounded-lg border bg-card p-3 shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring',
        isDragging && 'opacity-40',
        locked && 'cursor-progress opacity-60',
      )}
    >
      <div className="flex items-start gap-1">
        <Link
          to={`/applications/${card.id}`}
          state={fromHere(location)}
          className="min-w-0 flex-1 font-medium break-words hover:underline"
          {...STOP_CARD_EVENTS}
        >
          {card.company}
        </Link>
        {locked && (
          <Loader2
            aria-hidden
            className="mt-1 size-4 shrink-0 animate-spin text-muted-foreground"
          />
        )}
        <MoveToMenu card={card} disabled={locked} onMove={onMove} onOpen={onOpen} />
      </div>
      <p className="text-sm break-words text-muted-foreground">{card.job_title}</p>
      {detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}
    </article>
  )
}

/** The floating copy shown under the pointer while dragging. Not interactive: no link, no menu. */
export function ApplicationCardPreview({ card }: { card: ApplicationListItem }) {
  const detail = detailOf(card)
  return (
    // DragOverlay sizes its wrapper to the card being dragged; w-full keeps the preview that size.
    <div className="w-full cursor-grabbing rounded-lg border bg-card p-3 shadow-lg">
      <p className="font-medium break-words">{card.company}</p>
      <p className="text-sm break-words text-muted-foreground">{card.job_title}</p>
      {detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}
    </div>
  )
}
