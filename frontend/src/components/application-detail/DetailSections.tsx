/**
 * The detail page's main column, in the order you'd read it before an interview (spec D8):
 * interview, notes, details, job description.
 *
 * A missing interview time, notes or job description shows a "+ Add …" prompt in its place;
 * any other empty field is hidden, and so is a Details box with nothing in it. All text is
 * rendered by React as text, never as HTML.
 */
import { useState, type ReactNode } from 'react'
import type { Application } from '@/api/types'
import { Button } from '@/components/ui/button'
import { formatDateOnly, formatDateTime } from '@/lib/dates'
import { formatSalary, httpUrlOrNull, needsFolding } from '@/lib/formatApplication'
import { cn } from '@/lib/utils'

export type AddableField = 'interview_at' | 'notes' | 'job_description'

export function DetailSections({
  app,
  onAdd,
  addDisabled = false,
}: {
  app: Application
  onAdd: (field: AddableField) => void
  addDisabled?: boolean
}) {
  const addPrompt = (field: AddableField, label: string) => (
    <Button
      variant="outline"
      className="w-full justify-start border-dashed text-muted-foreground"
      disabled={addDisabled}
      onClick={() => onAdd(field)}
    >
      {label}
    </Button>
  )

  // "Now" for the (past) mark, read once when the view mounts.
  const [now] = useState(() => Date.now())
  const salary = formatSalary(app.salary_min, app.salary_max)
  const hasDetails = salary !== null || app.job_url || app.date_applied

  return (
    <>
      {app.interview_at ? (
        <Section id="interview" title="Interview">
          <p>
            <time dateTime={app.interview_at}>{formatDateTime(app.interview_at)}</time>
            {new Date(app.interview_at).getTime() < now && (
              <span className="ml-2 text-sm text-muted-foreground">(past)</span>
            )}
          </p>
        </Section>
      ) : (
        addPrompt('interview_at', '+ Add interview time')
      )}

      {app.notes ? (
        <Section id="notes" title="Notes">
          <p className="break-words whitespace-pre-wrap">{app.notes}</p>
        </Section>
      ) : (
        addPrompt('notes', '+ Add notes')
      )}

      {hasDetails && (
        <Section id="details" title="Details">
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
            {salary !== null && <Detail term="Salary">{salary}</Detail>}
            {app.job_url && (
              <Detail term="Job link">
                <JobLink url={app.job_url} />
              </Detail>
            )}
            {app.date_applied && (
              <Detail term="Date applied">{formatDateOnly(app.date_applied)}</Detail>
            )}
          </dl>
        </Section>
      )}

      {app.job_description ? (
        <Section id="job-description" title="Job description">
          <JobDescription text={app.job_description} />
        </Section>
      ) : (
        addPrompt('job_description', '+ Add job description')
      )}
    </>
  )
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`section-${id}`} className="space-y-2 rounded-lg border p-4">
      <h2 id={`section-${id}`} className="font-medium">
        {title}
      </h2>
      {children}
    </section>
  )
}

function Detail({ term, children }: { term: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{term}</dt>
      <dd className="min-w-0">{children}</dd>
    </>
  )
}

/** A link only when it's http(s); anything else is shown as plain text. */
function JobLink({ url }: { url: string }) {
  const safe = httpUrlOrNull(url)
  if (!safe) return <span className="break-all">{url}</span>
  return (
    <a
      href={safe}
      target="_blank"
      rel="noopener noreferrer"
      className="break-all underline underline-offset-4"
    >
      {safe}
    </a>
  )
}

/** Folded to about 8 lines, with Show more / Show less, exactly when needsFolding says so. */
function JobDescription({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false)
  const folds = needsFolding(text)

  return (
    <div className="space-y-2">
      <p
        id="job-description-text"
        className={cn('break-words whitespace-pre-wrap', folds && !expanded && 'line-clamp-8')}
      >
        {text}
      </p>
      {folds && (
        <Button
          variant="link"
          className="h-auto p-0"
          aria-expanded={expanded}
          aria-controls="job-description-text"
          onClick={() => setExpanded((e) => !e)}
        >
          {expanded ? 'Show less' : 'Show more'}
        </Button>
      )}
    </div>
  )
}
