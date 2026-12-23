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
 *
 * A draft left by a session that ended mid-edit (D15b) is offered at the top: Restore opens
 * the form with it, Discard deletes it. Until then Edit and the "+ Add …" prompts wait, so
 * the draft can't be silently replaced by a fresh edit.
 */
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { MoreHorizontal } from 'lucide-react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { toListItem } from '@/api/applications'
import { ApiError } from '@/api/errors'
import { applicationKeys } from '@/api/queryKeys'
import { DeleteApplicationDialog } from '@/components/application-detail/DeleteApplicationDialog'
import { DetailHeader } from '@/components/application-detail/DetailHeader'
import { DetailSections, type AddableField } from '@/components/application-detail/DetailSections'
import { DetailStatusMenu } from '@/components/application-detail/DetailStatusMenu'
import { DraftNotice } from '@/components/application-detail/DraftNotice'
import { EditForm } from '@/components/application-detail/EditForm'
import { StatusHistory } from '@/components/application-detail/StatusHistory'
import { LoadError } from '@/components/applications/LoadError'
import { MoveErrorBanner } from '@/components/applications/MoveErrorBanner'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { useApplication } from '@/hooks/useApplication'
import { useAuth } from '@/hooks/useAuth'
import { useDeleteApplication } from '@/hooks/useDeleteApplication'
import { useMoveApplication, usePendingMoveIds } from '@/hooks/useMoveApplication'
import type { ApplicationFormValues } from '@/lib/applicationForm'
import { backTarget, type DetailState } from '@/lib/backTarget'
import { clearDraft, readDraft } from '@/lib/drafts'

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
  // Deleted here: the query stops at once and the page keeps showing the application until
  // the navigation away, with no refetch, skeleton or "doesn't exist" in between.
  const [deleted, setDeleted] = useState(false)
  const query = useApplication(id, { enabled: !gone && !deleted })
  const statusSaving = usePendingMoveIds().has(id)
  const back = backTarget(location.state)

  const userId = useAuth().user?.id
  const [draft, setDraft] = useState(() => (userId ? readDraft(userId, id) : null))
  const discardDraft = () => {
    if (userId) clearDraft(userId, id)
    setDraft(null)
  }

  const [deleteOpen, setDeleteOpen] = useState(false)
  const remove = useDeleteApplication(id, {
    onDeleted: () => {
      setDeleted(true)
      discardDraft() // nothing left to restore it into
    },
  })
  const confirmDelete = () =>
    remove.mutate(undefined, { onSuccess: () => void navigate(back.to, { replace: true }) })

  // null in view mode; in edit mode, the field to focus (if a "+ Add …" prompt opened it) or
  // the draft being restored.
  const [editing, setEditing] = useState<{
    focus?: AddableField
    restore?: Partial<ApplicationFormValues>
  } | null>(() => ((location.state as DetailState | null)?.edit ? {} : null))

  // Use the edit flag once: a refresh then shows the view, and `from` stays for Back.
  useEffect(() => {
    const state = location.state as DetailState | null
    if (!state?.edit) return
    void navigate(`${location.pathname}${location.search}`, {
      replace: true,
      state: state.from ? { from: state.from } : null,
    })
  }, [location, navigate])

  // After a delete, or a Save that found the application gone, the cached detail stays until
  // the page closes (removing it now would make the page flash or the query rebuild it), and
  // is dropped then.
  const dropOnClose = useRef(false)
  useEffect(() => {
    dropOnClose.current = savedGone || deleted
  }, [savedGone, deleted])
  useEffect(
    () => () => {
      if (dropOnClose.current) qc.removeQueries({ queryKey: applicationKeys.detail(id) })
    },
    [qc, id],
  )

  // Gone (deleted elsewhere, or never existed): a draft for it could never be restored.
  const notFound = gone || (query.error instanceof ApiError && query.error.status === 404)
  useEffect(() => {
    if (notFound && userId) clearDraft(userId, id)
  }, [notFound, userId, id])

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
        back={back}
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
              <Button
                variant="outline"
                disabled={statusSaving || draft !== null}
                onClick={() => setEditing({})}
              >
                Edit
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="More actions"
                  disabled={editing !== null}
                >
                  <MoreHorizontal aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem variant="destructive" onSelect={() => setDeleteOpen(true)}>
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />
      {editing !== null && (
        <p className="-mt-3 text-sm text-muted-foreground">
          Status isn't edited here. Use the status menu after saving.
        </p>
      )}
      {draft && editing === null && (
        <DraftNotice
          savedAt={draft.savedAt}
          onRestore={() => {
            setEditing({ restore: draft.changes })
            setDraft(null)
          }}
          onDiscard={discardDraft}
        />
      )}
      {moveError && <MoveErrorBanner error={moveError} onDismiss={dismissError} />}
      <DeleteApplicationDialog
        open={deleteOpen}
        onOpenChange={(open) => {
          setDeleteOpen(open)
          if (!open) remove.reset() // a closed dialog forgets its last error
        }}
        label={`${app.company}, ${app.job_title}`}
        deleting={remove.isPending || deleted}
        error={remove.error?.message ?? null}
        onConfirm={confirmDelete}
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="min-w-0 space-y-4">
          {editing ? (
            <EditForm
              app={app}
              userId={userId}
              restore={editing.restore}
              focusField={editing.focus}
              onDone={() => setEditing(null)}
              onGone={() => setSavedGone(true)}
            />
          ) : (
            <DetailSections
              app={app}
              onAdd={(field) => setEditing({ focus: field })}
              addDisabled={draft !== null}
            />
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
