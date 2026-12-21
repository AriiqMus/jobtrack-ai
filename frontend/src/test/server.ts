// The fake API every test talks to. MSW intercepts fetch() inside Node, so tests exercise the
// real API client against canned responses without a running Laravel server.
// Each test adds its own handlers with server.use(...); they're reset after every test.
import { setupServer } from 'msw/node'

/** The API base the app uses when VITE_API_URL is unset (it is unset in tests). */
const TEST_API_URL = 'http://localhost:8000/api/v1'

export const server = setupServer()

/** Full URL of an API path, for MSW handlers: apiUrl('/me'). */
export function apiUrl(path: string): string {
  return TEST_API_URL + path
}
