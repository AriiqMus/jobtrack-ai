/**
 * Deleting an application from its page (spec D16). The order matters:
 *
 *   1. onDeleted(): the page marks itself deleted, which switches the detail query off, so
 *      nothing refetches the gone application or shows a skeleton on the way out;
 *   2. cancel any detail fetch, take the card off the board, mark the tables stale;
 *   3. (the page) navigate back, replacing the history entry; the cached detail is removed
 *      only once the page has closed.
 *
 * A 404 means it's already gone, which is what Delete wanted: it counts as success. Any other
 * failure changes no cache; the page keeps the dialog open with the message.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { deleteApplication } from '@/api/applications'
import { ApiError } from '@/api/errors'
import { applicationKeys } from '@/api/queryKeys'
import { BOARD_CHANGE_KEY, refreshBoardIfIdle, removeCard } from './boardCache'

export const DELETE_KEY = [...BOARD_CHANGE_KEY, 'delete'] as const

export function useDeleteApplication(id: string, { onDeleted }: { onDeleted: () => void }) {
  const qc = useQueryClient()

  return useMutation<void, ApiError, void>({
    mutationKey: DELETE_KEY,
    mutationFn: async () => {
      try {
        await deleteApplication(id)
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return
        throw error
      }
    },

    onSuccess: async () => {
      onDeleted()
      await qc.cancelQueries({ queryKey: applicationKeys.detail(id) })
      removeCard(qc, id)
      void qc.invalidateQueries({ queryKey: applicationKeys.tables })
    },

    onSettled: () => refreshBoardIfIdle(qc),
  })
}
