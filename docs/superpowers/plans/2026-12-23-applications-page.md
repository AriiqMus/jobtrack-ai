# Feature 5: Applications Page (Board and Table) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the `/applications` placeholder with a Kanban board (drag or "Move to…" to change status), a sortable, filterable, paged table at `?view=table`, and a quick-add dialog, against the Feature 4 API.

**Architecture:** The board loads every application into one TanStack Query cache entry (`['applications','board']`, all pages fetched, de-duplicated, all-or-nothing). Moves and quick-adds change that cache optimistically, card by card, and refresh it only after the last pending board change settles. The table reads its state from the URL and asks the API for one page at a time (`['applications','table', params]`). dnd-kit (`@dnd-kit/core`) does drag-and-drop with mouse, touch and keyboard sensors. Moves by drag and by menu go through one `move(card, to)` function.

**Tech Stack:** React 19, TypeScript 7, React Router 8 (declarative), TanStack Query 5, Tailwind 4 + shadcn/ui (radix-nova), react-hook-form + zod 4, `@dnd-kit/core`, lucide-react, Vitest + Testing Library + MSW 3.

**Spec:** `docs/superpowers/specs/2026-12-23-applications-page-design.md` (decisions are cited as "D6" and so on). Project document: FR-05, FR-07, FR-08, US-02, US-03, §10.

## Global Constraints

- **Branch and commits:**
  - Work on branch `feature/tracker-board`, in `frontend/`, except the README.
  - Use conventional commits, each ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  - Commit by path.
- **Every commit passes** (run in `frontend/`): `npm run lint && npm run format:check && npm run typecheck && npm test && npm run build`.
- **API:**
  - Every request goes through `apiFetch` (`src/api/client.ts`).
  - Single responses are `{ data: {...} }`. The list is `{ data, links, meta: { current_page, last_page, per_page, total, from, to } }`.
  - List items have no `job_description`, `notes` or `status_history` keys.
- **Status order and values:** `Saved`, `Applied`, `Interview`, `Offer`, `Rejected`, `Withdrawn`.
  - Colours: grey Saved and Withdrawn, blue Applied, purple Interview, green Offer, red Rejected.
- **Source values:** `LinkedIn`, `JobStreet`, `Company site`, `Referral`, `Other`.
- **Ordering values:** `created_at`, `updated_at`, `date_applied`, `company`, `job_title`, optionally prefixed with `-`.
  - The board always sends `ordering=-created_at&per_page=100`.
  - The table defaults to `-updated_at`, with `per_page=20`.
- **Query keys** (only from `src/api/queryKeys.ts`): `['applications','board']`, `['applications','table', params]`, `['applications','detail', id]`.
- **Mutation keys:** move is `['boardChange','move']`; create is `['boardChange','create']`.
- **No `dangerouslySetInnerHTML`, no TypeScript `enum`s, no constructor parameter properties** (`erasableSyntaxOnly`).
- **Tests:**
  - Colocated `*.test.ts(x)`. MSW fails on any unhandled request; no test calls a real API.
  - Drag gestures aren't tested in jsdom; moves are tested through "Move to…" plus the pure `toMove()` mapping.
- **Exact copy** (tests assert these):
  - `{n} applications` / `1 application`
  - `No applications yet` + `Add your first one to start tracking.`
  - `No matches` + `Clear filters`
  - `Couldn't load your applications` (with `Retry`)
  - `Couldn't refresh your applications.` (with `Retry`)
  - `Couldn't move {company} to {status}. {message}`
  - `This application no longer exists.` (the message part of a 404 move error)
  - `No applications on this page` + `Go to page 1`
  - `Showing {from}–{to} of {total}`
  - `Add application`, `Add`, `Adding…`, `Cancel`
  - `Application details` (the placeholder page title)
  - `End date can't be before start date.`
- **Validation copy:**
  - `Enter the company.`
  - `Company must be 150 characters or fewer.`
  - `Enter the job title.`
  - `Job title must be 150 characters or fewer.`
- **Out of scope** (spec B or later): the full form, edit, timeline, notes, delete, board filters, reordering within a column, toasts, Playwright.
- **Ask the user before:** pushing the branch, opening the PR, adding any dependency not named here, switching from `@dnd-kit/core`, or running `migrate:fresh`, `db:seed` or anything else that wipes or reseeds their dev database.
- **Mentor protocol (user requirement):**
  - Execute inline, one task at a time.
  - **Before** each task: its objective, the problem it solves, the files touched, the approach, alternatives and risks.
  - **After** each task: a summary, the files changed, how it works, how to test it, likely errors and how to debug them, the concepts to understand, and 1–2 small exercises.
  - Then **stop and wait for the user's OK** before the next task.

## Review Focus

These are the situations most likely to hurt a real user that no task's tests would otherwise cover. Each has a test added to the task that owns the code.

