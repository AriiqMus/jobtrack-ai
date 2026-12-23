import { act, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse, type JsonBodyType } from 'msw'
import { applicationKeys } from '@/api/queryKeys'
import { setToken } from '@/api/token'
import type { ApplicationListItem, ApplicationStatus, Paginated } from '@/api/types'
import App from '@/App'
import {
  ann,
  deferred,
  detailHandler,
  makeApplication,
  makeDetail,
  meHandler,
} from '@/test/fixtures'
import { useLocation } from 'react-router'
import { renderWithProviders } from '@/test/renderWithProviders'
import { apiUrl, server } from '@/test/server'

/**
 * A small stateful fake of the applications API: GET serves `list` as it is when the request
 * arrives, POST /applications adds to the front (the board is newest first), and
 * POST /applications/:id/status updates in place. Each can be held open.
 */
function fakeApi(list: ApplicationListItem[]) {
  const calls = { gets: 0, creates: [] as unknown[] }
  const gates: { nextGet?: Promise<void>; create?: Promise<void>; status?: Promise<void> } = {}
  let createFailure: { status: number; body: JsonBodyType } | null = null

  server.use(
    meHandler({ 't-ann': ann }),
    http.get(apiUrl('/applications'), async () => {
      calls.gets++
      const snapshot = list.map((a) => ({ ...a }))
      const gate = gates.nextGet
      gates.nextGet = undefined
      if (gate) await gate
      const body: Paginated<ApplicationListItem> = {
        data: snapshot,
        links: {},
        meta: {
          current_page: 1,
          last_page: 1,
          per_page: 100,
          total: snapshot.length,
          from: snapshot.length ? 1 : null,
          to: snapshot.length || null,
        },
      }
      return HttpResponse.json(body)
    }),
    http.post(apiUrl('/applications'), async ({ request }) => {
      const body = (await request.json()) as {
        company: string
        job_title: string
        status: ApplicationStatus
      }
      calls.creates.push(body)
      if (gates.create) await gates.create
      if (createFailure)
        return HttpResponse.json(createFailure.body, { status: createFailure.status })
      const app = makeApplication(body)
      list.unshift(app)
      return HttpResponse.json(
        { data: { ...app, notes: null, job_description: null, status_history: [] } },
        { status: 201 },
      )
    }),
    http.post(apiUrl('/applications/:id/status'), async ({ params, request }) => {
      if (gates.status) await gates.status
      const { status } = (await request.json()) as { status: ApplicationStatus }
      const app = list.find((a) => a.id === params.id)!
      app.status = status
      return HttpResponse.json({ data: { ...app, notes: null, job_description: null } })
    }),
  )

  return {
    calls,
    holdNextGet: () => {
      const d = deferred<void>()
      gates.nextGet = d.promise
      return d
    },
    holdCreate: () => {
      const d = deferred<void>()
      gates.create = d.promise
      return d
    },
    holdStatus: () => {
      const d = deferred<void>()
      gates.status = d.promise
      return d
    },
    failCreate: (status: number, body: JsonBodyType) => {
      createFailure = { status, body }
    },
  }
}

function renderBoard(list: ApplicationListItem[]) {
  setToken('t-ann')
  const api = fakeApi(list)
  return { api, ...renderWithProviders(<App />, { route: '/applications' }) }
}

const column = (status: string) => screen.getByRole('region', { name: status })
const dialog = () => screen.getByRole('dialog', { name: 'Add application' })

async function fillAndSubmit(
  user: ReturnType<typeof renderBoard>['user'],
  company = 'Grab',
  jobTitle = 'Backend Engineer',
) {
  await user.type(within(dialog()).getByLabelText('Company'), company)
  await user.type(within(dialog()).getByLabelText('Job title'), jobTitle)
  await user.click(within(dialog()).getByRole('button', { name: 'Add' }))
}

