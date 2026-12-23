import { waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { applicationsHandler, makeApplication, requests } from '@/test/fixtures'
import { renderHookWithClient } from '@/test/renderHookWithClient'
import { apiUrl, server } from '@/test/server'
import { useBoardApplications } from './useBoardApplications'

const many = (n: number) => Array.from({ length: n }, () => makeApplication())

it('loads more than 100 applications across pages', async () => {
  const list = many(250)
  server.use(applicationsHandler(list))

  const { result } = renderHookWithClient(() => useBoardApplications())

  await waitFor(() => expect(result.current.isSuccess).toBe(true))
  expect(result.current.data).toHaveLength(250)
  expect(result.current.data?.map((a) => a.id)).toEqual(list.map((a) => a.id)) // page order kept
  expect(requests.map((p) => p.get('page')).sort()).toEqual(['1', '2', '3'])
})

it('asks for page 1 with the board ordering', async () => {
  server.use(applicationsHandler(many(5)))

  const { result } = renderHookWithClient(() => useBoardApplications())

  await waitFor(() => expect(result.current.isSuccess).toBe(true))
  expect(requests[0].get('page')).toBe('1')
  expect(requests[0].get('per_page')).toBe('100')
  expect(requests[0].get('ordering')).toBe('-created_at')
})

it('makes one request when everything fits on page 1', async () => {
  server.use(applicationsHandler(many(30)))

  const { result } = renderHookWithClient(() => useBoardApplications())

  await waitFor(() => expect(result.current.isSuccess).toBe(true))
  expect(result.current.data).toHaveLength(30)
  expect(requests).toHaveLength(1)
})

it('loads an empty board with one request', async () => {
  server.use(applicationsHandler([]))

  const { result } = renderHookWithClient(() => useBoardApplications())

  await waitFor(() => expect(result.current.isSuccess).toBe(true))
  expect(result.current.data).toEqual([])
  expect(requests).toHaveLength(1)
})

it('fails as a whole if any page fails', async () => {
  // Page 2 of 3 fails; the board must not keep pages 1 and 3.
  server.use(
    http.get(apiUrl('/applications'), ({ request }) =>
      new URL(request.url).searchParams.get('page') === '2'
        ? HttpResponse.json({ error: { code: 'server_error', message: 'Boom.' } }, { status: 500 })
        : undefined,
    ),
    applicationsHandler(many(250)),
  )

  const { result } = renderHookWithClient(() => useBoardApplications())

  await waitFor(() => expect(result.current.isError).toBe(true))
  expect(result.current.data).toBeUndefined()
  expect(result.current.error?.message).toBe('Boom.')
})

it('removes a duplicate id across pages, keeping the first', async () => {
  // Someone added an application while the pages loaded: page 2 starts with page 1's last row.
  const list = many(150)
  const shifted = [...list.slice(0, 100), list[99], ...list.slice(100)]
  server.use(applicationsHandler(shifted))

  const { result } = renderHookWithClient(() => useBoardApplications())

  await waitFor(() => expect(result.current.isSuccess).toBe(true))
  expect(result.current.data).toHaveLength(150)
  expect(result.current.data?.map((a) => a.id)).toEqual(list.map((a) => a.id))
})
