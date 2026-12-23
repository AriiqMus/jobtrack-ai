/**
 * Small, card-by-card edits to the board's cached list (['applications','board']).
 *
 * Every board change edits one card by id, never by restoring a saved copy of the whole list:
 * when two cards are saving at once, restoring a snapshot for one would undo the other.
 * Each helper does nothing when the board isn't cached (e.g. quick-add from the table view).
 */
import type { QueryClient } from '@tanstack/react-query'
import { applicationKeys } from '@/api/queryKeys'
import type { ApplicationListItem } from '@/api/types'

type Board = ApplicationListItem[]

function editBoard(qc: QueryClient, edit: (board: Board) => Board): void {
  qc.setQueryData<Board>(applicationKeys.board, (board) => (board ? edit(board) : board))
}

export function updateCard(qc: QueryClient, id: string, patch: Partial<ApplicationListItem>): void {
  editBoard(qc, (board) => board.map((card) => (card.id === id ? { ...card, ...patch } : card)))
}

export function replaceCard(qc: QueryClient, item: ApplicationListItem): void {
  editBoard(qc, (board) => board.map((card) => (card.id === item.id ? item : card)))
}

export function removeCard(qc: QueryClient, id: string): void {
  editBoard(qc, (board) => board.filter((card) => card.id !== id))
}

/** Adds a new card at the top: the board is ordered newest created first. */
export function prependCard(qc: QueryClient, item: ApplicationListItem): void {
  editBoard(qc, (board) => [item, ...board.filter((card) => card.id !== item.id)])
}

/** Moves and quick-adds share this mutation key prefix, so one check counts both. */
export const BOARD_CHANGE_KEY = ['boardChange'] as const

/**
 * Call from a board change's onSettled. Refetches the board only when no other board change is
 * still saving: a refetch while card B is saving would return B's old status and briefly undo
 * B's move on screen. Inside onSettled TanStack Query still counts the settling mutation as
 * pending, so 1 means "only this one". (Proven by the "only after the last pending change
 * settles" test.)
 */
export function refreshBoardIfIdle(qc: QueryClient): void {
  if (qc.isMutating({ mutationKey: BOARD_CHANGE_KEY }) === 1) {
    void qc.invalidateQueries({ queryKey: applicationKeys.board })
  }
}
