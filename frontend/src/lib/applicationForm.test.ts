import { afterEach, expect, it, vi } from 'vitest'
import type { Application } from '@/api/types'
import { makeDetail } from '@/test/fixtures'
import {
  applicationFormSchema,
  isoToLocalInput,
  localInputToIso,
  timezoneLabel,
  toChanges,
  toFormValues,
  type ApplicationFormValues,
} from './applicationForm'

afterEach(() => {
  vi.unstubAllEnvs()
})

const app = (overrides: Partial<Application> = {}) =>
  makeDetail({
    company: 'Grab',
    job_title: 'Backend Engineer',
    location: 'KL',
    source: 'LinkedIn',
    salary_min: 6000,
    salary_max: 8000,
    notes: null,
    ...overrides,
  })

/** The form values of `base`, with `edit` typed over them. */
const edited = (base: Application, edit: Partial<ApplicationFormValues>) => ({
  ...toFormValues(base),
  ...edit,
})

/** The first error message zod gives for `field`, or undefined when the values pass. */
function errorFor(values: ApplicationFormValues, field: keyof ApplicationFormValues) {
  const result = applicationFormSchema.safeParse(values)
  return result.success
    ? undefined
    : result.error.issues.find((issue) => issue.path[0] === field)?.message
}

it('converts local interview input to ISO with the browser offset', () => {
  vi.stubEnv('TZ', 'Asia/Kuala_Lumpur')
  expect(localInputToIso('2027-01-05T10:00')).toBe('2027-01-05T10:00:00+08:00')

  vi.stubEnv('TZ', 'America/New_York')
  expect(localInputToIso('2027-07-05T10:00')).toBe('2027-07-05T10:00:00-04:00') // summer time
  expect(localInputToIso('2027-01-05T10:00')).toBe('2027-01-05T10:00:00-05:00')
})

it('round-trips a stored interview time to the input', () => {
  vi.stubEnv('TZ', 'Asia/Kuala_Lumpur')
  expect(isoToLocalInput('2027-01-05T02:00:00Z')).toBe('2027-01-05T10:00')
  expect(localInputToIso(isoToLocalInput('2027-01-05T02:00:00Z'))).toBe('2027-01-05T10:00:00+08:00')
})

it('labels the browser timezone', () => {
  vi.stubEnv('TZ', 'Asia/Kuala_Lumpur')
  expect(timezoneLabel(new Date('2027-01-05T02:00:00Z'))).toBe('GMT+08:00')
  vi.stubEnv('TZ', 'America/New_York')
  expect(timezoneLabel(new Date('2027-01-05T15:00:00Z'))).toBe('GMT-05:00')
  vi.stubEnv('TZ', 'UTC')
  expect(timezoneLabel(new Date('2027-01-05T15:00:00Z'))).toBe('GMT+00:00')
})

it('fills the form from an application', () => {
  vi.stubEnv('TZ', 'Asia/Kuala_Lumpur')
  expect(
    toFormValues(app({ source: null, salary_max: null, interview_at: '2027-01-05T02:00:00Z' })),
  ).toMatchObject({
    company: 'Grab',
    source: '',
    salary_min: '6000',
    salary_max: '',
    notes: '',
    interview_at: '2027-01-05T10:00',
  })
})

it('sends only changed fields', () => {
  const base = app()
  expect(toChanges(toFormValues(base), edited(base, { notes: 'x' }))).toEqual({ notes: 'x' })
  expect(toChanges(toFormValues(base), toFormValues(base))).toEqual({})
})

it('sends a cleared field as null', () => {
  const base = app({ location: 'KL', source: 'LinkedIn' })
  expect(toChanges(toFormValues(base), edited(base, { location: '', source: '' }))).toEqual({
    location: null,
    source: null,
  })
})

