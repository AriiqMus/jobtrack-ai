/**
 * The edit draft (spec D15b): typed changes survive a session ending, and come back as
 * "You have unsaved changes from …" with Restore / Discard after logging in again.
 */
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { apiFetch } from '@/api/client'
import { setToken } from '@/api/token'
import type { Application } from '@/api/types'
import App from '@/App'
import { ann, applicationsHandler, bob, makeDetail } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { apiUrl, server } from '@/test/server'

afterEach(() => {
  vi.restoreAllMocks()
})

const grab = (overrides: Partial<Application> = {}) =>
  makeDetail({
    company: 'Grab',
    job_title: 'Backend Engineer',
    status: 'Saved',
    notes: null,
    interview_at: null,
    location: 'Kuala Lumpur',
    ...overrides,
  })

const NOTICE = /^You have unsaved changes from \d{1,2}:\d{2} (am|pm)\.$/

/**
 * Logged in as Ann at `app`'s page, with a fake API that remembers changes. `patches` holds
 * every PATCH body. failPatch(status) makes PATCH answer that status; endSession() makes the
 * server refuse Ann's token (what a logout in another tab does).
 */
function renderPage(app: Application, { missing = false }: { missing?: boolean } = {}) {
  let stored = { ...app }
  const api = {
    patches: [] as Record<string, unknown>[],
    patchStatus: null as number | null,
    users: { 't-ann': ann, 't-bob': bob } as Record<string, typeof ann>,
  }
  setToken('t-ann')
  server.use(
    http.get(apiUrl('/me'), ({ request }) => {
      const token = request.headers.get('authorization')?.replace(/^Bearer /, '') ?? ''
      const user = api.users[token]
      return user
        ? HttpResponse.json({ data: user })
        : HttpResponse.json({ error: { code: 'unauthenticated', message: 'x' } }, { status: 401 })
    }),
    http.post(apiUrl('/auth/login'), async ({ request }) => {
      const { email } = (await request.json()) as { email: string }
      return email === bob.email
        ? HttpResponse.json({ user: bob, token: 't-bob' })
        : HttpResponse.json({ user: ann, token: 't-ann' })
    }),
    http.post(apiUrl('/auth/logout'), () => new HttpResponse(null, { status: 204 })),
    applicationsHandler([]),
    http.get(apiUrl('/applications/:id'), () =>
      missing
        ? HttpResponse.json(
            { error: { code: 'not_found', message: 'Not found.' } },
            { status: 404 },
          )
        : HttpResponse.json({ data: stored }),
    ),
    http.patch(apiUrl('/applications/:id'), async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>
      api.patches.push(body)
      if (api.patchStatus) {
        return HttpResponse.json(
          { error: { code: 'error', message: 'Something broke.' } },
          { status: api.patchStatus },
        )
      }
      stored = { ...stored, ...body }
      return HttpResponse.json({ data: stored })
    }),
    http.delete(apiUrl('/applications/:id'), () => new HttpResponse(null, { status: 204 })),
  )
  const rendered = renderWithProviders(<App />, { route: `/applications/${app.id}` })
  return {
    ...rendered,
    api,
    /** The server now has a newer version of the application (changed in another tab). */
    changeOnServer(changes: Partial<Application>) {
      stored = { ...stored, ...changes }
    },
    failPatch(status: number) {
      api.patchStatus = status
    },
    /** Ann's token stops working: the next request gets a 401. */
    revokeToken() {
      api.users = { 't-bob': bob }
    },
    /** Ann's token works again (she logged in afresh; the fake login hands out 't-ann'). */
    restoreToken() {
      api.users = { 't-ann': ann, 't-bob': bob }
    },
  }
}

const editButton = () => screen.findByRole('button', { name: 'Edit' })
const notes = () => screen.getByLabelText('Notes')
const save = () => screen.getByRole('button', { name: /^(Save|Saving…)$/ })
const draftKeys = () => Object.keys(sessionStorage).filter((k) => k.startsWith('jobtrack.draft.'))
const annKey = (app: Application) => `jobtrack.draft.${ann.id}.${app.id}`

async function logIn(user: ReturnType<typeof renderPage>['user'], email = ann.email) {
  await screen.findByRole('heading', { name: 'Log in' })
  await user.type(screen.getByLabelText('Email'), email)
  await user.type(screen.getByLabelText('Password'), 'password')
  await user.click(screen.getByRole('button', { name: 'Log in' }))
}

