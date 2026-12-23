import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { useLocation, useNavigate } from 'react-router'
import { toListItem } from '@/api/applications'
import { applicationKeys } from '@/api/queryKeys'
import { setToken } from '@/api/token'
import type { Application, ApplicationListItem } from '@/api/types'
import App from '@/App'
import { ann, deferred, makeDetail, meHandler } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { apiUrl, server } from '@/test/server'

afterEach(() => {
  vi.unstubAllEnvs()
})

const grab = (overrides: Partial<Application> = {}) =>
  makeDetail({
    company: 'Grab',
    job_title: 'Backend Engineer',
    status: 'Saved',
    notes: null,
    interview_at: null,
    job_url: null,
    ...overrides,
  })

/**
 * Ann at `app`'s page with a fake API that remembers changes:
 *   - GET serves the stored application (holdNextGet() keeps the next one open);
 *   - PATCH merges the body in and answers the full application (holdPatch(), failPatch());
 *   - POST status changes the status (holdStatus()).
 * `patches` holds every PATCH body, oldest first; `gets` counts detail GETs.
 */
function renderEdit(app: Application, options: { route?: string; state?: unknown } = {}) {
  let stored = { ...app }
  const api = {
    patches: [] as Record<string, unknown>[],
    gets: 0,
    patchGate: null as Promise<void> | null,
    getGate: null as Promise<void> | null,
    statusGate: null as Promise<void> | null,
    patchFailure: null as { status: number; body: Record<string, unknown> } | null,
  }
  setToken('t-ann')
  server.use(
    meHandler({ 't-ann': ann }),
    http.get(apiUrl('/applications/:id'), async () => {
      api.gets++
      const snapshot = { ...stored }
      const gate = api.getGate
      api.getGate = null
      if (gate) await gate
      return HttpResponse.json({ data: snapshot })
    }),
    http.patch(apiUrl('/applications/:id'), async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>
      api.patches.push(body)
      if (api.patchGate) await api.patchGate
      if (api.patchFailure) {
        return HttpResponse.json(api.patchFailure.body, { status: api.patchFailure.status })
      }
      stored = { ...stored, ...body, updated_at: '2026-12-23T05:00:00+00:00' }
      return HttpResponse.json({ data: stored })
    }),
    http.post(apiUrl('/applications/:id/status'), async ({ request }) => {
      if (api.statusGate) await api.statusGate
      const { status } = (await request.json()) as { status: Application['status'] }
      stored = { ...stored, status }
      return HttpResponse.json({ data: stored })
    }),
  )
  function StateProbe() {
    return <output data-testid="state">{JSON.stringify(useLocation().state ?? null)}</output>
  }
  /** Test-only navigation: push this application's page, or go back in history. */
  function NavProbe() {
    const navigate = useNavigate()
    return (
      <>
        <button onClick={() => void navigate(`/applications/${app.id}`)}>
          open the application
        </button>
        <button onClick={() => void navigate(-1)}>browser back</button>
      </>
    )
  }
  const rendered = renderWithProviders(
    <>
      <App />
      <StateProbe />
      <NavProbe />
    </>,
    { route: options.route ?? `/applications/${app.id}`, state: options.state },
  )
  return {
    ...rendered,
    api,
    holdPatch() {
      const d = deferred<void>()
      api.patchGate = d.promise
      return d
    },
    holdNextGet() {
      const d = deferred<void>()
      api.getGate = d.promise
      return d
    },
    holdStatus() {
      const d = deferred<void>()
      api.statusGate = d.promise
      return d
    },
    failPatch(status: number, body: Record<string, unknown>) {
      api.patchFailure = { status, body }
    },
  }
}

const editButton = () => screen.findByRole('button', { name: 'Edit' })
const form = () => screen.getByRole('form', { name: 'Edit application' })
const save = () => screen.getByRole('button', { name: /^(Save|Saving…)$/ })

