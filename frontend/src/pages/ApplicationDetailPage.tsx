/**
 * /applications/:id: one application, read first (spec B). Header, then the main sections and
 * the status history side by side at lg, one column below (D8).
 *
 * The page renders <DetailView key={id} />: going from one application straight to another
 * starts a fresh view, so nothing of the first (expanded text, edit mode, and later a draft
 * notice) carries over.
 *
 * Edit mode (D14) is page state, not part of the URL. It opens from Edit, from a "+ Add …"
 * prompt (focused on that field) or from `state.edit` (quick-add's "Add and fill in details"),
 * a flag used once and then cleared, keeping `from` so Back still knows where to go.
 */
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { toListItem } from '@/api/applications'
import { ApiError } from '@/api/errors'
import { applicationKeys } from '@/api/queryKeys'
import { DetailHeader } from '@/components/application-detail/DetailHeader'
import { DetailSections, type AddableField } from '@/components/application-detail/DetailSections'
import { DetailStatusMenu } from '@/components/application-detail/DetailStatusMenu'
import { EditForm } from '@/components/application-detail/EditForm'
import { StatusHistory } from '@/components/application-detail/StatusHistory'
import { LoadError } from '@/components/applications/LoadError'
import { MoveErrorBanner } from '@/components/applications/MoveErrorBanner'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useApplication } from '@/hooks/useApplication'
import { useMoveApplication, usePendingMoveIds } from '@/hooks/useMoveApplication'
import { backTarget, type DetailState } from '@/lib/backTarget'

export function ApplicationDetailPage() {
  const { id = '' } = useParams()
  return <DetailView key={id} id={id} />
}

function DetailView({ id }: { id: string }) {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const location = useLocation()
  const { move, error: moveError, dismissError } = useMoveApplication()
  // A move or a Save that found the application gone: show not-found at once, and stop the
  // detail query in this same render, or it would fetch the gone application again.
  const [savedGone, setSavedGone] = useState(false)
  const gone = savedGone || moveError?.notFound === true
  const query = useApplication(id, { enabled: !gone })
  const statusSaving = usePendingMoveIds().has(id)

  // null in view mode; in edit mode, the field to focus (if a "+ Add …" prompt opened it).
  const [editing, setEditing] = useState<{ focus?: AddableField } | null>(() =>
    (location.state as DetailState | null)?.edit ? {} : null,
  )

  // Use the edit flag once: a refresh then shows the view, and `from` stays for Back.
  useEffect(() => {
    const state = location.state as DetailState | null
    if (!state?.edit) return
    void navigate(`${location.pathname}${location.search}`, {
      replace: true,
      state: state.from ? { from: state.from } : null,
    })
  }, [location, navigate])

  // A Save that found the application gone keeps its cached detail until the page closes
  // (removing it now would only make the query rebuild it), then drops it.
  const savedGoneRef = useRef(false)
  useEffect(() => {
    savedGoneRef.current = savedGone
  }, [savedGone])
  useEffect(
    () => () => {
      if (savedGoneRef.current) qc.removeQueries({ queryKey: applicationKeys.detail(id) })
    },
    [qc, id],
  )

  if (gone) return <NotFound />

  if (query.isPending) return <DetailSkeleton />

  if (query.isError) {
    // A 404 covers an unknown id, an invalid one and someone else's application alike.
    if (query.error instanceof ApiError && query.error.status === 404) return <NotFound />
    return (
      <main className="p-4 md:p-8">
        <LoadError
          title="Couldn't load this application"
          message={query.error.message}
          onRetry={() => void query.refetch()}
        />
      </main>
    )
  }

  const app = query.data
  return (
    <main className="space-y-6 p-4 md:p-8">
      <DetailHeader
        app={app}
        back={backTarget(location.state)}
        editing={editing !== null}
        actions={
          <>
            <DetailStatusMenu
              app={app}
              disabled={editing !== null}
              saving={statusSaving}
              onMove={(to) => move(toListItem(app), to)}
            />
            {editing === null && (
              <Button variant="outline" disabled={statusSaving} onClick={() => setEditing({})}>
                Edit
              </Button>
            )}
          </>
        }
      />
      {editing !== null && (
        <p className="-mt-3 text-sm text-muted-foreground">
          Status isn't edited here. Use the status menu after saving.
        </p>
      )}
      {moveError && <MoveErrorBanner error={moveError} onDismiss={dismissError} />}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="min-w-0 space-y-4">
          {editing ? (
            <EditForm
              app={app}
              focusField={editing.focus}
              onDone={() => setEditing(null)}
              onGone={() => setSavedGone(true)}
            />
          ) : (
            <DetailSections app={app} onAdd={(field) => setEditing({ focus: field })} />
          )}
        </div>
        <aside>
          <StatusHistory history={app.status_history ?? []} />
        </aside>
      </div>
    </main>
  )
}

function NotFound() {
  return (
    <main className="mx-auto max-w-sm space-y-2 p-8">
      <h1 className="text-2xl font-semibold">This application doesn't exist</h1>
      <p className="text-muted-foreground">It may have been deleted, or the link is wrong.</p>
      <Link to="/applications" className="text-sm font-medium underline underline-offset-4">
        Back to applications
      </Link>
    </main>
  )
}

function DetailSkeleton() {
  return (
    <main className="space-y-6 p-4 md:p-8" role="status" aria-label="Loading application">
      <div className="space-y-3">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-8 w-2/3 max-w-md" />
        <Skeleton className="h-4 w-1/2 max-w-sm" />
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-4">
          <Skeleton className="h-20" />
          <Skeleton className="h-28" />
          <Skeleton className="h-40" />
        </div>
        <Skeleton className="h-48" />
      </div>
    </main>
  )
}
