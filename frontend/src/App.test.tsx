import { act, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { apiFetch } from '@/api/client'
import { getToken, setToken, TOKEN_KEY } from '@/api/token'
import { ann, bob, meHandler } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { apiUrl, server } from '@/test/server'
import App from './App'

const EXPIRED = 'Your session has expired. Please log in again.'

/** Logged in as Ann: a stored token that /me accepts. */
function loginAsAnn() {
  setToken('t-ann')
  server.use(meHandler({ 't-ann': ann, 't-bob': bob }))
}

const loginHeading = () => screen.findByRole('heading', { name: 'Log in' })
const location = () => screen.getByTestId('location').textContent

it('sends a logged-out visitor from a protected page to login', async () => {
  renderWithProviders(<App />, { route: '/applications' })

  expect(await loginHeading()).toBeInTheDocument()
  expect(location()).toBe('/login')
})

it('shows the dashboard for a stored, valid token', async () => {
  loginAsAnn()

  renderWithProviders(<App />, { route: '/dashboard' })

  expect(await screen.findByRole('heading', { name: 'Hi, Ann Lee' })).toBeInTheDocument()
})

it('redirects / to login without a token', async () => {
  renderWithProviders(<App />, { route: '/' })

  expect(await loginHeading()).toBeInTheDocument()
})

it('redirects / to the dashboard with a token', async () => {
  loginAsAnn()

  renderWithProviders(<App />, { route: '/' })

  expect(await screen.findByRole('heading', { name: 'Hi, Ann Lee' })).toBeInTheDocument()
  expect(location()).toBe('/dashboard')
})

it('ends an expired session on login with a message', async () => {
  setToken('expired')
  server.use(meHandler({}))

  renderWithProviders(<App />, { route: '/dashboard' })

  expect(await loginHeading()).toBeInTheDocument()
  expect(screen.getByText(EXPIRED)).toBeInTheDocument()
  expect(getToken()).toBeNull()
})

it('keeps the token and offers retry when the server is unreachable', async () => {
  setToken('t-ann')
  server.use(http.get(apiUrl('/me'), () => HttpResponse.error()))

  const { user } = renderWithProviders(<App />, { route: '/dashboard' })

  expect(
    await screen.findByRole('heading', { name: "Can't reach the server." }),
  ).toBeInTheDocument()
  expect(getToken()).toBe('t-ann')

  server.use(meHandler({ 't-ann': ann }))
  await user.click(screen.getByRole('button', { name: 'Retry' }))

  expect(await screen.findByRole('heading', { name: 'Hi, Ann Lee' })).toBeInTheDocument()
})

it('sends a logged-in user away from login', async () => {
  loginAsAnn()

  renderWithProviders(<App />, { route: '/login' })

  expect(await screen.findByRole('heading', { name: 'Hi, Ann Lee' })).toBeInTheDocument()
  expect(location()).toBe('/dashboard')
})

it('shows coming-soon pages behind the login', async () => {
  loginAsAnn()

  renderWithProviders(<App />, { route: '/resumes' })

  expect(await screen.findByRole('heading', { name: 'Resumes' })).toBeInTheDocument()
  expect(screen.getByText('This page is coming in a later update.')).toBeInTheDocument()
})

it('shows not found for unknown paths', async () => {
  renderWithProviders(<App />, { route: '/nope' })

  expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Go home' })).toHaveAttribute('href', '/')
})

it('goes to login when a later call gets a 401', async () => {
  loginAsAnn()
  renderWithProviders(<App />, { route: '/resumes' })
  await screen.findByRole('heading', { name: 'Resumes' })

  server.use(meHandler({})) // the token has just been revoked on the server
  await act(() => apiFetch('/me').catch(() => {}))

  expect(await loginHeading()).toBeInTheDocument()
  expect(screen.getByText(EXPIRED)).toBeInTheDocument()
})

it('follows a logout in another tab', async () => {
  loginAsAnn()
  renderWithProviders(<App />, { route: '/dashboard' })
  await screen.findByRole('heading', { name: 'Hi, Ann Lee' })

  // What the browser does in this tab when another tab removes the token:
  act(() => {
    localStorage.removeItem(TOKEN_KEY)
    window.dispatchEvent(new StorageEvent('storage', { key: TOKEN_KEY, newValue: null }))
  })

  expect(await loginHeading()).toBeInTheDocument()
  expect(screen.queryByText(EXPIRED)).not.toBeInTheDocument()
})

it('follows another tab clearing all storage', async () => {
  loginAsAnn()
  renderWithProviders(<App />, { route: '/dashboard' })
  await screen.findByRole('heading', { name: 'Hi, Ann Lee' })

  act(() => {
    localStorage.clear()
    window.dispatchEvent(new StorageEvent('storage', { key: null }))
  })

  expect(await loginHeading()).toBeInTheDocument()
})

it('follows a different user logging in in another tab', async () => {
  loginAsAnn()
  const { queryClient } = renderWithProviders(<App />, { route: '/dashboard' })
  await screen.findByRole('heading', { name: 'Hi, Ann Lee' })
  // Stands in for Ann's data from later features (applications, resumes…).
  queryClient.setQueryData(['applications'], ['Ann’s application'])

  act(() => {
    localStorage.setItem(TOKEN_KEY, 't-bob')
    window.dispatchEvent(new StorageEvent('storage', { key: TOKEN_KEY, newValue: 't-bob' }))
  })

  expect(await screen.findByRole('heading', { name: 'Hi, Bob Day' })).toBeInTheDocument()
  // Nothing of Ann's may survive into Bob's session in this tab.
  expect(queryClient.getQueryData(['applications'])).toBeUndefined()
})
