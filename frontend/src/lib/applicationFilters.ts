/**
 * The table's state lives in the URL (spec D10):
 *   /applications?view=table&search=grab&status=Applied&ordering=-date_applied&page=2
 *
 * parseTableParams reads it with an allow-list: every value is checked and anything invalid
 * is dropped, so a hand-edited or old bookmarked URL never reaches the API as a 422.
 * toSearchParams writes it back, leaving out defaults so the plain table URL is ?view=table.
 */
import {
  type ApplicationSource,
  type ApplicationStatus,
  isSource,
  isStatus,
} from './applicationStatus'

/** The columns GET /applications can sort by (backend ListApplicationsRequest). */
export const ORDERING_FIELDS = [
  'created_at',
  'updated_at',
  'date_applied',
  'company',
  'job_title',
] as const
type OrderingField = (typeof ORDERING_FIELDS)[number]

/** A field name, or a field name with "-" in front for descending. */
export type Ordering = OrderingField | `-${OrderingField}`

export const DEFAULT_ORDERING: Ordering = '-updated_at'

/** The API rejects longer searches with a 422. */
export const SEARCH_MAX = 100

export type TableParams = {
  search?: string
  status?: ApplicationStatus
  source?: ApplicationSource
  date_from?: string // 'YYYY-MM-DD'
  date_to?: string
  ordering: Ordering
  page: number
}

export function isOrdering(value: unknown): value is Ordering {
  if (typeof value !== 'string') return false
  const field = value.startsWith('-') ? value.slice(1) : value
  return (ORDERING_FIELDS as readonly string[]).includes(field)
}

/**
 * A real calendar day in 'YYYY-MM-DD' form. '2026-02-30' matches the pattern but Date.UTC
 * rolls it over to 2 March, so the round-trip comparison rejects it.
 */
export function isDateOnly(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.toISOString().slice(0, 10) === value
}

export function parseTableParams(sp: URLSearchParams): TableParams {
  const params: TableParams = { ordering: DEFAULT_ORDERING, page: 1 }

  const search = sp.get('search')?.trim().slice(0, SEARCH_MAX).trim()
  if (search) params.search = search

  const status = sp.get('status')
  if (isStatus(status)) params.status = status

  const source = sp.get('source')
  if (isSource(source)) params.source = source

  const dateFrom = sp.get('date_from')
  if (isDateOnly(dateFrom)) params.date_from = dateFrom

  // 'YYYY-MM-DD' strings sort like the dates they name, so < compares them correctly.
  const dateTo = sp.get('date_to')
  if (isDateOnly(dateTo) && !(params.date_from && dateTo < params.date_from)) {
    params.date_to = dateTo
  }

  const ordering = sp.get('ordering')
  if (isOrdering(ordering)) params.ordering = ordering

  const page = sp.get('page')
  if (page && /^\d+$/.test(page) && Number(page) >= 1) params.page = Number(page)

  return params
}

export function toSearchParams(params: TableParams): URLSearchParams {
  const sp = new URLSearchParams({ view: 'table' })
  if (params.search) sp.set('search', params.search)
  if (params.status) sp.set('status', params.status)
  if (params.source) sp.set('source', params.source)
  if (params.date_from) sp.set('date_from', params.date_from)
  if (params.date_to) sp.set('date_to', params.date_to)
  if (params.ordering !== DEFAULT_ORDERING) sp.set('ordering', params.ordering)
  if (params.page > 1) sp.set('page', String(params.page))
  return sp
}
