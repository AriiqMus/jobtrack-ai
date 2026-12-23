/**
 * Every TanStack Query key for applications, in one place. A key is the cache address of a
 * piece of server data; a typo in one would silently miss the cache, so nothing else writes
 * them by hand.
 *
 * Keys are prefixes of each other on purpose: invalidating `tables` marks every cached table
 * page stale at once, and `all` covers everything about applications.
 */
import type { TableParams } from '@/lib/applicationFilters'

export const applicationKeys = {
  all: ['applications'] as const,
  /** The board's full list of every application. */
  board: ['applications', 'board'] as const,
  /** Prefix of every table page. */
  tables: ['applications', 'table'] as const,
  /** One table page: one entry per combination of filters, sort and page. */
  table: (params: TableParams) => ['applications', 'table', params] as const,
  /** One application with its history (spec B's detail page). */
  detail: (id: string) => ['applications', 'detail', id] as const,
}
