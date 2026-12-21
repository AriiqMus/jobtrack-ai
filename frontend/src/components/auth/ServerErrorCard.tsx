import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card'

/**
 * Shown when a token is stored but GET /me failed for a reason other than 401 (API down,
 * offline, 500). The token may still be valid, so we offer a retry, not the login form.
 */
export function ServerErrorCard({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex min-h-svh items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <h2 className="text-base font-medium">Can't reach the server.</h2>
        </CardHeader>
        <CardContent className="text-muted-foreground">
          We couldn't load your account. Check your connection and try again.
        </CardContent>
        <CardFooter>
          <Button onClick={onRetry}>Retry</Button>
        </CardFooter>
      </Card>
    </div>
  )
}
