import { useState } from 'react'
import type { StatusHistoryItem } from '@/api/types'
import { StatusBadge } from '@/components/applications/StatusBadge'
import { formatDate } from '@/lib/dates'
import { stageDurations } from '@/lib/stageDurations'

/**
 * Status history, newest first, with the time spent in each status (US-04, spec D9). The dates
 * are when JobTrack recorded each change, which can differ from when it really happened, so
 * the box says so.
 */
export function StatusHistory({ history }: { history: StatusHistoryItem[] }) {
  // "Now" is read once, when the box mounts, so a re-render doesn't shift the durations.
  const [now] = useState(() => new Date())
  const rows = stageDurations(history, now)

  return (
    <section aria-labelledby="status-history" className="space-y-3 rounded-lg border p-4">
      <div className="space-y-1">
        <h2 id="status-history" className="font-medium">
          Status history
        </h2>
        <p className="text-xs text-muted-foreground">Dates are when each change was recorded.</p>
      </div>
      <ol className="space-y-3">
        {rows.map(({ entry, duration, current }) => (
          <li key={entry.id} className="flex items-start justify-between gap-3 text-sm">
            <div className="space-y-1">
              <StatusBadge status={entry.to_status} />
              <p className="text-xs text-muted-foreground">
                recorded {formatDate(entry.changed_at)}
              </p>
            </div>
            <span className={current ? 'font-medium' : 'text-muted-foreground'}>{duration}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}