1. **A board refresh already in flight when a move starts.** The move must cancel it, so the older response can't put the card back. → Task 4 test `cancels an in-flight board fetch so it can't undo the move`.
2. **Double-submitting quick-add** (Enter twice, double click) would create two applications. → Task 8 test `disables Add while saving`.
3. **A search of only spaces, or with spaces around it.** It must send nothing, or the trimmed text, and never `search=%20%20`. → Task 2 test `trims search and drops it when blank`.
4. **Company names containing HTML or very long text** must render as plain text and not break the card. → Task 5 test `renders company text literally`.
5. **Every application fits on page 1.** Exactly one board request is made, with no extra pages. → Task 3 test `makes one request when everything fits on page 1`.

---

### Task 1: Libraries, shadcn components, application types and display helpers

**Files:**
- Modify: `frontend/package.json`, `frontend/package-lock.json` (`npm i @dnd-kit/core @dnd-kit/utilities`)
- Create (generated): `frontend/src/components/ui/{dialog,select,table,badge,dropdown-menu,skeleton}.tsx` via `npx shadcn@latest add dialog select table badge dropdown-menu skeleton`, then `npm run format`
- Modify: `frontend/src/test/setup.ts`. Radix needs these in jsdom: `Element.prototype.hasPointerCapture`, `releasePointerCapture`, `scrollIntoView` as no-op stubs, and `ResizeObserver` if it's missing.
- Modify: `frontend/src/api/types.ts`
- Create: `frontend/src/lib/applicationStatus.ts`, `frontend/src/lib/dates.ts`
- Test: `frontend/src/lib/applicationStatus.test.ts`, `frontend/src/lib/dates.test.ts`

**Interfaces:**
- Produces, in `applicationStatus.ts`:
  - `STATUSES = ['Saved','Applied','Interview','Offer','Rejected','Withdrawn'] as const`
  - `SOURCES = ['LinkedIn','JobStreet','Company site','Referral','Other'] as const`
  - `type ApplicationStatus = (typeof STATUSES)[number]`, `type ApplicationSource = (typeof SOURCES)[number]`
  - `STATUS_STYLES: Record<ApplicationStatus, { dot: string; badge: string }>` (Tailwind classes)
  - `isStatus(v: unknown): v is ApplicationStatus`, `isSource(v: unknown): v is ApplicationSource`
- Produces, in `types.ts` (re-exporting the two unions):
  - `ApplicationListItem` = `{ id; company; job_title; location: string|null; job_url: string|null; source: ApplicationSource|null; salary_min: number|null; salary_max: number|null; status: ApplicationStatus; date_applied: string|null; interview_at: string|null; created_at: string; updated_at: string }`
  - `Application = ApplicationListItem & { job_description?: string|null; notes?: string|null; status_history?: StatusHistoryItem[] }`
  - `StatusHistoryItem = { id: number; from_status: ApplicationStatus|null; to_status: ApplicationStatus; changed_at: string }`
  - `Paginated<T> = { data: T[]; links: Record<string, string|null>; meta: { current_page: number; last_page: number; per_page: number; total: number; from: number|null; to: number|null } }`
- Produces, in `dates.ts`: `formatDateOnly(ymd: string): string` and `formatDate(iso: string): string`.

- [ ] **Step 1: Install the libraries and generate the components.** Check that dnd-kit's stable package supports React 19.3 (no peer warning). If it doesn't, stop and ask (spec risk). Run `npm audit --audit-level=high`, which must report nothing.
- [ ] **Step 2: Write the failing tests**

```ts
// applicationStatus.test.ts
it('lists statuses and sources exactly as the API spells them', () => {
  expect(STATUSES).toEqual(['Saved', 'Applied', 'Interview', 'Offer', 'Rejected', 'Withdrawn'])
  expect(SOURCES).toEqual(['LinkedIn', 'JobStreet', 'Company site', 'Referral', 'Other'])
})
it('has a style for every status', () => {
  STATUSES.forEach((s) => expect(STATUS_STYLES[s].dot).toBeTruthy())
})
it('recognises valid values only', () => {
  expect(isStatus('Offer')).toBe(true)
  expect(isStatus('offer')).toBe(false)
  expect(isSource('Company site')).toBe(true)
})

