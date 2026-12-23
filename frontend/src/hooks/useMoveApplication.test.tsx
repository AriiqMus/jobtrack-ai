import { QueryClient } from '@tanstack/react-query'
import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { applicationKeys } from '@/api/queryKeys'
import type {
  Application,
  ApplicationListItem,
  ApplicationStatus,
  Paginated,
  StatusHistoryItem,
} from '@/api/types'
import { deferred, makeApplication, makeDetail } from '@/test/fixtures'
import { renderHookWithClient } from '@/test/renderHookWithClient'
import { apiUrl, server } from '@/test/server'
import { useApplication } from './useApplication'
import { useBoardApplications } from './useBoardApplications'
import { useMoveApplication, usePendingMoveIds } from './useMoveApplication'

const TODAY = '2026-12-23'

/**
 * A tiny fake of the applications API that remembers status changes, like the real one:
 *   - GET /applications serves the stored list as it was when the request arrived;
 *   - GET /applications/:id serves one stored application with its history, as it was then;
 *   - POST /applications/:id/status updates it (fills date_applied on Applied, adds a history
 *     entry) and answers with the full application.
 * hold(id) keeps that card's status request open until released; fail(id, code) makes it fail;
 * holdNextGet() keeps the next board request open, holdNextDetailGet() the next detail request.
 */
function fakeApi(initial: ApplicationListItem[]) {
  const db = new Map(initial.map((a) => [a.id, { ...a }]))
  const history = new Map<string, StatusHistoryItem[]>(
    initial.map((a) => [
      a.id,
      [{ id: 1, from_status: null, to_status: a.status, changed_at: a.created_at }],
    ]),
  )
  const full = (id: string): Application => ({
    ...db.get(id)!,
    notes: null,
    job_description: null,
    status_history: [...history.get(id)!],
  })
  const gets = { count: 0, detail: 0 }
  let detailGate: Promise<void> | null = null
  const gates = new Map<string, Promise<void>>()
  const failures = new Map<string, number>()
  let getGate: Promise<void> | null = null

  server.use(
    http.get(apiUrl('/applications'), async () => {
      gets.count++
      const snapshot = [...db.values()].map((a) => ({ ...a }))
      const gate = getGate
      getGate = null
      if (gate) await gate
      const body: Paginated<ApplicationListItem> = {
        data: snapshot,
        links: {},
        meta: {
          current_page: 1,
          last_page: 1,
          per_page: 100,
          total: snapshot.length,
          from: snapshot.length ? 1 : null,
          to: snapshot.length || null,
        },
      }
      return HttpResponse.json(body)
    }),
    http.get(apiUrl('/applications/:id'), async ({ params }) => {
      gets.detail++
      const snapshot = full(String(params.id))
      const gate = detailGate
      detailGate = null
      if (gate) await gate
      return HttpResponse.json({ data: snapshot })
    }),
    http.post(apiUrl('/applications/:id/status'), async ({ params, request }) => {
      const id = String(params.id)
      await gates.get(id)
      const code = failures.get(id)
      if (code === 404) {
        return HttpResponse.json(
          { error: { code: 'not_found', message: 'Not found.' } },
          { status: 404 },
        )
      }
      if (code) {
        return HttpResponse.json(
          { error: { code: 'server_error', message: 'Something broke.' } },
          { status: code },
        )
      }
      const { status } = (await request.json()) as { status: ApplicationStatus }
      const app = db.get(id)!
      const entries = history.get(id)!
      entries.unshift({
        id: entries.length + 1,
        from_status: app.status,
        to_status: status,
        changed_at: '2026-12-23T04:00:00+00:00',
      })
      app.status = status
      if (status === 'Applied' && !app.date_applied) app.date_applied = TODAY
      app.updated_at = '2026-12-23T04:00:00+00:00'
      return HttpResponse.json({ data: full(id) })
    }),
  )

  return {
    gets,
    hold(id: string) {
      const gate = deferred<void>()
      gates.set(id, gate.promise)
      return gate
    },
    fail(id: string, code: number) {
      failures.set(id, code)
    },
    succeed(id: string) {
      failures.delete(id)
    },
    holdNextGet() {
      const gate = deferred<void>()
      getGate = gate.promise
      return gate
    },
    holdNextDetailGet() {
      const gate = deferred<void>()
      detailGate = gate.promise
      return gate
    },
  }
}

