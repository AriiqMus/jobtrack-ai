import { screen, waitFor } from '@testing-library/react'
import { useNavigate } from 'react-router'
import { setToken } from '@/api/token'
import type { ApplicationListItem } from '@/api/types'
import App from '@/App'
import { ann, applicationsHandler, makeApplication, meHandler, requests } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { server } from '@/test/server'

const location = () => screen.getByTestId('location').textContent
const lastRequest = () => requests[requests.length - 1]
const searchBox = () => screen.getByRole('searchbox', { name: 'Search' })
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const many = (n: number) =>
  Array.from({ length: n }, (_, i) => makeApplication({ company: `Company ${i + 1}` }))

function renderTable(list: ApplicationListItem[], route = '/applications?view=table') {
  setToken('t-ann')
  server.use(meHandler({ 't-ann': ann }), applicationsHandler(list))
  return renderWithProviders(<App />, { route })
}

async function choose(
  user: ReturnType<typeof renderTable>['user'],
  combobox: string,
  option: string,
) {
  await user.click(screen.getByRole('combobox', { name: combobox }))
  await user.click(await screen.findByRole('option', { name: option }))
}

it('searches after a pause and resets the page', async () => {
  const { user } = renderTable(many(30), '/applications?view=table&page=2')
  await screen.findByText('30 applications')

  await user.type(searchBox(), 'grab')

  await waitFor(() => expect(lastRequest().get('search')).toBe('grab'))
  expect(lastRequest().get('page')).toBe('1')
  expect(location()).toBe('/applications?view=table&search=grab')
  // One write after the pause, not one per keystroke.
  expect(requests.filter((r) => r.has('search') && r.get('search') !== 'grab')).toEqual([])
})

it('limits search to 100 characters', async () => {
  renderTable(many(1), `/applications?view=table&search=${'a'.repeat(150)}`)
  await screen.findByText('1 application')

  expect(searchBox()).toHaveAttribute('maxLength', '100')
  expect(searchBox()).toHaveValue('a'.repeat(100))
  expect(lastRequest().get('search')).toHaveLength(100)
})

it('fills the search box from the URL and empties it on Clear filters', async () => {
  const { user } = renderTable(many(1), '/applications?view=table&search=grab')
  await screen.findByText('1 application')
  expect(searchBox()).toHaveValue('grab')

  await user.click(screen.getByRole('button', { name: 'Clear filters' }))

  expect(searchBox()).toHaveValue('')
  expect(location()).toBe('/applications?view=table')
})

/** A test-only link that changes the URL from outside the filters, as Back or a bookmark would. */
function GoToMaybank() {
  const navigate = useNavigate()
  return (
    <button
      onClick={() => void navigate('/applications?view=table&search=maybank&date_from=2026-10-01')}
    >
      Test go
    </button>
  )
}

it('follows the URL when it changes from outside', async () => {
  setToken('t-ann')
  server.use(meHandler({ 't-ann': ann }), applicationsHandler(many(1)))
  const { user } = renderWithProviders(
    <>
      <App />
      <GoToMaybank />
    </>,
    { route: '/applications?view=table&search=grab' },
  )
  await screen.findByText('1 application')

  await user.click(screen.getByRole('button', { name: 'Test go' }))

  expect(searchBox()).toHaveValue('maybank')
  expect(screen.getByLabelText('From')).toHaveValue('2026-10-01')
})

it('keeps a trailing space while typing across a pause', async () => {
  const { user } = renderTable(many(1))
  await screen.findByText('1 application')

  await user.type(searchBox(), 'grab ')
  await waitFor(() => expect(lastRequest().get('search')).toBe('grab'))
  await user.type(searchBox(), 'bank')

  expect(searchBox()).toHaveValue('grab bank')
  await waitFor(() => expect(lastRequest().get('search')).toBe('grab bank'))
})

