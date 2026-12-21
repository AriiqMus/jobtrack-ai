import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import type { ReactNode } from 'react'
import { getToken, setToken } from '@/api/token'
import { ann, meHandler } from '@/test/fixtures'
import { apiUrl, server } from '@/test/server'
import { useAuth } from './useAuth'

function renderUseAuth() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  return renderHook(() => useAuth(), { wrapper })
}

/** Serves /me like meHandler, and counts how many times it was called. */
function countingMeHandler() {
  const calls = { count: 0 }
  server.use(
    http.get(apiUrl('/me'), () => {
      calls.count++
      return HttpResponse.json({ data: ann })
    }),
  )
  return calls
}

it('is a guest without a token and makes no request', () => {
  // MSW fails the test if any request is made: no handlers are registered.
  const { result } = renderUseAuth()

  expect(result.current.status).toBe('guest')
  expect(result.current.user).toBeUndefined()
})

it('loads the user for a stored token', async () => {
  setToken('t-ann')
  server.use(meHandler({ 't-ann': ann }))

  const { result } = renderUseAuth()

  expect(result.current.status).toBe('loading')
  await waitFor(() => expect(result.current.status).toBe('authenticated'))
  expect(result.current.user?.full_name).toBe('Ann Lee')
})

it('becomes a guest and drops the token when /me returns 401', async () => {
  setToken('expired')
  server.use(meHandler({}))

  const { result } = renderUseAuth()

  await waitFor(() => expect(result.current.status).toBe('guest'))
  expect(getToken()).toBeNull()
  expect(result.current.user).toBeUndefined()
})

it('reports error and keeps the token when /me fails otherwise', async () => {
  setToken('t-ann')
  server.use(
    http.get(apiUrl('/me'), () =>
      HttpResponse.json({ error: { code: 'server_error', message: 'Oops.' } }, { status: 500 }),
    ),
  )

  const { result } = renderUseAuth()

  await waitFor(() => expect(result.current.status).toBe('error'))
  expect(getToken()).toBe('t-ann')

  server.use(meHandler({ 't-ann': ann }))
  act(() => result.current.retry())

  await waitFor(() => expect(result.current.status).toBe('authenticated'))
})

it('stores the token and user on login without calling /me', async () => {
  const meCalls = countingMeHandler()
  server.use(
    http.post(apiUrl('/auth/login'), () => HttpResponse.json({ user: ann, token: 'new-token' })),
  )
  const { result } = renderUseAuth()

  await act(() => result.current.login({ email: 'ann@example.com', password: 'secret123' }))

  expect(getToken()).toBe('new-token')
  expect(result.current.status).toBe('authenticated')
  expect(result.current.user).toEqual(ann)
  expect(meCalls.count).toBe(0)
})

it('register works the same way', async () => {
  const meCalls = countingMeHandler()
  server.use(
    http.post(apiUrl('/auth/register'), () =>
      HttpResponse.json({ user: ann, token: 'new-token' }, { status: 201 }),
    ),
  )
  const { result } = renderUseAuth()

  const user = await act(() =>
    result.current.register({
      full_name: 'Ann Lee',
      email: 'ann@example.com',
      password: 'secret123',
      password_confirmation: 'secret123',
    }),
  )

  expect(user).toEqual(ann)
  expect(getToken()).toBe('new-token')
  expect(result.current.status).toBe('authenticated')
  expect(meCalls.count).toBe(0)
})

it('logs out locally even when the API call fails', async () => {
  setToken('t-ann')
  server.use(
    meHandler({ 't-ann': ann }),
    http.post(apiUrl('/auth/logout'), () =>
      HttpResponse.json({ error: { code: 'server_error', message: 'Oops.' } }, { status: 500 }),
    ),
  )
  const { result } = renderUseAuth()
  await waitFor(() => expect(result.current.status).toBe('authenticated'))

  await act(() => result.current.logout()) // must resolve, not throw

  expect(getToken()).toBeNull()
  expect(result.current.status).toBe('guest')
  expect(result.current.user).toBeUndefined()
})
