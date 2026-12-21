import { LogOut } from 'lucide-react'
import { useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/hooks/useAuth'

/** Logs out (always succeeds locally, see useAuth) and goes to /login. */
export function LogoutButton({ className }: { className?: string }) {
  const { logout } = useAuth()
  const navigate = useNavigate()

  async function handleClick() {
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <Button variant="ghost" size="sm" className={className} onClick={handleClick}>
      <LogOut aria-hidden />
      Log out
    </Button>
  )
}
