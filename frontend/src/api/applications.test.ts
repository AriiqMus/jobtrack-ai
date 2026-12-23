import { http, HttpResponse } from 'msw'
import { makeApplication } from '@/test/fixtures'
import { apiUrl, server } from '@/test/server'
import { changeStatus, createApplication, listApplications, toListItem } from './applications'
import type { Application } from './types'

const detail: Application = {
  ...makeApplication({ company: 'Grab', status: 'Interview' }),
  job_description: 'Build things.',
  notes: 'Call back Friday.',
  status_history: [],
}

it('sends only the params that are set', async () => {
  let search = ''
  server.use(
    http.get(apiUrl('/applications'), ({ request }) => {
      search = new URL(request.url).search
      return HttpResponse.json({
        data: [],
        links: {},
        meta: { current_page: 2, last_page: 2, per_page: 20, total: 0, from: null, to: null },
      })
    }),
  )

  await listApplications({ status: 'Applied', page: 2, search: undefined })

  expect(search).toBe('?status=Applied&page=2')
})

it('encodes values with spaces', async () => {
  let source: string | null = null
  server.use(
    http.get(apiUrl('/applications'), ({ request }) => {
      source = new URL(request.url).searchParams.get('source')
      return HttpResponse.json({
        data: [],
        links: {},
        meta: { current_page: 1, last_page: 1, per_page: 20, total: 0, from: null, to: null },
      })
    }),
  )

  await listApplications({ source: 'Company site' })

  expect(source).toBe('Company site')
})

it('unwraps data from create and status change', async () => {
  const bodies: unknown[] = []
  server.use(
    http.post(apiUrl('/applications'), async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json({ data: detail }, { status: 201 })
    }),
    http.post(apiUrl(`/applications/${detail.id}/status`), async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json({ data: detail })
    }),
  )

  const created = await createApplication({
    company: 'Grab',
    job_title: 'Backend Engineer',
    status: 'Saved',
  })
  const moved = await changeStatus(detail.id, 'Interview')

  expect(created).toEqual(detail)
  expect(moved).toEqual(detail)
  expect(bodies).toEqual([
    { company: 'Grab', job_title: 'Backend Engineer', status: 'Saved' },
    { status: 'Interview' },
  ])
})

it('toListItem drops the detail-only fields', () => {
  const item = toListItem(detail)

  expect(item).not.toHaveProperty('job_description')
  expect(item).not.toHaveProperty('notes')
  expect(item).not.toHaveProperty('status_history')
  expect(item.company).toBe('Grab')
  expect(item.status).toBe('Interview')
})
