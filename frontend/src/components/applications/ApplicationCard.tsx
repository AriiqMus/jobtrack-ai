import { Link } from 'react-router'
import type { ApplicationListItem } from '@/api/types'
import { formatDateOnly } from '@/lib/dates'

/**
 * One application on the board: company (a real link to its detail page), job title, then the
 * date applied, or the location if it hasn't been applied to yet.
 * Text is rendered by React, never as HTML, so "<b>Grab</b>" shows literally.
 */
export function ApplicationCard({ card }: { card: ApplicationListItem }) {
  const detail = card.date_applied ? `Applied ${formatDateOnly(card.date_applied)}` : card.location

  return (
    <article className="rounded-lg border bg-card p-3 shadow-xs">
      <Link
        to={`/applications/${card.id}`}
        className="block font-medium break-words hover:underline"
      >
        {card.company}
      </Link>
      <p className="text-sm break-words text-muted-foreground">{card.job_title}</p>
      {detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}
    </article>
  )
}
