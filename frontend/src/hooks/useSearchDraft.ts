import { useCallback, useEffect, useRef, useState } from 'react'
import { SEARCH_MAX, type TableParams } from '@/lib/applicationFilters'

export const SEARCH_DELAY_MS = 300

/** What the URL would hold for this text: trimmed and at most SEARCH_MAX, as parseTableParams reads it. */
const normalise = (text: string) => text.trim().slice(0, SEARCH_MAX).trim()

export type SearchDraft = {
  /** What's in the search box. */
  value: string
  /** Call on every keystroke; the URL is written SEARCH_DELAY_MS after the last one. */
  onChange: (text: string) => void
  /** Empties the box and drops a pending write. Call before Clear filters resets the URL. */
  clear: () => void
}

/**
 * The search box's own text, written to the URL after a pause (spec D10).
 *
 * The box keeps what was typed, even a trailing space, and only takes the URL's value when the
 * URL changes to something else (Back, a link, Clear filters). The pending write is a timer in
 * a ref; the write itself goes through the merging `update`, so changing another filter during
 * the pause keeps both.
 */
export function useSearchDraft(
  urlSearch: string | undefined,
  update: (next: Partial<TableParams>) => void,
): SearchDraft {
  const [value, setValue] = useState(urlSearch ?? '')
  const [seenUrl, setSeenUrl] = useState(urlSearch)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  // The URL changed: take its value, unless it's what the box already says.
  // (Adjusting state while rendering, instead of in an effect: React re-renders at once.)
  if (urlSearch !== seenUrl) {
    setSeenUrl(urlSearch)
    if ((urlSearch ?? '') !== normalise(value)) setValue(urlSearch ?? '')
  }

  const cancel = () => clearTimeout(timer.current)
  useEffect(() => cancel, []) // no write after the table has gone

  const onChange = useCallback(
    (text: string) => {
      setValue(text)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => {
        update({ search: normalise(text) || undefined })
      }, SEARCH_DELAY_MS)
    },
    [update],
  )

  const clear = useCallback(() => {
    clearTimeout(timer.current)
    setValue('')
  }, [])

  return { value, onChange, clear }
}
