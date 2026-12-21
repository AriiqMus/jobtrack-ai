import { http, HttpResponse } from 'msw'
import { apiUrl, server } from '@/test/server'
import { apiFetch, setUnauthorizedHandler } from './client'
import { ApiError } from './errors'
import { getSessionEndReason, getToken, setToken } from './token'

afterEach(() => setUnauthorizedHandler(null))

/** Runs a call that must fail, and returns the ApiError it failed with. */
async function failure(call: Promise<unknown>): Promise<ApiError> {
  const error = await call.then(
    () => {
      throw new Error('expected the call to fail')
    },
    (e: unknown) => e,
  )
  expect(error).toBeInstanceOf(ApiError)
  return error as ApiError
}

it('sends the bearer token only when one is stored', async () => {
  const seen: { authorization: string | null; accept: string | null }[] = []
  server.use(
    http.get(apiUrl('/ping'), ({ request }) => {
      seen.push({
        authorization: request.headers.get('authorization'),
        accept: request.headers.get('accept'),
      })
      return HttpResponse.json({ ok: true })
    }),
  )

  await apiFetch('/ping')
  setToken('t1')
  await apiFetch('/ping')

  expect(seen).toEqual([
    { authorization: null, accept: 'application/json' },
    { authorization: 'Bearer t1', accept: 'application/json' },
  ])
})

it('sends JSON bodies', async () => {
  let contentType: string | null = null
  let body: unknown
  server.use(
    http.post(apiUrl('/things'), async ({ request }) => {
      contentType = request.headers.get('content-type')
      body = await request.json()
      return HttpResponse.json({ ok: true })
    }),
  )

  await apiFetch('/things', { method: 'POST', body: { a: 1 } })

  expect(contentType).toBe('application/json')
  expect(body).toEqual({ a: 1 })
})

it('returns undefined for 204', async () => {
  server.use(http.post(apiUrl('/auth/logout'), () => new HttpResponse(null, { status: 204 })))

  await expect(apiFetch('/auth/logout', { method: 'POST' })).resolves.toBeUndefined()
})

it('throws ApiError from the error body', async () => {
  server.use(
    http.post(apiUrl('/things'), () =>
      HttpResponse.json(
        {
          error: { code: 'validation_error', message: 'Invalid.', fields: { email: ['Taken.'] } },
        },
        { status: 422 },
      ),
    ),
  )

  const error = await failure(apiFetch('/things', { method: 'POST', body: {} }))

  expect(error.status).toBe(422)
  expect(error.code).toBe('validation_error')
  expect(error.message).toBe('Invalid.')
  expect(error.fields?.email[0]).toBe('Taken.')
})

it('falls back to http_error for a body in another shape', async () => {
  server.use(http.get(apiUrl('/ping'), () => new HttpResponse('Bad gateway', { status: 502 })))

  const error = await failure(apiFetch('/ping'))

  expect(error.status).toBe(502)
  expect(error.code).toBe('http_error')
  expect(error.message).toBe('Something went wrong. Please try again.')
})

it('maps a network failure to network_error', async () => {
  server.use(http.get(apiUrl('/ping'), () => HttpResponse.error()))

  const error = await failure(apiFetch('/ping'))

  expect(error.status).toBe(0)
  expect(error.code).toBe('network_error')
  expect(error.message).toBe("Can't reach the server. Check your connection and try again.")
})

it('clears the token and reports a 401 on an authenticated call', async () => {
  const onUnauthorized = vi.fn()
  setUnauthorizedHandler(onUnauthorized)
  setToken('t1')
  server.use(
    http.get(apiUrl('/me'), () =>
      HttpResponse.json(
        { error: { code: 'unauthenticated', message: 'Unauthenticated.' } },
        { status: 401 },
      ),
    ),
  )

  const error = await failure(apiFetch('/me'))

  expect(error.status).toBe(401)
  expect(getToken()).toBeNull()
  expect(onUnauthorized).toHaveBeenCalledTimes(1)
  expect(getSessionEndReason()).toBe('expired') // so /login can say why
})

it('keeps a newer token when a late 401 arrives for an old one', async () => {
  // A slow request sent with the old token fails after the user already logged in again.
  const onUnauthorized = vi.fn()
  setUnauthorizedHandler(onUnauthorized)
  setToken('old')
  server.use(
    http.get(apiUrl('/slow'), () => {
      setToken('new') // the user logs in again while this request is in flight
      return HttpResponse.json(
        { error: { code: 'unauthenticated', message: 'Unauthenticated.' } },
        { status: 401 },
      )
    }),
  )

  await failure(apiFetch('/slow'))

  expect(getToken()).toBe('new')
  expect(onUnauthorized).not.toHaveBeenCalled()
})

it('only throws a 401 on a call without a token', async () => {
  // A wrong password is a 401 too; it must not look like an expired session.
  const onUnauthorized = vi.fn()
  setUnauthorizedHandler(onUnauthorized)
  server.use(
    http.post(apiUrl('/auth/login'), () =>
      HttpResponse.json(
        { error: { code: 'invalid_credentials', message: 'These credentials are incorrect.' } },
        { status: 401 },
      ),
    ),
  )

  const error = await failure(apiFetch('/auth/login', { method: 'POST', body: {} }))

  expect(error.code).toBe('invalid_credentials')
  expect(onUnauthorized).not.toHaveBeenCalled()
})
