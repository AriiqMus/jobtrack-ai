import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatDate, formatDateOnly } from './dates'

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
})
