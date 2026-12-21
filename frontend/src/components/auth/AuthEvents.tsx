/**
 * Renders nothing. Clears cached data when a session ends outside React's normal flow:
 *
 * 1. An API call got a 401 for our token (expired or revoked). The API client has already
 *    cleared the token (with reason 'expired') and calls the handler registered here.
 * 2. Another tab changed the token: logged out, cleared storage, or logged in as someone else.
 *    The browser tells us with a 'storage' event.
 *
 * It doesn't navigate. Clearing the token makes useAuth report 'guest', and RequireAuth is the
 * one place that then redirects to /login. Two components redirecting at once raced, and the
 * later one overwrote the "session expired" message.
 */
import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { setUnauthorizedHandler } from '@/api/client'
import { getToken, TOKEN_KEY } from '@/api/token'

export function AuthEvents() {
  const queryClient = useQueryClient()

  useEffect(() => {
    // Nothing cached for the old session may survive into the next one.
    setUnauthorizedHandler(() => queryClient.removeQueries())
    return () => setUnauthorizedHandler(null)
  }, [queryClient])

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      // key null: the other tab cleared all of localStorage.
      if (event.key !== TOKEN_KEY && event.key !== null) return

      if (getToken() === null) {
        queryClient.removeQueries()
      } else {
        // Possibly a different user. Empty the whole cache, not just ['me'], so none of the
        // previous user's data can show under the new user's name; what's on screen
        // (including /me) refetches with the new token.
        void queryClient.resetQueries()
      }
    }

    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [queryClient])

  return null
}
