/**
 * The application statuses and sources, written once. The TypeScript types are derived from
 * these arrays, so the list and the type can't disagree. Values are spelled exactly as the API
 * stores them (backend/app/Enums/ApplicationStatus.php and ApplicationSource.php).
 *
 * STATUSES is also the board's column order.
 */
export const STATUSES = ['Saved', 'Applied', 'Interview', 'Offer', 'Rejected', 'Withdrawn'] as const
export const SOURCES = ['LinkedIn', 'JobStreet', 'Company site', 'Referral', 'Other'] as const

export type ApplicationStatus = (typeof STATUSES)[number]
export type ApplicationSource = (typeof SOURCES)[number]

/**
 * Status colours (spec §10): grey Saved and Withdrawn, blue Applied, purple Interview,
 * green Offer, red Rejected. `dot` is the column heading's dot; `badge` is the table's label.
 */
export const STATUS_STYLES: Record<ApplicationStatus, { dot: string; badge: string }> = {
  Saved: { dot: 'bg-neutral-400', badge: 'bg-neutral-100 text-neutral-700' },
  Applied: { dot: 'bg-blue-500', badge: 'bg-blue-100 text-blue-700' },
  Interview: { dot: 'bg-violet-500', badge: 'bg-violet-100 text-violet-700' },
  Offer: { dot: 'bg-green-500', badge: 'bg-green-100 text-green-700' },
  Rejected: { dot: 'bg-red-500', badge: 'bg-red-100 text-red-700' },
  Withdrawn: { dot: 'bg-neutral-400', badge: 'bg-neutral-100 text-neutral-700' },
}

/** True only for an exact status value, e.g. from a URL or a drop target id. */
export function isStatus(value: unknown): value is ApplicationStatus {
  return (STATUSES as readonly unknown[]).includes(value)
}

/** True only for an exact source value. */
export function isSource(value: unknown): value is ApplicationSource {
  return (SOURCES as readonly unknown[]).includes(value)
}
