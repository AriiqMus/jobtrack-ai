import { CircleAlert } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'

/**
 * A form-level error (wrong password, rate limit, server unreachable), shown above the submit
 * button. Renders nothing without a message. Alert has role="alert", so screen readers
 * announce it as soon as it appears.
 */
export function FormAlert({ message }: { message: string | null }) {
  if (!message) return null

  return (
    <Alert variant="destructive">
      <CircleAlert aria-hidden />
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  )
}
