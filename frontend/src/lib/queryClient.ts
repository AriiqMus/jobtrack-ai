import { QueryClient } from '@tanstack/react-query'

/** The app's one TanStack Query cache. Tests make their own (see src/test/renderWithProviders.tsx). */
export function createQueryClient(): QueryClient {
  return new QueryClient()
}