it('adds an application and shows it at once, then refreshes the board once', async () => {
  const { api, user } = renderBoard([makeApplication({ company: 'Maybank', status: 'Applied' })])
  await screen.findByText('Maybank')
  expect(api.calls.gets).toBe(1)

  await user.click(screen.getByRole('button', { name: 'Add application' }))
  await fillAndSubmit(user)

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(api.calls.creates).toEqual([
    { company: 'Grab', job_title: 'Backend Engineer', status: 'Saved' },
  ])
  expect(within(column('Saved')).getByText('Grab')).toBeInTheDocument()
  await waitFor(() => expect(api.calls.gets).toBe(2))
  expect(screen.getByText('2 applications')).toBeInTheDocument()
})

it('trims what was typed', async () => {
  const { api, user } = renderBoard([makeApplication()])
  await screen.findByText('1 application')

  await user.click(screen.getByRole('button', { name: 'Add application' }))
  await fillAndSubmit(user, '  Grab  ', ' Backend Engineer ')

  await waitFor(() =>
    expect(api.calls.creates).toEqual([
      { company: 'Grab', job_title: 'Backend Engineer', status: 'Saved' },
    ]),
  )
})

it('preselects the column status', async () => {
  const { api, user } = renderBoard([makeApplication()])
  await screen.findByText('1 application')

  await user.click(screen.getByRole('button', { name: 'Add to Interview' }))

  expect(within(dialog()).getByRole('combobox', { name: 'Status' })).toHaveTextContent('Interview')
  await fillAndSubmit(user)
  await waitFor(() =>
    expect(api.calls.creates).toEqual([
      { company: 'Grab', job_title: 'Backend Engineer', status: 'Interview' },
    ]),
  )
  expect(within(column('Interview')).getByText('Grab')).toBeInTheDocument()
})

it('lets the status be changed in the dialog', async () => {
  const { api, user } = renderBoard([makeApplication()])
  await screen.findByText('1 application')

  await user.click(screen.getByRole('button', { name: 'Add application' }))
  await user.click(within(dialog()).getByRole('combobox', { name: 'Status' }))
  await user.click(await screen.findByRole('option', { name: 'Applied' }))
  await fillAndSubmit(user)

  await waitFor(() =>
    expect(api.calls.creates).toEqual([
      { company: 'Grab', job_title: 'Backend Engineer', status: 'Applied' },
    ]),
  )
})

it('starts fresh each time it opens', async () => {
  const { user } = renderBoard([makeApplication()])
  await screen.findByText('1 application')

  await user.click(screen.getByRole('button', { name: 'Add to Offer' }))
  await user.type(within(dialog()).getByLabelText('Company'), 'Half typed')
  await user.click(within(dialog()).getByRole('button', { name: 'Cancel' }))
  await user.click(screen.getByRole('button', { name: 'Add application' }))

  expect(within(dialog()).getByLabelText('Company')).toHaveValue('')
  expect(within(dialog()).getByRole('combobox', { name: 'Status' })).toHaveTextContent('Saved')
})

it('blocks an empty submit', async () => {
  const { api, user } = renderBoard([makeApplication()])
  await screen.findByText('1 application')

  await user.click(screen.getByRole('button', { name: 'Add application' }))
  await user.click(within(dialog()).getByRole('button', { name: 'Add' }))

  expect(await within(dialog()).findByText('Enter the company.')).toBeInTheDocument()
  expect(within(dialog()).getByText('Enter the job title.')).toBeInTheDocument()
  expect(api.calls.creates).toEqual([])
})

it('blocks names over 150 characters', async () => {
  const { api, user } = renderBoard([makeApplication()])
  await screen.findByText('1 application')

  await user.click(screen.getByRole('button', { name: 'Add application' }))
  await fillAndSubmit(user, 'a'.repeat(151), 'b'.repeat(151))

  expect(
    await within(dialog()).findByText('Company must be 150 characters or fewer.'),
  ).toBeInTheDocument()
  expect(
    within(dialog()).getByText('Job title must be 150 characters or fewer.'),
  ).toBeInTheDocument()
  expect(api.calls.creates).toEqual([])
})