it('opens with every field in page order, and the status menu disabled', async () => {
  vi.stubEnv('TZ', 'Asia/Kuala_Lumpur')
  const { user } = renderEdit(grab())

  await user.click(await editButton())

  const labels = [...form().querySelectorAll('label')].map((l) => l.textContent)
  expect(labels).toEqual([
    'Interview time',
    'Notes',
    'Company',
    'Job title',
    'Location',
    'Source',
    'Job link',
    'Minimum salary (RM / month)',
    'Maximum salary (RM / month)',
    'Date applied',
    'Job description',
  ])
  expect(
    screen.getByText("Status isn't edited here. Use the status menu after saving."),
  ).toBeInTheDocument()
  expect(screen.getByText(/In your timezone \(GMT\+08:00\)/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Status: Saved' })).toBeDisabled()
  expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'Editing Grab, Backend Engineer',
  )
})

it('saves only the changed fields, then shows the new values', async () => {
  const { user, api } = renderEdit(grab())

  await user.click(await editButton())
  expect(screen.queryByText('● Unsaved changes')).not.toBeInTheDocument()
  await user.type(screen.getByLabelText('Notes'), 'Bring portfolio')
  expect(screen.getByText('● Unsaved changes')).toBeInTheDocument()
  await user.click(save())

  expect(await screen.findByRole('heading', { name: 'Notes' })).toBeInTheDocument()
  expect(screen.getByText('Bring portfolio')).toBeInTheDocument()
  expect(api.patches).toEqual([{ notes: 'Bring portfolio' }])
  expect(screen.queryByRole('form', { name: 'Edit application' })).not.toBeInTheDocument()
})

it('leaves edit mode without a request when nothing changed', async () => {
  const { user, api } = renderEdit(grab())

  await user.click(await editButton())
  await user.click(save())

  expect(await editButton()).toBeInTheDocument()
  expect(api.patches).toEqual([])
})

it('Cancel returns to the view', async () => {
  const { user, api } = renderEdit(grab())

  await user.click(await editButton())
  await user.click(screen.getByRole('button', { name: 'Cancel' }))

  expect(await editButton()).toBeInTheDocument()
  expect(api.patches).toEqual([])
})

it('blocks a half-typed date or interview time', async () => {
  const { user, api } = renderEdit(grab())
  await user.click(await editButton())

  // A half-typed date input reports value '' with validity.badInput set.
  const date = screen.getByLabelText('Date applied')
  Object.defineProperty(date, 'validity', { value: { badInput: true } })
  await user.click(save())

  expect(await screen.findByText('Enter a complete date')).toBeInTheDocument()

  const interview = screen.getByLabelText('Interview time')
  Object.defineProperty(interview, 'validity', { value: { badInput: true } })
  await user.click(save())

  expect(await screen.findByText('Enter a complete date and time')).toBeInTheDocument()
  expect(api.patches).toEqual([])
  expect(form()).toBeInTheDocument()
})

it('sends a truly emptied interview time as null', async () => {
  const { user, api } = renderEdit(grab({ interview_at: '2099-01-05T02:00:00Z' }))
  await user.click(await editButton())

  await user.clear(screen.getByLabelText('Interview time'))
  await user.click(save())

  await waitFor(() => expect(api.patches).toEqual([{ interview_at: null }]))
  expect(await screen.findByRole('button', { name: '+ Add interview time' })).toBeInTheDocument()
})

it('shows a validation error and sends nothing', async () => {
  const { user, api } = renderEdit(grab())
  await user.click(await editButton())

  await user.type(screen.getByLabelText('Job link'), 'grab.careers/jobs/1')
  await user.click(save())

  expect(
    await screen.findByText('Enter a full link starting with http:// or https://.'),
  ).toBeInTheDocument()
  expect(api.patches).toEqual([])
})

it('shows a server field error under its field', async () => {
  const { user, failPatch } = renderEdit(grab())
  failPatch(422, {
    error: {
      code: 'validation_failed',
      message: 'The given data was invalid.',
      fields: { job_url: ['The job url field must be a valid URL.'] },
    },
  })
  await user.click(await editButton())

  await user.type(screen.getByLabelText('Job link'), 'https://grab.careers/x')
  await user.click(save())

  expect(await screen.findByText('The job url field must be a valid URL.')).toBeInTheDocument()
  expect(form()).toBeInTheDocument()
})

it("a 404 on Save removes the card from the board and shows that it doesn't exist", async () => {
  const app = grab()
  const { user, api, failPatch, queryClient } = renderEdit(app)
  queryClient.setQueryData(applicationKeys.board, [toListItem(app)])
  failPatch(404, { error: { code: 'not_found', message: 'Not found.' } })
  await user.click(await editButton())

  await user.type(screen.getByLabelText('Notes'), 'x')
  await user.click(save())

  expect(
    await screen.findByRole('heading', { name: "This application doesn't exist" }),
  ).toBeInTheDocument()
  expect(queryClient.getQueryData<ApplicationListItem[]>(applicationKeys.board)).toEqual([])
  await new Promise((r) => setTimeout(r, 50))
  expect(api.gets).toBe(1) // the page load only
})

it('an older detail response in flight cannot overwrite the saved values', async () => {
  const app = grab()
  const { user, api, queryClient, holdNextGet } = renderEdit(app)
  await user.click(await editButton())
  await user.type(screen.getByLabelText('Notes'), 'New notes')

  // A detail refetch starts and is held open; it carries the OLD notes (none).
  const staleGet = holdNextGet()
  void queryClient.invalidateQueries({ queryKey: applicationKeys.detail(app.id) })
  await waitFor(() => expect(api.gets).toBe(2))

  await user.click(save())
  expect(await screen.findByText('New notes')).toBeInTheDocument()

  staleGet.resolve()
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.getByText('New notes')).toBeInTheDocument()
  expect(queryClient.getQueryData<Application>(applicationKeys.detail(app.id))?.notes).toBe(
    'New notes',
  )
})

