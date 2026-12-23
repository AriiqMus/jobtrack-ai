// The application endpoints this page uses (Feature 4), as typed functions. They only talk to
// the API: caching and optimistic updates live in the hooks (src/hooks/).
import type { Ordering } from '@/lib/applicationFilters'
import { apiFetch } from './client'
import type {
  Application,
  ApplicationChanges,
  ApplicationListItem,
  ApplicationSource,
  ApplicationStatus,
  Paginated,
} from './types'

/** GET /applications parameters. Unset ones are left out of the URL. */
export type ListParams = Partial<{
  search: string
  status: ApplicationStatus
  source: ApplicationSource
  date_from: string
  date_to: string
  ordering: Ordering
  page: number
  per_page: number
}>

export type CreateApplicationInput = {
  company: string
  job_title: string
  status: ApplicationStatus
}

export function listApplications(params: ListParams): Promise<Paginated<ApplicationListItem>> {
  const sp = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') sp.set(key, String(value))
  }
  const query = sp.toString()
  return apiFetch(query ? `/applications?${query}` : '/applications')
}

export async function createApplication(input: CreateApplicationInput): Promise<Application> {
  const { data } = await apiFetch<{ data: Application }>('/applications', {
    method: 'POST',
    body: input,
  })
  return data
}

/** GET /applications/{id}: one application with its status history, newest first. */
export async function getApplication(id: string): Promise<Application> {
  const { data } = await apiFetch<{ data: Application }>(`/applications/${id}`)
  return data
}

/** PATCH /applications/{id} with exactly the given keys. Answers with the full application. */
export async function updateApplication(
  id: string,
  changes: ApplicationChanges,
): Promise<Application> {
  const { data } = await apiFetch<{ data: Application }>(`/applications/${id}`, {
    method: 'PATCH',
    body: changes,
  })
  return data
}

/** DELETE /applications/{id}. The server answers 204 and deletes the history with it. */
export async function deleteApplication(id: string): Promise<void> {
  await apiFetch<void>(`/applications/${id}`, { method: 'DELETE' })
}

/** POST /applications/{id}/status. The server writes the history and may fill date_applied. */
export async function changeStatus(id: string, status: ApplicationStatus): Promise<Application> {
  const { data } = await apiFetch<{ data: Application }>(`/applications/${id}/status`, {
    method: 'POST',
    body: { status },
  })
  return data
}

/** The list fields of a full application, for putting a server response into the board's list. */
export function toListItem(app: Application): ApplicationListItem {
  // The _names are the fields being dropped; `item` is everything else.
  const { job_description: _description, notes: _notes, status_history: _history, ...item } = app
  return item
}
