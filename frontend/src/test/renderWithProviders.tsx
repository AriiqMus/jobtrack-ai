// Renders a component the way the app does: inside a TanStack Query client and a data router
// (one catch-all route, as in main.tsx), so hooks such as useBlocker work in tests too.
// Each call gets a fresh QueryClient, so no cached data leaks from one test to the next.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, type RenderResult } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router'

type Options = {
  /** The URL the app starts at, e.g. '/login' or '/applications?view=table'. Default '/'. */
  route?: string
  /** location.state for that first entry, e.g. { reason: 'expired' }. */
  state?: unknown
}

/** Shows the current path + query, so tests can assert where navigation ended up. */
function LocationDisplay() {
  const location = useLocation()
  return <div data-testid="location">{location.pathname + location.search}</div>
}

export function renderWithProviders(
  ui: ReactElement,
  { route = '/', state }: Options = {},
): RenderResult & { queryClient: QueryClient; user: UserEvent } {
  // No retries: a failing request should fail the test immediately, not after backoff delays.
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })

  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: (
          <>
            {ui}
            <LocationDisplay />
          </>
        ),
      },
    ],
    { initialEntries: [{ ...splitRoute(route), state }] },
  )

  const result = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )

  return { ...result, queryClient, user: userEvent.setup() }
}

/** '/a?b=1' → { pathname: '/a', search: '?b=1' }, so a query string survives into the router. */
function splitRoute(route: string): { pathname: string; search: string } {
  const queryStart = route.indexOf('?')
  return queryStart === -1
    ? { pathname: route, search: '' }
    : { pathname: route.slice(0, queryStart), search: route.slice(queryStart) }
}
