import { LogOut } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { DiscardChangesDialog } from '@/components/application-detail/DiscardChangesDialog'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/hooks/useAuth'
import { clearAllDrafts } from '@/lib/drafts'
import { setUnsavedChanges, useUnsavedChanges } from '@/lib/unsavedChanges'

/**
 * Logs out (always succeeds locally, see useAuth) and goes to /login. With a dirty form open
 * it asks "Discard your changes?" first (D15): logging out isn't a navigation, so the form's
 * own blocker can't catch it. A deliberate logout also deletes every edit draft on this tab.
 */
export function LogoutButton({ className }: { className?: string }) {
  const { logout } = useAuth()
  const navigate = useNavigate()
  const unsaved = useUnsavedChanges()
  const [asking, setAsking] = useState(false)

  async function logOut() {
    clearAllDrafts() // a deliberate logout keeps nothing behind (D15b)
    await logout()
    navigate('/login', { replace: true })
  }

  function discardAndLogOut() {
    setAsking(false)
    unsaved?.onDiscard()
    setUnsavedChanges(null)
    void logOut()
  }

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className={className}
        onClick={() => (unsaved ? setAsking(true) : void logOut())}
      >
        <LogOut aria-hidden />
        Log out
      </Button>
      {unsaved && (
        <DiscardChangesDialog
          open={asking}
          label={unsaved.label}
          onKeep={() => setAsking(false)}
          onDiscard={discardAndLogOut}
        />
      )}
    </>
  )
}