// dates.test.ts
it('formats a date-only value without a timezone shift', () => {
  process.env.TZ = 'America/Los_Angeles'
  expect(formatDateOnly('2026-12-12')).toBe('12 Dec 2026')
  process.env.TZ = 'UTC'
})
it('formats a timestamp as a date', () => {
  expect(formatDate('2026-12-20T03:00:00+00:00')).toMatch(/20 Dec 2026/)
})
```

- [ ] **Step 3: Run them.** `npx vitest run src/lib` should FAIL (the modules don't exist).
- [ ] **Step 4: Implement.**
  - `formatDateOnly` splits the string, builds `new Date(Date.UTC(y, m - 1, d))` and formats with `Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })`.
  - `formatDate` uses the same options without `timeZone`.
  - If `en-MY` output differs from `12 Dec 2026` on this Node version, keep the test and adjust the options until it passes.
- [ ] **Step 5: Run the full check command.** It should PASS.
- [ ] **Step 6: Commit** `feat(frontend): add application types, status helpers, dnd-kit and ui components`.

---

### Task 2: API calls, query keys, URL filters and test fixtures

**Files:**
- Create: `frontend/src/api/applications.ts`, `frontend/src/api/queryKeys.ts`, `frontend/src/lib/applicationFilters.ts`
- Modify: `frontend/src/test/fixtures.ts`
- Test: `frontend/src/api/applications.test.ts`, `frontend/src/lib/applicationFilters.test.ts`

**Interfaces:**
- Consumes: Task 1 types.
- Produces, in `applications.ts`:
  - `type ListParams = Partial<{ search: string; status: ApplicationStatus; source: ApplicationSource; date_from: string; date_to: string; ordering: Ordering; page: number; per_page: number }>`
  - `listApplications(params: ListParams): Promise<Paginated<ApplicationListItem>>` (omits unset params)
  - `createApplication(input: { company: string; job_title: string; status: ApplicationStatus }): Promise<Application>`
  - `changeStatus(id: string, status: ApplicationStatus): Promise<Application>`
  - `toListItem(app: Application): ApplicationListItem` (drops `job_description`, `notes` and `status_history`)
- Produces, in `queryKeys.ts`: `applicationKeys = { all: ['applications'], board: ['applications','board'], tables: ['applications','table'], table: (p: TableParams) => [...], detail: (id: string) => ['applications','detail', id] } as const`.
- Produces, in `applicationFilters.ts`:
  - `ORDERING_FIELDS`, `type Ordering`, `DEFAULT_ORDERING = '-updated_at'`, `SEARCH_MAX = 100`
  - `type TableParams = { search?: string; status?: ApplicationStatus; source?: ApplicationSource; date_from?: string; date_to?: string; ordering: Ordering; page: number }`
  - `parseTableParams(sp: URLSearchParams): TableParams`: drops invalid values, trims search and cuts it to 100 characters, drops `date_to` when it's before `date_from`.
  - `toSearchParams(p: TableParams): URLSearchParams`: always writes `view=table`; omits the default ordering, page 1 and unset values.
- Produces, in `fixtures.ts`:
  - `makeApplication(overrides?: Partial<ApplicationListItem>): ApplicationListItem` (unique id per call)
  - `applicationsHandler(list: ApplicationListItem[])`: an MSW GET `/applications` that pages `list` by `page` and `per_page` (default 20) and returns a correct `meta`. It records each request's search params in an exported `requests: URLSearchParams[]`, reset per handler.
  - `deferred<T>(): { promise: Promise<T>; resolve(v: T): void }`, to hold a response open.

- [ ] **Step 1: Write the failing tests**

```ts
// applications.test.ts
it('sends only the params that are set', async () => { /* listApplications({ status: 'Applied', page: 2 }) → URL search is exactly status=Applied&page=2 */ })
it('unwraps data from create and status change', async () => { /* both resolve to the application object, not { data } */ })
it('toListItem drops the detail-only fields', () => { /* no job_description, notes, status_history keys */ })