it('shows a server field error under the field', async () => {
  const { api, user } = renderBoard([makeApplication()])
  api.failCreate(422, {
    error: {
      code: 'validation_error',
      message: 'The given data was invalid.',
      fields: { company: ['That company name is not allowed.'] },
    },
  })
  await screen.findByText('1 application')

  await user.click(screen.getByRole('button', { name: 'Add application' }))
  await fillAndSubmit(user)

  expect(await within(dialog()).findByText('That company name is not allowed.')).toBeInTheDocument()
  expect(within(dialog()).getByLabelText('Company')).toHaveAttribute('aria-invalid', 'true')
})

it('disables Add while saving', async () => {
  const { api, user } = renderBoard([makeApplication()])
  const save = api.holdCreate()
  await screen.findByText('1 application')

  await user.click(screen.getByRole('button', { name: 'Add application' }))
  await user.type(within(dialog()).getByLabelText('Company'), 'Grab')
  await user.type(within(dialog()).getByLabelText('Job title'), 'Backend Engineer')
  await user.dblClick(within(dialog()).getByRole('button', { name: 'Add' }))

  const button = await within(dialog()).findByRole('button', { name: 'Adding…' })
  expect(button).toBeDisabled()

  save.resolve()
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(api.calls.creates).toHaveLength(1)
})

it("cancels an in-flight board fetch so it can't remove the new card", async () => {
  // A move is still saving, so the board won't refresh right after the add: only the cancel
  // keeps an older board response from wiping out the new card.
  const maybank = makeApplication({ company: 'Maybank', status: 'Applied' })
  const { api, user, queryClient } = renderBoard([maybank])
  await screen.findByText('Maybank')

  const move = api.holdStatus()
  await user.click(screen.getByRole('button', { name: 'Actions for Maybank' }))
  await user.click(await screen.findByRole('menuitem', { name: 'Move to Offer' }))

  const staleGet = api.holdNextGet() // carries the list without the new card
  act(() => {
    void queryClient.invalidateQueries({ queryKey: applicationKeys.board })
  })
  await waitFor(() => expect(api.calls.gets).toBe(2))

  await user.click(screen.getByRole('button', { name: 'Add application' }))
  await fillAndSubmit(user)
  await waitFor(() => expect(within(column('Saved')).getByText('Grab')).toBeInTheDocument())

  staleGet.resolve()
  await waitFor(() => expect(queryClient.isFetching({ queryKey: applicationKeys.board })).toBe(0))
  expect(within(column('Saved')).getByText('Grab')).toBeInTheDocument()
  expect(api.calls.gets).toBe(2) // no refresh while the move is still saving

  move.resolve()
  await waitFor(() => expect(api.calls.gets).toBe(3)) // the refresh once nothing is pending
  await waitFor(() => expect(queryClient.isFetching({ queryKey: applicationKeys.board })).toBe(0))
  expect(within(column('Saved')).getByText('Grab')).toBeInTheDocument()
  expect(within(column('Offer')).getByText('Maybank')).toBeInTheDocument()
})

