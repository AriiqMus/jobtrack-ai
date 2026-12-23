// Renders a hook inside a fresh TanStack Query client, for hooks that need no router.
// Same settings as renderWithProviders: no retries, so a failing request fails at once.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, type RenderHookResult } from '@testing-library/react'
import type { ReactNode } from 'react'

export function renderHookWithClient<Result>(
  hook: () => Result,
  queryClient: QueryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  }),
): RenderHookResult<Result, unknown> & { queryClient: QueryClient } {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  return { ...renderHook(hook, { wrapper }), queryClient }
}
