import { afterEach, expect, it, vi } from 'vitest'
import type { StatusHistoryItem } from '@/api/types'
import { formatDuration, stageDurations } from './stageDurations'

const DAY = 24 * 60 * 60 * 1000

afterEach(() => {
  vi.useRealTimers()
})

const entry = (
  id: number,
  from: StatusHistoryItem['from_status'],
  to: StatusHistoryItem['to_status'],
  changed_at: string,
): StatusHistoryItem => ({ id, from_status: from, to_status: to, changed_at })

it('measures each stage to the next newer entry, and the current one to now', () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-23T04:00:00Z'))
  const history = [
    entry(3, 'Applied', 'Interview', '2026-12-20T04:00:00Z'),
    entry(2, 'Saved', 'Applied', '2026-12-12T04:00:00Z'),
    entry(1, null, 'Saved', '2026-12-10T04:00:00Z'),
  ]

  const rows = stageDurations(history, new Date())

  expect(rows.map((r) => r.duration)).toEqual(['3 days so far', '8 days', '2 days'])
  expect(rows.map((r) => r.current)).toEqual([true, false, false])
  expect(rows.map((r) => r.entry.id)).toEqual([3, 2, 1])
})

it('reads a single entry as the current stage', () => {
  const rows = stageDurations(
    [entry(1, null, 'Saved', '2026-12-23T01:00:00Z')],
    new Date('2026-12-23T04:00:00Z'),
  )
  expect(rows).toEqual([expect.objectContaining({ duration: 'under a day so far', current: true })])
})

it('words durations', () => {
  expect(formatDuration(3 * 60 * 60 * 1000)).toBe('under a day')
  expect(formatDuration(DAY)).toBe('1 day')
  expect(formatDuration(59 * DAY)).toBe('59 days')
  expect(formatDuration(60 * DAY)).toBe('8 weeks')
  expect(formatDuration(63 * DAY)).toBe('9 weeks')
  expect(formatDuration(-5000)).toBe('under a day') // a clock slightly ahead of the server
})
