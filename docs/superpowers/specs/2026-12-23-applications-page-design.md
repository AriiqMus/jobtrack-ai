# Feature 5: Applications page (board and table) — design

Date: 2026-12-23 · Status: Approved · Spec reference: *JobTrack AI — Project Documentation*, M2, FR-05, FR-07, FR-08, US-02, US-03, §10 (pages 5 and 6, design guidelines), Week 4

## Objective and the problem it solves

Feature 4 gave us the applications API, but the browser still shows "coming soon" at `/applications`. This feature is the page where a person sees and moves their job search: a Kanban board (one column per status, drag a card to change its status, US-03) and a sortable, filterable table. A quick-add dialog records a new application in under a minute (US-02).

Week 4 is split into two specs. This is **spec A**. **Spec B** is the detail page `/applications/:id`: the full add/edit form, status timeline, notes, interview date and delete.

**Done means:** against the real API (native and Docker), with the seeded demo user: the board shows every application in the right column, dragging a card or using "Move to…" changes its status and survives a refresh, a failed move puts the card back with a message, the table sorts, searches, filters and pages correctly, filters survive a refresh, and quick-add creates an application that appears on both views. Vitest covers each behaviour in "Tests", and CI stays green (oxlint, Prettier, `tsc`, Vitest, build, `npm audit`).

## Goals

- `/applications`: the board, the default view.
- `/applications?view=table`: the table, with search, filters, sorting and paging.
- A quick-add dialog (company, job title, status), opened from the page header and from each board column.
- A "Move to…" menu on each card that does the same thing as dragging.
- Empty, loading and error states for both views.
- `/applications/:id`: a placeholder page, so clicking a card or row works now and spec B fills it in.

## Non-goals

- **Everything in spec B:** the full form (location, URL, source, salary, dates, job description, notes, interview date), editing, the timeline and delete.
- **Filters and search on the board.** In this version they are for the table only (your decision). The board always shows every application.
- **Reordering cards within a column.** The API stores no order within a status, so an order would be lost on refresh. Cards move between columns only.
- **Bulk actions, CSV export, saved filters, live updates from other tabs or devices.**
- **Playwright end-to-end tests** (Weeks 10–11).

## Anti-goals

- **A partial board.** If any page of applications fails to load, the board shows an error with Retry and no columns at all. A board that silently lacks some cards would look complete and be wrong.
- **A failed move that undoes someone else's move.** Rolling back card A must never touch card B.
- **A card that jumps around after a move**, apart from changing column.
- **Two status changes racing on one card.** A card can't be moved again until its save finishes.
- **Rendering API text as HTML** (spec §12.2). Company names and titles are plain text.

## Approaches considered

| Option | Trade-off | Chosen? |
|---|---|---|
| **A. The board loads every application into one cached list; the table asks the server for one page at a time** | Each view gets its data the way it needs it; the table reuses Feature 4's tested filtering, sorting and paging; a move updates one list. With more than 100 applications the board makes more than one request, which is fine at 30–200 | **Yes** |
| B. Six board queries, one per status (`?status=X&per_page=100`) | No paging loop, but six requests per visit, a column past 100 is silently cut off, and a move has to update two caches, which makes rollback harder | No |
| C. Load everything once and filter, sort and page the table in the browser | Instant filtering, but it duplicates API rules (nulls last, case-insensitive search) that could drift, and leaves Feature 4's list endpoint unused | No |

## Decisions

From you:

- Approach A, the split into spec A and spec B, and the wireframes as shown (board, table, quick-add dialog, two empty states).
- Cards move between columns only.
- **Board loading:** `ordering=-created_at`, so a card's place in its column doesn't depend on `updated_at` and it doesn't jump after a move. Read `meta.last_page` from page 1, then fetch the remaining pages.
- **Dragging:** cancel any in-flight board refetch, move the card, then send the request. On failure, roll back only that card and show an error message.
- **A card is locked while its status change is saving.**
- **On success,** update the card from the server's response (the server may fill `date_applied`), and mark the table and detail data as stale.
- **If any board page fails,** show an error with Retry, never a partial board.
- **"Move to…" menu** on each card for phone and keyboard users, using the same code as dragging.
- **Filters and search are for the table only** in this version.
- **Tests:** a failed move returns the card; card A failing doesn't undo card B; more than 100 applications all load.

