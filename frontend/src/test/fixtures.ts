// Shared test data: two users and a fake GET /me; applications, a fake paged GET /applications
// and a fake GET /applications/:id.
import { http, HttpResponse } from 'msw'
import type { Application, ApplicationListItem, Paginated, User } from '@/api/types'
import { apiUrl } from './server'

export const ann: User = {
  id: '019b0000-0000-7000-8000-000000000001',
  full_name: 'Ann Lee',
  email: 'ann@example.com',
  follow_up_days: 7,
  email_reminders: true,
  created_at: '2026-12-01T10:00:00+00:00',
}

export const bob: User = {
  id: '019b0000-0000-7000-8000-000000000002',
  full_name: 'Bob Day',
  email: 'bob@example.com',
  follow_up_days: 7,
  email_reminders: true,
  created_at: '2026-12-02T10:00:00+00:00',
}

/**
 * GET /me as the real API answers it: { data: user } for a known token, otherwise the
 * 401 error body. Example: server.use(meHandler({ 't-ann': ann })).
 */
export function meHandler(usersByToken: Record<string, User>) {
  return http.get(apiUrl('/me'), ({ request }) => {
    const token = request.headers.get('authorization')?.replace(/^Bearer /, '') ?? ''
    const user = usersByToken[token]

    return user
      ? HttpResponse.json({ data: user })
      : HttpResponse.json(
          { error: { code: 'unauthenticated', message: 'Unauthenticated.' } },
          { status: 401 },
        )
  })
}

// ---------------------------------------------------------------------------------------------
// Applications

let nextId = 1

/**
 * One list item with realistic defaults and a unique id per call. Override what the test cares
 * about: makeApplication({ company: 'Maybank', status: 'Applied' }).
 */
export function makeApplication(overrides: Partial<ApplicationListItem> = {}): ApplicationListItem {
  const n = nextId++
  return {
    id: `019b1000-0000-7000-8000-${String(n).padStart(12, '0')}`,
    company: `Company ${n}`,
    job_title: 'Software Engineer',
    location: 'Kuala Lumpur',
    job_url: null,
    source: 'LinkedIn',
    salary_min: null,
    salary_max: null,
    status: 'Saved',
    date_applied: null,
    interview_at: null,
    created_at: '2026-12-01T02:00:00+00:00',
    updated_at: '2026-12-01T02:00:00+00:00',
    ...overrides,
  }
}

/**
 * One full application, as GET /applications/:id returns it: a list item plus notes, job
 * description and a one-entry history (created as Saved). Overrides win, history included.
 */
export function makeDetail(overrides: Partial<Application> = {}): Application {
  const { status_history, ...rest } = overrides
  const item = makeApplication(rest)
  return {
    ...item,
    notes: null,
    job_description: null,
    status_history: status_history ?? [
      { id: nextId++, from_status: null, to_status: 'Saved', changed_at: item.created_at },
    ],
    ...rest,
  }
}

/**
 * GET /applications/:id as the API answers it: { data: app } for the app's own id, or the 404
 * error body for any other id, or always when given 404.
 */
export function detailHandler(app: Application | 404) {
  return http.get(apiUrl('/applications/:id'), ({ params }) =>
    app !== 404 && params.id === app.id
      ? HttpResponse.json({ data: app })
      : HttpResponse.json({ error: { code: 'not_found', message: 'Not found.' } }, { status: 404 }),
  )
}

/**
 * The search params of every GET /applications that applicationsHandler answered, oldest
 * first. Emptied each time applicationsHandler() is called, so each test starts clean.
 */
export const requests: URLSearchParams[] = []

/**
 * GET /applications as Laravel answers it: `list` (already in the order the test wants) cut
 * into pages by `page` and `per_page` (default 20), with a matching `meta`. It doesn't filter
 * or sort: tests that care about those check the recorded `requests` instead.
 */
export function applicationsHandler(list: ApplicationListItem[]) {
  requests.length = 0
  return http.get(apiUrl('/applications'), ({ request }) => {
    const params = new URL(request.url).searchParams
    requests.push(params)

    const page = Number(params.get('page') ?? 1)
    const perPage = Number(params.get('per_page') ?? 20)
    const start = (page - 1) * perPage
    const data = list.slice(start, start + perPage)
    const body: Paginated<ApplicationListItem> = {
      data,
      links: {},
      meta: {
        current_page: page,
        last_page: Math.max(1, Math.ceil(list.length / perPage)),
        per_page: perPage,
        total: list.length,
        from: data.length ? start + 1 : null,
        to: data.length ? start + data.length : null,
      },
    }
    return HttpResponse.json(body)
  })
}

/**
 * A promise the test settles by hand, to hold a fake response open:
 *   const gate = deferred<void>()
 *   server.use(http.post(url, async () => { await gate.promise; return HttpResponse.json(...) }))
 *   ... assert the in-between state ..., then gate.resolve()
 */
export function deferred<T>(): { promise: Promise<T>; resolve(value: T): void } {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}
