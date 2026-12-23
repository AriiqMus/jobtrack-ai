/**
 * The applications table (spec D11–D14, D16): server-side sorting and paging, with its state
 * in the URL. It shows exactly one of: skeleton rows, an error card, the empty state, "no
 * matches", "no applications on this page", or the table with its pager.
 */
import type { MouseEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import type { ApplicationListItem } from '@/api/types'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { hasFilters, useApplicationsTable, useTableParams } from '@/hooks/useApplicationsTable'
import { useSearchDraft } from '@/hooks/useSearchDraft'
import type { TableParams } from '@/lib/applicationFilters'
import { fromHere } from '@/lib/backTarget'
import { formatDate, formatDateOnly } from '@/lib/dates'
import { cn } from '@/lib/utils'
import { EmptyState } from './EmptyState'
import { LoadError } from './LoadError'
import { SortHeader } from './SortHeader'
import { StatusBadge } from './StatusBadge'
import { TableFilters } from './TableFilters'
import { TablePager } from './TablePager'

const EMPTY = '—'

export function ApplicationsTable({ onAdd }: { onAdd: () => void }) {
  const [params, update] = useTableParams()
  const search = useSearchDraft(params.search, update)

  // Both Clear filters buttons (the filter bar's and "No matches") come here. The pending
  // search write is dropped first, so it can't bring the search back afterwards. The sort stays.
  const clearFilters = () => {
    search.clear()
    update({
      search: undefined,
      status: undefined,
      source: undefined,
      date_from: undefined,
      date_to: undefined,
    })
  }

  return (
    <div className="space-y-4">
      <TableFilters params={params} update={update} search={search} onClear={clearFilters} />
      <TableBodyFor params={params} update={update} onAdd={onAdd} onClear={clearFilters} />
    </div>
  )
}

/** Exactly one of: skeleton rows, an error card, an empty state, or the table with its pager. */
function TableBodyFor({
  params,
  update,
  onAdd,
  onClear,
}: {
  params: TableParams
  update: (next: Partial<TableParams>) => void
  onAdd: () => void
  onClear: () => void
}) {
  const { data, error, isPending, isPlaceholderData, refetch } = useApplicationsTable(params)
  const navigate = useNavigate()
  const location = useLocation()

  // A click on the company link is the link's alone: Ctrl-click and middle-click then only
  // open a new tab, and this tab stays where it is.
  const openRow = (event: MouseEvent, card: ApplicationListItem) => {
    if ((event.target as Element).closest('a')) return
    void navigate(`/applications/${card.id}`, { state: fromHere(location) })
  }

  if (isPending) return <TableSkeleton />

  if (!data) {
    return (
      <LoadError
        title="Couldn't load your applications"
        message={error?.message ?? ''}
        onRetry={() => void refetch()}
      />
    )
  }

  const { meta } = data

  if (meta.total === 0) {
    return hasFilters(params) ? (
      <EmptyState kind="no-matches" onClear={onClear} />
    ) : (
      <EmptyState kind="none" onAdd={onAdd} />
    )
  }

  if (data.data.length === 0) {
    // An old bookmark or link pointing past the last page.
    return (
      <div className="mx-auto max-w-md rounded-lg border border-dashed p-10 text-center">
        <h2 className="mb-4 text-base font-semibold">No applications on this page</h2>
        <Button variant="outline" onClick={() => update({ page: 1 })}>
          Go to page 1
        </Button>
      </div>
    )
  }

  const sort = {
    ordering: params.ordering,
    onSort: (ordering: typeof params.ordering) => update({ ordering }),
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {meta.total === 1 ? '1 application' : `${meta.total} applications`}
      </p>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <SortHeader label="Company" field="company" {...sort} />
              <SortHeader label="Job title" field="job_title" {...sort} />
              <TableHead>Status</TableHead>
              <TableHead>Source</TableHead>
              <TableHead>Location</TableHead>
              <SortHeader label="Date applied" field="date_applied" {...sort} />
              <SortHeader label="Last updated" field="updated_at" {...sort} />
            </TableRow>
          </TableHeader>
          <TableBody className={cn(isPlaceholderData && 'opacity-60')}>
            {data.data.map((card) => (
              <TableRow
                key={card.id}
                className="cursor-pointer"
                onClick={(event) => openRow(event, card)}
              >
                <TableCell className="font-medium">
                  <Link
                    to={`/applications/${card.id}`}
                    state={fromHere(location)}
                    className="hover:underline"
                  >
                    {card.company}
                  </Link>
                </TableCell>
                <TableCell>{card.job_title}</TableCell>
                <TableCell>
                  <StatusBadge status={card.status} />
                </TableCell>
                <TableCell>{card.source ?? EMPTY}</TableCell>
                <TableCell>{card.location ?? EMPTY}</TableCell>
                <TableCell>
                  {card.date_applied ? formatDateOnly(card.date_applied) : EMPTY}
                </TableCell>
                <TableCell>{formatDate(card.updated_at)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <TablePager meta={meta} onPage={(page) => update({ page })} />
    </div>
  )
}

function TableSkeleton() {
  return (
    <div role="status" className="space-y-2">
      <span className="sr-only">Loading applications…</span>
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-10" />
      ))}
    </div>
  )
}
