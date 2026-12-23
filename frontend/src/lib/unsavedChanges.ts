/**
 * "A form on this page has unsaved changes", shared outside React's tree (spec D15).
 *
 * Log out isn't a navigation (it clears the token, and RequireAuth then removes the page), so
 * the router's blocker can't see it. Instead the edit form publishes itself here while dirty,
 * and LogoutButton asks first when something is published.
 */
import { useSyncExternalStore } from 'react'

/** The dirty form: its label for the dialog, and how Log out tells it it's being discarded. */
export type UnsavedOwner = { label: string; onDiscard: () => void }

let owner: UnsavedOwner | null = null
const listeners = new Set<() => void>()

export function setUnsavedChanges(next: UnsavedOwner | null): void {
  owner = next
  listeners.forEach((listener) => listener())
}

export function getUnsavedChanges(): UnsavedOwner | null {
  return owner
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useUnsavedChanges(): UnsavedOwner | null {
  return useSyncExternalStore(subscribe, getUnsavedChanges)
}
