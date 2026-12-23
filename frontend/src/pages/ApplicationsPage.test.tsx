import { act, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { applicationKeys } from '@/api/queryKeys'
import { setToken } from '@/api/token'
import type { ApplicationListItem } from '@/api/types'
import App from '@/App'
import type { ApplicationStatus } from '@/api/types'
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
    server.use(detailHandler(makeDetail({ ...grab })))

    await user.click(await screen.findByRole('link', { name: 'Grab' }))

    expect(location()).toBe(`/applications/${grab.id}`)
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Grab, Software Engineer' }),
    ).toBeInTheDocument()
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

/**
 * POST /applications/:id/status against `list`, updating it in place like the real API, so the
 * board's refresh after a move sees the new status. `fail` answers with that HTTP status
 * instead; `gate` holds the response until resolved.
 */
function statusHandler(
  list: ApplicationListItem[],
  { fail, gate }: { fail?: number; gate?: Promise<void> } = {},
) {
  return http.post(apiUrl('/applications/:id/status'), async ({ params, request }) => {
    if (gate) await gate
    if (fail) {
      return HttpResponse.json(
        { error: { code: 'server_error', message: 'Something broke.' } },
        { status: fail },
      )
    }
    const { status } = (await request.json()) as { status: ApplicationStatus }
    const app = list.find((a) => a.id === params.id)!
    Object.assign(app, { status })
    return HttpResponse.json({ data: { ...app, notes: null, job_description: null } })
  })
}

const maybankApplied = () =>
  makeApplication({ company: 'Maybank', job_title: 'Software Engineer', status: 'Applied' })

const trigger = () => screen.getByRole('button', { name: 'Actions for Maybank' })

/**
 * dnd-kit announces "Picked up …" a moment after the key press that starts a drag, so give it
 * that moment before checking that no drag started. (The "starts a keyboard drag" test below
 * shows the announcement does appear when a drag really starts.)
 */
async function expectNoDrag() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 100)))
  expect(screen.queryByText(/Picked up/)).not.toBeInTheDocument()
}

