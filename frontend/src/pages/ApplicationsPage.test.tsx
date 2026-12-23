import { act, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { applicationKeys } from '@/api/queryKeys'
import { setToken } from '@/api/token'
import type { ApplicationListItem } from '@/api/types'
import App from '@/App'
import { ann, applicationsHandler, makeApplication, meHandler } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { apiUrl, server } from '@/test/server'

const location = () => screen.getByTestId('location').textContent
const column = (status: string) => screen.getByRole('region', { name: status })

/** Logged in as Ann with `list` as her applications, at `route`. */
function renderPage(list: ApplicationListItem[], route = '/applications') {
  setToken('t-ann')
  server.use(meHandler({ 't-ann': ann }), applicationsHandler(list))
  return renderWithProviders(<App />, { route })
}

const serverError = () =>
  HttpResponse.json({ error: { code: 'server_error', message: 'Boom.' } }, { status: 500 })

describe('board', () => {
  it('puts each application in its status column', async () => {
    renderPage([
      makeApplication({ company: 'AirAsia', status: 'Interview' }),
      makeApplication({ company: 'Shopee', status: 'Applied', date_applied: '2026-12-18' }),
      makeApplication({ company: 'Grab', status: 'Saved', location: 'Penang' }),
    ])

    expect(await screen.findByText('AirAsia')).toBeInTheDocument()
    expect(within(column('Interview')).getByText('AirAsia')).toBeInTheDocument()
    expect(within(column('Applied')).getByText('Shopee')).toBeInTheDocument()
    expect(within(column('Applied')).getByText('Applied 18 Dec 2026')).toBeInTheDocument()
    expect(within(column('Saved')).getByText('Penang')).toBeInTheDocument()
    expect(within(column('Offer')).queryAllByRole('link')).toHaveLength(0)
    // All six columns, in pipeline order.
    expect(screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))).toEqual([
      'Saved',
      'Applied',
      'Interview',
      'Offer',
      'Rejected',
      'Withdrawn',
    ])
  })

  it('keeps the server order within a column', async () => {
    renderPage([
      makeApplication({ company: 'Newest', status: 'Saved' }),
      makeApplication({ company: 'Oldest', status: 'Saved' }),
    ])

    await screen.findByText('Newest')
    const names = within(column('Saved'))
      .getAllByRole('link')
      .map((l) => l.textContent)
    expect(names).toEqual(['Newest', 'Oldest'])
  })

  it('shows the count', async () => {
    renderPage(Array.from({ length: 25 }, () => makeApplication()))

    expect(await screen.findByText('25 applications')).toBeInTheDocument()
  })

  it('says "1 application" for one', async () => {
    renderPage([makeApplication()])

    expect(await screen.findByText('1 application')).toBeInTheDocument()
  })

  it('shows an error with Retry and no columns when nothing is cached', async () => {
    const list = Array.from({ length: 150 }, () => makeApplication({ status: 'Saved' }))
    const { user } = renderPage(list)
    server.use(
      http.get(apiUrl('/applications'), ({ request }) =>
        new URL(request.url).searchParams.get('page') === '2' ? serverError() : undefined,
      ),
    )

    expect(await screen.findByText("Couldn't load your applications")).toBeInTheDocument()
    expect(screen.getByText('Boom.')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Saved' })).not.toBeInTheDocument()

    server.use(applicationsHandler(list)) // the server recovers
    await user.click(screen.getByRole('button', { name: 'Retry' }))

    expect(await screen.findByText('150 applications')).toBeInTheDocument()
    expect(within(column('Saved')).getAllByRole('link')).toHaveLength(150)
  })

  it('keeps the board and shows a notice when a refresh fails', async () => {
    const list = [
      makeApplication({ company: 'Grab', status: 'Saved' }),
      makeApplication({ company: 'Maybank', status: 'Applied' }),
    ]
    const { user, queryClient } = renderPage(list)
    await screen.findByText('Grab')

    server.use(http.get(apiUrl('/applications'), serverError))
    act(() => {
      void queryClient.invalidateQueries({ queryKey: applicationKeys.board })
    })

    expect(await screen.findByText("Couldn't refresh your applications.")).toBeInTheDocument()
    expect(screen.getByText('Grab')).toBeInTheDocument()
    expect(screen.getByText('Maybank')).toBeInTheDocument()
    expect(screen.queryByText("Couldn't load your applications")).not.toBeInTheDocument()

    server.use(applicationsHandler(list))
    await user.click(screen.getByRole('button', { name: 'Retry' }))

    await waitFor(() =>
      expect(screen.queryByText("Couldn't refresh your applications.")).not.toBeInTheDocument(),
    )
    expect(screen.getByText('Grab')).toBeInTheDocument()
  })

  it('shows the empty state', async () => {
    renderPage([])

    expect(await screen.findByText('No applications yet')).toBeInTheDocument()
    expect(screen.getByText('Add your first one to start tracking.')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Saved' })).not.toBeInTheDocument()
  })

  it('links the company name to the detail page', async () => {
    const grab = makeApplication({ company: 'Grab' })
    const { user } = renderPage([grab])

    await user.click(await screen.findByRole('link', { name: 'Grab' }))

    expect(location()).toBe(`/applications/${grab.id}`)
    expect(await screen.findByRole('heading', { name: 'Application details' })).toBeInTheDocument()
  })

  it('renders company text literally', async () => {
    const { container } = renderPage([makeApplication({ company: '<b>Grab</b>' })])

    expect(await screen.findByText('<b>Grab</b>')).toBeInTheDocument()
    expect(container.querySelector('b')).toBeNull()
  })
})

describe('view tabs', () => {
  it('switches views with the tabs', async () => {
    const { user } = renderPage([makeApplication({ company: 'Grab' })])
    await screen.findByText('Grab')

    const tabs = screen.getByRole('navigation', { name: 'View' })
    expect(within(tabs).getByRole('link', { name: 'Board' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    const table = within(tabs).getByRole('link', { name: 'Table' })
    expect(table).toHaveAttribute('href', '/applications?view=table')
    expect(table).not.toHaveAttribute('aria-current')

    await user.click(table)

    expect(location()).toBe('/applications?view=table')
    expect(screen.queryByRole('region', { name: 'Saved' })).not.toBeInTheDocument()
    expect(within(tabs).getByRole('link', { name: 'Table' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  it('shows the page heading and the Add application button', async () => {
    renderPage([])

    expect(await screen.findByRole('heading', { name: 'Applications' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Add application' }).length).toBeGreaterThan(0)
  })
})