it('sends 0 as a salary and an emptied salary as null', () => {
  // Review Focus 2: 0 is a real amount, only an empty input means "no salary".
  const base = app({ salary_min: 6000, salary_max: 8000 })
  expect(toChanges(toFormValues(base), edited(base, { salary_min: '0', salary_max: '' }))).toEqual({
    salary_min: 0,
    salary_max: null,
  })
  const zero = app({ salary_min: 0, salary_max: null })
  expect(toChanges(toFormValues(zero), toFormValues(zero))).toEqual({})
})

it('treats whitespace-only text as empty', () => {
  // Review Focus 3.
  const empty = app({ notes: null, location: null })
  expect(toChanges(toFormValues(empty), edited(empty, { notes: '   ', location: ' ' }))).toEqual({})
  const filled = app({ notes: 'a' })
  expect(toChanges(toFormValues(filled), edited(filled, { notes: '  \n ' }))).toEqual({
    notes: null,
  })
  expect(toChanges(toFormValues(filled), edited(filled, { company: '  Grab  ' }))).toEqual({})
})

it('sends interview changes as ISO and a cleared interview as null', () => {
  vi.stubEnv('TZ', 'Asia/Kuala_Lumpur')
  const base = app({ interview_at: '2027-01-05T02:00:00Z' })
  expect(toChanges(toFormValues(base), edited(base, { interview_at: '2027-01-06T09:30' }))).toEqual(
    { interview_at: '2027-01-06T09:30:00+08:00' },
  )
  expect(toChanges(toFormValues(base), edited(base, { interview_at: '' }))).toEqual({
    interview_at: null,
  })
})

it('validates with the exact messages', () => {
  const base = toFormValues(app())
  const cases: [Partial<ApplicationFormValues>, keyof ApplicationFormValues, string][] = [
    [{ company: '  ' }, 'company', 'Enter the company.'],
    [{ company: 'a'.repeat(151) }, 'company', 'Company must be 150 characters or fewer.'],
    [{ job_title: '' }, 'job_title', 'Enter the job title.'],
    [{ job_title: 'a'.repeat(151) }, 'job_title', 'Job title must be 150 characters or fewer.'],
    [{ location: 'a'.repeat(151) }, 'location', 'Location must be 150 characters or fewer.'],
    [
      { job_url: `https://x.io/${'a'.repeat(490)}` },
      'job_url',
      'Job link must be 500 characters or fewer.',
    ],
    [{ salary_min: '-1' }, 'salary_min', 'Enter a whole number from 0 to 1,000,000.'],
    [{ salary_min: '1.5' }, 'salary_min', 'Enter a whole number from 0 to 1,000,000.'],
    [{ salary_max: '1000001' }, 'salary_max', 'Enter a whole number from 0 to 1,000,000.'],
    [
      { salary_min: '8000', salary_max: '6000' },
      'salary_max',
      'The maximum salary must be at least the minimum salary.',
    ],
    [{ date_applied: '1899-12-31' }, 'date_applied', 'Enter a date from 1900 onwards.'],
    [{ notes: 'a'.repeat(10_001) }, 'notes', 'Notes must be 10,000 characters or fewer.'],
    [
      { job_description: 'a'.repeat(20_001) },
      'job_description',
      'Job description must be 20,000 characters or fewer.',
    ],
  ]
  for (const [edit, field, message] of cases) {
    expect(errorFor({ ...base, ...edit }, field), field).toBe(message)
  }
  expect(applicationFormSchema.safeParse(base).success).toBe(true)
  expect(
    errorFor({ ...base, salary_min: '0', salary_max: '1000000' }, 'salary_max'),
  ).toBeUndefined()
})

it('refuses a job link without http(s)', () => {
  // Review Focus 4.
  const base = toFormValues(app())
  const message = 'Enter a full link starting with http:// or https://.'
  expect(errorFor({ ...base, job_url: 'grab.careers/jobs/1' }, 'job_url')).toBe(message)
  expect(errorFor({ ...base, job_url: 'javascript:alert(1)' }, 'job_url')).toBe(message)
  expect(errorFor({ ...base, job_url: 'https://grab.careers/jobs/1' }, 'job_url')).toBeUndefined()
  expect(errorFor({ ...base, job_url: '' }, 'job_url')).toBeUndefined()
})