it('shows Saving… and disables Save while saving', async () => {
  const { user, holdPatch } = renderEdit(grab())
  const gate = holdPatch()
  await user.click(await editButton())
  await user.type(screen.getByLabelText('Notes'), 'x')

  await user.click(save())

  expect(await screen.findByRole('button', { name: 'Saving…' })).toBeDisabled()
  gate.resolve()
  expect(await editButton()).toBeInTheDocument()
})

it('double-clicking Save sends one PATCH', async () => {
  // Review Focus 5.
  const { user, api } = renderEdit(grab())
  await user.click(await editButton())
  await user.type(screen.getByLabelText('Notes'), 'x')

  await user.dblClick(save())

  expect(await editButton()).toBeInTheDocument()
  expect(api.patches).toHaveLength(1)
})

it('updates the cached board card, invalidates the table and marks the board for a refresh', async () => {
  const app = grab()
  const { user, queryClient } = renderEdit(app)
  const tableKey = applicationKeys.table({ ordering: '-updated_at', page: 1 })
  queryClient.setQueryData(applicationKeys.board, [toListItem(app)])
  queryClient.setQueryData(tableKey, { data: [toListItem(app)] })
  await user.click(await editButton())

  await user.clear(screen.getByLabelText('Company'))
  await user.type(screen.getByLabelText('Company'), 'Grab Holdings')
  await user.click(save())

  await waitFor(() =>
    expect(
      queryClient.getQueryData<ApplicationListItem[]>(applicationKeys.board)?.[0],
    ).toMatchObject({ company: 'Grab Holdings' }),
  )
  expect(
    queryClient.getQueryData<ApplicationListItem[]>(applicationKeys.board)?.[0],
  ).not.toHaveProperty('notes')
  expect(queryClient.getQueryState(tableKey)?.isInvalidated).toBe(true)
  await waitFor(() =>
    expect(queryClient.getQueryState(applicationKeys.board)?.isInvalidated).toBe(true),
  )
})

it('opens focused on the field an add prompt names', async () => {
  const { user } = renderEdit(grab())

  await user.click(await screen.findByRole('button', { name: '+ Add notes' }))

  await waitFor(() => expect(screen.getByLabelText('Notes')).toHaveFocus())
})

it('opens in edit mode from location state, then clears the flag but keeps from', async () => {
  const app = grab()
  const from = { pathname: '/applications', search: '?view=table' }
  renderEdit(app, { state: { edit: true, from } })

  expect(await screen.findByRole('form', { name: 'Edit application' })).toBeInTheDocument()
  await waitFor(() =>
    expect(JSON.parse(screen.getByTestId('state').textContent ?? 'null')).toEqual({ from }),
  )
  expect(screen.getByRole('link', { name: '← Back to table' })).toBeInTheDocument()
  expect(form()).toBeInTheDocument() // still editing after the flag is gone
})