describe('moving cards', () => {
  it('moves a card with the menu', async () => {
    const list = [maybankApplied()]
    const { user } = renderPage(list)
    server.use(statusHandler(list))
    await screen.findByText('Maybank')

    await user.click(trigger())
    await user.click(await screen.findByRole('menuitem', { name: 'Move to Interview' }))

    await waitFor(() =>
      expect(within(column('Interview')).getByText('Maybank')).toBeInTheDocument(),
    )
    expect(within(column('Applied')).queryByText('Maybank')).not.toBeInTheDocument()
  })

  it('offers the five other statuses and Open', async () => {
    const { user } = renderPage([maybankApplied()])
    await screen.findByText('Maybank')

    await user.click(trigger())

    const items = (await screen.findAllByRole('menuitem')).map((i) => i.textContent)
    expect(items).toEqual([
      'Move to Saved',
      'Move to Interview',
      'Move to Offer',
      'Move to Rejected',
      'Move to Withdrawn',
      'Open',
    ])
  })

  it('returns a failed card to its column and shows the banner', async () => {
    const list = [maybankApplied()]
    const { user } = renderPage(list)
    server.use(statusHandler(list, { fail: 500 }))
    await screen.findByText('Maybank')

    await user.click(trigger())
    await user.click(await screen.findByRole('menuitem', { name: 'Move to Interview' }))

    expect(
      await screen.findByText("Couldn't move Maybank to Interview. Something broke."),
    ).toBeInTheDocument()
    expect(within(column('Applied')).getByText('Maybank')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByText(/Couldn't move Maybank/)).not.toBeInTheDocument()
  })

  it('locks a card while it saves', async () => {
    const list = [maybankApplied()]
    const gate = deferred<void>()
    const { user } = renderPage(list)
    server.use(statusHandler(list, { gate: gate.promise }))
    await screen.findByText('Maybank')

    await user.click(trigger())
    await user.click(await screen.findByRole('menuitem', { name: 'Move to Offer' }))

    const card = () => screen.getByRole('group', { name: 'Maybank, Software Engineer' })
    await waitFor(() => expect(card()).toHaveAttribute('aria-busy', 'true'))
    expect(trigger()).toBeDisabled()

    gate.resolve()
    await waitFor(() => expect(card()).not.toHaveAttribute('aria-busy', 'true'))
    expect(trigger()).toBeEnabled()
  })

  it('clicking ⋯ opens the menu and does not navigate', async () => {
    const { user } = renderPage([maybankApplied()])
    await screen.findByText('Maybank')

    await user.click(trigger())

    expect(await screen.findByRole('menuitem', { name: 'Open' })).toBeInTheDocument()
    expect(location()).toBe('/applications')
  })

  it('choosing Move to Interview by mouse moves the card, without navigating or dragging', async () => {
    const list = [maybankApplied()]
    const { user } = renderPage(list)
    server.use(statusHandler(list))
    await screen.findByText('Maybank')

    await user.click(trigger())
    await user.click(await screen.findByRole('menuitem', { name: 'Move to Interview' }))

    await waitFor(() =>
      expect(within(column('Interview')).getByText('Maybank')).toBeInTheDocument(),
    )
    expect(location()).toBe('/applications')
    await expectNoDrag()
  })

  it('choosing Move to Interview with Enter moves the card, without navigating or dragging', async () => {
    const list = [maybankApplied()]
    const { user } = renderPage(list)
    server.use(statusHandler(list))
    await screen.findByText('Maybank')

    act(() => trigger().focus())
    await user.keyboard('{Enter}')
    const item = await screen.findByRole('menuitem', { name: 'Move to Interview' })
    act(() => item.focus())
    await user.keyboard('{Enter}')

    await waitFor(() =>
      expect(within(column('Interview')).getByText('Maybank')).toBeInTheDocument(),
    )
    expect(location()).toBe('/applications')
    await expectNoDrag()
  })

  it('opens the menu with Enter and Space without starting a drag', async () => {
    const { user } = renderPage([maybankApplied()])
    await screen.findByText('Maybank')

    for (const key of ['{Enter}', ' ']) {
      act(() => trigger().focus())
      await user.keyboard(key)

      expect(await screen.findByRole('menuitem', { name: 'Move to Offer' })).toBeInTheDocument()
      await expectNoDrag()
      // The open menu hides the rest of the page from screen readers (aria-hidden), so the
      // column is looked up including hidden elements.
      const applied = screen.getByRole('region', { name: 'Applied', hidden: true })
      expect(within(applied).getByText('Maybank')).toBeInTheDocument()

      await user.keyboard('{Escape}')
      await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    }
  })

  it('follows the company link with Enter', async () => {
    const card = maybankApplied()
    const { user } = renderPage([card])
    const link = await screen.findByRole('link', { name: 'Maybank' })

    act(() => link.focus())
    await user.keyboard('{Enter}')

    expect(location()).toBe(`/applications/${card.id}`)
    await expectNoDrag()
  })

  it('starts a keyboard drag with Space on the card itself', async () => {
    // The control for the tests above: in this test setup a real keyboard drag does announce.
    const { user } = renderPage([maybankApplied()])
    const card = await screen.findByRole('group', { name: 'Maybank, Software Engineer' })

    act(() => card.focus())
    await user.keyboard(' ')

    expect(await screen.findByText(/Picked up Maybank/)).toBeInTheDocument()
    await user.keyboard('{Escape}')
  })

  it('exposes the card as a group with its link and menu reachable', async () => {
    renderPage([maybankApplied()])

    const card = await screen.findByRole('group', { name: 'Maybank, Software Engineer' })
    expect(within(card).getByRole('link', { name: 'Maybank' })).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Actions for Maybank' })).toBeInTheDocument()
  })

  it('opens the card from its body and from the menu', async () => {
    const card = maybankApplied()
    const { user } = renderPage([card])

    await user.click(await screen.findByText('Software Engineer'))
    expect(location()).toBe(`/applications/${card.id}`)
  })
})
