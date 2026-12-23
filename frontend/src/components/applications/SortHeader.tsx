import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { TableHead } from '@/components/ui/table'
import type { Ordering, ORDERING_FIELDS } from '@/lib/applicationFilters'

type Field = (typeof ORDERING_FIELDS)[number]

/**
 * A sortable column header. A new column sorts ascending; clicking the sorted column flips it.
 * The current sort is shown with an arrow and announced through aria-sort.
 */
export function SortHeader({
  label,
  field,
  ordering,
  onSort,
}: {
  label: string
  field: Field
  ordering: Ordering
  onSort: (ordering: Ordering) => void
}) {
  const direction =
    ordering === field ? 'ascending' : ordering === `-${field}` ? 'descending' : undefined
  const Icon =
    direction === 'ascending' ? ArrowUp : direction === 'descending' ? ArrowDown : ArrowUpDown

  return (
    <TableHead aria-sort={direction}>
      <button
        type="button"
        onClick={() => onSort(direction === 'ascending' ? `-${field}` : field)}
        className="inline-flex items-center gap-1 font-medium hover:text-foreground"
      >
        {label}
        <Icon aria-hidden className="size-3.5 text-muted-foreground" />
      </button>
    </TableHead>
  )
}
