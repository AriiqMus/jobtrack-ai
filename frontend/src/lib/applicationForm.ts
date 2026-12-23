/**
 * The detail page's edit form (spec D11, D12): its values, its rules, and how a Save works out
 * what to send.
 *
 * Every field is a string in the form (what the inputs hold). toChanges() turns the form back
 * into API values (trimmed text, '' as null, numbers, ISO times) and sends only the keys whose
 * API value differs from the original's, so an untouched field is never written.
 */
import { z } from 'zod'
import type { Application, ApplicationChanges, ApplicationSource } from '@/api/types'
import { SOURCES } from './applicationStatus'

export type ApplicationFormValues = {
  interview_at: string // datetime-local, 'YYYY-MM-DDTHH:mm' in the browser's timezone
  notes: string
  company: string
  job_title: string
  location: string
  source: ApplicationSource | '' // '' is "None"
  job_url: string
  salary_min: string
  salary_max: string
  date_applied: string // 'YYYY-MM-DD'
  job_description: string
}

/** The inputs in the page's order (interview, notes, details, job description). */
export const FORM_FIELDS = [
  'interview_at',
  'notes',
  'company',
  'job_title',
  'location',
  'source',
  'job_url',
  'salary_min',
  'salary_max',
  'date_applied',
  'job_description',
] as const satisfies readonly (keyof ApplicationFormValues)[]

// ---------------------------------------------------------------------------------------------
// Rules: the server's limits, with the copy the person sees.

const SALARY_MESSAGE = 'Enter a whole number from 0 to 1,000,000.'
const URL_MESSAGE = 'Enter a full link starting with http:// or https://.'

const requiredText = (empty: string, tooLong: string) =>
  z.string().trim().min(1, { error: empty }).max(150, { error: tooLong })

const salary = z
  .string()
  .trim()
  .refine((s) => s === '' || (/^\d+$/.test(s) && Number(s) <= 1_000_000), {
    error: SALARY_MESSAGE,
  })

function isHttpUrl(s: string): boolean {
  if (!/^https?:\/\//i.test(s)) return false
  try {
    new URL(s)
    return true
  } catch {
    return false
  }
}

export const applicationFormSchema = z
  .object({
    interview_at: z.string(),
    notes: z.string().max(10_000, { error: 'Notes must be 10,000 characters or fewer.' }),
    company: requiredText('Enter the company.', 'Company must be 150 characters or fewer.'),
    job_title: requiredText('Enter the job title.', 'Job title must be 150 characters or fewer.'),
    location: z.string().trim().max(150, { error: 'Location must be 150 characters or fewer.' }),
    source: z.union([z.enum(SOURCES), z.literal('')]),
    job_url: z
      .string()
      .trim()
      .max(500, { error: 'Job link must be 500 characters or fewer.' })
      .refine((s) => s === '' || isHttpUrl(s), { error: URL_MESSAGE }),
    salary_min: salary,
    salary_max: salary,
    date_applied: z
      .string()
      .refine((s) => s === '' || (/^\d{4}-\d{2}-\d{2}$/.test(s) && s >= '1900-01-01'), {
        error: 'Enter a date from 1900 onwards.',
      }),
    job_description: z
      .string()
      .max(20_000, { error: 'Job description must be 20,000 characters or fewer.' }),
  })
  .refine(
    ({ salary_min: min, salary_max: max }) =>
      min === '' || max === '' || Number.isNaN(Number(min)) || Number(max) >= Number(min),
    {
      error: 'The maximum salary must be at least the minimum salary.',
      path: ['salary_max'],
    },
  )

// ---------------------------------------------------------------------------------------------
// Interview time: entered in the browser's timezone, sent with that moment's own offset.

const pad = (n: number) => String(n).padStart(2, '0')

/** '+08:00' style offset of the browser's timezone at `at`. */
function offsetOf(at: Date): string {
  const minutes = -at.getTimezoneOffset()
  const sign = minutes >= 0 ? '+' : '-'
  const abs = Math.abs(minutes)
  return `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
}

/** 'GMT+08:00' for the hint under the interview time. */
export function timezoneLabel(at: Date = new Date()): string {
  return `GMT${offsetOf(at)}`
}

/** '2027-01-05T10:00' (local) → '2027-01-05T10:00:00+08:00', with that moment's offset. */
export function localInputToIso(local: string): string {
  const [date, time] = local.split('T')
  const [year, month, day] = date.split('-').map(Number)
  const [hour, minute, second = 0] = time.split(':').map(Number)
  const at = new Date(year, month - 1, day, hour, minute, second)
  return `${date}T${pad(hour)}:${pad(minute)}:${pad(second)}${offsetOf(at)}`
}

/** A stored ISO time → the browser-local 'YYYY-MM-DDTHH:mm' a datetime-local input holds. */
export function isoToLocalInput(iso: string): string {
  const d = new Date(iso)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// ---------------------------------------------------------------------------------------------
// Form ⇄ API

export function toFormValues(app: Application): ApplicationFormValues {
  return {
    interview_at: app.interview_at ? isoToLocalInput(app.interview_at) : '',
    notes: app.notes ?? '',
    company: app.company,
    job_title: app.job_title,
    location: app.location ?? '',
    source: app.source ?? '',
    job_url: app.job_url ?? '',
    salary_min: app.salary_min === null ? '' : String(app.salary_min),
    salary_max: app.salary_max === null ? '' : String(app.salary_max),
    date_applied: app.date_applied ?? '',
    job_description: app.job_description ?? '',
  }
}

/** Trimmed text with Windows line endings made plain; whitespace only counts as empty. */
function text(s: string): string | null {
  const trimmed = s.replace(/\r\n?/g, '\n').trim()
  return trimmed === '' ? null : trimmed
}

function amount(s: string): number | null {
  const trimmed = s.trim()
  return trimmed === '' ? null : Number(trimmed)
}

/** The API value of every field, as Save would send it. */
function toApiValues(v: ApplicationFormValues): Required<ApplicationChanges> {
  return {
    interview_at: v.interview_at ? localInputToIso(v.interview_at) : null,
    notes: text(v.notes),
    company: v.company.trim(),
    job_title: v.job_title.trim(),
    location: text(v.location),
    source: v.source === '' ? null : v.source,
    job_url: text(v.job_url),
    salary_min: amount(v.salary_min),
    salary_max: amount(v.salary_max),
    date_applied: v.date_applied === '' ? null : v.date_applied,
    job_description: text(v.job_description),
  }
}

/** Only the fields whose API value differs from the original's. A cleared field is null. */
export function toChanges(
  original: ApplicationFormValues,
  values: ApplicationFormValues,
): ApplicationChanges {
  const before = toApiValues(original)
  const after = toApiValues(values)
  const changes: Record<string, unknown> = {}
  for (const key of FORM_FIELDS) {
    if (before[key] !== after[key]) changes[key] = after[key]
  }
  return changes as ApplicationChanges
}