/** The mover with the board cache seeded and no board on screen, so nothing refetches it. */
function renderMover(list: ApplicationListItem[]) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  queryClient.setQueryData(applicationKeys.board, list)
  const rendered = renderHookWithClient(
    () => ({ mover: useMoveApplication(), pending: usePendingMoveIds() }),
    queryClient,
  )
  return { ...rendered, card: (id: string) => cardIn(queryClient, id) }
}

/** The mover next to a live board query, for tests about when the board refetches. */
async function renderBoardAndMover() {
  const rendered = renderHookWithClient(() => ({
    board: useBoardApplications(),
    mover: useMoveApplication(),
  }))
  await waitFor(() => expect(rendered.result.current.board.isSuccess).toBe(true))
  return { ...rendered, card: (id: string) => cardIn(rendered.queryClient, id) }
}

function cardIn(queryClient: QueryClient, id: string): ApplicationListItem | undefined {
  return queryClient
    .getQueryData<ApplicationListItem[]>(applicationKeys.board)
    ?.find((a) => a.id === id)
}

const maybank = () => makeApplication({ company: 'Maybank', status: 'Saved' })

it('moves the card at once, then takes the server version', async () => {
  const card = maybank()
  const api = fakeApi([card])
  const gate = api.hold(card.id)
  const { result, card: current } = renderMover([card])

  act(() => result.current.mover.move(card, 'Applied'))

  await waitFor(() => expect(current(card.id)?.status).toBe('Applied'))
  expect(current(card.id)?.date_applied).toBeNull() // the server hasn't answered yet

  gate.resolve()

  await waitFor(() => expect(current(card.id)?.date_applied).toBe(TODAY))
  expect(current(card.id)).not.toHaveProperty('notes') // stored as a list item
})

it('puts a failed card back and reports the error', async () => {
  const card = makeApplication({ company: 'Maybank', status: 'Applied' })
  const api = fakeApi([card])
  api.fail(card.id, 500)
  const { result, card: current } = renderMover([card])

  act(() => result.current.mover.move(card, 'Interview'))

  await waitFor(() => expect(result.current.mover.error).not.toBeNull())
  expect(current(card.id)?.status).toBe('Applied')
  expect(result.current.mover.error).toEqual({
    company: 'Maybank',
    to: 'Interview',
    message: 'Something broke.',
    notFound: false,
  })

  act(() => result.current.mover.dismissError())
  expect(result.current.mover.error).toBeNull()
})

it('clears the error when the same card is moved again, not when another card moves', async () => {
  const a = makeApplication({ company: 'Card A', status: 'Applied' })
  const b = makeApplication({ company: 'Card B', status: 'Saved' })
  const api = fakeApi([a, b])
  api.fail(a.id, 500)
  const { result, card: current } = renderMover([a, b])

  act(() => result.current.mover.move(a, 'Interview'))
  await waitFor(() => expect(result.current.mover.error?.company).toBe('Card A'))

  act(() => result.current.mover.move(b, 'Applied'))
  await waitFor(() => expect(current(b.id)?.date_applied).toBe(TODAY))
  expect(result.current.mover.error?.company).toBe('Card A') // still about A, still true

  api.succeed(a.id)
  act(() => result.current.mover.move(current(a.id)!, 'Interview')) // the retry
  expect(result.current.mover.error).toBeNull()
  await waitFor(() => expect(current(a.id)?.status).toBe('Interview'))
  expect(result.current.mover.error).toBeNull()
})