// applicationFilters.test.ts
it('reads valid params from the URL', () => {
  expect(parseTableParams(new URLSearchParams('status=Offer&source=Referral&ordering=company&page=3&date_from=2026-11-01&date_to=2026-12-01')))
    .toEqual({ status: 'Offer', source: 'Referral', ordering: 'company', page: 3, date_from: '2026-11-01', date_to: '2026-12-01' })
})
it('drops invalid values', () => {
  expect(parseTableParams(new URLSearchParams('status=Nope&page=-3&ordering=salary&date_from=2026-13-40')))
    .toEqual({ ordering: '-updated_at', page: 1 })
})
it('drops date_to before date_from', () => { /* date_from=2026-12-10&date_to=2026-12-01 → date_from only */ })
it('trims search and drops it when blank', () => {
  expect(parseTableParams(new URLSearchParams('search=%20%20')).search).toBeUndefined()
  expect(parseTableParams(new URLSearchParams('search=%20grab%20')).search).toBe('grab')
})
it('cuts search to 100 characters', () => {
  expect(parseTableParams(new URLSearchParams('search=' + 'a'.repeat(150))).search).toHaveLength(100)
})
it('round-trips and omits defaults', () => {
  expect(toSearchParams({ ordering: '-updated_at', page: 1 }).toString()).toBe('view=table')
  expect(toSearchParams({ search: 'grab', ordering: 'company', page: 2 }).toString()).toBe('view=table&search=grab&ordering=company&page=2')
})
```

- [ ] **Step 2: Run them.** They should FAIL.
- [ ] **Step 3: Implement the three modules and the fixtures.** Dates must match `/^\d{4}-\d{2}-\d{2}$/` and be a real calendar date: compare a `Date.UTC` round-trip.
- [ ] **Step 4: Run the full check command.** It should PASS.
- [ ] **Step 5: Commit** `feat(frontend): add applications api calls, query keys and table url params`.

---

### Task 3: Board query: every page, de-duplicated, all or nothing

**Files:**
- Create: `frontend/src/hooks/useBoardApplications.ts`
- Create: `frontend/src/test/renderHookWithClient.tsx`: `renderHookWithClient(hook)` returns `{ result, queryClient }`, using the same no-retry `QueryClient` settings as `renderWithProviders`.
- Test: `frontend/src/hooks/useBoardApplications.test.tsx`

**Interfaces:**
- Consumes: `listApplications`, `applicationKeys.board`, the fixtures.
- Produces:
  - `fetchAllApplications(): Promise<ApplicationListItem[]>`
  - `useBoardApplications(): UseQueryResult<ApplicationListItem[], ApiError>`, with `refetchOnWindowFocus: false`

- [ ] **Step 1: Write the failing tests**

```ts
it('loads more than 100 applications across pages', async () => {
  server.use(applicationsHandler(Array.from({ length: 250 }, () => makeApplication())))
  // result.current.data has length 250; requests.length === 3
})
it('asks for page 1 with the board ordering', async () => {
  // requests[0]: ordering=-created_at, per_page=100, page=1
})
it('makes one request when everything fits on page 1', async () => { /* 30 apps → requests.length === 1 */ })
it('fails as a whole if any page fails', async () => {
  // page 2 → 500; result.current.isError, result.current.data undefined
})
it('removes a duplicate id across pages, keeping the first', async () => {
  // page 1 ends with X, page 2 starts with X → X appears once, total = unique count
})
```

- [ ] **Step 2: Run them.** They should FAIL.
- [ ] **Step 3: Implement.** Fetch page 1, then pages `2..meta.last_page` with `Promise.all`. Join in page order and de-duplicate by `id` with a `Set`. Any rejection rejects the whole query function.
- [ ] **Step 4: Run the full check command.** It should PASS.
- [ ] **Step 5: Commit** `feat(frontend): load the whole board across pages`.

---

### Task 4: Moving a card: optimistic, per-card rollback, lock, refresh rule

**Files:**
- Create: `frontend/src/hooks/boardCache.ts`, `frontend/src/hooks/useMoveApplication.ts`
- Test: `frontend/src/hooks/useMoveApplication.test.tsx`

**Interfaces:**
- Consumes: `changeStatus`, `toListItem`, `applicationKeys`, Task 3's board query.
- Produces, in `boardCache.ts` (all no-ops when the board isn't cached):
  - `updateCard(qc, id, patch: Partial<ApplicationListItem>): void`
  - `replaceCard(qc, item: ApplicationListItem): void`
  - `removeCard(qc, id): void`
  - `prependCard(qc, item): void`
  - `refreshBoardIfIdle(qc): void`: invalidates `applicationKeys.board` when `qc.isMutating({ mutationKey: ['boardChange'] }) === 1`. That's called from `onSettled`, where the settling mutation still counts (D6). If the two-moves test shows otherwise on the installed version, use `=== 0` and keep the test.
- Produces, in `useMoveApplication.ts`:
  - `type MoveError = { company: string; to: ApplicationStatus; message: string }`
  - `useMoveApplication(): { move(card: ApplicationListItem, to: ApplicationStatus): void; error: MoveError | null; dismissError(): void }`
  - `usePendingMoveIds(): Set<string>` (via `useMutationState`, key `['boardChange','move']`, status `pending`)

The lifecycle (D6). The test names below pin each part:
- `move` returns early when `to === card.status`.
- `onMutate`: `await qc.cancelQueries({ queryKey: applicationKeys.board })`, then `updateCard(id, { status: to })`, then return `{ previous: card.status }`.
- `onError`:
  - On a 404, `removeCard`, with the message `This application no longer exists.`
  - Otherwise `updateCard(id, { status: context.previous })`, with the error's message.
  - Either way, set `error`.
- `onSuccess`: `replaceCard(toListItem(app))`, then invalidate `applicationKeys.tables` and `applicationKeys.detail(id)`.
- `onSettled`: `refreshBoardIfIdle(qc)`.

- [ ] **Step 1: Write the failing tests** (seed the board cache with `queryClient.setQueryData(applicationKeys.board, [...])`; MSW for `POST /applications/:id/status`)

```ts
it('moves the card at once, then takes the server version', async () => {
  // hold the response with deferred(); status is 'Interview' before release;
  // after release, date_applied equals the server's value
})
it('puts a failed card back and reports the error', async () => {
  // 500 → status back to 'Applied'; error = { company: 'Maybank', to: 'Interview', message: ... }
})
it("card A failing doesn't undo card B", async () => {
  // A and B held open; release A as 500, then B as 200 → A back in old status, B in new status
})
it('removes a card that no longer exists', async () => { /* 404 → card gone; message 'This application no longer exists.' */ })
it('sends nothing when moving to the same status', () => { /* no request recorded */ })
it('marks a card pending while saving', async () => { /* usePendingMoveIds has id while held, not after */ })
it('invalidates table and detail data on success', async () => { /* getQueryState(...).isInvalidated */ })
it('refreshes the board only after the last pending change settles', async () => {
  // spy on GET /applications; two moves held; release first → 0 board GETs; release second → exactly 1
})
it('refreshes the board once after a single move, success or failure', async () => { /* ... */ })
it("cancels an in-flight board fetch so it can't undo the move", async () => {
  // start a board refetch held open with the OLD status; move; release refetch → card keeps new status
})
```

- [ ] **Step 2: Run them.** They should FAIL.
- [ ] **Step 3: Implement `boardCache.ts` and `useMoveApplication.ts`** as specified above. `error` is local `useState` in the hook.
- [ ] **Step 4: Run the full check command.** It should PASS. If the refresh-rule test fails on the `=== 1` comparison, apply the `=== 0` fallback and note it in the task summary.
- [ ] **Step 5: Commit** `feat(frontend): move applications with per-card rollback and a single board refresh`.

---

### Task 5: Applications page, routes, view tabs and the read-only board

**Files:**
- Create: `frontend/src/pages/ApplicationsPage.tsx`, `frontend/src/components/applications/{ViewTabs,Board,BoardColumn,ApplicationCard,EmptyState,LoadError}.tsx`
- Modify: `frontend/src/App.tsx`: `/applications` → `ApplicationsPage`; `/applications/:id` → `<ComingSoonPage title="Application details" />`.
- Test: `frontend/src/pages/ApplicationsPage.test.tsx` (board half)

**Interfaces:**
- Consumes: `useBoardApplications`, `STATUSES`, `STATUS_STYLES`, `formatDateOnly`.
- Produces:
  - `ApplicationsPage` reads `?view` (`table` → table; anything else → board). The table slot renders nothing until Task 7.
  - The page header: an `<h1>Applications</h1>` and an `Add application` button (wired in Task 8).
  - `ViewTabs`: links Board → `/applications`, Table → `/applications?view=table`; the active one has `aria-current="page"`.
  - `Board({ onAdd(status: ApplicationStatus): void })`
  - `ApplicationCard({ card, locked?: boolean, onMove?: (to) => void })`: Task 6 adds the menu and drag. The company is a `<Link to={`/applications/${id}`}>`.
  - `EmptyState({ kind: 'none' | 'no-matches', onAdd?, onClear? })`
  - `LoadError({ title: string; message: string; onRetry(): void })`

Board states (D16): loading → skeleton columns; `isError && !data` → `LoadError`; `isError && data` → a notice `Couldn't refresh your applications.` with `Retry` above the full board; an empty list → `EmptyState kind="none"`. A column renders a status dot, its name and its count, then cards in server order. Each card shows the company, job title, and location or `Applied {formatDateOnly}`.