Your changes at approval (2026-12-23), worked into the decisions below:

- **Drag sensors:** with `@dnd-kit/core`, `MouseSensor` (5 px) and `TouchSensor` (250 ms), not `PointerSensor`. With dnd-kit's newer React package, the same rules per pointer type. Swiping over cards on a phone scrolls and never drags (decision 9).
- **Board refresh after changes:** when a move settles (success or failure) and no other board change is pending, invalidate the board query. This replaces the earlier "the board isn't invalidated" call (decision 6).
- **Quick-add** cancels in-flight board fetches, adds the card to the cache, then follows the same refresh rule (decision 15).
- **The full error card shows only when there is no cached board.** A failed background refresh keeps the complete board and shows a small notice with Retry (decision 16).
- **Keyboard on cards:** Enter or Space on the "⋯" button opens the menu and never starts a drag. The company name is a real link, as in the table. Both are tested (decision 9).
- **Duplicate ids are removed when board pages are joined.** The `id` tie-breaker doesn't cover an application created while the pages load (decision 4).
- **Search is limited to 100 characters,** in the input and when reading the URL, matching the API's limit (decision 10).
- **Story numbers:** quick-add is US-02, dragging is US-03.

My calls, which you can correct, are numbered.

### Data layer

1. **Types (`src/api/types.ts`)**, matching `ApplicationResource`:
   - `ApplicationStatus` = `'Saved' | 'Applied' | 'Interview' | 'Offer' | 'Rejected' | 'Withdrawn'`.
   - `ApplicationSource` = `'LinkedIn' | 'JobStreet' | 'Company site' | 'Referral' | 'Other'`.
   - `ApplicationListItem`: `id`, `company`, `job_title`, `location`, `job_url`, `source`, `salary_min`, `salary_max`, `status`, `date_applied` (`'YYYY-MM-DD' | null`), `interview_at`, `created_at`, `updated_at`. This is what the list endpoint returns.
   - `Application` = `ApplicationListItem` plus `job_description`, `notes` and optional `status_history`. Create and status change return this.
   - `Paginated<T>` = `{ data: T[]; links: {...}; meta: { current_page, last_page, per_page, total, from, to } }`.
   - The status and source lists live once, as `as const` arrays in `src/lib/applicationStatus.ts`, and the types are derived from them.

2. **API calls (`src/api/applications.ts`)**, all through the existing `apiFetch`:
   - `listApplications(params)` → `Paginated<ApplicationListItem>`. It builds the query string from only the params that are set.
   - `createApplication({ company, job_title, status })` → `Application` (unwraps `{ data }`).
   - `changeStatus(id, status)` → `Application` (unwraps `{ data }`).

3. **Query keys**, in one place (`src/api/queryKeys.ts`):
   - `['applications', 'board']`: the board's full list.
   - `['applications', 'table', params]`: one table page per combination of params.
   - `['applications', 'detail', id]`: reserved for spec B. Invalidating it now is harmless, and spec B gets the right behaviour without changes.

4. **Board query (`useBoardApplications`)**:
   - The query function fetches page 1 with `per_page=100&ordering=-created_at`. It reads `meta.last_page`, then fetches pages 2…last **in parallel** (`Promise.all`) and joins them in page order.
   - **If any request fails, the whole query fails** and no partial data is cached. This is what guarantees "never a partial board". (A failed *refresh* keeps the last complete board; see decision 16.)
   - **Duplicate ids are removed when the pages are joined**, keeping the first occurrence. An application created in another tab while the pages load pushes every later row down by one, so the last row of page 1 comes back again as the first row of page 2. The `id` tie-breaker keeps the order stable but doesn't prevent this. (The opposite case, a row deleted mid-load, can skip one row; the refresh after the next change brings it back.)
   - `refetchOnWindowFocus: false` *(my call)*. A focus refetch could land while a move is saving and briefly show that card's old status. The board refreshes when you open the page, after Retry, and after board changes settle (decision 6).
   - Columns are built in the component by grouping on `status`, keeping the server order (newest created first).