it("card A failing doesn't undo card B", async () => {
  const a = makeApplication({ company: 'Card A', status: 'Saved' })
  const b = makeApplication({ company: 'Card B', status: 'Saved' })
  const api = fakeApi([a, b])
  const gateA = api.hold(a.id)
  const gateB = api.hold(b.id)
  api.fail(a.id, 500)
  const { result, card: current } = renderMover([a, b])

  act(() => result.current.mover.move(a, 'Applied'))
  act(() => result.current.mover.move(b, 'Interview'))
  await waitFor(() => expect(current(b.id)?.status).toBe('Interview'))
  expect(current(a.id)?.status).toBe('Applied')

  gateA.resolve() // A fails while B is still saving
  await waitFor(() => expect(current(a.id)?.status).toBe('Saved'))
  expect(current(b.id)?.status).toBe('Interview')

  gateB.resolve()
  await waitFor(() => expect(result.current.pending.size).toBe(0))
  expect(current(a.id)?.status).toBe('Saved')
  expect(current(b.id)?.status).toBe('Interview')
})

it('removes a card that no longer exists', async () => {
  const card = maybank()
  const other = makeApplication()
  const api = fakeApi([card, other])
  api.fail(card.id, 404)
  const { result, card: current } = renderMover([card, other])

  act(() => result.current.mover.move(card, 'Offer'))

  await waitFor(() => expect(result.current.mover.error).not.toBeNull())
  expect(current(card.id)).toBeUndefined()
  expect(current(other.id)).toBeDefined()
  expect(result.current.mover.error?.message).toBe('This application no longer exists.')
  expect(result.current.mover.error?.notFound).toBe(true)
})

it('sends nothing when moving to the same status', () => {
  // No status handler is registered: a request would fail the test (MSW onUnhandledFrame).
  const card = maybank()
  const { result, card: current } = renderMover([card])

  act(() => result.current.mover.move(card, 'Saved'))

  expect(result.current.pending.size).toBe(0)
  expect(current(card.id)?.status).toBe('Saved')
})

it('marks a card pending while saving', async () => {
  const card = maybank()
  const other = makeApplication()
  const api = fakeApi([card, other])
  const gate = api.hold(card.id)
  const { result } = renderMover([card, other])

  act(() => result.current.mover.move(card, 'Applied'))

  await waitFor(() => expect(result.current.pending.has(card.id)).toBe(true))
  expect(result.current.pending.has(other.id)).toBe(false)

  gate.resolve()
  await waitFor(() => expect(result.current.pending.has(card.id)).toBe(false))
})

it('writes the response into the detail cache and invalidates the table', async () => {
  const card = maybank()
  fakeApi([card])
  const { result, queryClient } = renderMover([card])
  const tableKey = applicationKeys.table({ ordering: '-updated_at', page: 1 })
  const detailKey = applicationKeys.detail(card.id)
  queryClient.setQueryData(tableKey, { data: [card] })
  queryClient.setQueryData(detailKey, makeDetail({ ...card }))

  act(() => result.current.mover.move(card, 'Applied'))

  await waitFor(() => expect(queryClient.getQueryState(tableKey)?.isInvalidated).toBe(true))
  const detail = queryClient.getQueryData<Application>(detailKey)
  expect(detail?.status).toBe('Applied')
  expect(detail?.status_history?.map((h) => h.to_status)).toEqual(['Applied', 'Saved'])
  expect(queryClient.getQueryState(detailKey)?.isInvalidated).toBe(false)
})

it('removes the cached detail when the application no longer exists', async () => {
  const card = maybank()
  const api = fakeApi([card])
  api.fail(card.id, 404)
  const { result, queryClient } = renderMover([card])
  queryClient.setQueryData(applicationKeys.detail(card.id), makeDetail({ ...card }))

  act(() => result.current.mover.move(card, 'Offer'))

  await waitFor(() => expect(result.current.mover.error).not.toBeNull())
  expect(queryClient.getQueryData(applicationKeys.detail(card.id))).toBeUndefined()
})

