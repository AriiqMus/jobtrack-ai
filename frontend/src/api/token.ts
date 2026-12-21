/**
 * Where the API token lives: localStorage, so a refresh or a new tab stays logged in
 * (ADR 0008). This is the only module that touches localStorage.
 *
 * It's also a tiny store that React can subscribe to (useSyncExternalStore), so components
 * re-render when the token changes, whether in this tab or another one.
 */

export const TOKEN_KEY = 'jobtrack.token'

const listeners = new Set<() => void>()

function notify(): void {
  listeners.forEach((listener) => listener())
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token)
  notify()
}

export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY)
  notify()
}

/**
 * Calls `listener` whenever the token changes. Returns a function that stops listening.
 *
 * Changes made in this tab notify directly (setToken/clearToken above). Changes made in
 * another tab arrive as the browser's 'storage' event, which only fires in the *other* tabs,
 * and which it fires on removeItem() and clear() too.
 */
export function subscribeToken(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    // key is null when the other tab cleared all of localStorage (e.g. "Clear site data").
    if (event.key === TOKEN_KEY || event.key === null) listener()
  }

  listeners.add(listener)
  window.addEventListener('storage', onStorage)

  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}
