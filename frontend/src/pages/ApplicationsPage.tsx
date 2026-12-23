/**
 * /applications: the board (default) or, with ?view=table, the table (spec §10 pages 5 and 6).
 * Any other ?view value means the board, so an odd URL still shows something useful.
 */
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import type { ApplicationStatus } from '@/api/types'
import { ApplicationsTable } from '@/components/applications/ApplicationsTable'
import { Board } from '@/components/applications/Board'
import { QuickAddDialog } from '@/components/applications/QuickAddDialog'
import { ViewTabs } from '@/components/applications/ViewTabs'
import { Button } from '@/components/ui/button'

export function ApplicationsPage() {
  const [searchParams] = useSearchParams()
  const view = searchParams.get('view') === 'table' ? 'table' : 'board'

  // The quick-add dialog, and the status it starts with: Saved from the header and the empty
  // state, or the column's own status from a column's "+ Add".
  const [quickAdd, setQuickAdd] = useState<{ open: boolean; status: ApplicationStatus }>({
    open: false,
    status: 'Saved',
  })
  const openQuickAdd = (status: ApplicationStatus) => setQuickAdd({ open: true, status })

  return (
    <main className="space-y-4 p-4 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Applications</h1>
        <Button onClick={() => openQuickAdd('Saved')}>Add application</Button>
      </div>

      <ViewTabs view={view} />

      {view === 'board' ? (
        <Board onAdd={openQuickAdd} />
      ) : (
        <ApplicationsTable onAdd={() => openQuickAdd('Saved')} />
      )}

      <QuickAddDialog
        open={quickAdd.open}
        onOpenChange={(open) => setQuickAdd((current) => ({ ...current, open }))}
        defaultStatus={quickAdd.status}
      />
    </main>
  )
}
