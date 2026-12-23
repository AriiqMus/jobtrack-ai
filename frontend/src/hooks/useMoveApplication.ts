/**
 * Moving a card to another status: the one function both drag-and-drop and "Move to…" call
 * (spec D6, D7).
 *
 *   1. onMutate:  cancel board fetches, move the card in the cache at once, remember its old status
 *   2. request:   POST /applications/{id}/status
 *   3. onError:   put back only this card (or remove it, and its cached detail, on a 404) and
 *                 report the error
 *      onSuccess: take the server's version of the card (it may fill date_applied); write the
 *                 full response, history included, into the detail cache; mark tables stale
 *   4. onSettled: refetch the board, if this was the last board change still saving
 *
 * The steps live in useMutation's options, not in mutate()'s: TanStack Query runs option
 * callbacks for every mutation, but mutate() callbacks only for the latest one, and several
 * cards can be saving at once.
 */
import { useMutation, useMutationState, useQueryClient } from '@tanstack/react-query'
import { useCallback, useState } from 'react'
import { changeStatus, toListItem } from '@/api/applications'
import { ApiError } from '@/api/errors'
import { applicationKeys } from '@/api/queryKeys'
import type { Application, ApplicationListItem, ApplicationStatus } from '@/api/types'
import {
  BOARD_CHANGE_KEY,
  refreshBoardIfIdle,
  removeCard,
  replaceCard,
  updateCard,
} from './boardCache'

const MOVE_KEY = [...BOARD_CHANGE_KEY, 'move'] as const

const NOT_FOUND_MESSAGE = 'This application no longer exists.'

/**
 * What the error banner shows: "Couldn't move {company} to {to}. {message}". notFound says the
 * application is gone (a 404), so the detail page can show "This application doesn't exist".
 */
export type MoveError = {
  company: string
  to: ApplicationStatus
  message: string
  notFound: boolean
}

type MoveVariables = { card: ApplicationListItem; to: ApplicationStatus }

export function useMoveApplication() {
  const qc = useQueryClient()
  // The banner's error, and which card it's about: moving that card again clears it, so a
  // retry that works doesn't leave "Couldn't move…" on screen.
  const [failed, setFailed] = useState<{ cardId: string; error: MoveError } | null>(null)

  const mutation = useMutation<
    Application,
    ApiError,
    MoveVariables,
    { previous: ApplicationStatus }
  >({
    mutationKey: MOVE_KEY,
    mutationFn: ({ card, to }) => changeStatus(card.id, to),

    onMutate: async ({ card, to }) => {
      // An older board response landing after this would put the card back.
      await qc.cancelQueries({ queryKey: applicationKeys.board })
      updateCard(qc, card.id, { status: to })
      return { previous: card.status }
    },

    onError: (err, { card, to }, context) => {
      const notFound = err instanceof ApiError && err.status === 404
      if (notFound) {
        removeCard(qc, card.id) // deleted elsewhere: putting it back would show a ghost
        qc.removeQueries({ queryKey: applicationKeys.detail(card.id) })
      } else if (context) {
        updateCard(qc, card.id, { status: context.previous })
      }
      setFailed({
        cardId: card.id,
        error: {
          company: card.company,
          to,
          message: notFound ? NOT_FOUND_MESSAGE : err.message,
          notFound,
        },
      })
    },

    onSuccess: async (app) => {
      replaceCard(qc, toListItem(app))
      void qc.invalidateQueries({ queryKey: applicationKeys.tables })
      // The response is the whole application, so write it in rather than refetch. Cancel any
      // detail fetch still in flight first: its older answer would otherwise land on top.
      await qc.cancelQueries({ queryKey: applicationKeys.detail(app.id) })
      qc.setQueryData(applicationKeys.detail(app.id), app)
    },

    onSettled: () => refreshBoardIfIdle(qc),
  })

  const { mutate } = mutation
  const move = useCallback(
    (card: ApplicationListItem, to: ApplicationStatus) => {
      if (to === card.status) return
      setFailed((current) => (current?.cardId === card.id ? null : current))
      mutate({ card, to })
    },
    [mutate],
  )

  const dismissError = useCallback(() => setFailed(null), [])

  return { move, error: failed?.error ?? null, dismissError }
}

/** Ids of the cards whose status change is still saving. A pending card is locked. */
export function usePendingMoveIds(): Set<string> {
  const ids = useMutationState({
    filters: { mutationKey: MOVE_KEY, status: 'pending' },
    select: (m) => (m.state.variables as MoveVariables | undefined)?.card.id,
  })
  return new Set(ids.filter((id): id is string => id !== undefined))
}
