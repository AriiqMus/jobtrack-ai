/**
 * /applications/:id: one application, read first (spec B). Header, then the main sections and
 * the status history side by side at lg, one column below (D8).
 *
 * The page renders <DetailView key={id} />: going from one application straight to another
 * starts a fresh view, so nothing of the first (expanded text, and later edit mode or a draft
 * notice) carries over.
 */
import { Link, useLocation, useParams } from 'react-router'
import { toListItem } from '@/api/applications'
import { ApiError } from '@/api/errors'
import { DetailHeader } from '@/components/application-detail/DetailHeader'
import { DetailSections } from '@/components/application-detail/DetailSections'
import { DetailStatusMenu } from '@/components/application-detail/DetailStatusMenu'
import { StatusHistory } from '@/components/application-detail/StatusHistory'
import { LoadError } from '@/components/applications/LoadError'
import { MoveErrorBanner } from '@/components/applications/MoveErrorBanner'
import { Skeleton } from '@/components/ui/skeleton'
import { useApplication } from '@/hooks/useApplication'
import { useMoveApplication, usePendingMoveIds } from '@/hooks/useMoveApplication'
import { backTarget } from '@/lib/backTarget'

export function ApplicationDetailPage() {
  const { id = '' } = useParams()
  return <DetailView key={id} id={id} />
}

function DetailView({ id }: { id: string }) {
  const { move, error: moveError, dismissError } = useMoveApplication()
  // A move that found the application gone: show not-found at once, and stop the detail query
  // in this same render, or it would rebuild its removed cache entry and fetch again.
  const gone = moveError?.notFound === true
  const query = useApplication(id, { enabled: !gone })
  const location = useLocation()
  const statusSaving = usePendingMoveIds().has(id)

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
        actions={
          <DetailStatusMenu
            app={app}
            disabled={false}
            saving={statusSaving}
            onMove={(to) => move(toListItem(app), to)}
          />
        }
      />
      {moveError && <MoveErrorBanner error={moveError} onDismiss={dismissError} />}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="min-w-0 space-y-4">
          <DetailSections app={app} onAdd={() => {}} />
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
