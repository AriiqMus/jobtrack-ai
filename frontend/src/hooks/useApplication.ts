/**
 * One application with its status history: the detail page's data (spec B, D3).
 *
 * It stays fresh for 5 minutes and doesn't refetch when the window regains focus: this page
 * keeps the cache up to date itself (a status change or Save writes the server's response in),
 * and quick-add's "Add and fill in details" seeds it, so opening the page makes no GET.
 */
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { getApplication } from '@/api/applications'
import type { ApiError } from '@/api/errors'
import { applicationKeys } from '@/api/queryKeys'
import type { Application } from '@/api/types'

export const DETAIL_STALE_MS = 5 * 60_000

export function useApplication(
  id: string,
  options: { enabled?: boolean } = {},
): UseQueryResult<Application, ApiError> {
  return useQuery<Application, ApiError>({
    queryKey: applicationKeys.detail(id),
    queryFn: () => getApplication(id),
    staleTime: DETAIL_STALE_MS,
    refetchOnWindowFocus: false,
    enabled: options.enabled ?? true,
  })
}