it('an older detail response in flight cannot overwrite the moved status', async () => {
  const card = maybank()
  const api = fakeApi([card])
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  queryClient.setQueryData(applicationKeys.board, [card])
  queryClient.setQueryData(applicationKeys.detail(card.id), makeDetail({ ...card }))
  const { result } = renderHookWithClient(
    () => ({ mover: useMoveApplication(), detail: useApplication(card.id) }),
    queryClient,
  )

  // A detail refetch starts and is held open; it carries the OLD status (Saved).
  const staleGet = api.holdNextDetailGet()
  act(() => {
    void queryClient.invalidateQueries({ queryKey: applicationKeys.detail(card.id) })
  })
  await waitFor(() => expect(api.gets.detail).toBe(1))

  act(() => result.current.mover.move(card, 'Applied'))
  await waitFor(() => expect(result.current.detail.data?.status).toBe('Applied'))

  staleGet.resolve() // the old response arrives after the move's response
  await new Promise((r) => setTimeout(r, 50))
  expect(result.current.detail.data?.status).toBe('Applied')
  expect(api.gets.detail).toBe(1) // and the move didn't fetch the detail again
})

it('refreshes the board only after the last pending change settles', async () => {
  const a = makeApplication({ status: 'Saved' })
  const b = makeApplication({ status: 'Saved' })
  const api = fakeApi([a, b])
  const { result, card: current } = await renderBoardAndMover()
  expect(api.gets.count).toBe(1) // the initial load
  const gateA = api.hold(a.id)
  const gateB = api.hold(b.id)

  act(() => result.current.mover.move(a, 'Applied'))
  act(() => result.current.mover.move(b, 'Offer'))

  gateA.resolve()
  await waitFor(() => expect(current(a.id)?.date_applied).toBe(TODAY)) // A has settled
  expect(api.gets.count).toBe(1) // ...but B is pending, so no refetch yet

  gateB.resolve()
  await waitFor(() => expect(api.gets.count).toBe(2))
  await waitFor(() => expect(result.current.board.isFetching).toBe(false))
  expect(api.gets.count).toBe(2) // exactly one refetch
  expect(current(b.id)?.status).toBe('Offer')
})

it('refreshes the board once after a single move, success or failure', async () => {
  const a = makeApplication({ status: 'Saved' })
  const b = makeApplication({ status: 'Saved' })
  const api = fakeApi([a, b])
  api.fail(b.id, 500)
  const { result, card: current } = await renderBoardAndMover()

  act(() => result.current.mover.move(a, 'Applied'))
  await waitFor(() => expect(api.gets.count).toBe(2))

  act(() => result.current.mover.move(b, 'Offer'))
  await waitFor(() => expect(api.gets.count).toBe(3))
  await waitFor(() => expect(result.current.board.isFetching).toBe(false))
  expect(current(b.id)?.status).toBe('Saved')
})

it("cancels an in-flight board fetch so it can't undo the move", async () => {
  const card = maybank()
  const api = fakeApi([card])
  const { result, queryClient, card: current } = await renderBoardAndMover()

  // A board refetch starts and is held open; it carries the OLD status (Saved).
  const staleGet = api.holdNextGet()
  act(() => {
    void queryClient.invalidateQueries({ queryKey: applicationKeys.board })
  })
  await waitFor(() => expect(api.gets.count).toBe(2))

  // The move's own request is held too, so nothing else can refetch and hide a stale overwrite.
  const save = api.hold(card.id)
  act(() => result.current.mover.move(card, 'Interview'))
  await waitFor(() => expect(current(card.id)?.status).toBe('Interview'))

  staleGet.resolve() // the old response arrives while the move is still saving
  await waitFor(() => expect(result.current.board.isFetching).toBe(false))
  expect(current(card.id)?.status).toBe('Interview')

  save.resolve()
  await waitFor(() => expect(api.gets.count).toBe(3)) // the refresh after the move
  await waitFor(() => expect(result.current.board.isFetching).toBe(false))
  expect(current(card.id)?.status).toBe('Interview')
})