5. **Table query (`useApplicationsTable`)**:
   - Reads its params from the URL (decision 10) and calls `listApplications` with `per_page=20`.
   - Uses `placeholderData: keepPreviousData`, so the old page stays visible (dimmed) while the next one loads, instead of flashing a spinner.

6. **Moving a card (`useMoveApplication`)**, one mutation used by both drag and "Move to…". Its mutation key is `['boardChange', 'move']`; quick-add's is `['boardChange', 'create']`. The shared prefix lets the refresh rule below count both.
   - **Before the request** (`onMutate`):
     - `cancelQueries(['applications', 'board'])`, so an older board response can't overwrite the move.
     - Remember that card's previous status.
     - Set that one card's `status` to the new value in the board cache (`setQueryData`, mapping over the list).
   - **On failure** (`onError`): set that one card's `status` back to the remembered value. Only that card is touched, so other cards' pending or finished moves are untouched. The list is never restored from a snapshot.
     - Then show the error (decision 8).
     - **404** *(my call)*: the application was deleted elsewhere. Remove the card from the board instead of moving it back, and say "This application no longer exists."
   - **On success** (`onSuccess`):
     - Replace that card in the board cache with the list fields of the server's response, which carry `date_applied` and `updated_at`.
     - Invalidate `['applications', 'table']` and `['applications', 'detail', id]`, so they refetch the next time they're shown.
   - **After success or failure** (`onSettled`): **if no other board change is pending, invalidate `['applications', 'board']`.**
     - The check is `queryClient.isMutating({ mutationKey: ['boardChange'] }) === 1`. TanStack Query still counts the settling mutation as pending inside its own `onSettled`, so `1` means "only this one". The "two moves pending" test proves this holds on the installed TanStack Query version. If it doesn't, compare with `0` instead and keep the test.
     - Why wait for the last one: a board refetch while card B is saving would return B's old status and briefly undo B's move on screen. Refreshing once, after the last change, picks up anything the server changed without that flicker.
   - **Moving to the column the card is already in** does nothing and sends no request.

7. **Locking a card while it saves:**
   - The mutation's pending ids are read with `useMutationState({ filters: { mutationKey: ['boardChange', 'move'], status: 'pending' } })`.
   - A pending card can't be dragged (dnd-kit `disabled`) and its "Move to…" menu is disabled.
   - It shows a small spinner, is drawn at reduced opacity and has `aria-busy="true"`.
   - Other cards stay fully usable, so several different cards can save at once.

8. **Showing a move error** *(my call: an inline banner, not a toast library)*:
   - An alert above the board: "Couldn't move **{company}** to {status}. {error message}", with a dismiss button. It reuses the existing destructive `Alert`.
   - Only the latest error is shown. It has `role="alert"`, so screen readers announce it.
   - A toast library (sonner) could come later if spec B wants toasts for save and delete. One banner is enough here and adds no dependency.

### Board