- [ ] **Step 1: Write the failing tests**

```tsx
it('puts each application in its status column', async () => { /* within(region 'Interview') has 'AirAsia' */ })
it('shows the count', async () => { /* '25 applications'; with one → '1 application' */ })
it('shows an error with Retry and no columns when nothing is cached', async () => {
  // page 2 fails → 'Couldn't load your applications', no 'Saved' column; Retry with handler fixed → cards appear
})
it('keeps the board and shows a notice when a refresh fails', async () => {
  // load OK; then make GET fail and invalidate the board → all cards still shown + "Couldn't refresh your applications."; Retry reloads
})
it('shows the empty state', async () => { /* 'No applications yet', 'Add your first one to start tracking.' */ })
it('links the company name to the detail page', async () => { /* click 'Grab' → location '/applications/<id>', heading 'Application details' */ })
it('renders company text literally', async () => { /* company '<b>Grab</b>' appears as that text; no <b> element */ })
it('switches views with the tabs', async () => { /* Table tab href '/applications?view=table'; Board has aria-current on /applications */ })
```

- [ ] **Step 2: Run them.** They should FAIL.
- [ ] **Step 3: Implement.** Columns are `<section aria-label={status}>`, so the tests can use `within(getByRole('region', { name }))`. Below `md`, the columns go in a horizontal scroller, each about 260 px wide.
- [ ] **Step 4: Run the full check command.** It should PASS.
- [ ] **Step 5: Commit** `feat(frontend): add the applications page with the board view`.

---

### Task 6: Moving on the board: "Move to…" menu, lock, error banner, drag-and-drop

**Files:**
- Create: `frontend/src/components/applications/{MoveToMenu,MoveErrorBanner}.tsx`, `frontend/src/components/applications/dragEnd.ts`
- Modify: `Board.tsx`, `BoardColumn.tsx`, `ApplicationCard.tsx`
- Test: `frontend/src/components/applications/dragEnd.test.ts`, more cases in `ApplicationsPage.test.tsx`

