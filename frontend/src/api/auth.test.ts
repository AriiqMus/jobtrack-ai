import { http, HttpResponse } from 'msw'
import { ann, meHandler } from '@/test/fixtures'
import { apiUrl, server } from '@/test/server'
import { confirmPasswordReset, getMe, login, register } from './auth'
import { setToken } from './token'

/** A POST handler that records the JSON body it received and answers with `response`. */
function recordPost(path: string, response: object) {
  const received: { body?: unknown } = {}
  server.use(
    http.post(apiUrl(path), async ({ request }) => {
      received.body = await request.json()
      return HttpResponse.json(response)
    }),
  )
  return received
}

it('login sends device_name web and returns user and token', async () => {
  const received = recordPost('/auth/login', { user: ann, token: 't-ann' })

  const result = await login({ email: 'ann@example.com', password: 'secret123' })

  expect(received.body).toEqual({
    email: 'ann@example.com',
    password: 'secret123',
    device_name: 'web',
  })
  expect(result).toEqual({ user: ann, token: 't-ann' })
})

it('register sends device_name web', async () => {
  const received = recordPost('/auth/register', { user: ann, token: 't-ann' })

  await register({
    full_name: 'Ann Lee',
    email: 'ann@example.com',
    password: 'secret123',
    password_confirmation: 'secret123',
  })

  expect(received.body).toEqual({
    full_name: 'Ann Lee',
    email: 'ann@example.com',
    password: 'secret123',
    password_confirmation: 'secret123',
    device_name: 'web',
  })
})

it('getMe unwraps data', async () => {
  setToken('t-ann')
  server.use(meHandler({ 't-ann': ann }))

  await expect(getMe()).resolves.toEqual(ann)
})

it('confirmPasswordReset posts token, email and both passwords', async () => {
  const received = recordPost('/auth/password-reset/confirm', {
    message: 'Your password has been reset.',
  })

  const result = await confirmPasswordReset({
    token: 'abc',
    email: 'ann@example.com',
    password: 'newpass123',
    password_confirmation: 'newpass123',
  })

  expect(received.body).toEqual({
    token: 'abc',
    email: 'ann@example.com',
    password: 'newpass123',
    password_confirmation: 'newpass123',
  })
  expect(result.message).toBe('Your password has been reset.')
})
