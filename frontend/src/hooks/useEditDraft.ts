/**
 * Keeps the edit form's changes in a draft (lib/drafts) while the user types:
 *   - scheduleWrite(): 500 ms after the last change;
 *   - writeNow(): on Save press, before the request (a 401 answer ends the session at once);
 *   - on unmount, at once: the session ended and the page went away mid-edit;
 *   - discard(): cancels a pending write and clears the draft (Save succeeded, Discard);
 *   - markLeaving(): the form is closing on purpose, so the unmount writes nothing.
 *
 * A draft holds only the fields that differ from `original`, as form values. A field whose
 * input is half-typed (badInputFields) is left out: the browser reports it as '', and restoring
 * that '' would turn a stored date into a cleared one.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FORM_FIELDS, type ApplicationFormValues } from '@/lib/applicationForm'
import { clearDraft, writeDraft } from '@/lib/drafts'

const PAUSE_MS = 500

export type HalfTypedField = 'date_applied' | 'interview_at'

export function useEditDraft({
  userId,
  applicationId,
  original,
  getValues,
  badInputFields,
}: {
  userId: string | undefined
  applicationId: string
  original: ApplicationFormValues
  getValues: () => ApplicationFormValues
  badInputFields: () => Set<HalfTypedField>
}) {
  // The user of the session this form opened in. When the session ends, the page may render
  // once more without a user before it unmounts; the draft still belongs to this one.
  const [owner] = useState(userId)
  const latest = useRef({ getValues, badInputFields })
  useEffect(() => {
    latest.current = { getValues, badInputFields }
  })
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const leaving = useRef(false)

  const cancel = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current)
    timer.current = null
  }, [])

  const writeNow = useCallback(() => {
    cancel()
    if (!owner) return
    const values = latest.current.getValues()
    const halfTyped = latest.current.badInputFields()
    const changes: Record<string, string> = {} // form values are all strings
    for (const name of FORM_FIELDS) {
      if (halfTyped.has(name as HalfTypedField)) continue
      if (values[name] !== original[name]) changes[name] = values[name]
    }
    if (Object.keys(changes).length === 0) clearDraft(owner, applicationId)
    else
      writeDraft(owner, applicationId, {
        savedAt: new Date().toISOString(),
        changes: changes as Partial<ApplicationFormValues>,
      })
  }, [cancel, owner, applicationId, original])

  const scheduleWrite = useCallback(() => {
    cancel()
    timer.current = setTimeout(writeNow, PAUSE_MS)
  }, [cancel, writeNow])

  const discard = useCallback(() => {
    cancel()
    if (owner) clearDraft(owner, applicationId)
  }, [cancel, owner, applicationId])

  const markLeaving = useCallback(() => {
    leaving.current = true
  }, [])

  // Unmounting without markLeaving: the session ended mid-edit. Write what's there now.
  const writeOnUnmount = useRef(writeNow)
  useEffect(() => {
    writeOnUnmount.current = writeNow
  }, [writeNow])
  useEffect(
    () => () => {
      if (leaving.current) cancel()
      else writeOnUnmount.current()
    },
    [cancel],
  )

  return useMemo(
    () => ({ scheduleWrite, writeNow, discard, markLeaving }),
    [scheduleWrite, writeNow, discard, markLeaving],
  )
}
