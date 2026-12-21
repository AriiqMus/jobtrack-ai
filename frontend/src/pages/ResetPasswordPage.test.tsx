import { screen } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { getToken, setToken } from '@/api/token'
import App from '@/App'
import { ann, meHandler } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { apiUrl, server } from '@/test/server'

const SENT = 'If that email is registered, a reset link has been sent.'
const INVALID_LINK = 'This reset link is invalid or has expired.'
const RESET_DONE = 'Your password has been reset. Log in with your new password.'

/** /auth/password-reset/confirm succeeds and records the body it received. */
function confirmSucceeds() {
  const received: { body?: unknown } = {}
  server.use(
    http.post(apiUrl('/auth/password-reset/confirm'), async ({ request }) => {
      received.body = await request.json()
      return HttpResponse.json({ message: 'Your password has been reset.' })
    }),
  )
  return received
}

async function chooseNewPassword(user: UserEvent, password = 'newpass123') {
  await user.type(await screen.findByLabelText('New password'), password)
  await user.type(screen.getByLabelText('Confirm new password'), password)
  await user.click(screen.getByRole('button', { name: 'Set new password' }))
}

it('answers a reset request the same way for any email', async () => {
  let sentEmail: unknown
  server.use(
    http.post(apiUrl('/auth/password-reset'), async ({ request }) => {
      sentEmail = ((await request.json()) as { email: string }).email
      return HttpResponse.json({ message: SENT })
    }),
  )
  const { user } = renderWithProviders(<App />, { route: '/reset-password' })

  expect(await screen.findByRole('heading', { name: 'Reset your password' })).toBeInTheDocument()
  await user.type(screen.getByLabelText('Email'), ' someone@example.com ')
  await user.click(screen.getByRole('button', { name: 'Send reset link' }))

  expect(await screen.findByText(SENT)).toBeInTheDocument()
  expect(screen.queryByLabelText('Email')).toBeNull() // the form is gone
  expect(sentEmail).toBe('someone@example.com')
  expect(screen.getByRole('link', { name: 'Back to log in' })).toHaveAttribute('href', '/login')
})

it('sets a new password from the emailed link', async () => {
  const received = confirmSucceeds()
  const { user } = renderWithProviders(<App />, {
    route: '/reset-password?token=abc&email=ann%40example.com',
  })

  expect(await screen.findByRole('heading', { name: 'Choose a new password' })).toBeInTheDocument()
  expect(screen.getByText('ann@example.com')).toBeInTheDocument()
  await chooseNewPassword(user)

  expect(await screen.findByText(RESET_DONE)).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Log in' })).toBeInTheDocument()
  expect(screen.getByTestId('location').textContent).toBe('/login')
  expect(received.body).toEqual({
    token: 'abc',
    email: 'ann@example.com',
    password: 'newpass123',
    password_confirmation: 'newpass123',
  })
})

it('logs this browser out after a reset', async () => {
  // The server has just revoked every token of this account, including ours.
  setToken('t-ann')
  server.use(meHandler({ 't-ann': ann }))
  confirmSucceeds()
  const { user } = renderWithProviders(<App />, {
    route: '/reset-password?token=abc&email=ann%40example.com',
  })

  await chooseNewPassword(user)

  expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
  expect(getToken()).toBeNull()
  expect(screen.queryByRole('heading', { name: 'Hi, Ann Lee' })).toBeNull()
})

it('sends the email from the link exactly', async () => {
  const received = confirmSucceeds()
  const { user } = renderWithProviders(<App />, {
    route: '/reset-password?token=abc&email=ann%2Bjobs%40example.com',
  })

  await chooseNewPassword(user)

  await screen.findByText(RESET_DONE)
  expect(received.body).toMatchObject({ email: 'ann+jobs@example.com' })
})

it('treats a link without an email as invalid', async () => {
  renderWithProviders(<App />, { route: '/reset-password?token=abc' })

  expect(await screen.findByText(INVALID_LINK)).toBeInTheDocument()
  expect(screen.queryByLabelText('New password')).toBeNull()
  expect(screen.getByRole('link', { name: 'Request a new link' })).toHaveAttribute(
    'href',
    '/reset-password',
  )
})

it('explains an expired or used link', async () => {
  // What the API sends for a bad, expired or already-used token (always on `token`).
  server.use(
    http.post(apiUrl('/auth/password-reset/confirm'), () =>
      HttpResponse.json(
        {
          error: {
            code: 'validation_error',
            message: 'This password reset token is invalid.',
            fields: { token: ['This password reset token is invalid.'] },
          },
        },
        { status: 422 },
      ),
    ),
  )
  const { user } = renderWithProviders(<App />, {
    route: '/reset-password?token=old&email=ann%40example.com',
  })

  await chooseNewPassword(user)

  expect(await screen.findByText(INVALID_LINK)).toBeInTheDocument()

  await user.click(screen.getByRole('link', { name: 'Request a new link' }))

  expect(await screen.findByRole('heading', { name: 'Reset your password' })).toBeInTheDocument()
  expect(screen.getByLabelText('Email')).toBeInTheDocument()
  expect(screen.getByTestId('location').textContent).toBe('/reset-password')
})

it('checks the new password before sending', async () => {
  // No confirm handler: MSW fails the test if anything is sent.
  const { user } = renderWithProviders(<App />, {
    route: '/reset-password?token=abc&email=ann%40example.com',
  })

  await chooseNewPassword(user, 'password') // no number

  expect(
    await screen.findByText('Password must include a letter and a number.'),
  ).toBeInTheDocument()
})

it('works while logged in', async () => {
  setToken('t-ann')
  server.use(meHandler({ 't-ann': ann }))

  renderWithProviders(<App />, { route: '/reset-password?token=abc&email=ann%40example.com' })

  expect(await screen.findByRole('heading', { name: 'Choose a new password' })).toBeInTheDocument()
  expect(screen.getByTestId('location').textContent).toBe(
    '/reset-password?token=abc&email=ann%40example.com',
  )
})
