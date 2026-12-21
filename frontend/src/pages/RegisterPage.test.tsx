import { screen } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { getToken } from '@/api/token'
import App from '@/App'
import { ann, meHandler } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { apiUrl, server } from '@/test/server'

async function fillAndSubmit(
  user: UserEvent,
  { password = 'secret123', confirmation }: { password?: string; confirmation?: string } = {},
) {
  await user.type(await screen.findByLabelText('Full name'), 'Ann Lee')
  await user.type(screen.getByLabelText('Email'), 'ann@example.com')
  await user.type(screen.getByLabelText('Password'), password)
  await user.type(screen.getByLabelText('Confirm password'), confirmation ?? password)
  await user.click(screen.getByRole('button', { name: 'Create account' }))
}

it('creates an account and lands on the dashboard', async () => {
  const received: { body?: unknown } = {}
  server.use(
    meHandler({ 't-ann': ann }),
    http.post(apiUrl('/auth/register'), async ({ request }) => {
      received.body = await request.json()
      return HttpResponse.json({ user: ann, token: 't-ann' }, { status: 201 })
    }),
  )
  const { user } = renderWithProviders(<App />, { route: '/register' })

  await fillAndSubmit(user)

  expect(await screen.findByRole('heading', { name: 'Hi, Ann Lee' })).toBeInTheDocument()
  expect(screen.getByTestId('location').textContent).toBe('/dashboard')
  expect(getToken()).toBe('t-ann')
  expect(received.body).toEqual({
    full_name: 'Ann Lee',
    email: 'ann@example.com',
    password: 'secret123',
    password_confirmation: 'secret123',
    device_name: 'web',
  })
})

it("shows the server's email error under the email field", async () => {
  server.use(
    http.post(apiUrl('/auth/register'), () =>
      HttpResponse.json(
        {
          error: {
            code: 'validation_error',
            message: 'The email has already been taken.',
            fields: { email: ['The email has already been taken.'] },
          },
        },
        { status: 422 },
      ),
    ),
  )
  const { user } = renderWithProviders(<App />, { route: '/register' })

  await fillAndSubmit(user)

  expect(await screen.findByText('The email has already been taken.')).toBeInTheDocument()
  expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
  expect(getToken()).toBeNull()
})

it('catches mismatched passwords before sending', async () => {
  // No register handler: MSW fails the test if anything is sent.
  const { user } = renderWithProviders(<App />, { route: '/register' })

  await fillAndSubmit(user, { password: 'secret123', confirmation: 'secret124' })

  expect(await screen.findByText("Passwords don't match.")).toBeInTheDocument()
  expect(screen.getByLabelText('Confirm password')).toHaveAttribute('aria-invalid', 'true')
})

it('requires a letter and a number in the password', async () => {
  const { user } = renderWithProviders(<App />, { route: '/register' })

  await fillAndSubmit(user, { password: 'abcdefgh' })

  expect(
    await screen.findByText('Password must include a letter and a number.'),
  ).toBeInTheDocument()
})

it('explains the password rules next to the field and links to login', async () => {
  renderWithProviders(<App />, { route: '/register' })

  expect(await screen.findByLabelText('Password')).toHaveAccessibleDescription(
    'At least 8 characters, with a letter and a number.',
  )
  expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login')
})
