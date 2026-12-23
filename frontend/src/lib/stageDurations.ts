/**
 * Time spent in each status (US-04, spec D9). The history comes newest first; an entry lasted
 * until the next newer one, and the current status (the newest entry) lasts until now.
 */
import type { StatusHistoryItem } from '@/api/types'

const DAY_MS = 24 * 60 * 60 * 1000

/** "under a day", "1 day", "{n} days"; 60 days and more in weeks, e.g. "9 weeks". */
export function formatDuration(ms: number): string {
  const days = Math.floor(ms / DAY_MS)
  if (days < 1) return 'under a day'
  if (days === 1) return '1 day'
  if (days < 60) return `${days} days`
  return `${Math.floor(days / 7)} weeks`
}

export type StageDuration = { entry: StatusHistoryItem; duration: string; current: boolean }

/** One row per history entry, newest first. The current one's duration ends in " so far". */
export function stageDurations(history: StatusHistoryItem[], now: Date): StageDuration[] {
  return history.map((entry, i) => {
    const current = i === 0
    const end = current ? now.getTime() : new Date(history[i - 1].changed_at).getTime()
    const duration = formatDuration(end - new Date(entry.changed_at).getTime())
    return { entry, duration: current ? `${duration} so far` : duration, current }
  })
}
