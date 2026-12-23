import type { ApplicationListItem, ApplicationStatus } from '@/api/types'
import { STATUS_STYLES } from '@/lib/applicationStatus'
import { cn } from '@/lib/utils'
import { ApplicationCard } from './ApplicationCard'

/**
 * One status column. It's a <section> named after its status, so screen readers announce it
 * as a region ("Interview, region") and tests can find it by name.
 */
export function BoardColumn({
  status,
  cards,
}: {
  status: ApplicationStatus
  cards: ApplicationListItem[]
}) {
  return (
    <section
      aria-label={status}
      className="flex w-64 shrink-0 flex-col gap-2 rounded-lg bg-muted/50 p-2 xl:w-auto xl:min-w-0 xl:flex-1"
    >
      <h2 className="flex items-center gap-2 px-1 text-sm font-semibold">
        <span aria-hidden className={cn('size-2 rounded-full', STATUS_STYLES[status].dot)} />
        {status}
        <span className="font-normal text-muted-foreground">{cards.length}</span>
      </h2>
      {cards.map((card) => (
        <ApplicationCard key={card.id} card={card} />
      ))}
    </section>
  )
}