**Interfaces:**
- Consumes: `useMoveApplication`, `usePendingMoveIds`, `MoveError`.
- Produces:
  - `toMove(event: { active: { id: string|number }; over: { id: string|number } | null }, cardsById: Map<string, ApplicationListItem>): { card: ApplicationListItem; to: ApplicationStatus } | null`. It returns `null` when there's no `over`, when `over.id` isn't a status, when the card is unknown, or when the status is the same.
  - `adjacentStatus(from: ApplicationStatus, key: string): ApplicationStatus | null`, in `dragEnd.ts`. `ArrowRight` returns the next status in `STATUSES` order, `ArrowLeft` the previous one. It returns `null` at the ends and for any other key.
  - `columnCoordinates: KeyboardCoordinateGetter`, in `dragEnd.ts`. On ArrowLeft or ArrowRight it finds the current column (the one under the card, else the card's own status), takes `adjacentStatus`, and returns the centre of that column's rect from `context.droppableRects`. It returns `undefined` (stay put) at the ends and for ArrowUp or ArrowDown, so one press moves exactly one column.

Wiring (D7–D9):
- **`Board`:**
  - Wraps the columns in `DndContext` with `useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 5 } }), useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: columnCoordinates }))`. **No `PointerSensor`.**
  - `onDragEnd` calls `toMove` → `move`.
  - Announcements use the company name, e.g. `Picked up {company}.` and `Moved {company} to {status}.`
  - **`DragOverlay`:** while dragging, the board renders a copy of the active card in dnd-kit's `DragOverlay`, so the horizontally scrolling column strip can't clip it. The original card stays in place, faded, as the drop's starting point. The overlay copy isn't interactive: no link and no menu.
- **`BoardColumn`:** `useDroppable({ id: status })`.
- **`ApplicationCard`:**
  - `useDraggable({ id, disabled: locked })`, with `attributes` and `listeners` on the card root.
  - **`role="group"`, not `role="button"`.** Spread `attributes` first, then set `role="group"`, `aria-roledescription="draggable card"` and `aria-label="{company}, {job_title}"`. dnd-kit's default `role="button"` would hide the link and menu button inside the card from screen readers, because a button's content is treated as presentational. `tabIndex` and `aria-describedby` from `attributes` stay, so the card is still focusable and keyboard-draggable.
  - A locked card has `aria-busy="true"`, reduced opacity and a spinner, and its menu trigger is disabled.
  - Clicking the card body navigates to the detail page, but not right after a drag ends.
- **`MoveToMenu`** (shadcn `DropdownMenu`):
  - The trigger is a button labelled `Actions for {company}`.
  - Items: `Move to {status}` for the five other statuses, then `Open`.
  - **Stopping events from reaching the card.** `DropdownMenuContent` renders in a portal, but React events still bubble through the React tree to the card. So:
    - the trigger, the menu content and the company link each stop `onClick`, `onKeyDown`, `onMouseDown` and `onTouchStart` with `e.stopPropagation()`;
    - none of them call `preventDefault`, so Radix, the menu items and the link still work.
  - This way, clicking "⋯" or a menu item never also triggers the card's click navigation, and Enter in the menu never starts a keyboard drag.
- **`MoveErrorBanner`:** the destructive `Alert` with `Couldn't move {company} to {status}. {message}` and a dismiss button labelled `Dismiss`.

- [ ] **Step 1: Write the failing tests**

```ts
// dragEnd.test.ts
it('maps a drop on another column to a move', () => { /* over 'Offer' → { card, to: 'Offer' } */ })
it('ignores no target, the same column and unknown targets', () => { /* null ×3 */ })
it('steps one column left or right and stops at the ends', () => {
  expect(adjacentStatus('Applied', 'ArrowRight')).toBe('Interview')
  expect(adjacentStatus('Applied', 'ArrowLeft')).toBe('Saved')
  expect(adjacentStatus('Saved', 'ArrowLeft')).toBeNull()
  expect(adjacentStatus('Withdrawn', 'ArrowRight')).toBeNull()
  expect(adjacentStatus('Applied', 'ArrowDown')).toBeNull()
})
it('columnCoordinates returns the next column centre', () => {
  // fake context.droppableRects: Saved {left:0,width:200}, Applied {left:210,width:200}; card over Saved;
  // ArrowRight → { x: 310, y: <Applied centre y> }; ArrowLeft → undefined
})
```

```tsx
// ApplicationsPage.test.tsx
it('moves a card with the menu', async () => { /* Actions for Maybank → Move to Interview → card in Interview region */ })
it('returns a failed card to its column and shows the banner', async () => {
  // 500 → card back in Applied; alert "Couldn't move Maybank to Interview. ..."; Dismiss hides it
})
it('locks a card while it saves', async () => { /* held: aria-busy true, trigger disabled; after release: not busy */ })
it('opens the menu with Enter and Space without starting a drag', async () => {
  // focus trigger, keyboard('{Enter}') → menuitem 'Move to Offer' visible, no text /Picked up/, card still in its column;
  // Escape, then repeat with ' '
})
it('follows the company link with Enter', async () => { /* focus link, Enter → '/applications/<id>' */ })
it('clicking ⋯ opens the menu and does not navigate', async () => { /* click trigger → menu open; location still '/applications' */ })
it('choosing Move to Interview by mouse moves the card, without navigating or dragging', async () => {
  // click trigger, click 'Move to Interview' → card in Interview region; location '/applications'; no /Picked up/
})
it('choosing Move to Interview with Enter moves the card, without navigating or dragging', async () => {
  // focus trigger, Enter, ArrowDown to 'Move to Interview', Enter → same three assertions
})
it('exposes the card as a group with its link and menu reachable', async () => {
  // getByRole('group', { name: 'Maybank, Software Engineer' }); within it: getByRole('link', { name: 'Maybank' }) and getByRole('button', { name: 'Actions for Maybank' })
})
```

- [ ] **Step 2: Run them.** They should FAIL.
- [ ] **Step 3: Implement the components and wiring** above.
- [ ] **Step 4: Run the full check command.** It should PASS.
- [ ] **Step 5: Manual check** (`npm run dev` + API with the seeded user):
  - mouse drag between columns;
  - keyboard drag (Tab to a card, Space, arrow keys, Space): each Left or Right press moves exactly one column;
  - drag a card from the first column on a narrow window: the dragged copy stays visible and isn't clipped by the scrolling strip;
  - in the browser's touch emulation, a swipe over cards scrolls and doesn't drag, while a long press then drag moves a card.
- [ ] **Step 6: Commit** `feat(frontend): move cards by drag, keyboard or menu`.

---

### Task 7: The table: sorting, paging, states

**Files:**
- Create: `frontend/src/hooks/useApplicationsTable.ts`, `frontend/src/components/applications/{ApplicationsTable,SortHeader,TablePager,StatusBadge}.tsx`
- Modify: `ApplicationsPage.tsx` (render the table for `view=table`)
- Test: `frontend/src/components/applications/ApplicationsTable.test.tsx`

**Interfaces:**
- Consumes: `parseTableParams`, `toSearchParams`, `listApplications`, `applicationKeys.table`, `EmptyState`, `LoadError`.
- Produces:
  - `useTableParams(): [TableParams, (next: Partial<TableParams>) => void]`, which reads `useSearchParams`.
    - **The setter merges into the params current at the moment it runs.** It uses the functional form `setSearchParams((prev) => toSearchParams({ ...parseTableParams(prev), ...next }), ...)`, so a delayed write (Task 9's search) can't overwrite a change made in the meantime. Setting a key to `undefined` removes it.
    - **History:** a change whose only key is `page` **pushes** a new entry, so Back returns to the previous page. Any other change (filters, search, sort) **replaces** the current entry and resets `page` to 1.
  - `useApplicationsTable(params: TableParams)`: `useQuery` with `per_page: 20` and `placeholderData: keepPreviousData`.
  - `StatusBadge({ status })`: shared with spec B later.

Behaviour (D11, D13, D14):
- Columns: Company (a link), Job title, Status (badge), Source, Location, Date applied, Last updated. Empty values show `—`.
- `SortHeader` sorts by `company`, `job_title`, `date_applied` and `updated_at`.
  - A new column sorts ascending; clicking the same column flips the direction.
  - The header gets `aria-sort` set to `ascending` or `descending`.
- A row click navigates to the detail page, **except when the click came from inside a link** (`(e.target as Element).closest('a')`). Then the link handles it alone, so Ctrl-click or a middle click only opens a new tab and the current tab stays put.
- Pager: `Showing {from}–{to} of {total}`, with Previous and Next disabled at the ends.
- `data` empty with `page > 1` → `No applications on this page` + a `Go to page 1` button.
- Total 0 with no filters → `EmptyState kind="none"`. With filters → `kind="no-matches"`.
- First load → skeleton rows. Later page changes keep the previous rows, dimmed (`isPlaceholderData`).
- An error → `LoadError` titled `Couldn't load your applications`.
- The count line uses `meta.total`.
- `useTableParams` lives in `useApplicationsTable.ts`, next to the query hook.

- [ ] **Step 1: Write the failing tests**

```tsx
it('loads page 1 sorted by last updated', async () => { /* requests[0]: ordering=-updated_at, page=1, per_page=20 */ })
it('sorts by company and flips on a second click', async () => {
  // click 'Company' → request ordering=company, URL has ordering=company, th aria-sort='ascending';
  // click again → ordering=-company, 'descending'
})
it('pages with Next and Previous', async () => { /* 42 apps: 'Showing 1–20 of 42' → Next → page=2, 'Showing 21–40 of 42'; Previous disabled on page 1 */ })
it('sends no invalid values from a hand-edited URL', async () => { /* route '/applications?view=table&status=Nope&page=-3' → request has no status, page=1 */ })
it('offers page 1 past the last page', async () => { /* route page=9 → 'No applications on this page' → Go to page 1 → page=1 */ })
it('links rows to the detail page', async () => { /* click company link → '/applications/<id>'; click a non-link cell → same */ })
it('a Ctrl-click on the company link leaves this tab where it is', async () => {
  // user.keyboard('{Control>}'); click company link; '{/Control}' → location still '/applications?view=table'
})
it('Back after Next returns to page 1', async () => {
  // render with a test-only button that calls navigate(-1); Next → page=2; Back → URL has no page, 'Showing 1–20 of 42'
})
it('sorting replaces the history entry', async () => {
  // Next (pushes page=2); sort by Company (replaces that entry, page reset); Back → '/applications?view=table' with no ordering
})
it('shows dates without a timezone shift and — for empty values', async () => { /* '12 Dec 2026'; '—' for null source */ })
```

- [ ] **Step 2: Run them.** They should FAIL.
- [ ] **Step 3: Implement** as specified above.
- [ ] **Step 4: Run the full check command.** It should PASS.
- [ ] **Step 5: Commit** `feat(frontend): add the applications table with sorting and paging`.

---

### Task 8: Quick-add dialog

**Files:**
- Create: `frontend/src/hooks/useCreateApplication.ts`, `frontend/src/components/applications/QuickAddDialog.tsx`
- Modify: `frontend/src/lib/schemas.ts` (`quickAddSchema`, `QuickAddValues`), `ApplicationsPage.tsx`, `BoardColumn.tsx` (`+ Add`, labelled `Add to {status}`)
- Test: `frontend/src/components/applications/QuickAddDialog.test.tsx`

**Interfaces:**
- Consumes: `createApplication`, `toListItem`, `prependCard`, `refreshBoardIfIdle`, `applicationKeys`, `applyApiErrors`.
- Produces:
  - `quickAddSchema = z.object({ company: trimmed 1..150, job_title: trimmed 1..150, status: z.enum(STATUSES) })`, using the validation copy from Global Constraints.
  - `useCreateApplication()`: `useMutation` with key `['boardChange','create']`. `onSuccess`: `await qc.cancelQueries(board)`, then `prependCard(toListItem(app))`, then invalidate `tables`. `onSettled`: `refreshBoardIfIdle(qc)`.
  - `QuickAddDialog({ open: boolean; onOpenChange(open: boolean): void; defaultStatus: ApplicationStatus })`: the status is a shadcn `Select` through react-hook-form's `Controller`. The dialog resets to `defaultStatus` each time it opens.
  - `ApplicationsPage` owns `{ open, status }`. The header button opens it with `Saved`; a column's `+ Add` opens it with that column's status.

- [ ] **Step 1: Write the failing tests**

```tsx
it('adds an application and shows it at once, then refreshes the board once', async () => {
  // header 'Add application' → fill → Add → POST body { company, job_title, status: 'Saved' };
  // dialog closed; card in 'Saved' region; board GET count after = before + 1
})
it('preselects the column status', async () => { /* 'Add to Interview' → status select shows 'Interview' */ })
it('blocks an empty submit', async () => { /* 'Enter the company.', 'Enter the job title.', no POST */ })
it('shows a server field error under the field', async () => { /* 422 fields.company → message under Company */ })
it('disables Add while saving', async () => { /* held POST: button 'Adding…' disabled; double click sends one POST */ })
it("cancels an in-flight board fetch so it can't remove the new card", async () => {
  // board refetch held with the old list; add succeeds; release refetch → new card still shown
})
```

- [ ] **Step 2: Run them.** They should FAIL.
- [ ] **Step 3: Implement** as specified above, following the `LoginPage` form pattern (`Field`, `FieldLabel`, `FieldError`, `FormAlert`, `noValidate`).
- [ ] **Step 4: Run the full check command.** It should PASS.
- [ ] **Step 5: Commit** `feat(frontend): add the quick-add dialog`.

---

### Task 9: Table filters and search

**Files:**
- Create: `frontend/src/components/applications/TableFilters.tsx`
- Modify: `ApplicationsTable.tsx` (render the filters above the table)
- Test: `frontend/src/components/applications/TableFilters.test.tsx`

**Interfaces:**
- Consumes: `useTableParams`, `SEARCH_MAX`, `STATUSES`, `SOURCES`.
- Produces: `TableFilters()`.
  - **Search:** an input with `maxLength={SEARCH_MAX}` and local state, written to the URL 300 ms after the last keystroke.
  - **Status and Source:** selects whose first option is `All`, which removes the param.
  - **Dates:** `<input type="date">` fields labelled `From` and `To`.
    - Each keeps **local state** while you type and writes to the URL **on blur**, or on Enter. Typing a year digit by digit makes the value briefly invalid, and writing that to the URL would clear the field mid-typing.
    - Local state re-syncs from the URL when the URL changes from outside (Clear filters, Back).
    - When the URL's raw `date_to` is before its raw `date_from`, show `End date can't be before start date.` under To. The parser already keeps it out of the request.
  - **Search timing:** the pending 300 ms write is a timer held in a ref. Because the Task 7 setter merges into the current params, changing another filter while a search is pending keeps both. **`Clear filters` cancels the pending timer** before resetting, so a late search write can't bring the search back.
  - **`Clear filters`:** shown only when any filter is set; it resets to `view=table`.
  - Every change resets `page`.

- [ ] **Step 1: Write the failing tests**

```tsx
it('searches after a pause and resets the page', async () => {
  // route page=2; type 'grab' → eventually one request with search=grab&page=1 (not one per keystroke)
})
it('limits search to 100 characters', async () => { /* input maxLength 100; route with 150-char search → request search length 100 */ })
it('filters by status, source and dates', async () => { /* each sends its param */ })
it('flags an end date before the start date and does not send it', async () => { /* message shown; no date_to in request */ })
it('clears every filter', async () => { /* Clear filters → URL '/applications?view=table' */ })
it('keeps a search typed just before another filter changes', async () => {
  // type 'grab', then at once choose Status 'Offer' → after 400 ms the URL and the last request have both search=grab and status=Offer
})
it('Clear filters cancels a pending search', async () => {
  // with status=Offer set, type 'grab', then at once Clear filters → after 400 ms URL is '/applications?view=table' and the input is empty
})
it('writes a date on blur, not while typing', async () => {
  // type '2026-11-01' into From → no request with date_from yet; tab away → request has date_from=2026-11-01
})
it('shows No matches when filters find nothing', async () => { /* total 0 with search → 'No matches' + Clear filters */ })
```

- [ ] **Step 2: Run them.** They should FAIL.
- [ ] **Step 3: Implement** as specified above. Keep the search input in sync when the URL changes from outside (Clear filters, Back).
- [ ] **Step 4: Run the full check command.** It should PASS.
- [ ] **Step 5: Commit** `feat(frontend): add table search and filters`.

---

### Task 10: README and the end-to-end manual walk-through

**Files:**
- Modify: `README.md`, Frontend section: an "Applications page" paragraph covering the board, the table's URL params (`view`, `search`, `status`, `source`, `date_from`, `date_to`, `ordering`, `page`) and quick-add.

- [ ] **Step 1: Write the README paragraph.**
- [ ] **Step 2: Run the full check command,** plus `npm audit --audit-level=high`. Both should PASS.
- [ ] **Step 3: Manual walk-through, native** (`php artisan serve`, `npm run dev`), logged in as `test@example.com`, on the existing dev database.
  - **Ask the user before running `php artisan migrate:fresh --seed`** or any other command that wipes or reseeds the database: it deletes their dev data. If the demo user has no applications and they decline, use quick-add to make a few.
  - Also check in Chrome that typing a year into a date filter never clears the field.
  1. The board shows all seeded applications in the right columns.
  2. Drag a Saved card to Applied. After a refresh it's still in Applied, now with today's date.
  3. Use "Move to…" and the keyboard drag.
  4. Stop `php artisan serve` and move a card: it comes back and the banner shows the network message. Start the server again and the refresh notice's Retry works.
  5. On the table: sort, search, filter, page, refresh (the view is kept) and Back.
  6. Quick-add from the header and from a column's `+ Add`.
  7. In the phone viewport: the columns scroll sideways, a swipe doesn't drag, and "Move to…" works.
- [ ] **Step 4: Repeat steps 1, 2 and 6 with** `docker compose up --build`.
- [ ] **Step 5: Commit** `docs: document the applications page`.
- [ ] **Step 6: Ask the user** before pushing the branch or opening the PR.
