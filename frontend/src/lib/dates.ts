/**
 * Date display, e.g. "12 Dec 2026".
 *
 * The API sends two kinds of value:
 *   - date-only ('2026-12-12', e.g. date_applied): a calendar day with no time or timezone.
 *   - timestamps (ISO 8601 with an offset, e.g. updated_at): an instant in time.
 */
const DATE_OPTIONS: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }

/**
 * Formats a 'YYYY-MM-DD' calendar day. It never goes through new Date('YYYY-MM-DD'), which
 * reads the string as UTC midnight: west of UTC that is still the previous day. Building the
 * date in UTC and formatting it in UTC keeps the day exactly as stored.
 */
export function formatDateOnly(ymd: string): string {
  const [year, month, day] = ymd.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return new Intl.DateTimeFormat('en-MY', { ...DATE_OPTIONS, timeZone: 'UTC' }).format(date)
}

/** Formats a timestamp as the date it falls on in the browser's timezone. */
export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('en-MY', DATE_OPTIONS).format(new Date(iso))
}

/** Formats a timestamp as day, date and time in the browser's timezone, e.g. "Tue, 5 Jan 2027, 10:00 am". */
export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat('en-MY', {
    weekday: 'short',
    ...DATE_OPTIONS,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(iso))
}

/** Formats a timestamp as the time of day in the browser's timezone, e.g. "2:49 pm". */
export function formatTime(iso: string): string {
  return new Intl.DateTimeFormat('en-MY', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(iso))
}
