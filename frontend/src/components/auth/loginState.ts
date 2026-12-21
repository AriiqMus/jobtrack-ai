/**
 * What other parts of the app pass to /login through the router's location.state:
 *   - from: the page to return to after logging in (path + query string).
 *   - reason: why you're here, so the login page can say so.
 */
export type LoginState = {
  from?: { pathname: string; search: string }
  reason?: 'expired' | 'password-reset'
}
