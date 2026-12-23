import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { useNavigate } from 'react-router'
import { applicationKeys } from '@/api/queryKeys'
import { setToken } from '@/api/token'
import { toListItem } from '@/api/applications'
import type { Application, ApplicationListItem } from '@/api/types'
import App from '@/App'
import {
  ann,
  applicationsHandler,
  deferred,
  detailHandler,
  makeApplication,
  makeDetail,
  meHandler,
} from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { apiUrl, server } from '@/test/server'

const location = () => screen.getByTestId('location').textContent

/** Logged in as Ann, at the detail page of `app`. */
function renderDetail(app: Application, route = `/applications/${app.id}`) {
  setToken('t-ann')
  server.use(meHandler({ 't-ann': ann }), detailHandler(app))
  return renderWithProviders(<App />, { route })
}

/** A detail with every field filled in. */
const fullDetail = (overrides: Partial<Application> = {}) =>
  makeDetail({
    company: 'Maybank',
    job_title: 'Data Analyst',
    location: 'Kuala Lumpur',
    source: 'LinkedIn',
    status: 'Interview',
    date_applied: '2026-12-12',
    interview_at: '2099-01-05T02:00:00Z',
    notes: 'Ask about the team.',
    salary_min: 6000,
    salary_max: 8000,
    job_url: 'https://maybank.example/jobs/1',
    job_description: 'Build dashboards.',
    ...overrides,
  })

afterEach(() => {
  vi.unstubAllEnvs()
})

it('shows the header with the title, meta line and Back link', async () => {
  renderDetail(fullDetail())

  expect(
    await screen.findByRole('heading', { level: 1, name: 'Maybank, Data Analyst' }),
  ).toBeInTheDocument()
  expect(screen.getByText('Kuala Lumpur · LinkedIn · Applied 12 Dec 2026')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: '← Back to board' })).toHaveAttribute(
    'href',
    '/applications',
  )
})

it('shows the sections in order: interview, notes, details, job description', async () => {
  renderDetail(fullDetail())

  await screen.findByRole('heading', { level: 1 })
  const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
  expect(headings).toEqual(['Interview', 'Notes', 'Details', 'Job description', 'Status history'])
  expect(screen.getByText('RM 6,000 – 8,000 / month')).toBeInTheDocument()
  expect(screen.getByText('Ask about the team.')).toBeInTheDocument()
  expect(screen.getByText('Build dashboards.')).toBeInTheDocument()
})

it('hides empty fields and offers the three add prompts', async () => {
  renderDetail(
    makeDetail({
      company: 'Grab',
      location: null,
      source: null,
      interview_at: null,
      notes: null,
      job_description: null,
      salary_min: null,
      salary_max: null,
      job_url: null,
      date_applied: null,
    }),
  )

  await screen.findByRole('heading', { level: 1 })
  expect(screen.getByRole('button', { name: '+ Add interview time' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '+ Add notes' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '+ Add job description' })).toBeInTheDocument()
  const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
  expect(headings).toEqual(['Status history']) // no Details box with nothing in it
  expect(screen.queryByText(/·/)).not.toBeInTheDocument() // no empty meta parts
})

it('shows one end of a salary range alone', async () => {
  renderDetail(fullDetail({ salary_min: null, salary_max: 8000 }))

  expect(await screen.findByText('Up to RM 8,000 / month')).toBeInTheDocument()
})

it('opens the job link in a new tab, and shows a non-http link as text', async () => {
  const { unmount } = renderDetail(fullDetail())

  const link = await screen.findByRole('link', { name: 'https://maybank.example/jobs/1' })
  expect(link).toHaveAttribute('href', 'https://maybank.example/jobs/1')
  expect(link).toHaveAttribute('target', '_blank')
  expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  unmount()

  renderDetail(fullDetail({ job_url: 'javascript:alert(1)' }))
  expect(await screen.findByText('javascript:alert(1)')).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'javascript:alert(1)' })).not.toBeInTheDocument()
})

it('renders text literally', async () => {
  renderDetail(fullDetail({ notes: '<b>x</b>\nsecond line' }))

  const notes = await screen.findByText(/<b>x<\/b>/)
  expect(notes.textContent).toBe('<b>x</b>\nsecond line')
  expect(notes.querySelector('b')).toBeNull()
})

