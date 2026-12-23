// Shapes of the API's JSON responses. Keep in step with backend/app/Http/Resources/UserResource.php
// and ApplicationResource.php.
import type { ApplicationSource, ApplicationStatus } from '@/lib/applicationStatus'

export type { ApplicationSource, ApplicationStatus }

export type User = {
  id: string
  full_name: string
  email: string
  follow_up_days: number
  email_reminders: boolean
  created_at: string // ISO 8601
}

/** What register and login return. */
export type AuthResponse = {
  user: User
  token: string
}

/** What the password-reset endpoints return. */
export type MessageResponse = {
  message: string
}

/**
 * One application as GET /applications lists it. The list leaves out job_description, notes
 * and status_history (the keys are absent, not null) to keep a page of 100 small.
 */
export type ApplicationListItem = {
  id: string
  company: string
  job_title: string
  location: string | null
  job_url: string | null
  source: ApplicationSource | null
  salary_min: number | null // RM per month
  salary_max: number | null
  status: ApplicationStatus
  date_applied: string | null // 'YYYY-MM-DD', a calendar day with no timezone
  interview_at: string | null // ISO 8601
  created_at: string // ISO 8601
  updated_at: string // ISO 8601
}

/** One status change, newest first in status_history. from_status is null only on the first. */
export type StatusHistoryItem = {
  id: number
  from_status: ApplicationStatus | null
  to_status: ApplicationStatus
  changed_at: string // ISO 8601
}

/** A single application, as create, show and status change return it. */
export type Application = ApplicationListItem & {
  job_description?: string | null
  notes?: string | null
  status_history?: StatusHistoryItem[]
}

/**
 * The fields PATCH /applications/{id} accepts: only the keys being changed are sent, and a
 * cleared field is sent as null. Status is not here: the API refuses it (use the status
 * endpoint).
 */
export type ApplicationChanges = Partial<{
  company: string
  job_title: string
  location: string | null
  job_url: string | null
  source: ApplicationSource | null
  salary_min: number | null
  salary_max: number | null
  date_applied: string | null // 'YYYY-MM-DD'
  interview_at: string | null // ISO 8601 with Z or an offset
  notes: string | null
  job_description: string | null
}>

/** Laravel's paginated resource shape: { data, links, meta }. */
export type Paginated<T> = {
  data: T[]
  links: Record<string, string | null>
  meta: {
    current_page: number
    last_page: number
    per_page: number
    total: number
    from: number | null // null when the page is empty
    to: number | null
  }
}
