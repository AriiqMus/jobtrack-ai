/**
 * Where the detail page's Back link goes (spec D18): back to the board, or to the table with
 * the exact filters, sort and page it was opened from. Every way into /applications/:id passes
 * `state: fromHere(location)`; React Router keeps that state with the history entry, so it
 * survives a reload but never shows in the URL.
 */

/** The navigation state of a detail page. `edit` opens it in edit mode (Task 6). */
export type DetailState = { from?: { pathname: string; search: string }; edit?: boolean }

export function fromHere(location: { pathname: string; search: string }): DetailState {
  return { from: { pathname: location.pathname, search: location.search } }
}

const BOARD = { to: '/applications', label: '← Back to board' } as const

/**
 * The Back link's target and label. State comes from history and could be anything (an old
 * version of the app, a hand-edited entry), so an unknown shape, or a path that isn't a page
 * of this app, falls back to the board.
 */
export function backTarget(state: unknown): {
  to: string
  label: '← Back to board' | '← Back to table'
} {
  const from = (state as DetailState | null | undefined)?.from
  if (
    typeof from !== 'object' ||
    from === null ||
    typeof from.pathname !== 'string' ||
    typeof from.search !== 'string' ||
    from.pathname !== '/applications'
  ) {
    return BOARD
  }
  const isTable = new URLSearchParams(from.search).get('view') === 'table'
  return isTable ? { to: `${from.pathname}${from.search}`, label: '← Back to table' } : BOARD
}
