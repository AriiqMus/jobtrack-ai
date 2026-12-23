import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { Application } from '@/api/types'
import { formatDateOnly } from '@/lib/dates'

/**
 * The top of the detail page (spec D8): the Back link, "{company}, {job title}", a meta line of
 * location · source · "Applied {date}" (only the parts that are set), and the actions. In edit
 * mode the title reads "Editing {company}, {job title}" (the approved mockup).
 */
export function DetailHeader({
  app,
  back,
  actions,
  editing = false,
}: {
  app: Application
  back: { to: string; label: string }
  actions: ReactNode
  editing?: boolean
}) {
  const meta = [
    app.location,
    app.source,
    app.date_applied && `Applied ${formatDateOnly(app.date_applied)}`,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <header className="space-y-3">
      <Link
        to={back.to}
        className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        {back.label}
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-semibold break-words">
            {editing && 'Editing '}
            {app.company}, {app.job_title}
          </h1>
          {meta && <p className="text-sm text-muted-foreground">{meta}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  )
}