/** Waits out the 500 ms pause after typing, so the debounced draft write has happened. */
const afterPause = () => new Promise((resolve) => setTimeout(resolve, 600))

it('keeps the text through a 401 on Save, then offers it back after logging in', async () => {
  const app = grab()
  const page = renderPage(app)
  const { user } = page
  await user.click(await editButton())
  await user.type(notes(), 'Ask about the team')

  page.revokeToken()
  page.failPatch(401)
  await user.click(save())

  await screen.findByRole('heading', { name: 'Log in' })
  expect(screen.queryByRole('alertdialog')).toBeNull()
  expect(sessionStorage.getItem(annKey(app))).not.toBeNull()

  page.restoreToken()
  page.failPatch(0)
  await logIn(user)

  expect(await screen.findByText(NOTICE)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Restore' }))

  expect(screen.getByRole('form', { name: 'Edit application' })).toBeInTheDocument()
  expect(notes()).toHaveValue('Ask about the team')
  expect(screen.getByText('● Unsaved changes')).toBeInTheDocument()
})

it('keeps the text through a 401 while typing', async () => {
  const app = grab()
  const page = renderPage(app)
  const { user } = page
  await user.click(await editButton())
  await user.type(notes(), 'Typed before the 401')
  await act(afterPause)

  page.revokeToken()
  await act(() => apiFetch('/me').catch(() => {})) // a background request

  page.restoreToken()
  await logIn(user)

  expect(await screen.findByText(NOTICE)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Restore' }))
  expect(notes()).toHaveValue('Typed before the 401')
})

describe('offers no draft afterwards', () => {
  it('after a successful Save', async () => {
    const { user } = renderPage(grab())
    await user.click(await editButton())
    await user.type(notes(), 'Saved text')
    await act(afterPause)
    await user.click(save())

    expect(await editButton()).toBeInTheDocument()
    expect(draftKeys()).toEqual([])
  })

  it('after Cancel and Discard', async () => {
    const { user } = renderPage(grab())
    await user.click(await editButton())
    await user.type(notes(), 'Thrown away')
    await act(afterPause)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Discard' }))

    expect(await editButton()).toBeInTheDocument()
    expect(draftKeys()).toEqual([])
  })

  it('after deleting the application', async () => {
    const app = grab()
    sessionStorage.setItem(
      annKey(app),
      JSON.stringify({ savedAt: new Date().toISOString(), changes: { notes: 'x' } }),
    )
    const { user } = renderPage(app)
    await screen.findByText(NOTICE)

    await user.click(screen.getByRole('button', { name: 'More actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/applications'))
    expect(draftKeys()).toEqual([])
  })
})

it('keeps the draft when Save fails (500)', async () => {
  const app = grab()
  const page = renderPage(app)
  const { user } = page
  await user.click(await editButton())
  await user.type(notes(), 'Not saved yet')
  page.failPatch(500)
  await user.click(save())

  expect(await screen.findByText('Something broke.')).toBeInTheDocument()
  expect(JSON.parse(sessionStorage.getItem(annKey(app))!).changes).toEqual({
    notes: 'Not saved yet',
  })
})

it('cancels the pending write when Save succeeds', async () => {
  const { user } = renderPage(grab())
  await user.click(await editButton())
  await user.type(notes(), 'Quick save')
  await user.click(save()) // well within 500 ms of the last key

  expect(await editButton()).toBeInTheDocument()
  await act(afterPause)
  expect(draftKeys()).toEqual([])
})

it('restores on top of the latest server data, keeping a field changed elsewhere', async () => {
  const app = grab()
  sessionStorage.setItem(
    annKey(app),
    JSON.stringify({ savedAt: new Date().toISOString(), changes: { notes: 'From the draft' } }),
  )
  const page = renderPage(app)
  page.changeOnServer({ location: 'Penang' })
  const { user } = page

  await user.click(await screen.findByRole('button', { name: 'Restore' }))

  expect(screen.getByLabelText('Location')).toHaveValue('Penang')
  expect(notes()).toHaveValue('From the draft')
  await user.click(save())

  expect(await editButton()).toBeInTheDocument()
  expect(page.api.patches).toEqual([{ notes: 'From the draft' }])
})

it('never offers the draft to another user, and deletes it', async () => {
  const app = grab()
  const page = renderPage(app)
  const { user } = page
  await user.click(await editButton())
  await user.type(notes(), "Ann's words")

  page.revokeToken()
  await act(() => apiFetch('/me').catch(() => {}))
  await logIn(user, bob.email)

  expect(await editButton()).toBeInTheDocument()
  expect(screen.queryByText(NOTICE)).toBeNull()
  expect(draftKeys()).toEqual([])
})

it('waits for Restore or Discard before Edit and the add prompts work', async () => {
  const app = grab()
  sessionStorage.setItem(
    annKey(app),
    JSON.stringify({ savedAt: new Date().toISOString(), changes: { notes: 'x' } }),
  )
  const { user } = renderPage(app)
  await screen.findByText(NOTICE)

  expect(screen.getByRole('button', { name: 'Edit' })).toBeDisabled()
  expect(screen.getByRole('button', { name: '+ Add notes' })).toBeDisabled()

  await user.click(screen.getByRole('button', { name: 'Discard' }))

  expect(screen.queryByText(NOTICE)).toBeNull()
  expect(screen.getByRole('button', { name: 'Edit' })).toBeEnabled()
  expect(screen.getByRole('button', { name: '+ Add notes' })).toBeEnabled()
  expect(draftKeys()).toEqual([])
})

it('edits and saves normally when sessionStorage throws', async () => {
  const broken = () => {
    throw new DOMException('blocked', 'SecurityError')
  }
  // Only sessionStorage breaks; the token in localStorage keeps working.
  const realSet = Storage.prototype.setItem
  const realGet = Storage.prototype.getItem
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
    if (this === sessionStorage) broken()
    realSet.call(this, key, value)
  })
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key) {
    if (this === sessionStorage) broken()
    return realGet.call(this, key)
  })
  const page = renderPage(grab())
  const { user } = page
  await user.click(await editButton())
  await user.type(notes(), 'Still works')
  await act(afterPause)
  await user.click(save())

  expect(await editButton()).toBeInTheDocument()
  expect(page.api.patches).toEqual([{ notes: 'Still works' }])
})