it('shows the interview time in the browser time zone, marking a past one', async () => {
  vi.stubEnv('TZ', 'Asia/Kuala_Lumpur')
  const { unmount } = renderDetail(fullDetail({ interview_at: '2020-01-07T02:00:00Z' }))

  expect(await screen.findByText('Tue, 7 Jan 2020, 10:00 am')).toBeInTheDocument()
  expect(screen.getByText('(past)')).toBeInTheDocument()
  unmount()

  renderDetail(fullDetail({ interview_at: '2099-01-06T02:00:00Z' }))
  expect(await screen.findByText('Tue, 6 Jan 2099, 10:00 am')).toBeInTheDocument()
  expect(screen.queryByText('(past)')).not.toBeInTheDocument()
})

it('folds a long job description behind Show more', async () => {
  const { user } = renderDetail(fullDetail({ job_description: 'Duty.\n'.repeat(12) }))

  const toggle = await screen.findByRole('button', { name: 'Show more' })
  expect(toggle).toHaveAttribute('aria-expanded', 'false')

  await user.click(toggle)

  expect(screen.getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true')
})

it("doesn't fold a short job description", async () => {
  renderDetail(fullDetail())

  await screen.findByText('Build dashboards.')
  expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument()
})

it('shows the history newest first with recorded dates and time spent', async () => {
  renderDetail(
    fullDetail({
      status_history: [
        {
          id: 3,
          from_status: 'Applied',
          to_status: 'Interview',
          changed_at: '2026-12-20T04:00:00Z',
        },
        { id: 2, from_status: 'Saved', to_status: 'Applied', changed_at: '2026-12-12T04:00:00Z' },
        { id: 1, from_status: null, to_status: 'Saved', changed_at: '2026-12-10T04:00:00Z' },
      ],
    }),
  )

  const history = await screen.findByRole('region', { name: 'Status history' })
  expect(within(history).getByText('Dates are when each change was recorded.')).toBeInTheDocument()
  const rows = within(history).getAllByRole('listitem')
  expect(rows.map((r) => within(r).getByText(/^recorded /).textContent)).toEqual([
    'recorded 20 Dec 2026',
    'recorded 12 Dec 2026',
    'recorded 10 Dec 2026',
  ])
  expect(within(rows[0]).getByText('Interview')).toBeInTheDocument()
  expect(within(rows[0]).getByText(/so far$/)).toBeInTheDocument()
  expect(within(rows[1]).getByText('8 days')).toBeInTheDocument()
  expect(within(rows[2]).getByText('2 days')).toBeInTheDocument()
})

it('shows a skeleton, then the page', async () => {
  const app = fullDetail()
  const gate = deferred<void>()
  setToken('t-ann')
  server.use(
    meHandler({ 't-ann': ann }),
    http.get(apiUrl('/applications/:id'), async () => {
      await gate.promise
      return HttpResponse.json({ data: app })
    }),
  )
  renderWithProviders(<App />, { route: `/applications/${app.id}` })

  expect(await screen.findByRole('status', { name: 'Loading application' })).toBeInTheDocument()

  gate.resolve()

  expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Maybank')
  expect(screen.queryByRole('status', { name: 'Loading application' })).not.toBeInTheDocument()
})

it("shows that an unknown or invalid id doesn't exist", async () => {
  setToken('t-ann')
  server.use(meHandler({ 't-ann': ann }), detailHandler(404))
  const { user } = renderWithProviders(<App />, { route: '/applications/not-a-uuid' })

  expect(
    await screen.findByRole('heading', { name: "This application doesn't exist" }),
  ).toBeInTheDocument()

  server.use(
    http.get(apiUrl('/applications'), () =>
      HttpResponse.json({
        data: [],
        links: {},
        meta: { current_page: 1, last_page: 1, per_page: 100, total: 0, from: null, to: null },
      }),
    ),
  )
  await user.click(screen.getByRole('link', { name: 'Back to applications' }))
  expect(location()).toBe('/applications')
})

it('shows an error with Retry for other failures', async () => {
  const app = fullDetail()
  let calls = 0
  setToken('t-ann')
  server.use(
    meHandler({ 't-ann': ann }),
    http.get(apiUrl('/applications/:id'), () => {
      calls++
      return calls === 1
        ? HttpResponse.json({ error: { code: 'server_error', message: 'Boom.' } }, { status: 500 })
        : HttpResponse.json({ data: app })
    }),
  )
  const { user } = renderWithProviders(<App />, { route: `/applications/${app.id}` })

  const alert = await screen.findByRole('alert')
  expect(within(alert).getByText('Boom.')).toBeInTheDocument()

  await user.click(within(alert).getByRole('button', { name: 'Retry' }))

  expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Maybank')
})

it('starts fresh when the id changes', async () => {
  // Review Focus 1: one detail page straight to another keeps nothing of the first.
  const a = fullDetail({ company: 'AirAsia', job_description: 'A duty.\n'.repeat(12) })
  const b = fullDetail({ company: 'Shopee', job_description: 'B duty.\n'.repeat(12) })
  setToken('t-ann')
  server.use(
    meHandler({ 't-ann': ann }),
    http.get(apiUrl('/applications/:id'), ({ params }) =>
      HttpResponse.json({ data: params.id === a.id ? a : b }),
    ),
  )
  function GoToB() {
    const navigate = useNavigate()
    return <button onClick={() => void navigate(`/applications/${b.id}`)}>go to b</button>
  }
  const { user, queryClient } = renderWithProviders(
    <>
      <App />
      <GoToB />
    </>,
    { route: `/applications/${a.id}` },
  )
  await user.click(await screen.findByRole('button', { name: 'Show more' })) // a's own state
  // b is already cached (opened before), so no skeleton in between would reset the page anyway.
  queryClient.setQueryData(applicationKeys.detail(b.id), b)

  await user.click(screen.getByRole('button', { name: 'go to b' }))

  await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Shopee'))
  expect(screen.queryByText(/AirAsia/)).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Show more' })).toBeInTheDocument() // folded again
})

describe('Back', () => {
  /** Logged in as Ann with one application listed, at `route`. */
  function renderList(route: string) {
    const app = fullDetail({ company: 'Grab' })
    setToken('t-ann')
    server.use(
      meHandler({ 't-ann': ann }),
      applicationsHandler([makeApplication({ ...app })]),
      detailHandler(app),
    )
    return renderWithProviders(<App />, { route })
  }

  it('Back returns to the filtered table a row was opened from', async () => {
    const { user } = renderList('/applications?view=table&status=Interview&search=gr')
    await screen.findByRole('link', { name: 'Grab' })
    const tableUrl = location()

    await user.click(screen.getByText('Data Analyst')) // the row, not the link

    await user.click(await screen.findByRole('link', { name: '← Back to table' }))
    expect(location()).toBe(tableUrl)
    expect(tableUrl).toContain('status=Interview')
  })

  it('Back returns to the filtered table from the company link', async () => {
    const { user } = renderList('/applications?view=table&search=gr')
    await user.click(await screen.findByRole('link', { name: 'Grab' }))

    await user.click(await screen.findByRole('link', { name: '← Back to table' }))
    expect(location()).toBe('/applications?view=table&search=gr')
  })

  it('Back returns to the board a card was opened from', async () => {
    const { user } = renderList('/applications')
    await user.click(await screen.findByRole('link', { name: 'Grab' }))

    await user.click(await screen.findByRole('link', { name: '← Back to board' }))
    expect(location()).toBe('/applications')
  })

  it('Back goes to the board when the page was opened directly', async () => {
    const app = fullDetail()
    const { user } = renderDetail(app)
    server.use(applicationsHandler([]))

    await user.click(await screen.findByRole('link', { name: '← Back to board' }))
    expect(location()).toBe('/applications')
  })
})

describe('status menu', () => {
  /**
   * Ann at `app`'s page, opened directly (no board cached), with a fake status endpoint that
   * answers like the real one: the full application, a new history entry on top and
   * date_applied filled on Applied. hold() keeps the POST open; fail(code) makes it fail.
   */
  function renderWithStatusApi(app: Application) {
    const calls = { gets: 0, posts: 0 }
    let gate: Promise<void> | null = null
    let failCode: number | null = null
    setToken('t-ann')
    server.use(
      meHandler({ 't-ann': ann }),
      http.get(apiUrl('/applications/:id'), () => {
        calls.gets++
        return HttpResponse.json({ data: app })
      }),
      http.post(apiUrl('/applications/:id/status'), async ({ request }) => {
        calls.posts++
        if (gate) await gate
        if (failCode === 404) {
          return HttpResponse.json(
            { error: { code: 'not_found', message: 'Not found.' } },
            { status: 404 },
          )
        }
        if (failCode) {
          return HttpResponse.json(
            { error: { code: 'server_error', message: 'Something broke.' } },
            { status: failCode },
          )
        }
        const { status } = (await request.json()) as { status: Application['status'] }
        const updated: Application = {
          ...app,
          status,
          date_applied: app.date_applied ?? (status === 'Applied' ? '2026-12-23' : null),
          status_history: [
            {
              id: 99,
              from_status: app.status,
              to_status: status,
              changed_at: '2026-12-23T04:00:00Z',
            },
            ...(app.status_history ?? []),
          ],
        }
        return HttpResponse.json({ data: updated })
      }),
    )
    const rendered = renderWithProviders(<App />, { route: `/applications/${app.id}` })
    return {
      ...rendered,
      calls,
      hold() {
        const d = deferred<void>()
        gate = d.promise
        return d
      },
      fail(code: number) {
        failCode = code
      },
    }
  }

  const saved = () =>
    makeDetail({ company: 'Grab', job_title: 'Designer', status: 'Saved', date_applied: null })

  it('changes status with no board cached, and updates the history from the response', async () => {
    const { user, calls, queryClient } = renderWithStatusApi(saved())
    expect(queryClient.getQueryData(applicationKeys.board)).toBeUndefined()

    await user.click(await screen.findByRole('button', { name: 'Status: Saved' }))
    expect(screen.queryByRole('menuitem', { name: 'Move to Saved' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('menuitem', { name: 'Move to Applied' }))

    expect(await screen.findByRole('button', { name: 'Status: Applied' })).toBeInTheDocument()
    const history = screen.getByRole('region', { name: 'Status history' })
    expect(
      within(within(history).getAllByRole('listitem')[0]).getByText('Applied'),
    ).toBeInTheDocument()
    expect(screen.getByText(/ · Applied 23 Dec 2026$/)).toBeInTheDocument() // the meta line
    expect(calls.posts).toBe(1)
    expect(calls.gets).toBe(1) // the page load only: the response was written in
  })

  it('is disabled while saving', async () => {
    const { user, hold } = renderWithStatusApi(saved())
    const gate = hold()

    await user.click(await screen.findByRole('button', { name: 'Status: Saved' }))
    await user.click(screen.getByRole('menuitem', { name: 'Move to Offer' }))

    expect(await screen.findByRole('button', { name: 'Saving…' })).toBeDisabled()

    gate.resolve()
    expect(await screen.findByRole('button', { name: 'Status: Offer' })).toBeEnabled()
  })

  it('shows the move banner and keeps the old status on failure', async () => {
    const { user, fail } = renderWithStatusApi(saved())
    fail(500)

    await user.click(await screen.findByRole('button', { name: 'Status: Saved' }))
    await user.click(screen.getByRole('menuitem', { name: 'Move to Offer' }))

    expect(
      await screen.findByText("Couldn't move Grab to Offer. Something broke."),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Status: Saved' })).toBeEnabled()

    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByText(/Couldn't move/)).not.toBeInTheDocument()
  })

  it("shows that the application doesn't exist after a 404", async () => {
    const { user, fail, calls } = renderWithStatusApi(saved())
    fail(404)

    await user.click(await screen.findByRole('button', { name: 'Status: Saved' }))
    await user.click(screen.getByRole('menuitem', { name: 'Move to Offer' }))

    expect(
      await screen.findByRole('heading', { name: "This application doesn't exist" }),
    ).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 50))
    expect(calls.gets).toBe(1) // no refetch of an application that's gone
  })

  it('moves the card on a cached board too', async () => {
    const app = saved()
    const { user, queryClient } = renderWithStatusApi(app)
    queryClient.setQueryData(applicationKeys.board, [toListItem(app)])

    await user.click(await screen.findByRole('button', { name: 'Status: Saved' }))
    await user.click(screen.getByRole('menuitem', { name: 'Move to Applied' }))

    await screen.findByRole('button', { name: 'Status: Applied' })
    const board = queryClient.getQueryData<ApplicationListItem[]>(applicationKeys.board)
    expect(board?.[0]).toMatchObject({ status: 'Applied', date_applied: '2026-12-23' })
    expect(board?.[0]).not.toHaveProperty('status_history') // stored as a list item
  })
})
