import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { useNavigate } from 'react-router'
import { setToken } from '@/api/token'
import type { ApplicationListItem } from '@/api/types'
import App from '@/App'
import { ann, applicationsHandler, makeApplication, meHandler, requests } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { apiUrl, server } from '@/test/server'

const location = () => screen.getByTestId('location').textContent
const lastRequest = () => requests[requests.length - 1]

/** A test-only Back button: the browser's Back, which MemoryRouter can't press by itself. */
function BackButton() {
  const navigate = useNavigate()
  return <button onClick={() => void navigate(-1)}>Test back</button>
}

/** Logged in as Ann, on the table, with `list` as her applications (already in order). */
function renderTable(list: ApplicationListItem[], route = '/applications?view=table') {
  setToken('t-ann')
  server.use(meHandler({ 't-ann': ann }), applicationsHandler(list))
  return renderWithProviders(
    <>
      <App />
      <BackButton />
    </>,
    { route },
  )
}

const many = (n: number) =>
  Array.from({ length: n }, (_, i) => makeApplication({ company: `Company ${i + 1}` }))

it('loads page 1 sorted by last updated', async () => {
  renderTable(many(3))

  expect(await screen.findByRole('link', { name: 'Company 1' })).toBeInTheDocument()
  expect(lastRequest().get('ordering')).toBe('-updated_at')
  expect(lastRequest().get('page')).toBe('1')
  expect(lastRequest().get('per_page')).toBe('20')
  expect(screen.getByText('3 applications')).toBeInTheDocument()
  const lastUpdated = screen.getByRole('columnheader', { name: /Last updated/ })
  expect(lastUpdated).toHaveAttribute('aria-sort', 'descending')
})

it('shows the seven columns', async () => {
  renderTable(many(1))
  await screen.findByRole('link', { name: 'Company 1' })

  expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
    'Company',
    'Job title',
    'Status',
    'Source',
    'Location',
    'Date applied',
    'Last updated',
  ])
})

it('sorts by company and flips on a second click', async () => {
  const { user } = renderTable(many(3))
  await screen.findByRole('link', { name: 'Company 1' })

  await user.click(screen.getByRole('button', { name: /Company/ }))

  await waitFor(() => expect(lastRequest().get('ordering')).toBe('company'))
  expect(location()).toBe('/applications?view=table&ordering=company')
  expect(screen.getByRole('columnheader', { name: /Company/ })).toHaveAttribute(
    'aria-sort',
    'ascending',
  )
  expect(screen.getByRole('columnheader', { name: /Last updated/ })).not.toHaveAttribute(
    'aria-sort',
  )

  await user.click(screen.getByRole('button', { name: /Company/ }))

  await waitFor(() => expect(lastRequest().get('ordering')).toBe('-company'))
  expect(screen.getByRole('columnheader', { name: /Company/ })).toHaveAttribute(
    'aria-sort',
    'descending',
  )
})