it('filters by status, source and dates', async () => {
  const { user } = renderTable(many(3))
  await screen.findByText('3 applications')

  await choose(user, 'Status', 'Offer')
  await waitFor(() => expect(lastRequest().get('status')).toBe('Offer'))

  await choose(user, 'Source', 'Referral')
  await waitFor(() => expect(lastRequest().get('source')).toBe('Referral'))

  await user.type(screen.getByLabelText('From'), '2026-11-01')
  await user.type(screen.getByLabelText('To'), '2026-11-30')
  await user.tab()

  await waitFor(() => expect(lastRequest().get('date_to')).toBe('2026-11-30'))
  expect(lastRequest().get('date_from')).toBe('2026-11-01')
  expect(lastRequest().get('status')).toBe('Offer')
  expect(lastRequest().get('source')).toBe('Referral')

  await choose(user, 'Status', 'All')
  await waitFor(() => expect(lastRequest().has('status')).toBe(false))
  expect(location()).not.toContain('status=')
})

it('flags an end date before the start date and does not send it', async () => {
  renderTable(many(1), '/applications?view=table&date_from=2026-11-10&date_to=2026-11-01')
  await screen.findByText('1 application')

  expect(screen.getByText("End date can't be before start date.")).toBeInTheDocument()
  expect(screen.getByLabelText('To')).toHaveValue('2026-11-01')
  expect(lastRequest().get('date_from')).toBe('2026-11-10')
  expect(lastRequest().has('date_to')).toBe(false)
})

it('clears every filter', async () => {
  const { user } = renderTable(
    many(25),
    '/applications?view=table&search=grab&status=Offer&source=Referral&date_from=2026-11-01&date_to=2026-11-30&page=2',
  )
  await screen.findByText('25 applications')

  await user.click(screen.getByRole('button', { name: 'Clear filters' }))

  expect(location()).toBe('/applications?view=table')
  await waitFor(() => expect(lastRequest().has('status')).toBe(false))
  expect(screen.getByLabelText('From')).toHaveValue('')
  expect(screen.getByLabelText('To')).toHaveValue('')
  expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
})

it('keeps a search typed just before another filter changes', async () => {
  const { user } = renderTable(many(3))
  await screen.findByText('3 applications')

  await user.type(searchBox(), 'grab')
  await choose(user, 'Status', 'Offer')
  await pause(400)

  expect(location()).toBe('/applications?view=table&search=grab&status=Offer')
  await waitFor(() => expect(lastRequest().get('search')).toBe('grab'))
  expect(lastRequest().get('status')).toBe('Offer')
  expect(searchBox()).toHaveValue('grab')
})

it('Clear filters cancels a pending search', async () => {
  const { user } = renderTable(many(3), '/applications?view=table&status=Offer')
  await screen.findByText('3 applications')

  await user.type(searchBox(), 'grab')
  await user.click(screen.getByRole('button', { name: 'Clear filters' }))
  await pause(400)

  expect(location()).toBe('/applications?view=table')
  expect(searchBox()).toHaveValue('')
  expect(requests.some((r) => r.has('search'))).toBe(false)
})

it('writes a date on blur, not while typing', async () => {
  const { user } = renderTable(many(3))
  await screen.findByText('3 applications')

  await user.type(screen.getByLabelText('From'), '2026-11-01')
  await pause(50)
  expect(requests.some((r) => r.has('date_from'))).toBe(false)
  expect(screen.getByLabelText('From')).toHaveValue('2026-11-01')

  await user.tab()
  await waitFor(() => expect(lastRequest().get('date_from')).toBe('2026-11-01'))
})

it('writes a date on Enter', async () => {
  const { user } = renderTable(many(3))
  await screen.findByText('3 applications')

  await user.type(screen.getByLabelText('To'), '2026-11-30{Enter}')

  await waitFor(() => expect(lastRequest().get('date_to')).toBe('2026-11-30'))
})

it('shows No matches when filters find nothing, with the filters still there', async () => {
  const { user } = renderTable([], '/applications?view=table&search=zzz')

  expect(await screen.findByText('No matches')).toBeInTheDocument()
  expect(searchBox()).toHaveValue('zzz')

  // Both Clear filters buttons (the filter bar's and the empty state's) clear everything.
  const clears = screen.getAllByRole('button', { name: 'Clear filters' })
  expect(clears).toHaveLength(2)
  await user.click(clears[1])

  expect(location()).toBe('/applications?view=table')
  expect(searchBox()).toHaveValue('')
  expect(await screen.findByText('No applications yet')).toBeInTheDocument()
})
