import { useDroppable } from '@dnd-kit/core'
import { Plus } from 'lucide-react'
import type { ApplicationListItem, ApplicationStatus } from '@/api/types'
import { Button } from '@/components/ui/button'
import { STATUS_STYLES } from '@/lib/applicationStatus'
import { cn } from '@/lib/utils'
import { ApplicationCard } from './ApplicationCard'

/**
 * One status column, and a drop target whose id is its status. It's a <section> named after
 * its status, so screen readers announce it as a region and tests can find it by name.
 */
export function BoardColumn({
  status,
  cards,
  pendingIds,
  onMove,
  onOpen,
  onAdd,
}: {
  status: ApplicationStatus
  cards: ApplicationListItem[]
  pendingIds: Set<string>
  onMove: (card: ApplicationListItem, to: ApplicationStatus) => void
  onOpen: (card: ApplicationListItem) => void
  onAdd: () => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status })

  return (
    <section
      ref={setNodeRef}
      aria-label={status}
      className={cn(
        'flex w-64 shrink-0 flex-col gap-2 rounded-lg bg-muted/50 p-2 transition-colors xl:w-auto xl:min-w-0 xl:flex-1',
        isOver && 'bg-muted ring-2 ring-ring/40',
      )}
    >
      <h2 className="flex items-center gap-2 px-1 text-sm font-semibold">
        <span aria-hidden className={cn('size-2 rounded-full', STATUS_STYLES[status].dot)} />
        {status}
        <span className="font-normal text-muted-foreground">{cards.length}</span>
      </h2>
      {cards.map((card) => (
        <ApplicationCard
          key={card.id}
          card={card}
          locked={pendingIds.has(card.id)}
          onMove={(to) => onMove(card, to)}
          onOpen={() => onOpen(card)}
        />
      ))}
      <Button
        variant="ghost"
        size="sm"
        className="justify-start text-muted-foreground"
        aria-label={`Add to ${status}`}
        onClick={onAdd}
      >
        <Plus aria-hidden />
        Add
      </Button>
    </section>
  )
}
