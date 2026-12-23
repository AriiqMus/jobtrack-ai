import { QueryClient } from '@tanstack/react-query'
import { waitFor } from '@testing-library/react'
import { ApiError } from '@/api/errors'
import { applicationKeys } from '@/api/queryKeys'
import { detailHandler, makeDetail } from '@/test/fixtures'
import { renderHookWithClient } from '@/test/renderHookWithClient'
import { server } from '@/test/server'
import { useApplication } from './useApplication'

it('loads one application with its history', async () => {
  const app = makeDetail({ company: 'Maybank' })
  server.use(detailHandler(app))

  const { result } = renderHookWithClient(() => useApplication(app.id))

  await waitFor(() => expect(result.current.isSuccess).toBe(true))
  expect(result.current.data?.company).toBe('Maybank')
  expect(result.current.data?.status_history).toHaveLength(1)
})

it('makes no request when the detail is already cached and fresh', async () => {
  // No handler is registered: a GET would fail the test (MSW refuses unhandled requests).
  const app = makeDetail()
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  queryClient.setQueryData(applicationKeys.detail(app.id), app)

  const { result } = renderHookWithClient(() => useApplication(app.id), queryClient)

  expect(result.current.data).toEqual(app)
  expect(result.current.isFetching).toBe(false)
  await new Promise((r) => setTimeout(r, 20)) // give a stray fetch time to start
  expect(result.current.isFetching).toBe(false)
  expect(result.current.isSuccess).toBe(true)
})

it('reports a 404 as an ApiError with status 404', async () => {
  server.use(detailHandler(404))

  const { result } = renderHookWithClient(() => useApplication('missing-id'))

  await waitFor(() => expect(result.current.isError).toBe(true))
  expect(result.current.error).toBeInstanceOf(ApiError)
  expect(result.current.error?.status).toBe(404)
})

it('does not fetch while disabled', async () => {
  const { result } = renderHookWithClient(() => useApplication('any-id', { enabled: false }))

  await new Promise((r) => setTimeout(r, 20))
  expect(result.current.fetchStatus).toBe('idle')
  expect(result.current.data).toBeUndefined()
})
