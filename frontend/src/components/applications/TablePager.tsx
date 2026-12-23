import type { Paginated } from '@/api/types'
import { Button } from '@/components/ui/button'

/** "Showing 21–40 of 42" with Previous and Next, disabled at the ends. */
export function TablePager({
  meta,
  onPage,
}: {
  meta: Paginated<unknown>['meta']
  onPage: (page: number) => void
}) {
  const { current_page: page, last_page: lastPage, from, to, total } = meta

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span className="text-muted-foreground">
        Showing {from}–{to} of {total}
      </span>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= lastPage}
          onClick={() => onPage(page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  )
}
