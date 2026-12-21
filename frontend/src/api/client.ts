/**
 * The one way the app talks to the API. Every request goes through apiFetch(), which:
 *   - sends and accepts JSON, and adds "Authorization: Bearer <token>" when logged in;
 *   - turns every failure into an ApiError (see errors.ts), including "no response at all";
 *   - ends the session when an *authenticated* request gets a 401 (token expired or revoked).
 */
import { ApiError } from './errors'
import { clearToken, getToken } from './token'

export const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:8000/api/v1'

const NETWORK_MESSAGE = "Can't reach the server. Check your connection and try again."
const GENERIC_MESSAGE = 'Something went wrong. Please try again.'

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'

// Set by <AuthEvents>, which drops the cached data of the session that just ended.
// Called after the token is cleared.
let unauthorizedHandler: (() => void) | null = null

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler
}

export async function apiFetch<T>(
  path: string,
  { method = 'GET', body }: { method?: Method; body?: unknown } = {},
): Promise<T> {
  const token = getToken()
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`

  let response: Response
  try {
    response = await fetch(API_URL + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    // fetch() only rejects when there's no HTTP response: server down, offline, CORS refused.
    throw new ApiError(0, 'network_error', NETWORK_MESSAGE)
  }

  if (response.ok) {
    return (response.status === 204 ? undefined : await response.json()) as T
  }

  const error = await toApiError(response)

  // A 401 means "your token is no good" only if we sent one. Without a token (a wrong
  // password at login) it's an ordinary error for the form to show.
  // The getToken() check skips a late 401 for an old token after the user logged in again.
  if (response.status === 401 && token && getToken() === token) {
    clearToken('expired') // RequireAuth sends the user to /login with this reason
    unauthorizedHandler?.()
  }

  throw error
}

/** Reads the §8.2 error body; anything else (an HTML proxy page, no body) gets a generic error. */
async function toApiError(response: Response): Promise<ApiError> {
  const body: unknown = await response.json().catch(() => null)

  if (isErrorBody(body)) {
    const { code, message, fields } = body.error
    return new ApiError(response.status, code, message || GENERIC_MESSAGE, fields)
  }

  return new ApiError(response.status, 'http_error', GENERIC_MESSAGE)
}

type ErrorBody = {
  error: { code: string; message: string; fields?: Record<string, string[]> }
}

function isErrorBody(body: unknown): body is ErrorBody {
  if (typeof body !== 'object' || body === null || !('error' in body)) return false
  const error = (body as { error: unknown }).error
  return (
    typeof error === 'object' &&
    error !== null &&
    typeof (error as { code?: unknown }).code === 'string'
  )
}