it('disables Edit while a status change is saving', async () => {
  const { user, holdStatus } = renderEdit(grab())
  const gate = holdStatus()

  await user.click(await screen.findByRole('button', { name: 'Status: Saved' }))
  await user.click(screen.getByRole('menuitem', { name: 'Move to Applied' }))

  expect(await screen.findByRole('button', { name: 'Edit' })).toBeDisabled()
  gate.resolve()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Edit' })).toBeEnabled())
  expect(within(document.body).getByRole('button', { name: 'Status: Applied' })).toBeInTheDocument()
})

describe('unsaved changes', () => {
  const location = () => screen.getByTestId('location').textContent
  const sidebarLink = (name: string) =>
    within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name })
  const dialog = () => screen.queryByRole('alertdialog', { name: 'Discard your changes?' })

  /** Ann editing Grab with "Draft text" typed into Notes. */
  async function dirtyForm(app = grab(), options: { route?: string } = {}) {
    const rendered = renderEdit(app, options)
    if (options.route) {
      await rendered.user.click(screen.getByRole('button', { name: 'open the application' }))
    }
    await rendered.user.click(await editButton())
    await rendered.user.type(screen.getByLabelText('Notes'), 'Draft text')
    return rendered
  }

  it('asks before Cancel discards changes; Keep editing keeps the text', async () => {
    const { user } = await dirtyForm()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(dialog()).toBeInTheDocument()
    expect(
      screen.getByText("Your changes to Grab, Backend Engineer haven't been saved."),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(dialog()).not.toBeInTheDocument()
    expect(screen.getByLabelText('Notes')).toHaveValue('Draft text')

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Discard' }))
    expect(await editButton()).toBeInTheDocument()
    expect(screen.queryByText('Draft text')).not.toBeInTheDocument()
  })

  it('Cancel on a clean form leaves without asking', async () => {
    const { user } = renderEdit(grab())
    await user.click(await editButton())

    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(dialog()).not.toBeInTheDocument()
    expect(await editButton()).toBeInTheDocument()
  })

  it('blocks an in-app link and Back while dirty, and lets them through after Discard', async () => {
    const app = grab()
    const { user } = await dirtyForm(app, { route: '/dashboard' })
    const here = `/applications/${app.id}`

    await user.click(sidebarLink('Dashboard'))
    expect(dialog()).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(location()).toBe(here)
    expect(screen.getByLabelText('Notes')).toHaveValue('Draft text')

    await user.click(screen.getByRole('button', { name: 'browser back' }))
    expect(dialog()).toBeInTheDocument()
    expect(location()).toBe(here)
    await user.click(screen.getByRole('button', { name: 'Discard' }))
    await waitFor(() => expect(location()).toBe('/dashboard'))
    expect(dialog()).not.toBeInTheDocument()
  })

  it('lets a link through after Discard', async () => {
    const { user } = await dirtyForm()

    await user.click(sidebarLink('Dashboard'))
    await user.click(screen.getByRole('button', { name: 'Discard' }))

    await waitFor(() => expect(location()).toBe('/dashboard'))
  })

  it('does not ask after a successful save', async () => {
    const { user } = await dirtyForm()
    await user.click(save())
    await screen.findByText('Draft text') // back in the view

    await user.click(sidebarLink('Dashboard'))

    expect(dialog()).not.toBeInTheDocument()
    await waitFor(() => expect(location()).toBe('/dashboard'))
  })

  it('asks first when leaving during a save', async () => {
    const { user, holdPatch } = await dirtyForm()
    const gate = holdPatch()
    await user.click(save())
    await screen.findByRole('button', { name: 'Saving…' })

    await user.click(sidebarLink('Dashboard'))

    expect(dialog()).toBeInTheDocument()
    gate.resolve()
  })

  it('does not block the redirect when the session ends', async () => {
    const { user, failPatch } = await dirtyForm()
    failPatch(401, { error: { code: 'unauthenticated', message: 'Unauthenticated.' } })

    await user.click(save())

    await waitFor(() => expect(location()).toBe('/login'))
    expect(dialog()).not.toBeInTheDocument()
  })
})