it('pages with Next and Previous', async () => {
  const { user } = renderTable(many(42))

  expect(await screen.findByText('Showing 1–20 of 42')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()

  await user.click(screen.getByRole('button', { name: 'Next' }))

  expect(await screen.findByText('Showing 21–40 of 42')).toBeInTheDocument()
  expect(location()).toBe('/applications?view=table&page=2')
  expect(screen.getByRole('link', { name: 'Company 21' })).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(await screen.findByText('Showing 41–42 of 42')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()

  await user.click(screen.getByRole('button', { name: 'Previous' }))
  expect(await screen.findByText('Showing 21–40 of 42')).toBeInTheDocument()
})

it('sends no invalid values from a hand-edited URL', async () => {
  renderTable(many(3), '/applications?view=table&status=Nope&page=-3')

  await screen.findByRole('link', { name: 'Company 1' })
  expect(lastRequest().get('status')).toBeNull()
  expect(lastRequest().get('page')).toBe('1')
})

it('offers page 1 past the last page', async () => {
  const { user } = renderTable(many(3), '/applications?view=table&page=9')

  expect(await screen.findByText('No applications on this page')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Go to page 1' }))

  expect(await screen.findByRole('link', { name: 'Company 1' })).toBeInTheDocument()
  expect(location()).toBe('/applications?view=table')
})

it('links rows to the detail page', async () => {
  const list = many(2)
  const { user } = renderTable(list)

  await user.click(await screen.findByRole('link', { name: 'Company 1' }))
  expect(location()).toBe(`/applications/${list[0].id}`)

  await user.click(screen.getByRole('button', { name: 'Test back' }))
  const row = (await screen.findByRole('link', { name: 'Company 2' })).closest('tr')!
  await user.click(within(row).getByText('Kuala Lumpur'))
  expect(location()).toBe(`/applications/${list[1].id}`)
})

it('a Ctrl-click on the company link leaves this tab where it is', async () => {
  const { user } = renderTable(many(1))
  const link = await screen.findByRole('link', { name: 'Company 1' })

  await user.keyboard('{Control>}')
  await user.click(link)
  await user.keyboard('{/Control}')

  expect(location()).toBe('/applications?view=table')
})

it('Back after Next returns to page 1', async () => {
  const { user } = renderTable(many(42))
  await screen.findByText('Showing 1–20 of 42')

  await user.click(screen.getByRole('button', { name: 'Next' }))
  await screen.findByText('Showing 21–40 of 42')

  await user.click(screen.getByRole('button', { name: 'Test back' }))

  expect(await screen.findByText('Showing 1–20 of 42')).toBeInTheDocument()
  expect(location()).toBe('/applications?view=table')
})

it('sorting replaces the history entry', async () => {
  const { user } = renderTable(many(42))
  await screen.findByText('Showing 1–20 of 42')

  await user.click(screen.getByRole('button', { name: 'Next' })) // pushes page=2
  await screen.findByText('Showing 21–40 of 42')
  await user.click(screen.getByRole('button', { name: /Company/ })) // replaces it, page reset
  await waitFor(() => expect(location()).toBe('/applications?view=table&ordering=company'))

  await user.click(screen.getByRole('button', { name: 'Test back' }))

  await waitFor(() => expect(location()).toBe('/applications?view=table'))
})

it('shows dates without a timezone shift and — for empty values', async () => {
  renderTable([
    makeApplication({
      company: 'Grab',
      status: 'Interview',
      source: null,
      location: null,
      date_applied: '2026-12-12',
      updated_at: '2026-12-20T03:00:00+00:00',
    }),
  ])

  const row = (await screen.findByRole('link', { name: 'Grab' })).closest('tr')!
  const cells = within(row)
    .getAllByRole('cell')
    .map((c) => c.textContent)
  expect(cells[2]).toBe('Interview')
  expect(cells[3]).toBe('—') // source
  expect(cells[4]).toBe('—') // location
  expect(cells[5]).toBe('12 Dec 2026')
  expect(cells[6]).toMatch(/20 Dec 2026/)
})

it('shows the empty state when there are no applications at all', async () => {
  renderTable([])

  expect(await screen.findByText('No applications yet')).toBeInTheDocument()
  expect(screen.queryByRole('table')).not.toBeInTheDocument()
})

it('shows No matches when filters in the URL find nothing', async () => {
  const { user } = renderTable([], '/applications?view=table&status=Offer')

  expect(await screen.findByText('No matches')).toBeInTheDocument()

  // The empty state's own button (the filter bar above it has one too).
  const clears = screen.getAllByRole('button', { name: 'Clear filters' })
  await user.click(clears[clears.length - 1])
  await waitFor(() => expect(location()).toBe('/applications?view=table'))
})

it('shows an error with Retry', async () => {
  setToken('t-ann')
  server.use(
    meHandler({ 't-ann': ann }),
    http.get(apiUrl('/applications'), () =>
      HttpResponse.json({ error: { code: 'server_error', message: 'Boom.' } }, { status: 500 }),
    ),
  )
  const { user } = renderWithProviders(<App />, { route: '/applications?view=table' })

  expect(await screen.findByText("Couldn't load your applications")).toBeInTheDocument()

  server.use(applicationsHandler(many(1)))
  await user.click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByRole('link', { name: 'Company 1' })).toBeInTheDocument()
})
