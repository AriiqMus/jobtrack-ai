import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatDate, formatDateOnly, formatDateTime, formatTime } from './dates'

describe('date formatting', () => {
  // vi.stubEnv sets process.env.TZ, which Node applies to dates straight away.
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('formats a date-only value without a timezone shift', () => {
    // West of UTC, new Date('2026-12-12') would be 11 Dec local time.
    vi.stubEnv('TZ', 'America/Los_Angeles')
    expect(formatDateOnly('2026-12-12')).toBe('12 Dec 2026')
  })

  it('formats a timestamp as a date', () => {
    vi.stubEnv('TZ', 'Asia/Kuala_Lumpur')
    expect(formatDate('2026-12-20T03:00:00+00:00')).toBe('20 Dec 2026')
  })

  it('formats a timestamp as a date and time in the browser timezone', () => {
    vi.stubEnv('TZ', 'Asia/Kuala_Lumpur')
    expect(formatDateTime('2027-01-05T02:00:00Z')).toBe('Tue, 5 Jan 2027, 10:00 am')
    vi.stubEnv('TZ', 'Europe/London')
    expect(formatDateTime('2027-01-05T02:00:00Z')).toBe('Tue, 5 Jan 2027, 2:00 am')
  })

  it('formats a timestamp as a time of day, e.g. for the draft notice', () => {
    vi.stubEnv('TZ', 'Asia/Kuala_Lumpur')
    expect(formatTime('2026-12-23T06:49:00Z')).toBe('2:49 pm')
  })
})
