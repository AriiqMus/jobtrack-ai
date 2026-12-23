/**
 * The Kanban board (spec D7–D9, D16). It shows exactly one of:
 *   - skeleton columns while the first load runs;
 *   - an error card with Retry, when loading failed and nothing is cached;
 *   - the empty state, when the user has no applications;
 *   - the six columns, with a "couldn't refresh" notice on top if a later reload failed.
 *     The cached list is always complete (the query is all or nothing), so keeping it is safe.
 *
 * Cards move by drag (mouse, touch or keyboard) or by their "Move to…" menu; both call the
 * same move() from useMoveApplication.
 */
import {
  type Announcements,
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragStartEvent,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  type UniqueIdentifier,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import type { ApplicationListItem, ApplicationStatus } from '@/api/types'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useBoardApplications } from '@/hooks/useBoardApplications'
import { useMoveApplication, usePendingMoveIds } from '@/hooks/useMoveApplication'
import { STATUSES } from '@/lib/applicationStatus'
import { fromHere } from '@/lib/backTarget'
import { ApplicationCardPreview } from './ApplicationCard'
import { BoardColumn } from './BoardColumn'
import { boardCollision, columnCoordinates, toMove } from './dragEnd'
import { EmptyState } from './EmptyState'
import { LoadError } from './LoadError'
import { MoveErrorBanner } from './MoveErrorBanner'

/** A click this soon after a drop is the end of the drag, not a request to open the card. */
const CLICK_AFTER_DROP_MS = 250

export function Board({ onAdd }: { onAdd: (status: ApplicationStatus) => void }) {
  const { data, error, isPending, refetch } = useBoardApplications()
  const { move, error: moveError, dismissError } = useMoveApplication()
  const pendingIds = usePendingMoveIds()
  const navigate = useNavigate()
  const location = useLocation()
  const [activeId, setActiveId] = useState<UniqueIdentifier | null>(null)
  const lastDropAt = useRef(0)

  // Mouse after 5 px of movement (a click still opens the card); touch after a 250 ms press
  // (a swipe still scrolls); keyboard one column per arrow press. No PointerSensor: it applies
  // one rule to mouse and touch, so a distance rule would turn every phone swipe into a drag.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: columnCoordinates }),
  )

  const cardsById = useMemo(() => new Map((data ?? []).map((card) => [card.id, card])), [data])
  const announcements = useMemo(() => boardAnnouncements(cardsById), [cardsById])

  const retry = () => void refetch()

  const open = (card: ApplicationListItem) => {
    if (Date.now() - lastDropAt.current < CLICK_AFTER_DROP_MS) return
    void navigate(`/applications/${card.id}`, { state: fromHere(location) })
  }

  const onDragStart = ({ active }: DragStartEvent) => setActiveId(active.id)
  const onDragEnd = (event: DragEndEvent) => {
    setActiveId(null)
    lastDropAt.current = Date.now()
    const decision = toMove(event, cardsById)
    if (decision) move(decision.card, decision.to)
  }
  const onDragCancel = () => setActiveId(null)

  if (isPending) return <BoardSkeleton />

  if (!data) {
    return (
      <LoadError
        title="Couldn't load your applications"
        message={error?.message ?? ''}
        onRetry={retry}
      />
    )
  }

  const activeCard = activeId ? cardsById.get(String(activeId)) : undefined

  return (
    <div className="space-y-3">
      {moveError && <MoveErrorBanner error={moveError} onDismiss={dismissError} />}

      {error && (
        <Alert>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            Couldn't refresh your applications.
            <Button size="sm" variant="outline" onClick={retry}>
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {data.length === 0 ? (
        <EmptyState kind="none" onAdd={() => onAdd('Saved')} />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {data.length === 1 ? '1 application' : `${data.length} applications`}
          </p>
          <DndContext
            sensors={sensors}
            collisionDetection={boardCollision}
            accessibility={{ announcements, screenReaderInstructions: INSTRUCTIONS }}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
            onDragCancel={onDragCancel}
          >
            <div className="flex gap-3 overflow-x-auto pb-2">
              {STATUSES.map((status) => (
                <BoardColumn
                  key={status}
                  status={status}
                  cards={data.filter((card) => card.status === status)}
                  pendingIds={pendingIds}
                  onMove={move}
                  onOpen={open}
                  onAdd={() => onAdd(status)}
                />
              ))}
            </div>
            {/* Rendered above everything, so the scrolling strip can't clip the dragged card. */}
            <DragOverlay>{activeCard && <ApplicationCardPreview card={activeCard} />}</DragOverlay>
          </DndContext>
        </>
      )}
    </div>
  )
}

const INSTRUCTIONS = {
  draggable:
    'To pick up a card, press Space or Enter. Use the left and right arrow keys to move it ' +
    'between columns. Press Space or Enter again to drop it, or Escape to cancel.',
}

/** What screen readers hear while dragging, using the company name rather than an id. */
function boardAnnouncements(cardsById: Map<string, ApplicationListItem>): Announcements {
  const company = (id: UniqueIdentifier) => cardsById.get(String(id))?.company ?? 'Card'
  const status = (id: UniqueIdentifier) => cardsById.get(String(id))?.status ?? ''

  return {
    onDragStart: ({ active }) => `Picked up ${company(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over
        ? `${company(active.id)} is over ${over.id}.`
        : `${company(active.id)} is not over a column.`,
    onDragEnd: ({ active, over }) =>
      over && over.id !== status(active.id)
        ? `Moved ${company(active.id)} to ${over.id}.`
        : `Dropped ${company(active.id)}. It stays in ${status(active.id)}.`,
    onDragCancel: ({ active }) => `Cancelled. ${company(active.id)} stays in ${status(active.id)}.`,
  }
}

function BoardSkeleton() {
  return (
    <div role="status" className="flex gap-3 overflow-x-auto pb-2">
      <span className="sr-only">Loading applications…</span>
      {STATUSES.map((status) => (
        <div
          key={status}
          className="flex w-64 shrink-0 flex-col gap-2 rounded-lg bg-muted/50 p-2 xl:w-auto xl:flex-1"
        >
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      ))}
    </div>
  )
}
