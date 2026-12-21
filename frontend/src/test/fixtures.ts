// Shared test data: two users, and a fake GET /me that answers by Bearer token.
import { http, HttpResponse } from 'msw'
import type { User } from '@/api/types'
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
