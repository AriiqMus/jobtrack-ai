/**
 * The Kanban board (spec D9, D16). It shows exactly one of:
 *   - skeleton columns while the first load runs;
 *   - an error card with Retry, when loading failed and nothing is cached;
 *   - the empty state, when the user has no applications;
 *   - the six columns, with a "couldn't refresh" notice on top if a later reload failed.
 *     The cached list is always complete (the query is all or nothing), so keeping it is safe.
 */
import type { ApplicationStatus } from '@/api/types'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useBoardApplications } from '@/hooks/useBoardApplications'
import { STATUSES } from '@/lib/applicationStatus'
import { BoardColumn } from './BoardColumn'
import { EmptyState } from './EmptyState'
import { LoadError } from './LoadError'

export function Board({ onAdd }: { onAdd: (status: ApplicationStatus) => void }) {
  const { data, error, isPending, refetch } = useBoardApplications()
  const retry = () => void refetch()

  if (isPending) return <BoardSkeleton />

  if (!data) {
    return (
      <LoadError
        title="Couldn't load your applications"
        message={error?.message ?? ''}
        onRetry={retry}
      />
    )
  }

  return (
    <div className="space-y-3">
      {error && (
        <Alert>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            Couldn't refresh your applications.
            <Button size="sm" variant="outline" onClick={retry}>
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {data.length === 0 ? (
        <EmptyState kind="none" onAdd={() => onAdd('Saved')} />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {data.length === 1 ? '1 application' : `${data.length} applications`}
          </p>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {STATUSES.map((status) => (
              <BoardColumn
                key={status}
                status={status}
                cards={data.filter((card) => card.status === status)}
              />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function BoardSkeleton() {
  return (
    <div role="status" className="flex gap-3 overflow-x-auto pb-2">
      <span className="sr-only">Loading applications…</span>
      {STATUSES.map((status) => (
        <div
          key={status}
          className="flex w-64 shrink-0 flex-col gap-2 rounded-lg bg-muted/50 p-2 xl:w-auto xl:flex-1"
        >
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      ))}
    </div>
  )
}
