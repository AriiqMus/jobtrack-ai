/**
 * Asks before unsaved changes are lost (spec D15). While `active`:
 *   - in-app navigation that changes the page (links, the sidebar, Back) is blocked, and the
 *     caller shows the discard dialog from `blocker.state === 'blocked'`;
 *   - closing or reloading the tab gets the browser's own prompt;
 *   - Log out learns about the form through the unsavedChanges store.
 *
 * Only while a token exists: when the session ends, RequireAuth's redirect to /login must go
 * through, with no dialog.
 */
import { useCallback, useEffect } from 'react'
import { useBlocker, type Blocker, type BlockerFunction } from 'react-router'
import { getToken } from '@/api/token'
import { setUnsavedChanges } from '@/lib/unsavedChanges'

const noop = () => {}

export function useUnsavedChangesGuard({
  active,
  label,
  onDiscard = noop,
}: {
  active: boolean
  label: string
  onDiscard?: () => void
}): { blocker: Blocker } {
  const shouldBlock = useCallback<BlockerFunction>(
    ({ currentLocation, nextLocation }) =>
      active &&
      getToken() !== null &&
      (currentLocation.pathname !== nextLocation.pathname ||
        currentLocation.search !== nextLocation.search),
    [active],
  )
  const blocker = useBlocker(shouldBlock)

  useEffect(() => {
    if (!active) return
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [active])

  useEffect(() => {
    if (!active) return
    setUnsavedChanges({ label, onDiscard })
    return () => setUnsavedChanges(null)
  }, [active, label, onDiscard])

  return { blocker }
}