it('a deliberate Log out clears the drafts', async () => {
  const app = grab()
  sessionStorage.setItem(
    annKey(app),
    JSON.stringify({ savedAt: new Date().toISOString(), changes: { notes: 'x' } }),
  )
  sessionStorage.setItem(`jobtrack.draft.${ann.id}.other`, '{}')
  const { user } = renderPage(app)
  await screen.findByText(NOTICE)

  await user.click(screen.getAllByRole('button', { name: 'Log out' })[0])

  await screen.findByRole('heading', { name: 'Log in' })
  expect(draftKeys()).toEqual([])
})

it('Log out + Discard from a dirty form leaves no draft', async () => {
  const { user } = renderPage(grab())
  await user.click(await editButton())
  await user.type(notes(), 'Pending write')

  await user.click(screen.getAllByRole('button', { name: 'Log out' })[0])
  await user.click(screen.getByRole('button', { name: 'Discard' }))

  await screen.findByRole('heading', { name: 'Log in' })
  await act(afterPause)
  expect(draftKeys()).toEqual([])
})

it('leaves a half-typed interview time out of the draft', async () => {
  const app = grab({ interview_at: '2099-01-05T02:00:00Z' })
  const page = renderPage(app)
  const { user } = page
  await user.click(await editButton())

  // A half-typed time: the browser reports '' with validity.badInput set.
  const interview = screen.getByLabelText('Interview time')
  Object.defineProperty(interview, 'validity', { value: { badInput: true } })
  fireEvent.change(interview, { target: { value: '' } })
  await user.type(notes(), 'Typed notes')

  page.revokeToken()
  await act(() => apiFetch('/me').catch(() => {}))
  page.restoreToken()
  await logIn(user)

  await user.click(await screen.findByRole('button', { name: 'Restore' }))
  await user.click(save())

  expect(await editButton()).toBeInTheDocument()
  expect(page.api.patches).toEqual([{ notes: 'Typed notes' }])
})

it('deletes the draft of an application that no longer exists', async () => {
  const app = grab()
  sessionStorage.setItem(
    annKey(app),
    JSON.stringify({ savedAt: new Date().toISOString(), changes: { notes: 'x' } }),
  )
  renderPage(app, { missing: true })

  expect(
    await screen.findByRole('heading', { name: "This application doesn't exist" }),
  ).toBeInTheDocument()
  await waitFor(() => expect(draftKeys()).toEqual([]))
})
