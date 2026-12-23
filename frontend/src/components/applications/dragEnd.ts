/**
 * The board's drag-and-drop decisions, as plain functions so they can be tested without a
 * browser (jsdom has no layout, so real drags can't run in tests).
 */
import {
  type CollisionDetection,
  type KeyboardCoordinateGetter,
  pointerWithin,
  rectIntersection,
  type UniqueIdentifier,
} from '@dnd-kit/core'
import type { ApplicationListItem, ApplicationStatus } from '@/api/types'
import { isStatus, STATUSES } from '@/lib/applicationStatus'

type DragEnd = { active: { id: UniqueIdentifier }; over: { id: UniqueIdentifier } | null }

/**
 * Turns "card X was dropped on column Y" into a move, or null when nothing should happen:
 * dropped outside any column, on its own column, or on something that isn't a column.
 */
export function toMove(
  { active, over }: DragEnd,
  cardsById: Map<string, ApplicationListItem>,
): { card: ApplicationListItem; to: ApplicationStatus } | null {
  const card = cardsById.get(String(active.id))
  if (!card || !over || !isStatus(over.id) || over.id === card.status) return null
  return { card, to: over.id }
}

/** The status one column to the left or right, or null at the ends and for other keys. */
export function adjacentStatus(from: ApplicationStatus, key: string): ApplicationStatus | null {
  const step = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0
  if (step === 0) return null
  return STATUSES[STATUSES.indexOf(from) + step] ?? null
}

/**
 * Keyboard dragging: each Left or Right press moves the card exactly one column. dnd-kit
 * places the card's top-left corner at the returned point, so the card is centred within the
 * next column at its current height. Up, Down and the ends return nothing: the card stays put.
 */
export const columnCoordinates: KeyboardCoordinateGetter = (
  event,
  { currentCoordinates, context },
) => {
  const ownStatus = (context.active?.data.current as { status?: unknown } | undefined)?.status
  const current = isStatus(context.over?.id) ? context.over.id : ownStatus
  if (!isStatus(current)) return undefined

  const next = adjacentStatus(current, event.code)
  const rect = next ? context.droppableRects.get(next) : undefined
  if (!rect) return undefined

  const cardWidth = context.collisionRect?.width ?? 0
  return { x: rect.left + (rect.width - cardWidth) / 2, y: currentCoordinates.y }
}

/**
 * Which column a dragged card is over. With a mouse or a finger, it's the column under the
 * pointer, which is where the person is looking. A keyboard drag has no pointer, so it falls
 * back to the column the card overlaps most (columnCoordinates has centred it in one), as it
 * does when the pointer is in a gap between columns.
 */
export const boardCollision: CollisionDetection = (args) => {
  const underPointer = pointerWithin(args)
  return underPointer.length > 0 ? underPointer : rectIntersection(args)
}
