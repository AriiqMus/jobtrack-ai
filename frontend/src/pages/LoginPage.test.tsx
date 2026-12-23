import { screen } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { getToken } from '@/api/token'
import App from '@/App'
import { ann, applicationsHandler, meHandler } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { apiUrl, server } from '@/test/server'

const location = () => screen.getByTestId('location').textContent

/** /auth/login answers with Ann and her token, and /me knows that token. */
function loginSucceeds() {
  const received: { body?: unknown } = {}
  server.use(
    meHandler({ 't-ann': ann }),
    http.post(apiUrl('/auth/login'), async ({ request }) => {
      received.body = await request.json()
      return HttpResponse.json({ user: ann, token: 't-ann' })
    }),
  )
  return received
}

function loginFails(status: number, code: string, message = 'Nope.') {
  server.use(
    http.post(apiUrl('/auth/login'), () =>
      HttpResponse.json({ error: { code, message } }, { status }),
    ),
  )
}

async function fillAndSubmit(user: UserEvent, email = 'ann@example.com', password = 'secret123') {
  await user.type(await screen.findByLabelText('Email'), email)
  await user.type(screen.getByLabelText('Password'), password)
  await user.click(screen.getByRole('button', { name: 'Log in' }))
}

it('logs in and lands on the dashboard', async () => {
  loginSucceeds()
  const { user } = renderWithProviders(<App />, { route: '/login' })

  await fillAndSubmit(user)

  expect(await screen.findByRole('heading', { name: 'Hi, Ann Lee' })).toBeInTheDocument()
  expect(location()).toBe('/dashboard')
  expect(getToken()).toBe('t-ann')
})

it('shows wrong credentials without a session-expired message', async () => {
  loginFails(401, 'invalid_credentials', 'These credentials are incorrect.')
  const { user } = renderWithProviders(<App />, { route: '/login' })

  await fillAndSubmit(user)

  expect(await screen.findByText('Wrong email or password.')).toBeInTheDocument()
  expect(location()).toBe('/login')
  expect(screen.queryByText('Your session has expired. Please log in again.')).toBeNull()
})

it('shows the wait message when rate limited', async () => {
  loginFails(429, 'too_many_requests', 'Too Many Attempts.')
  const { user } = renderWithProviders(<App />, { route: '/login' })

  await fillAndSubmit(user)

  expect(
    await screen.findByText('Too many attempts. Please wait a minute and try again.'),
  ).toBeInTheDocument()
})

it("shows a network message when the server can't be reached", async () => {
  server.use(http.post(apiUrl('/auth/login'), () => HttpResponse.error()))
  const { user } = renderWithProviders(<App />, { route: '/login' })

  await fillAndSubmit(user)

  expect(
    await screen.findByText("Can't reach the server. Check your connection and try again."),
  ).toBeInTheDocument()
})

it('validates before sending', async () => {
  // No handlers: MSW fails the test if the form sends anything.
  const { user } = renderWithProviders(<App />, { route: '/login' })

  await user.click(await screen.findByRole('button', { name: 'Log in' }))

  expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument()
  expect(screen.getByText('Enter your password.')).toBeInTheDocument()
  expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
})

it('trims the email before sending it', async () => {
  const received = loginSucceeds()
  const { user } = renderWithProviders(<App />, { route: '/login' })

  await fillAndSubmit(user, '  Ann@Example.com ')

  await screen.findByRole('heading', { name: 'Hi, Ann Lee' })
  expect(received.body).toMatchObject({ email: 'Ann@Example.com' })
})

it('disables the submit button while logging in', async () => {
  let respond!: () => void
  const responded = new Promise<void>((resolve) => (respond = resolve))
  server.use(
    meHandler({ 't-ann': ann }),
    http.post(apiUrl('/auth/login'), async () => {
      await responded // hold the response until the test says so
      return HttpResponse.json({ user: ann, token: 't-ann' })
    }),
  )
  const { user } = renderWithProviders(<App />, { route: '/login' })

  await fillAndSubmit(user)

  const button = await screen.findByRole('button', { name: 'Logging in…' })
  expect(button).toBeDisabled()

  respond()
  expect(await screen.findByRole('heading', { name: 'Hi, Ann Lee' })).toBeInTheDocument()
})

it('returns to the page and query you wanted after logging in', async () => {
  loginSucceeds()
  server.use(applicationsHandler([])) // the table it lands on loads applications
  const { user } = renderWithProviders(<App />, { route: '/applications?view=table' })

  await fillAndSubmit(user)

  expect(await screen.findByRole('heading', { name: 'Applications' })).toBeInTheDocument()
  expect(location()).toBe('/applications?view=table')
})

it('links to password reset and registration', async () => {
  renderWithProviders(<App />, { route: '/login' })

  expect(await screen.findByRole('link', { name: 'Forgot your password?' })).toHaveAttribute(
    'href',
    '/reset-password',
  )
  expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute(
    'href',
    '/register',
  )
})
