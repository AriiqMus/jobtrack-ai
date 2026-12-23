import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card'

/**
 * Shown instead of the board or table when their data failed to load and there's nothing
 * cached to show. Retry runs the query again.
 */
export function LoadError({
  title,
  message,
  onRetry,
}: {
  title: string
  message: string
  onRetry: () => void
}) {
  return (
    <Card className="mx-auto w-full max-w-md" role="alert">
      <CardHeader>
        <h2 className="text-base font-medium">{title}</h2>
      </CardHeader>
      <CardContent className="text-muted-foreground">{message}</CardContent>
      <CardFooter>
        <Button onClick={onRetry}>Retry</Button>
      </CardFooter>
    </Card>
  )
}
