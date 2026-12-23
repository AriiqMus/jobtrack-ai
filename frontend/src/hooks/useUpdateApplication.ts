/**
 * Saving the edit form: PATCH /applications/{id} with only the changed fields (spec D11, D17).
 *
 *   onSuccess: cancel any detail or board fetch in flight (its older answer would land on top),
 *              write the response into the detail cache, put the new version of the card on
 *              the board, and mark the table pages stale
 *   onError:   a 404 means it was deleted elsewhere: take the card off the board and tell the
 *              page (onGone), which shows "This application doesn't exist" without refetching
 *   onSettled: refresh the board, if this was the last board change still saving
 */
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toListItem, updateApplication } from '@/api/applications'
import { ApiError } from '@/api/errors'
import { applicationKeys } from '@/api/queryKeys'
import type { Application, ApplicationChanges } from '@/api/types'
import { BOARD_CHANGE_KEY, refreshBoardIfIdle, removeCard, replaceCard } from './boardCache'

export const UPDATE_KEY = [...BOARD_CHANGE_KEY, 'update'] as const

export function useUpdateApplication(id: string, { onGone }: { onGone: () => void }) {
  const qc = useQueryClient()

  return useMutation<Application, ApiError, ApplicationChanges>({
    mutationKey: UPDATE_KEY,
    mutationFn: (changes) => updateApplication(id, changes),

    onSuccess: async (app) => {
      await Promise.all([
        qc.cancelQueries({ queryKey: applicationKeys.detail(id) }),
        qc.cancelQueries({ queryKey: applicationKeys.board }),
      ])
      qc.setQueryData(applicationKeys.detail(id), app)
      replaceCard(qc, toListItem(app))
      void qc.invalidateQueries({ queryKey: applicationKeys.tables })
    },

    onError: (err) => {
      if (err instanceof ApiError && err.status === 404) {
        removeCard(qc, id)
        onGone()
      }
    },

    onSettled: () => refreshBoardIfIdle(qc),
  })
}
