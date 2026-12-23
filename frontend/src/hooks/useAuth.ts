/**
 * useAuth(): who is logged in, and how to log in and out. Components never touch the token
 * or the auth endpoints directly; they go through this hook.
 *
 * The current user is TanStack Query data under ['me'], loaded from GET /me, the same way
 * every later resource (applications, resumes) will be loaded. The token itself comes from
 * the token store, so this hook re-renders when it changes, in this tab or another one.
 *
 * The hook never navigates: callers decide where to go after login or logout.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useSyncExternalStore } from 'react'
import * as authApi from '@/api/auth'
import type { LoginInput, RegisterInput } from '@/api/auth'
import { ApiError } from '@/api/errors'
import { clearToken, getToken, setToken, subscribeToken } from '@/api/token'
import type { AuthResponse, User } from '@/api/types'
import { pruneDrafts } from '@/lib/drafts'

export const ME_QUERY_KEY = ['me'] as const

/**
 * - guest: no token, or the server said it's no good (401).
 * - loading: a token is stored and /me hasn't answered yet.
 * - authenticated: /me answered with the user.
 * - error: a token is stored but /me failed some other way (API down, 500). The token is kept:
 *   it may be perfectly valid, so the UI offers a retry instead of the login form.
 */
export type AuthStatus = 'loading' | 'authenticated' | 'guest' | 'error'

export function useAuth() {
  const queryClient = useQueryClient()
  const token = useSyncExternalStore(subscribeToken, getToken)

  const me = useQuery({
    queryKey: ME_QUERY_KEY,
    queryFn: authApi.getMe,
    enabled: token !== null, // no token, no request
    retry: false, // a 401 won't fix itself; the error state has its own Retry button
    staleTime: Infinity, // the user changes only through this app, which updates the cache
  })

  const status = statusOf(token, me.data, me.error)
  const userId = status === 'authenticated' ? me.data?.id : undefined

  // Edit drafts left by anyone else on this tab are deleted as soon as the user is known, so
  // a different user never sees them (spec D15b).
  useEffect(() => {
    if (userId) pruneDrafts(userId)
  }, [userId])

  /** Login and register both end the same way: remember the user, then the token. */
  const startSession = useCallback(
    ({ user, token }: AuthResponse): User => {
      // Both happen before React re-renders. By then the query is enabled (there's a token)
      // and already has the user (never stale), so it doesn't call /me again.
      queryClient.setQueryData(ME_QUERY_KEY, user)
      setToken(token)
      return user
    },
    [queryClient],
  )

  const login = useCallback(
    async (input: LoginInput) => startSession(await authApi.login(input)),
    [startSession],
  )

  const register = useCallback(
    async (input: RegisterInput) => startSession(await authApi.register(input)),
    [startSession],
  )

  const logout = useCallback(async () => {
    try {
      await authApi.logout() // revoke the token on the server
    } catch {
      // Logging out must always work locally, even if the server is down or the token
      // already expired. The server-side token then just expires on its own.
    } finally {
      clearToken()
      queryClient.removeQueries() // drop every cached response that belonged to this user
    }
  }, [queryClient])

  const retry = useCallback(() => {
    void me.refetch()
  }, [me])

  return {
    status,
    user: status === 'authenticated' ? me.data : undefined,
    login,
    register,
    logout,
    retry,
  }
}

function statusOf(token: string | null, user: User | undefined, error: Error | null): AuthStatus {
  if (token === null) return 'guest'
  if (user) return 'authenticated'
  if (error) return error instanceof ApiError && error.status === 401 ? 'guest' : 'error'
  return 'loading'
}