describe('Add and fill in details', () => {
  const location = () => screen.getByTestId('location').textContent

  function StateProbe() {
    return <output data-testid="state">{JSON.stringify(useLocation().state ?? null)}</output>
  }

  /**
   * The board or table at `route`, with the history state shown. No GET /applications/:id is
   * registered: fetching the new application would fail the test.
   */
  function renderAt(route = '/applications') {
    setToken('t-ann')
    const api = fakeApi([makeApplication({ company: 'Maybank', status: 'Applied' })])
    return {
      api,
      ...renderWithProviders(
        <>
          <App />
          <StateProbe />
        </>,
        { route },
      ),
    }
  }

  async function fill(user: ReturnType<typeof renderAt>['user']) {
    await user.click(await screen.findByRole('button', { name: 'Add application' }))
    await user.type(within(dialog()).getByLabelText('Company'), 'Grab')
    await user.type(within(dialog()).getByLabelText('Job title'), 'Backend Engineer')
  }

  it('Add and fill in details creates once and opens the new application in edit mode without a GET', async () => {
    const { api, user } = renderAt()
    await fill(user)

    const buttons = within(dialog())
      .getAllByRole('button')
      .map((b) => b.textContent)
      .filter((t) => ['Cancel', 'Add and fill in details', 'Add'].includes(t ?? ''))
    expect(buttons).toEqual(['Cancel', 'Add and fill in details', 'Add'])

    await user.click(within(dialog()).getByRole('button', { name: 'Add and fill in details' }))

    expect(await screen.findByRole('form', { name: 'Edit application' })).toBeInTheDocument()
    expect(api.calls.creates).toHaveLength(1)
    expect(location()).toMatch(/^\/applications\/019b/)
    expect(screen.getByLabelText('Company')).toHaveValue('Grab')
    expect(screen.getByLabelText('Job title')).toHaveValue('Backend Engineer')
    expect(screen.queryByRole('dialog', { name: 'Add application' })).not.toBeInTheDocument()
  })

  it('Back from there returns to where the dialog was opened', async () => {
    const { user } = renderAt('/applications?view=table&search=gr')
    await fill(user)
    await user.click(within(dialog()).getByRole('button', { name: 'Add and fill in details' }))
    await screen.findByRole('form', { name: 'Edit application' })

    await user.click(screen.getByRole('link', { name: '← Back to table' }))

    await waitFor(() => expect(location()).toBe('/applications?view=table&search=gr'))
  })

  it('Enter means Add, not Add and fill in details', async () => {
    const { api, user } = renderAt()
    await fill(user)

    await user.type(within(dialog()).getByLabelText('Job title'), '{Enter}')

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(api.calls.creates).toHaveLength(1)
    expect(location()).toBe('/applications')
    expect(screen.queryByRole('form', { name: 'Edit application' })).not.toBeInTheDocument()
  })

  it('shows the view, not the form, after a refresh', async () => {
    const { user, unmount } = renderAt()
    await fill(user)
    await user.click(within(dialog()).getByRole('button', { name: 'Add and fill in details' }))
    await screen.findByRole('form', { name: 'Edit application' })
    // The page used the edit flag and replaced the entry's state: only `from` is left.
    await waitFor(() =>
      expect(JSON.parse(screen.getByTestId('state').textContent ?? 'null')).toEqual({
        from: { pathname: '/applications', search: '' },
      }),
    )
    const route = location()!
    const state = JSON.parse(screen.getByTestId('state').textContent ?? 'null')
    unmount()

    // A refresh: a fresh app and cache at the same history entry, with its state.
    const id = route.split('/').pop()!
    server.use(detailHandler(makeDetail({ id, company: 'Grab', job_title: 'Backend Engineer' })))
    renderWithProviders(<App />, { route, state })

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'Grab, Backend Engineer',
    )
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Edit application' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: '← Back to board' })).toBeInTheDocument()
  })

  it('both buttons are disabled while saving, and a double click sends one POST', async () => {
    const { api, user } = renderAt()
    const gate = api.holdCreate()
    await fill(user)

    await user.dblClick(within(dialog()).getByRole('button', { name: 'Add and fill in details' }))

    expect(within(dialog()).getByRole('button', { name: 'Add and fill in details' })).toBeDisabled()
    expect(within(dialog()).getByRole('button', { name: /^(Add|Adding…)$/ })).toBeDisabled()
    gate.resolve()
    expect(await screen.findByRole('form', { name: 'Edit application' })).toBeInTheDocument()
    expect(api.calls.creates).toHaveLength(1)
  })
})
