import { act, screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { getToken, setToken } from '@/api/token'
import App from '@/App'
import { setUnsavedChanges } from '@/lib/unsavedChanges'
import { ann, meHandler } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { apiUrl, server } from '@/test/server'

const LINKS = ['Dashboard', 'Applications', 'Resumes', 'Job Matcher', 'Reminders', 'Settings']

function loginAsAnn() {
  setToken('t-ann')
  server.use(meHandler({ 't-ann': ann }))
}

/** Renders the app logged in as Ann, and waits until the layout is on screen. */
async function renderLoggedIn(route: string) {
  loginAsAnn()
  const result = renderWithProviders(<App />, { route })
  const main = await screen.findByRole('navigation', { name: 'Main' })
  return { ...result, main }
}

const linkNames = (nav: HTMLElement) =>
  within(nav)
    .getAllByRole('link')
    .map((link) => link.textContent)

it('shows the six links in order', async () => {
  const { main } = await renderLoggedIn('/dashboard')

  // jsdom ignores CSS, so both menus are present; each is checked on its own.
  expect(linkNames(main)).toEqual(LINKS)
  expect(linkNames(screen.getByRole('navigation', { name: 'Main (mobile)' }))).toEqual(LINKS)
})

it('marks the current page', async () => {
  const { main } = await renderLoggedIn('/resumes')

  expect(within(main).getByRole('link', { name: 'Resumes' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  expect(within(main).getByRole('link', { name: 'Dashboard' })).not.toHaveAttribute('aria-current')
})

it("shows the user's name", async () => {
  await renderLoggedIn('/dashboard')

  expect(within(screen.getByRole('complementary')).getByText('Ann Lee')).toBeInTheDocument()
})

it('logs out to the login page even if the API call fails', async () => {
  server.use(
    http.post(apiUrl('/auth/logout'), () =>
      HttpResponse.json({ error: { code: 'server_error', message: 'Oops.' } }, { status: 500 }),
    ),
  )
  const { user } = await renderLoggedIn('/dashboard')

  await user.click(screen.getAllByRole('button', { name: 'Log out' })[0])

  expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
  expect(screen.getByTestId('location').textContent).toBe('/login')
  expect(getToken()).toBeNull()
  expect(screen.queryByText('Your session has expired. Please log in again.')).toBeNull()
})

it('does not show the sidebar on auth pages', async () => {
  renderWithProviders(<App />, { route: '/login' })

  await screen.findByRole('heading', { name: 'Log in' })
  expect(screen.queryByRole('navigation', { name: 'Main' })).toBeNull()
})

describe('Log out with unsaved changes', () => {
  afterEach(() => {
    setUnsavedChanges(null)
  })

  /** Logged in, with a dirty form published (as the edit form's guard does) and logout counted. */
  async function renderDirty() {
    const calls = { logout: 0 }
    server.use(
      http.post(apiUrl('/auth/logout'), () => {
        calls.logout++
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const onDiscard = vi.fn()
    const rendered = await renderLoggedIn('/dashboard')
    act(() => setUnsavedChanges({ label: 'Grab, Backend Engineer', onDiscard }))
    return { ...rendered, calls, onDiscard }
  }

  it('Log out asks first when a form is dirty', async () => {
    const { user, calls, onDiscard } = await renderDirty()

    await user.click(screen.getAllByRole('button', { name: 'Log out' })[0])

    expect(screen.getByRole('alertdialog', { name: 'Discard your changes?' })).toBeInTheDocument()
    expect(
      screen.getByText("Your changes to Grab, Backend Engineer haven't been saved."),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(calls.logout).toBe(0)
    expect(getToken()).toBe('t-ann')
    expect(onDiscard).not.toHaveBeenCalled()

    await user.click(screen.getAllByRole('button', { name: 'Log out' })[0])
    await user.click(screen.getByRole('button', { name: 'Discard' }))

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
    expect(calls.logout).toBe(1)
    expect(onDiscard).toHaveBeenCalledOnce()
    expect(getToken()).toBeNull()
  })

  it('Log out does not ask when nothing is dirty', async () => {
    const { user, calls } = await renderDirty()
    act(() => setUnsavedChanges(null))

    await user.click(screen.getAllByRole('button', { name: 'Log out' })[0])

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(calls.logout).toBe(1)
  })
})
