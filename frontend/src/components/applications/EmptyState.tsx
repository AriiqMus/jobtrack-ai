import { Button } from '@/components/ui/button'

/**
 * What to show when there's nothing to list (spec §10: "empty states with a clear next action").
 *   - 'none': the user has no applications at all → add the first one.
 *   - 'no-matches': the table's filters found nothing → clear them.
 */
export function EmptyState({
  kind,
  onAdd,
  onClear,
}: {
  kind: 'none' | 'no-matches'
  onAdd?: () => void
  onClear?: () => void
}) {
  const none = kind === 'none'

  return (
    <div className="mx-auto max-w-md rounded-lg border border-dashed p-10 text-center">
      <h2 className="text-base font-semibold">{none ? 'No applications yet' : 'No matches'}</h2>
      <p className="mt-1 mb-4 text-muted-foreground">
        {none
          ? 'Add your first one to start tracking.'
          : 'Nothing matches these filters. Try a different search or clear them.'}
      </p>
      {none && onAdd && <Button onClick={onAdd}>Add application</Button>}
      {!none && onClear && (
        <Button variant="outline" onClick={onClear}>
          Clear filters
        </Button>
      )}
    </div>
  )
}
