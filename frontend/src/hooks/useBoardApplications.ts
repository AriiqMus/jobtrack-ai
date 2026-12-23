/**
 * The board's data: every one of the user's applications, newest created first (spec D4).
 *
 * The API returns at most 100 per page, so this asks for page 1, reads how many pages there
 * are, and asks for the rest at once. It's all or nothing: if any page fails, the whole query
 * fails and nothing partial is cached, because a board missing some cards would look complete
 * and be wrong.
 */
import { useQuery } from '@tanstack/react-query'
import { listApplications } from '@/api/applications'
import type { ApiError } from '@/api/errors'
import { applicationKeys } from '@/api/queryKeys'
import type { ApplicationListItem } from '@/api/types'

/**
 * created_at, not updated_at: a move changes updated_at, and sorting by it would make a moved
 * card jump to the top of its new column.
 */
const BOARD_PARAMS = { ordering: '-created_at', per_page: 100 } as const

export async function fetchAllApplications(): Promise<ApplicationListItem[]> {
  const first = await listApplications({ ...BOARD_PARAMS, page: 1 })

  const otherPages = await Promise.all(
    Array.from({ length: first.meta.last_page - 1 }, (_, i) =>
      listApplications({ ...BOARD_PARAMS, page: i + 2 }),
    ),
  )

  // An application created elsewhere while the pages load pushes every row down one, so the
  // last row of a page comes back as the first row of the next. Keep the first copy.
  const seen = new Set<string>()
  return [first, ...otherPages]
    .flatMap((page) => page.data)
    .filter((app) => {
      if (seen.has(app.id)) return false
      seen.add(app.id)
      return true
    })
}

export function useBoardApplications() {
  return useQuery<ApplicationListItem[], ApiError>({
    queryKey: applicationKeys.board,
    queryFn: fetchAllApplications,
    // A refetch on returning to the tab could land while a move is saving and briefly show
    // that card's old status. The board refreshes on opening the page, on Retry, and after
    // moves and quick-adds settle (useMoveApplication, useCreateApplication).
    refetchOnWindowFocus: false,
  })
}
