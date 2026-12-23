import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createApplication, toListItem } from '@/api/applications'
import { applicationKeys } from '@/api/queryKeys'
import { BOARD_CHANGE_KEY, prependCard, refreshBoardIfIdle } from './boardCache'

/** Shares the board-change key with moves, so "refresh once nothing is pending" counts both. */
export const CREATE_KEY = [...BOARD_CHANGE_KEY, 'create'] as const

/**
 * Creates an application from the quick-add dialog (spec decision 15):
 *   1. cancel any board load in flight, so an older response can't overwrite the new card;
 *   2. put the new card at the top of the board cache, so it shows at once;
 *   3. mark the table pages stale;
 *   4. seed the new application's detail, so "Add and fill in details" opens it with no GET;
 * then, when it settles and no other board change is pending, refresh the board once.
 * Nothing is added to the cache if the request fails, so there's nothing to roll back.
 */
export function useCreateApplication() {
  const qc = useQueryClient()

  return useMutation({
    mutationKey: CREATE_KEY,
    mutationFn: createApplication,
    onSuccess: async (app) => {
      await qc.cancelQueries({ queryKey: applicationKeys.board })
      prependCard(qc, toListItem(app))
      void qc.invalidateQueries({ queryKey: applicationKeys.tables })
      qc.setQueryData(applicationKeys.detail(app.id), app)
    },
    onSettled: () => refreshBoardIfIdle(qc),
  })
}
