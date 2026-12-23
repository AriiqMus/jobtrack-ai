import type { ApplicationStatus } from '@/api/types'
import { Badge } from '@/components/ui/badge'
import { STATUS_STYLES } from '@/lib/applicationStatus'
import { cn } from '@/lib/utils'

/** A status label in its colour (spec §10). Shared with the detail page in spec B. */
export function StatusBadge({ status }: { status: ApplicationStatus }) {
  return <Badge className={cn('border-transparent', STATUS_STYLES[status].badge)}>{status}</Badge>
}