9. **Layout and behaviour:**
   - Six columns in status order. Each heading has the status colour dot, its name and its count.
   - **Colours** (spec §10), defined once in `applicationStatus.ts`: grey Saved, blue Applied, purple Interview, green Offer, red Rejected, grey Withdrawn.
   - **Card:** company (bold), job title, then location, or "Applied {date}" when `date_applied` is set. A "⋯" button opens a menu with **Move to…** (the five other statuses) and **Open**.
   - **The company name is a real link** to `/applications/:id`, as in the table, so it works with the keyboard and with open-in-new-tab. Clicking elsewhere on the card body also opens it.
   - **Keyboard:** the card itself is the focusable drag target (dnd-kit's `attributes` and `listeners` are on the card). The "⋯" button and the company link stop `keydown` from bubbling to the card, so **Enter or Space on "⋯" opens the menu and never starts a drag, and Enter on the link follows it.** They also stop `mousedown` and `touchstart`, so pressing them never begins a drag either.
   - Each column ends with "+ Add", which opens quick-add with that column's status preselected.
   - **Drag-and-drop uses dnd-kit** (spec §5).
     - Each column is a droppable whose id is its status; each card is a draggable.
     - `onDragEnd` calls the same `move(card, status)` as the menu.
     - **Sensors (your call):** with `@dnd-kit/core`, use `MouseSensor` and `TouchSensor`, **not `PointerSensor`**:
       - `MouseSensor`: activates after 5 px of movement, so a click still opens the card.
       - `TouchSensor`: activates after a 250 ms press (with a small tolerance, about 5 px), so a quick swipe scrolls the page or the column strip instead of dragging.
       - `KeyboardSensor`, with dnd-kit's screen-reader announcements, worded with the company name and column.
       - Why not `PointerSensor`: it handles mouse and touch with one rule, so a distance rule would turn every phone swipe into a drag.
       - With dnd-kit's newer React package, set the same rules per pointer type: 5 px for mouse, 250 ms for touch.
     - **Package** *(my call)*: the current stable dnd-kit React package at build time (`@dnd-kit/core` unless dnd-kit has marked it superseded). No sortable package, because nothing reorders within a column.
   - **Phones (below `md`):** columns sit in a horizontal scroller, each about 260 px wide. "Move to…" is the main way to move a card there.
   - **The heading count** ("25 applications") is the length of the board list.

### Table

10. **URL is the state** *(my call)*:
    - Every table setting lives in the query string: `view=table`, `search`, `status`, `source`, `date_from`, `date_to`, `ordering`, `page`. Refresh, Back and bookmarks keep the view.
    - **Parsing** (`src/lib/applicationFilters.ts`) turns the URL into API params and drops anything invalid: an unknown status, a malformed date, a `page` below 1, an unknown ordering. A hand-edited URL never causes a 422.
    - **Changing any filter, the search or the sort resets `page`.** Filter changes replace the history entry instead of adding one, so Back doesn't step through every keystroke.
    - **Search** updates the URL 300 ms after typing stops. It is limited to 100 characters, the API's limit: the input has `maxLength={100}`, and the URL parser cuts a longer `search` to its first 100 characters. A pasted long URL can't cause a 422.
    - **The Board/Table tabs** are links: Board goes to `/applications` (dropping the table's params), Table to `/applications?view=table`.

11. **Columns:** company, job title, status (coloured badge), source, location, date applied, last updated.
    - Sortable: company, job title, date applied and last updated (the API's `ordering` values). The default is last updated, newest first.
    - **Clicking a header:** a new column sorts ascending; clicking the same column again flips the direction.
    - The current sort shows an arrow and sets `aria-sort`.
    - Clicking a row opens `/applications/:id`. The company cell is a real link, so the row works with the keyboard and with open-in-new-tab.
    - Empty values show "—".

12. **Filters bar:** search box, Status, Source, From date, To date and a "Clear filters" button (shown only when something is set).
    - Status and Source are selects with an "All" option.
    - Dates are native `<input type="date">`.
    - A `date_to` earlier than `date_from` is shown as an error under the field and not sent.

13. **Paging:** "Showing 1–20 of 42" from `meta`, with Previous and Next buttons, disabled at the ends. A `page` past the last page (from an old bookmark) shows "No applications on this page" with a link to page 1.

14. **Dates:**
    - `date_applied` is formatted from its `YYYY-MM-DD` parts as "12 Dec 2026". It is never passed through `new Date('YYYY-MM-DD')`, which reads it as UTC midnight.
    - `updated_at` is shown as a date in the browser's timezone.
    - Both use `Intl.DateTimeFormat('en-MY')`.

### Quick-add

15. **Dialog** (shadcn `dialog`), title "Add application":
    - Fields: company and job title (required, trimmed, at most 150 characters, matching the API), and status (a select, default Saved, or the column's status from a column's "+ Add").
    - Validated with zod and react-hook-form like the auth forms. A 422 goes through the existing `applyApiErrors`.
    - The submit button is disabled and reads "Adding…" while saving.
    - **On success:**
      - close and reset the dialog;
      - `cancelQueries(['applications', 'board'])`, so an older board response can't remove the new card;
      - put the new application's list fields at the top of the board cache, if it's loaded, so it appears at once in its column;
      - invalidate `['applications', 'table']`.
    - **After success or failure,** the same refresh rule as moves (decision 6): if no other board change is pending, invalidate `['applications', 'board']`.
    - Focus returns to the button that opened the dialog (shadcn's dialog does this).

### States

16. **States:**
    - **Loading:** skeleton columns on the board and skeleton rows in the table.
    - **Board error, nothing cached yet:** a card reading "Couldn't load your applications", the error message and Retry, which refetches every page. This shows only when the query has failed **and** has no data.
    - **Board refresh failed, board cached:** the complete last board stays on screen, with a small notice above it: "Couldn't refresh your applications." and a Retry button. Because the query fails as a whole, the cached board is always a complete one.
    - **Table error:** the same card, inside the table area.
    - **No applications at all** (board list empty, or table total 0 with no filters): "No applications yet. Add your first one to start tracking." with the Add button.
    - **Filters match nothing:** "No matches" and "Clear filters".

### Routing and files

17. **Routes:** `/applications` renders `ApplicationsPage`, which picks the view from `?view`; anything but `table` means the board. `/applications/:id` renders `ComingSoonPage` titled "Application details" until spec B. Both stay inside `RequireAuth` and `AppLayout`.

18. **New shadcn components:** `dialog`, `select`, `table`, `badge`, `dropdown-menu`, `skeleton`. Generated, formatted with Prettier, not hand-edited.

19. **Files:**

```
frontend/src/
├── api/
│   ├── applications.ts          # listApplications, createApplication, changeStatus
│   ├── queryKeys.ts
│   └── types.ts                 # + application types
├── hooks/
│   ├── useBoardApplications.ts
│   ├── useApplicationsTable.ts
│   ├── useMoveApplication.ts
│   └── useCreateApplication.ts
├── lib/
│   ├── applicationStatus.ts     # status/source lists, labels, colours
│   ├── applicationFilters.ts    # URL ↔ API params, validation
│   ├── dates.ts                 # formatDateOnly, formatDate
│   └── schemas.ts               # + quickAddSchema
├── components/applications/
│   ├── Board.tsx, BoardColumn.tsx, ApplicationCard.tsx, MoveToMenu.tsx, MoveErrorBanner.tsx
│   ├── ApplicationsTable.tsx, TableFilters.tsx, SortHeader.tsx, TablePager.tsx
│   ├── QuickAddDialog.tsx, StatusBadge.tsx, EmptyState.tsx, LoadError.tsx
│   └── ViewTabs.tsx
├── pages/ApplicationsPage.tsx
└── test/fixtures.ts             # + makeApplication(), applicationsHandler()
```

20. **Docs:** the README's Frontend section gets a short "Applications page" paragraph (board, table URL params, quick-add). No ADR: dnd-kit is already named in the project document, and nothing here reverses an earlier decision.

## Tests (Vitest + Testing Library + MSW)

Drag gestures can't run in jsdom: it has no layout, so dnd-kit can't tell which column is under the pointer. So the move logic is tested through **"Move to…"**, which calls the same `move()` as dragging, plus a unit test showing that `onDragEnd` turns "card X dropped on column Y" into `move(X, Y)`. Real dragging is checked by hand.

The fixtures get `makeApplication(overrides)` and an MSW handler that serves a given list of applications with the API's paging and `meta`.

- **Board loading:**
  - 250 applications arrive over three pages, and all 250 cards render in the right columns (your test).
  - Page 1 is requested with `ordering=-created_at&per_page=100`.
  - Page 2 failing shows the error card with no columns. Retry then succeeds and shows all cards.
  - A loaded board whose refresh then fails keeps every card and shows the "Couldn't refresh" notice. Its Retry reloads.
  - Duplicate ids across pages (the last row of page 1 repeated on page 2) render once.
  - The empty board shows "No applications yet".
- **Moving:**
  - "Move to → Interview" moves the card at once, and after the response it shows the server's `date_applied`.
  - A failed move returns the card to its column and shows the banner with the company name (your test).
  - Card A failing while card B succeeds leaves B in its new column (your test). Both requests are held open with MSW and released in order, A first.
  - A card is locked while saving: its menu is disabled and `aria-busy` is set. It unlocks afterwards.
  - Moving to the same column sends no request.
  - A 404 removes the card and shows "no longer exists".
  - Success invalidates the table queries.
  - **Board refresh rule:** with two moves pending, no board refetch happens when the first settles, and exactly one happens after the second settles (your test). A single move, success or failure, refetches the board once afterwards.
- **Card keyboard and links:**
  - Focusing "⋯" and pressing Enter (and, separately, Space) opens the menu, and no drag starts: no "picked up" announcement, and the card stays in its column.
  - The company name is a link to `/applications/:id`, and following it navigates there.
- **Drag mapping:** `onDragEnd` with `{ active: card, over: 'Offer' }` calls `move(card, 'Offer')`. With no `over`, or the same column, it doesn't.
- **Table:**
  - The first request uses `ordering=-updated_at&page=1&per_page=20`.
  - Clicking "Company" sorts by `company`, clicking again by `-company`, and the URL and `aria-sort` follow.
  - Search sends `search=` after the pause and resets to page 1.
  - Status, source and the date range send their params. Clear filters removes them all.
  - Next and Previous change `page`. "Showing 21–40 of 42" comes from `meta`.
  - A bad URL (`?view=table&status=Nope&page=-3`) sends neither value.
  - A 150-character `search` in the URL is sent as its first 100 characters, and the input won't accept more than 100.
  - No results with filters shows "No matches". No results without filters shows the empty state.
  - Rows link to `/applications/:id`.
- **Quick-add:**
  - Submitting sends company, title and status, closes the dialog and shows the card in its column straight away, then refreshes the board once.
  - A board fetch still in flight when quick-add succeeds is cancelled, so its older response can't remove the new card.
  - Opening from Interview's "+ Add" preselects Interview.
  - An empty submit sends no request.
  - A server 422 on `company` appears under the field.
- **Helpers:** `applicationFilters` parse and serialise both ways. `formatDateOnly('2026-12-12')` is "12 Dec 2026" in any timezone (test with `TZ` set west of UTC).
- **Manual:**
  - Native and Docker with the seeded user.
  - Drag with a mouse.
  - On a phone (or the browser's touch emulation), swiping over cards scrolls and never drags. A long press then drag moves a card.
  - Drag with the keyboard (Space, arrows, Space).
  - Move a card on a phone-sized viewport with "Move to…".
  - Stop the API mid-move and see the card come back.

## Risks and dependencies

- **dnd-kit on React 19.3.** If the stable package doesn't support it, try dnd-kit's newer React package. If neither works, stop and ask rather than switch libraries.
- **Optimistic updates are the trickiest code in the frontend so far.** Rolling back one card by id (not by snapshot), refreshing the board only after the last pending change, and turning off focus refetch are what keep concurrent moves correct. The A/B test and the two-moves refresh test guard this.
- **Board size.** Each 100-row list page is small, because list items omit `job_description` and `notes`. At 1,000 applications that's ten requests at once, still fine. Beyond that, the board would need paging per column, which is out of scope.
- **Dates and timezones:** handled by decision 14 and its test.
- **Schedule.** Week 4 ends 27 Dec. Spec B follows straight after; Week 5's MVP milestone needs both.

## Left to the builder

- Exact copy not quoted above.
- Skeleton shapes, spacing and icon choices within shadcn's defaults.
- How tests split across files.
- The exact dnd-kit announcement wording.
- Whether column grouping is a helper or lives in `Board.tsx`.
