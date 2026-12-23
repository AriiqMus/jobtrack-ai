/**
 * The table's state and data (spec D5, D10).
 *
 * useTableParams: the URL is the state. It reads the checked params from the query string and
 * writes changes back to it, so refresh, Back and bookmarks keep the view.
 * useApplicationsTable: one page of applications for those params, from the server.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useCallback, useLayoutEffect, useMemo, useRef } from 'react'
import { useSearchParams } from 'react-router'
import { listApplications } from '@/api/applications'
import type { ApiError } from '@/api/errors'
import { applicationKeys } from '@/api/queryKeys'
import type { ApplicationListItem, Paginated } from '@/api/types'
import {
  DEFAULT_ORDERING,
  parseTableParams,
  type TableParams,
  toSearchParams,
} from '@/lib/applicationFilters'

export const TABLE_PAGE_SIZE = 20

/**
 * [params, update]. update(next) merges `next` into the params as they are in the URL when it
 * runs, not as they were when the component last rendered, so a delayed write (the search box's
 * 300 ms pause) can't undo a change made in the meantime. A key set to undefined is removed.
 *
 * React Router's functional setSearchParams(fn) can't give us that: it calls fn with the
 * params of the render that created the setter, so a setter held by a timer is out of date.
 * `latest` holds the current params instead, refreshed after every render.
 *
 * History: a change of the page alone adds an entry, so Back returns to the previous page.
 * Any other change (sort, filters, search) replaces the current entry and goes back to page 1,
 * so Back doesn't step through every keystroke.
 */
export function useTableParams(): [TableParams, (next: Partial<TableParams>) => void] {
  const [searchParams, setSearchParams] = useSearchParams()
  const params = useMemo(() => parseTableParams(searchParams), [searchParams])
  const latest = useRef(searchParams)
  useLayoutEffect(() => {
    latest.current = searchParams
  }, [searchParams])

  const update = useCallback(
    (next: Partial<TableParams>) => {
      const pageOnly = Object.keys(next).length === 1 && 'page' in next
      const merged = { ...parseTableParams(latest.current), ...next }
      const nextParams = toSearchParams({
        ...merged,
        ordering: merged.ordering ?? DEFAULT_ORDERING,
        page: pageOnly ? (next.page ?? 1) : 1,
      })
      latest.current = nextParams // a second update before the re-render builds on this one
      setSearchParams(nextParams, { replace: !pageOnly })
    },
    [setSearchParams],
  )

  return [params, update]
}

export function useApplicationsTable(params: TableParams) {
  return useQuery<Paginated<ApplicationListItem>, ApiError>({
    queryKey: applicationKeys.table(params),
    queryFn: () => listApplications({ ...params, per_page: TABLE_PAGE_SIZE }),
    // Keep showing the previous page (dimmed) while the next one loads, instead of a skeleton.
    placeholderData: keepPreviousData,
  })
}

/** True when any filter or search is set (sorting and paging don't count). */
export function hasFilters(params: TableParams): boolean {
  return Boolean(
    params.search || params.status || params.source || params.date_from || params.date_to,
  )
}
