/**
 * Edit drafts (spec D15b): the changed fields of an open edit form, kept in sessionStorage so
 * they survive the session ending (a 401, a logout in another tab) and can be offered back.
 *
 * One key per user and application: jobtrack.draft.{userId}.{applicationId}. sessionStorage
 * belongs to this tab only and is gone when the tab closes.
 *
 * Storage can fail (full, blocked, private mode): every call here is silent on failure, so a
 * broken storage costs the draft, never the editing.
 */
import type { ApplicationFormValues } from './applicationForm'

export type Draft = { savedAt: string; changes: Partial<ApplicationFormValues> }

const PREFIX = 'jobtrack.draft.'

export function draftKey(userId: string, applicationId: string): string {
  return `${PREFIX}${userId}.${applicationId}`
}

export function readDraft(userId: string, applicationId: string): Draft | null {
  const key = draftKey(userId, applicationId)
  try {
    const raw = sessionStorage.getItem(key)
    if (raw === null) return null
    const draft = JSON.parse(raw) as Draft
    if (typeof draft?.savedAt !== 'string' || typeof draft.changes !== 'object') {
      throw new Error('not a draft')
    }
    return draft
  } catch {
    remove(key) // unreadable: it can never be restored, so it goes
    return null
  }
}

export function writeDraft(userId: string, applicationId: string, draft: Draft): void {
  try {
    sessionStorage.setItem(draftKey(userId, applicationId), JSON.stringify(draft))
  } catch {
    // no draft this time; editing carries on
  }
}

export function clearDraft(userId: string, applicationId: string): void {
  remove(draftKey(userId, applicationId))
}

/** Every draft, whoever's: a deliberate logout. */
export function clearAllDrafts(): void {
  removeWhere(() => true)
}

/** Drafts of anyone but `userId`: a different user logged in on this tab never sees them. */
export function pruneDrafts(userId: string): void {
  const own = `${PREFIX}${userId}.`
  removeWhere((key) => !key.startsWith(own))
}

function removeWhere(matches: (key: string) => boolean): void {
  try {
    const keys: string[] = []
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i)
      if (key?.startsWith(PREFIX) && matches(key)) keys.push(key)
    }
    keys.forEach(remove)
  } catch {
    // nothing to prune that we can reach
  }
}

function remove(key: string): void {
  try {
    sessionStorage.removeItem(key)
  } catch {
    // ignore
  }
}
