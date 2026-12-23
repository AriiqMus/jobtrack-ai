# Feature 6: Application Detail Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the `/applications/:id` placeholder with a read-first detail page:
- view first, then Edit (every field but status);
- a status menu;
- status history with the time spent in each stage;
- delete;
- an unsaved-changes guard;
- quick-add's "Add and fill in details";
- a session-safe edit draft.

**Architecture:**
- **Router:** the app moves to a data router (one catch-all route around the unchanged `<Routes>`), so `useBlocker` works.
- **Data:** the detail is a TanStack Query entry (`['applications','detail', id]`, `staleTime` 5 min). Every change made here writes or removes that entry and keeps the board and table caches in step, under the existing "refresh the board after the last board change" rule.
- **Form:** edit mode is one react-hook-form + zod form that sends only changed fields.
- **Draft:** a `sessionStorage` draft keeps typed changes through a session ending.

**Tech Stack:** React 19, TypeScript 7, React Router 8 (data router via `createBrowserRouter`), TanStack Query 5, Tailwind 4 + shadcn/ui (radix-nova), react-hook-form + zod 4, lucide-react, Vitest + Testing Library + MSW 3.

**Spec:** `docs/superpowers/specs/2026-12-23-application-detail-page-design.md` (decisions cited as "D5", "D15b" and so on). Builds on spec A, `2026-12-23-applications-page-design.md`.

## Global Constraints

- **Branch and commits:**
  - Branch `feature/application-detail`, already holding the spec commits. Work in `frontend/`, except the README.
  - Conventional commits, each ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  - Commit by path, with `git commit -- <paths>`.
- **Every commit passes** (run in `frontend/`): `npm run lint && npm run format:check && npm run typecheck && npm test && npm run build`. The first run after new imports may print "Vitest failed to find the runner"; re-run it.
- **API:**
  - Every request goes through `apiFetch`.
  - Single responses are `{ data: {...} }`.
  - `GET`, `PATCH` and the status `POST` return the full application with `status_history`, newest first. `DELETE` returns 204.
  - `PATCH` refuses a `status` key.
- **Server limits to mirror:**
  - company and job_title: required, max 150;
  - location: max 150;
  - job_url: http(s), max 500;
  - salary_min and salary_max: integers 0–1,000,000, with max ≥ min;
  - date_applied: `Y-m-d`, ≥ 1900-01-01;
  - interview_at: ISO with `Z` or `±HH:MM`;
  - notes: max 10,000;
  - job_description: max 20,000.
- **Query keys** only from `src/api/queryKeys.ts`. **Mutation keys:**

  | Mutation | Key |
  |---|---|
  | Move | `['boardChange','move']` (exists) |
  | Create | `['boardChange','create']` (exists) |
  | Save | `['boardChange','update']` |
  | Delete | `['boardChange','delete']` |

- **Detail query:** `staleTime: 5 * 60_000` and `refetchOnWindowFocus: false`.
- **Code rules:** no `dangerouslySetInnerHTML`, no TypeScript `enum`s, no constructor parameter properties. All text is rendered by React.
- **No new npm dependency.** The shadcn `textarea` and `alert-dialog` are generated files on the existing `radix-ui` package. If the generator asks to overwrite `button.tsx`, answer no.
- **Tests:**
  - colocated `*.test.ts(x)`;
  - MSW fails any unhandled request;
  - time zones via `vi.stubEnv('TZ', …)`;
  - "now" via `vi.useFakeTimers({ toFake: ['Date'] })` plus `vi.setSystemTime`, only in pure tests.
- **Exact copy** (tests assert these):
  - **Page:**
    - `← Back to board` / `← Back to table`
    - `This application doesn't exist` + `Back to applications`
    - `Edit`, menu `More actions` → `Delete`
    - status trigger `Status: {status}`, items `Move to {status}`, pending `Saving…`
  - **Sections and history:**
    - `+ Add interview time`, `+ Add notes`, `+ Add job description`
    - `Show more` / `Show less`; `(past)`
    - `Dates are when each change was recorded.`; row date `recorded {d MMM yyyy}`
    - durations `under a day` / `1 day` / `{n} days` / `{n} weeks` (60 days and over), the current one followed by ` so far`
    - salary `RM 6,000 – 8,000 / month`, `From RM 6,000 / month`, `Up to RM 8,000 / month`
  - **Edit form:**
    - `Status isn't edited here. Use the status menu after saving.`
    - `In your timezone (GMT+08:00)` (the offset computed)
    - `● Unsaved changes`, `Cancel`, `Save`, `Saving…`
    - labels: `Interview time`, `Notes`, `Company`, `Job title`, `Location`, `Source` (option `None`), `Job link`, `Minimum salary (RM / month)`, `Maximum salary (RM / month)`, `Date applied`, `Job description`
  - **Validation:**
    - `Enter the company.`, `Company must be 150 characters or fewer.`
    - `Enter the job title.`, `Job title must be 150 characters or fewer.`
    - `Location must be 150 characters or fewer.`
    - `Enter a full link starting with http:// or https://.`, `Job link must be 500 characters or fewer.`
    - `Enter a whole number from 0 to 1,000,000.`
    - `The maximum salary must be at least the minimum salary.`
    - `Enter a date from 1900 onwards.`
    - `Notes must be 10,000 characters or fewer.`, `Job description must be 20,000 characters or fewer.`
    - `Enter a complete date`, `Enter a complete date and time`
  - **Dialogs:**
    - Discard: `Discard your changes?`, `Your changes to {company}, {job title} haven't been saved.`, `Keep editing` / `Discard`
    - Delete: `Delete {company}, {job title}?`, `This also deletes its status history. You can't undo this.`, `Cancel` / `Delete`, `Deleting…`
  - **Quick-add and draft:**
    - quick-add's `Add and fill in details`
    - `You have unsaved changes from {h:mm am/pm}.` + `Restore` / `Discard`
- **Out of scope:** a full add page, status in the form, editing history, match analysis and the Analyse button (Week 7), reminders, toasts, Playwright.
- **Ask the user before:** pushing, opening the PR, adding a dependency, or running `migrate:fresh`, `db:seed` or anything that wipes or reseeds the dev database.
- **Mentor protocol (user requirement):**
  - Inline, one task at a time.
  - **Before** each task: objective, problem, files, approach, alternatives, risks.
  - **After** each task: summary, files changed, how it works, how to test, likely errors and debugging, concepts, 1–2 exercises.
  - Then **stop and wait for the user's OK.** After Task 1, also explain the router move to the user (spec D2).

## Review Focus

These are the inputs or conditions the spec implies but doesn't spell out, most likely to hurt a user. Each has a test in the task that owns the code.

1. **Going from one detail page straight to another** (`/applications/a` → `/applications/b`, e.g. via Back then another card, or two quick links). Edit mode, the form, the `deleted` flag and the draft notice must not carry over. → Task 3 `starts fresh when the id changes` (the page is keyed by id).
2. **A salary of 0, and a cleared salary.** 0 is a real value and must be sent as `0`; only an empty input sends `null`. → Task 6 `sends 0 as a salary and an emptied salary as null`.
3. **Whitespace-only text.** Notes or a location of only spaces counts as empty: sent as `null` if it had a value, not sent if it was already empty. → Task 6 `treats whitespace-only text as empty`.
4. **A job link typed without a scheme** (`grab.careers/jobs/1`). It must be refused with the http(s) message, not sent for a 422 or stored as a broken link. → Task 6 `refuses a job link without http(s)`.
5. **Double-clicking Save** must send one PATCH. → Task 6 `double-clicking Save sends one PATCH`.

---

### Task 1: Move to a data router

**Files:**
- Modify: `frontend/src/main.tsx`, `frontend/src/test/renderWithProviders.tsx`, `frontend/src/App.tsx` (comment only)
- Test: `frontend/src/test/renderWithProviders.test.tsx`

**Interfaces:**
- Produces: the app and every test run inside a data router; `useBlocker` is callable anywhere under `<App/>` or beside it in `renderWithProviders(ui)`. `renderWithProviders(ui, { route?, state? })` keeps its signature and its `{ ...RenderResult, queryClient, user }` result.

- [ ] **Step 1: Write the failing test**

```tsx
it('renders inside a data router, so useBlocker works', () => {
  function BlockerProbe() { const blocker = useBlocker(false); return <p>blocker {blocker.state}</p> }
  renderWithProviders(<BlockerProbe />)
  expect(screen.getByText('blocker unblocked')).toBeInTheDocument()
})
it('still starts at the given route and state', () => {
  function Where() { const l = useLocation(); return <p>{l.pathname + l.search} {String((l.state as {x?: number})?.x)}</p> }
  renderWithProviders(<Where />, { route: '/a?b=1', state: { x: 7 } })
  expect(screen.getByText('/a?b=1 7')).toBeInTheDocument()
})
```

- [ ] **Step 2: Run it.** `npx vitest run src/test/renderWithProviders.test.tsx`. Expected: the first test FAILS (useBlocker must be used within a data router); the second passes.
- [ ] **Step 3: Implement.**
  - `renderWithProviders`: build `createMemoryRouter([{ path: '*', element: <>{ui}<LocationDisplay /></> }], { initialEntries: [{ ...splitRoute(route), state }] })` and render `<RouterProvider router={router} />` inside the `QueryClientProvider`.
  - `main.tsx`: `const router = createBrowserRouter([{ path: '*', element: <App /> }])`, created once at module level, and render `<RouterProvider router={router} />` in place of `<BrowserRouter><App/></BrowserRouter>`.
  - Update `App.tsx`'s header comment: providers and the data router live in `main.tsx`; the `<Routes>` below are descendant routes.
- [ ] **Step 4: Run the full check command.** Expected: PASS, with every existing test unchanged.
- [ ] **Step 5: Manual check.** `npm run dev`: log in, open the board, the table and a placeholder page. Browser Back and Forward still work.
- [ ] **Step 6: Commit** `refactor(frontend): run the app in a data router`.

---

### Task 2: Detail data layer

**Files:**
- Modify: `frontend/src/api/applications.ts`, `frontend/src/api/types.ts`, `frontend/src/hooks/useMoveApplication.ts`, `frontend/src/test/fixtures.ts`
- Create: `frontend/src/hooks/useApplication.ts`
- Test: `frontend/src/hooks/useApplication.test.tsx`, `frontend/src/hooks/useMoveApplication.test.tsx` (update)

**Interfaces:**
- Produces:
  - `type ApplicationChanges = Partial<{ company: string; job_title: string; location: string | null; job_url: string | null; source: ApplicationSource | null; salary_min: number | null; salary_max: number | null; date_applied: string | null; interview_at: string | null; notes: string | null; job_description: string | null }>` in `api/types.ts`.
  - `getApplication(id: string): Promise<Application>`.
  - `updateApplication(id: string, changes: ApplicationChanges): Promise<Application>`, a PATCH with exactly the given keys.
  - `deleteApplication(id: string): Promise<void>`.
  - `DETAIL_STALE_MS = 5 * 60_000`.
  - `useApplication(id: string, options?: { enabled?: boolean }): UseQueryResult<Application, ApiError>`.
  - Fixtures: `makeDetail(overrides?: Partial<Application>): Application` (adds `notes: null`, `job_description: null`, and one `Saved` history entry) and `detailHandler(app: Application | 404)`, which answers `GET /applications/:id`.
  - `useMoveApplication`'s `onSuccess` now does `await qc.cancelQueries({ queryKey: applicationKeys.detail(app.id) })`, then `setQueryData(applicationKeys.detail(app.id), app)`, in place of invalidating it. Cancelling first means an older detail response still in flight can't overwrite the newer one. A 404 also calls `removeQueries(detail(id))`.

- [ ] **Step 1: Write the failing tests**

```tsx
// useApplication.test.tsx
it('loads one application with its history', async () => { /* detailHandler(app) → data.status_history length 1 */ })
it('makes no request when the detail is already cached and fresh', async () => {
  // queryClient.setQueryData(detail(id), app); render useApplication(id) → no GET (no handler registered)
})
it('reports a 404 as an ApiError with status 404', async () => {})
it('does not fetch while disabled', async () => {})
// useMoveApplication.test.tsx: replace 'invalidates table and detail data on success' with:
it('writes the response into the detail cache and invalidates the table', async () => {
  // detail cached before the move; after success: getQueryData(detail).status === 'Applied',
  // its status_history comes from the response, and isInvalidated is false for detail, true for tables
})
it('removes the cached detail when the application no longer exists', async () => {})
it('an older detail response in flight cannot overwrite the moved status', async () => {
  // detail GET held (refetch started), move succeeds, then release the GET with the old status → cache keeps the new status
})
```

- [ ] **Step 2: Run them.** Expected: FAIL (`useApplication` missing; the detail still invalidated).
- [ ] **Step 3: Implement** the API functions, `useApplication`, the fixtures and the `useMoveApplication` change. The status POST's response type is `Application` with `status_history`; write it whole.
- [ ] **Step 4: Run the full check command.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): add the application detail data layer`.

---

### Task 3: The detail page in view mode

**Files:**
- Create:
  - `frontend/src/pages/ApplicationDetailPage.tsx`
  - `frontend/src/components/application-detail/DetailHeader.tsx`
  - `frontend/src/components/application-detail/DetailSections.tsx` (interview, notes, details, job description, add prompts)
  - `frontend/src/components/application-detail/StatusHistory.tsx`
  - `frontend/src/lib/stageDurations.ts`
  - `frontend/src/lib/formatApplication.ts`
- Modify: `frontend/src/App.tsx` (route), `frontend/src/lib/dates.ts`
- Test: `frontend/src/pages/ApplicationDetailPage.test.tsx`, `frontend/src/lib/stageDurations.test.ts`, `frontend/src/lib/formatApplication.test.ts`

**Interfaces:**
- Consumes: `useApplication`, `makeDetail`, `detailHandler` (Task 2).
- Produces:
  - `formatDuration(ms: number): string`
  - `stageDurations(history: StatusHistoryItem[], now: Date): { entry: StatusHistoryItem; duration: string; current: boolean }[]`, newest first. `duration` already includes ` so far` for the current entry.
  - `formatSalary(min: number | null, max: number | null): string | null`
  - `httpUrlOrNull(url: string | null): string | null`
  - `formatDateTime(iso: string): string` in `dates.ts`, e.g. `Tue, 5 Jan 2027, 10:00 am` in the browser's zone
  - `needsFolding(text: string): boolean`: true when the text has over 600 characters or over 8 lines. It's the one rule for Show more, in the app and in tests.
  - `ApplicationDetailPage`, routed at `/applications/:id` and rendered as `<DetailView key={id} id={id} />`, so a new id starts fresh.
  - `DetailSections` props: `{ app: Application; onAdd: (field: 'interview_at' | 'notes' | 'job_description') => void; addDisabled?: boolean }`. The page passes a no-op `onAdd` until Task 6.
  - `DetailHeader` props: `{ app: Application; back: { to: string; label: string }; actions: ReactNode }`.

- [ ] **Step 1: Write the failing tests**

```ts
// stageDurations.test.ts (Date faked to 2026-12-23T04:00:00Z)
it('measures each stage to the next newer entry, and the current one to now', () => {
  // history newest first: Interview 2026-12-20, Applied 2026-12-12, Saved 2026-12-10
  // → ['3 days so far', '8 days', '2 days']
})
it('folds text over 600 characters or over 8 lines, and nothing else', () => { /* 601 chars true; 600 chars on one line false; 9 short lines true; 8 lines false */ })
it('words durations', () => { /* 3h → 'under a day'; 1d → '1 day'; 59d → '59 days'; 63d → '9 weeks' */ })
// formatApplication.test.ts
it('formats salary ranges', () => { /* (6000,8000) 'RM 6,000 – 8,000 / month'; (6000,null) 'From RM 6,000 / month'; (null,8000) 'Up to RM 8,000 / month'; (null,null) null */ })
it('only accepts http and https links', () => { /* 'javascript:alert(1)' null; 'grab.com' null; 'https://x.io' kept */ })
```

```tsx
// ApplicationDetailPage.test.tsx (route /applications/:id via renderWithProviders(<App/>))
it('shows the sections in order: interview, notes, details, job description', async () => {})
it('hides empty fields and offers the three add prompts', async () => {
  // makeDetail with no interview, notes, description, location, salary, link → buttons 'Add interview time',
  // 'Add notes', 'Add job description'; no 'Details' heading
})
it('opens the job link in a new tab, and shows a non-http link as text', async () => {})
it('renders text literally', async () => { /* notes '<b>x</b>' visible as text */ })
it('shows the interview time in the browser time zone, marking a past one', async () => {
  // TZ Asia/Kuala_Lumpur, interview_at '2027-01-05T02:00:00Z' → 'Tue, 5 Jan 2027, 10:00 am'
})
it('folds a long job description behind Show more', async () => {})
it('shows the history newest first with recorded dates and time spent', async () => {
  // caption 'Dates are when each change was recorded.'; first row 'recorded 20 Dec 2026'
})
it('shows a skeleton, then the page', async () => {})
it("shows that an unknown or invalid id doesn't exist", async () => { /* 404 → "This application doesn't exist", link 'Back to applications' → /applications */ })
it('shows an error with Retry for other failures', async () => {})
it('starts fresh when the id changes', async () => {
  // Review Focus 1: render /applications/a; navigate (test button) to /applications/b → b's company shown,
  // nothing of a's left
})
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **Route:** in `App.tsx`, `/applications/:id` renders `ApplicationDetailPage`.
  - **Layout** (D8): two columns at `lg` (main plus history), one column below.
  - **Header:** title `{company}, {job_title}`; the meta line joins location · source · `Applied {formatDateOnly}`, skipping empty parts.
  - **Back link:** for now always `← Back to board` → `/applications` (Task 4 makes it remember).
  - **Header actions:** none yet. The status menu (Task 5), `Edit` (Task 6) and `More actions` → Delete (Task 8) arrive with their behaviour, rather than as dead controls now. The page passes `actions={null}` until then.
  - **Notes and description:** `whitespace-pre-wrap break-words`. The description folds (`line-clamp-8`) with a Show more / Show less toggle exactly when `needsFolding(description)` is true. There's no layout measuring, so the app and the tests use the same rule.
  - **Not found:** a 404 is `error instanceof ApiError && error.status === 404`.
- [ ] **Step 4: Run the full check command.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): show an application's details and history`.

---

### Task 4: Back remembers where you came from

**Files:**
- Create: `frontend/src/lib/backTarget.ts`
- Modify:
  - `frontend/src/components/applications/ApplicationCard.tsx` (company link state)
  - `frontend/src/components/applications/Board.tsx` (`open`)
  - `frontend/src/components/applications/ApplicationsTable.tsx` (link and `openRow`)
  - `frontend/src/pages/ApplicationDetailPage.tsx`
- Test: `frontend/src/lib/backTarget.test.ts`, plus `frontend/src/pages/ApplicationDetailPage.test.tsx` (add)

**Interfaces:**
- Produces:
  - `type DetailState = { from?: { pathname: string; search: string }; edit?: boolean }`
  - `fromHere(location: { pathname: string; search: string }): DetailState`
  - `backTarget(state: unknown): { to: string; label: '← Back to board' | '← Back to table' }`
  - Every link or navigation into `/applications/:id` passes `state: fromHere(location)`.

- [ ] **Step 1: Write the failing tests**

```ts
it('returns to the table with its filters', () => { /* from {pathname:'/applications', search:'?view=table&status=Offer&page=2'} → to '/applications?view=table&status=Offer&page=2', label '← Back to table' */ })
it('returns to the board', () => { /* search '' → '/applications', '← Back to board' */ })
it('falls back to the board without a from, or with a malformed one', () => { /* undefined, {}, {from: 3} → '/applications' */ })
```

```tsx
it('Back returns to the filtered table a row was opened from', async () => { /* table route with filters → click row → Back → location equals the table URL */ })
it('Back returns to the board a card was opened from', async () => {})
it('Back goes to the board when the page was opened directly', async () => {})
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** `backTarget` reads `from` defensively: an unknown shape falls back to the board. The card's company `Link`, the board's `open`, the table's company `Link` and `openRow` all pass `state: fromHere(useLocation())`.
- [ ] **Step 4: Run the full check command.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): return to the board or filtered table from an application`.

---

### Task 5: Status menu on the detail page

**Files:**
- Create: `frontend/src/components/application-detail/DetailStatusMenu.tsx`
- Modify: `frontend/src/pages/ApplicationDetailPage.tsx`
- Test: `frontend/src/pages/ApplicationDetailPage.test.tsx` (add)

**Interfaces:**
- Consumes: `useMoveApplication`, `usePendingMoveIds`, `MoveErrorBanner`, `toListItem`, `StatusBadge`.
- Produces: `DetailStatusMenu({ app, disabled }: { app: Application; disabled: boolean })`. Its trigger reads `Status: {status}`, or `Saving…` while pending, and is disabled while pending or when `disabled`. The page exposes `statusSaving: boolean` for Task 6's Edit button.

- [ ] **Step 1: Write the failing tests**

```tsx
it('changes status with no board cached, and updates the history from the response', async () => {
  // open page directly; Status: Saved → Move to Applied → POST sent; history top row 'Applied';
  // meta shows 'Applied 23 Dec 2026' from the response; no GET of the detail after the POST
})
it('is disabled while saving', async () => { /* POST held → trigger 'Saving…' disabled */ })
it('shows the move banner and keeps the old status on failure', async () => {})
it("shows that the application doesn't exist after a 404", async () => {})
it('moves the card on a cached board too', async () => {})
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** The menu items call `move(toListItem(app), status)` for every status except the current one. The page renders `MoveErrorBanner` from the same `useMoveApplication` instance. Being non-optimistic on this page needs no extra code: the badge reads the detail cache, which only changes when the response is written (Task 2).
- [ ] **Step 4: Run the full check command.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): change status from the application page`.

---

### Task 6: Edit form and Save

**Files:**
- Create:
  - `frontend/src/lib/applicationForm.ts`
  - `frontend/src/hooks/useUpdateApplication.ts`
  - `frontend/src/components/application-detail/EditForm.tsx`
  - `frontend/src/components/ui/textarea.tsx` (shadcn)
- Modify: `frontend/src/pages/ApplicationDetailPage.tsx`, `frontend/src/components/application-detail/DetailSections.tsx`
- Test: `frontend/src/lib/applicationForm.test.ts`, `frontend/src/components/application-detail/EditForm.test.tsx`

**Interfaces:**
- Consumes: `updateApplication`, `ApplicationChanges` (Task 2), `replaceCard` and `refreshBoardIfIdle` (`boardCache`), `applyApiErrors`, `DetailState` (Task 4).
- Produces:
  - `type ApplicationFormValues`: every field a string (`source` is `''` for None).
  - `applicationFormSchema` (zod, with the exact copy).
  - `toFormValues(app: Application): ApplicationFormValues`
  - `toChanges(original: ApplicationFormValues, values: ApplicationFormValues): ApplicationChanges`: trims, treats `''` as `null`, numbers via `Number`, `interview_at` via `localInputToIso`. Keys appear only where the result differs from the original's result.
  - `localInputToIso(local: string): string`: `'2027-01-05T10:00'` gives `'2027-01-05T10:00:00+08:00'` in Asia/Kuala_Lumpur, using that moment's own offset.
  - `isoToLocalInput(iso: string): string`
  - `timezoneLabel(at?: Date): string`, e.g. `'GMT+08:00'`
  - `useUpdateApplication(id: string, { onGone }: { onGone: () => void })`: a mutation with key `['boardChange','update']`.
    - `onSuccess` first cancels any detail fetch in flight (`await qc.cancelQueries({ queryKey: detail(id) })`), then writes the detail cache, calls `replaceCard(qc, toListItem(app))` and invalidates `applicationKeys.tables`.
    - **A 404** calls `removeCard(qc, id)` and `onGone()`. The page then sets `gone`, which disables the detail query and shows "This application doesn't exist" with no extra GET; its unmount cleanup removes the cached detail, the same pattern as delete.
    - `onSettled` calls `refreshBoardIfIdle`.
  - `EditForm({ app, focusField, onDone, onDirtyChange, onSavingChange })`, where `onDone()` returns to view mode.
  - The page's `editing` state, entered by `Edit`, by an add prompt (focusing that field) or by `location.state.edit`. The flag is consumed once via `navigate(pathname + search, { replace: true, state: { from: state.from } })`.

- [ ] **Step 1: Write the failing tests**

```ts
// applicationForm.test.ts
it('converts local interview input to ISO with the browser offset', () => { /* TZ Asia/Kuala_Lumpur → '+08:00'; TZ America/New_York '2027-07-05T10:00' → '-04:00', '2027-01-05T10:00' → '-05:00' */ })
it('round-trips a stored interview time to the input', () => {})
it('sends only changed fields', () => { /* change notes only → { notes: 'x' } */ })
it('sends a cleared field as null', () => { /* location 'KL' → '' → { location: null } */ })
it('sends 0 as a salary and an emptied salary as null', () => {})        // Review Focus 2
it('treats whitespace-only text as empty', () => { /* notes null → '   ' → {}; notes 'a' → '  ' → { notes: null } */ })  // Review Focus 3
it('validates with the exact messages', () => { /* each rule from Global Constraints, incl. salary range under salary_max */ })
it('refuses a job link without http(s)', () => { /* 'grab.careers/jobs/1' → 'Enter a full link starting with http:// or https://.' */ })  // Review Focus 4
```

```tsx
// EditForm.test.tsx (through the page, renderWithProviders(<App/>))
it('opens with every field in page order, and the status menu and More actions disabled', async () => {
  // shows 'Status isn't edited here. Use the status menu after saving.'
})
it('saves only the changed fields, then shows the new values', async () => { /* PATCH body exactly { notes: 'Bring portfolio' } */ })
it('leaves edit mode without a request when nothing changed', async () => {})
it('blocks a half-typed date or interview time', async () => {
  // stub validity: Object.defineProperty(input, 'validity', { value: { badInput: true } }) on Date applied
  // → 'Enter a complete date', no PATCH; same for Interview time → 'Enter a complete date and time'
})
it('sends a truly emptied interview time as null', async () => {})
it('shows a server field error under its field', async () => { /* 422 fields.job_url */ })
it("a 404 on Save removes the card from the board and shows that it doesn't exist", async () => {
  // board cached; PATCH → 404 → board cache lacks the card; "This application doesn't exist" shown; no GET of the detail
})
it('an older detail response in flight cannot overwrite the saved values', async () => {})
it('shows Saving… and disables Save while saving', async () => {})
it('double-clicking Save sends one PATCH', async () => {})       // Review Focus 5
it('updates the cached board card, invalidates the table and refreshes the board once', async () => {})
it('opens focused on the field an add prompt names', async () => { /* click 'Add notes' → Notes textarea has focus */ })
it('opens in edit mode from location state, then clears the flag but keeps from', async () => {
  // route state { edit: true, from: { pathname: '/applications', search: '?view=table' } } → form open;
  // after the replace, history state has from and no edit; Back label '← Back to table'
})
it('disables Edit while a status change is saving', async () => {})
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Run `yes n | npx shadcn add textarea`.
  - **Half-typed dates** (D11): `zodResolver` ignores `register`'s own `validate`. So the form's submit handler first checks the date and interview inputs' `validity.badInput` (refs merged with `register`'s ref), calls `setError` with the copy and returns. Only then does it call `form.handleSubmit(save)`.
  - **Saving:** disable Save while `isSubmitting` (React flushes the disabled state before a second click).
  - **The hint** uses `timezoneLabel(new Date())`.
  - **Pinned:** the field order, the sticky bar, and `● Unsaved changes` shown when `isDirty`.
  - `DetailSections`' `onAdd` now enters edit mode focused on that field (via `setFocus` after mount).
- [ ] **Step 4: Run the full check command.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): edit and save an application`.

---

### Task 7: Unsaved-changes guard

**Files:**
- Create:
  - `frontend/src/lib/unsavedChanges.ts`
  - `frontend/src/hooks/useUnsavedChangesGuard.ts`
  - `frontend/src/components/application-detail/DiscardChangesDialog.tsx`
  - `frontend/src/components/ui/alert-dialog.tsx` (shadcn)
- Modify: `frontend/src/components/application-detail/EditForm.tsx`, `frontend/src/components/layout/LogoutButton.tsx`
- Test: `frontend/src/hooks/useUnsavedChangesGuard.test.tsx`, plus `frontend/src/components/application-detail/EditForm.test.tsx` and `frontend/src/components/layout/AppLayout.test.tsx` (add)

**Interfaces:**
- Produces:
  - `unsavedChanges`: `setUnsavedChanges(owner: UnsavedOwner | null)` and `useUnsavedChanges(): UnsavedOwner | null` (via `useSyncExternalStore`), with `type UnsavedOwner = { label: string; onDiscard: () => void }`. `label` is the `{company}, {job title}` text the dialog names. `onDiscard` is how Log out tells the open form it's being discarded (Task 11 uses it for the draft).
  - `useUnsavedChangesGuard({ active, label }: { active: boolean; label: string }): { blocker: Blocker }`. While `active`:
    - `useBlocker(({ currentLocation, nextLocation }) => getToken() !== null && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search))`;
    - a `beforeunload` listener calling `preventDefault()`;
    - `setUnsavedChanges(label)`, cleared on inactive or unmount.
  - `DiscardChangesDialog({ open, label, onKeep, onDiscard })` with the exact copy.
  - `EditForm` passes `active = isDirty`, so the guard stays on while a save is in flight. The token check in the blocker lets the login redirect through when the session ends. Cancel when dirty opens the dialog, and when clean leaves at once. The blocker's `blocked` state opens the dialog: Discard calls `blocker.proceed()`, Keep editing calls `blocker.reset()`.
  - `LogoutButton`: when `useUnsavedChanges()` isn't null, it opens the dialog first. Discard calls `owner.onDiscard()`, clears the store, then logs out.

- [ ] **Step 1: Write the failing tests**

```tsx
it('asks before Cancel discards changes; Keep editing keeps the text', async () => {})
it('Cancel on a clean form leaves without asking', async () => {})
it('blocks an in-app link and Back while dirty, and lets them through after Discard', async () => {
  // sidebar link 'Dashboard' → dialog; Keep editing → still on page with text; again → Discard → /dashboard.
  // test Back button (navigate(-1)) → dialog → Discard → previous page
})
it('prevents beforeunload only while dirty', async () => {
  // const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); e.defaultPrevented
})
it('does not ask after a successful save', async () => {})
it('asks first when leaving during a save', async () => { /* PATCH held; click a sidebar link → dialog shown */ })
it('does not block the redirect when the session ends', async () => { /* dirty form; PATCH → 401 → location /login, no dialog */ })
// AppLayout.test.tsx
it('Log out asks first when a form is dirty', async () => { /* Keep editing → no POST /auth/logout; Discard → logout POST, /login */ })
it('Log out does not ask when nothing is dirty', async () => {})
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Run `yes n | npx shadcn add alert-dialog`. Keep the dialog in one component used by Cancel, the blocker and `LogoutButton`.
- [ ] **Step 4: Run the full check command.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): ask before discarding unsaved changes`.

---

### Task 8: Delete

**Files:**
- Create: `frontend/src/hooks/useDeleteApplication.ts`, `frontend/src/components/application-detail/DeleteApplicationDialog.tsx`
- Modify: `frontend/src/pages/ApplicationDetailPage.tsx`
- Test: `frontend/src/pages/ApplicationDetailPage.test.tsx` (add)

**Interfaces:**
- Consumes: `deleteApplication`, `removeCard`, `refreshBoardIfIdle`, `backTarget`, `useApplication(id, { enabled })`.
- Produces: `useDeleteApplication(id: string, { onDeleted }: { onDeleted: () => void })`, a mutation with key `['boardChange','delete']`.
  - **It treats a 404 as success** by catching `ApiError` 404 in `mutationFn`.
  - **On success it calls `onDeleted()` first.** The page sets `deleted`, which disables the query; then the hook cancels any detail fetch, removes the card from the board, invalidates the table, calls `refreshBoardIfIdle`, and the page navigates `backTarget(state).to` with `replace: true`.
  - **The page's unmount cleanup** calls `removeQueries(detail(id))` when `deleted`.
  - **A failed delete** (anything but 404) keeps the dialog open, shows the error message (`error.message` from `ApiError`) inside it, and re-enables Delete for another try. Nothing is removed from any cache.

- [ ] **Step 1: Write the failing tests**

```tsx
it('asks before deleting; Cancel keeps it', async () => {})
it('is unavailable in edit mode', async () => {})
it('after confirming, returns to the Back target and replaces the history entry', async () => {
  // opened from the filtered table; Delete → confirm → location equals the table URL; test Back button doesn't return to the deleted page
})
it('removes the card from the cached board and invalidates the table', async () => {})
it('never refetches the deleted application or flashes a loading or missing state', async () => {
  // DELETE handled; no GET /applications/:id after it; neither the skeleton nor "doesn't exist" appears before navigation
})
it('removes the cached detail once the page has closed', async () => {})
it('treats a 404 as deleted', async () => {})
it('shows Deleting… and disables the button while deleting', async () => {})
it('keeps the dialog open with the error when delete fails, and lets you try again', async () => {
  // DELETE → 500 → dialog still open, error message shown, page still there; DELETE succeeds on the next click → leaves
})
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** the `More actions` menu (disabled while editing) with `Delete`, the dialog, the hook and the page wiring, in the order above.
- [ ] **Step 4: Run the full check command.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): delete an application`.

---

### Task 9: Quick-add "Add and fill in details"

**Files:**
- Modify: `frontend/src/components/applications/QuickAddDialog.tsx`, `frontend/src/hooks/useCreateApplication.ts`
- Test: `frontend/src/components/applications/QuickAddDialog.test.tsx` (add)

**Interfaces:**
- Consumes: `fromHere`, `DetailState` (Task 4); the page's edit-flag handling (Task 6).
- Produces: `useCreateApplication`'s `onSuccess` also calls `setQueryData(applicationKeys.detail(app.id), app)`. `QuickAddDialog` renders, in order, `Cancel` (button), `Add and fill in details` (`type="button"`, calling `form.handleSubmit(values => save(values, { open: true }))`) and `Add` (`type="submit"`, primary). With `open`, after success it closes and navigates to `/applications/{id}` with `state: { ...fromHere(location), edit: true }`.

- [ ] **Step 1: Write the failing tests**

```tsx
it('Add and fill in details creates once and opens the new application in edit mode without a GET', async () => {
  // one POST; location /applications/{new id}; Company input shows the typed company; no GET /applications/:id
})
it('Back from there returns to where the dialog was opened', async () => {})
it('Enter means Add, not Add and fill in details', async () => { /* type, press Enter in Job title → stays on /applications */ })
it('shows the view, not the form, after a refresh', async () => {
  // after landing, re-render a fresh router at the same entry with the replaced state → view mode
})
it('both buttons are disabled while saving, and a double click sends one POST', async () => {})
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the full check command.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): add and fill in details from quick-add`.

---

### Task 10: README, full check and manual walk-through

**Files:**
- Modify: `README.md`, Frontend section. An "Application page" paragraph covering:
  - view, then Edit;
  - the status menu;
  - history with recorded dates;
  - delete;
  - Back;
  - "Add and fill in details";
  - the unsaved-changes prompts.

  Update the route table row for `/applications/:id`.

- [ ] **Step 1: Write the README paragraph.**
- [ ] **Step 2: Run the full check command,** plus `npm audit --audit-level=high`. Expected: PASS, 0 high or critical vulnerabilities.
- [ ] **Step 3: Manual walk-through in Chrome,** native servers, on the existing dev data as `test@example.com`. **Ask the user before** `migrate:fresh` or `db:seed`. Afterwards, remove or restore anything created or changed. Check:
  1. Open from the board and from a filtered table; Back returns to each.
  2. Edit every field and save; the board and table show the change.
  3. Type a year into Date applied and Interview time without finishing, then Save: the "complete" messages appear.
  4. With unsaved changes, try Cancel, a sidebar link, browser Back, Log out and closing the tab: each asks.
  5. Change status here; the history gains a row with the time spent.
  6. Delete, and return to the board or table.
  7. "Add and fill in details" from a column.
  8. 360 px viewport: one column, history below.
- [ ] **Step 4: Commit** `docs: document the application page`.
- [ ] **Step 5: If Task 11 is postponed,** ask the user about pushing and opening the PR now.

---

### Task 11: Keep typed text when the session ends (draft)

Built last so it can be postponed (D15b.9).

**Files:**
- Create: `frontend/src/lib/drafts.ts`, `frontend/src/hooks/useEditDraft.ts`, `frontend/src/components/application-detail/DraftNotice.tsx`
- Modify:
  - `frontend/src/components/application-detail/EditForm.tsx`
  - `frontend/src/pages/ApplicationDetailPage.tsx`
  - `frontend/src/hooks/useAuth.ts` (prune when the user is known)
  - `frontend/src/components/layout/LogoutButton.tsx` (clear all on a deliberate logout)
  - `README.md` (one sentence)
- Test: `frontend/src/lib/drafts.test.ts`, `frontend/src/hooks/useEditDraft.test.tsx`, `frontend/src/pages/ApplicationDetailPage.draft.test.tsx`

**Interfaces:**
- Produces:
  - `type Draft = { savedAt: string; changes: Partial<ApplicationFormValues> }`
  - `draftKey(userId: string, applicationId: string): string`, giving `jobtrack.draft.{userId}.{applicationId}`
  - `readDraft(userId, applicationId): Draft | null`
  - `writeDraft(userId, applicationId, draft: Draft): void`
  - `clearDraft(userId, applicationId): void`
  - `clearAllDrafts(): void`
  - `pruneDrafts(userId: string): void`, which deletes keys of other users

  Every storage call is in `try/catch` and silent on failure. Unparseable JSON reads as `null` and is removed.
  - `useEditDraft({ userId, applicationId, original, values, dirty, badInputFields }): { scheduleWrite(): void; writeNow(): void; discard(): void; markLeaving(): void }`. `badInputFields(): Set<'date_applied' | 'interview_at'>` reads the inputs' `validity.badInput` at write time:
    - a 500 ms debounced write of the changed fields (`values` vs `original`, form values);
    - `writeNow` on Save press;
    - `discard` cancels the pending write, then clears;
    - its unmount cleanup writes immediately when `dirty` and `markLeaving` hasn't been called;
    - **a field in `badInputFields()` is left out** of every draft, so a half-typed date can never come back as a cleared (null) value.
  - **Log out + Discard:** the form's `UnsavedOwner.onDiscard` (Task 7) calls `discard()` and `markLeaving()`, so the pending write is cancelled and the unmount writes nothing.
  - **A 404 on Save** (Task 6's `onGone`) also calls `discard()` and `markLeaving()`: the application is gone.
  - `DraftNotice({ savedAt, onRestore, onDiscard })` with the exact copy. While it shows, the page passes `addDisabled` and disables `Edit`.
  - **Restore** opens the form with `toFormValues(latest)` as the baseline and the draft's fields applied as dirty values.

- [ ] **Step 1: Write the failing tests**

```ts
// drafts.test.ts
it('stores only the given changes with the save time, under the user and application key', () => {})
it('prunes other users drafts and keeps this user\'s', () => {})
it('stays silent and reads nothing when storage throws', () => { /* vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError') }) */ })
```

```tsx
// ApplicationDetailPage.draft.test.tsx
it('keeps the text through a 401 on Save, then offers it back after logging in', async () => {
  // edit notes → Save → PATCH 401 → /login, no discard dialog; log in → open the application →
  // 'You have unsaved changes from …' → Restore → Notes shows the typed text in edit mode
})
it('keeps the text through a 401 while typing', async () => {
  // type, wait 600 ms (real timers), a background GET /me → 401 → /login; log in, reopen → notice offered
})
it('offers no draft after a successful Save, Discard or delete', async () => {})
it('keeps a failed Save draft (500)', async () => {})
it('cancels the pending write when Save succeeds', async () => { /* type, Save within 500 ms → success → no draft key afterwards */ })
it('restores on top of the latest server data, keeping a field changed elsewhere', async () => {
  // draft { notes }; server now has location 'Penang' → Restore → Location 'Penang', Notes from the draft; Save sends only notes
})
it('never offers the draft to another user, and deletes it', async () => {
  // draft for ann; log in as bob on the tab → no notice; sessionStorage has no ann key
})
it('waits for Restore or Discard before Edit and the add prompts work', async () => {})
it('edits and saves normally when sessionStorage throws', async () => {})
it('a deliberate Log out clears the drafts', async () => {})
it('Log out + Discard from a dirty form leaves no draft', async () => {
  // type in Notes (pending write); Log out → Discard → sessionStorage has no jobtrack.draft.* key after the form unmounts
})
it('leaves a half-typed interview time out of the draft', async () => {
  // stored interview_at set; stub Interview time validity.badInput; type in Notes; session ends (401); log in, Restore, Save
  // → PATCH body has notes and no interview_at key (the stored time is not sent as null)
})
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** `useAuth` calls `pruneDrafts(user.id)` in an effect when `status === 'authenticated'` and the user id changes. `LogoutButton` calls `clearAllDrafts()` before `logout()`. The blocker already ignores navigation once the token is gone (Task 7), so the session-end redirect needs no change.
- [ ] **Step 4: Run the full check command.** Expected: PASS.
- [ ] **Step 5: Manual check in Chrome:**
  1. Edit notes.
  2. In another tab, log out; this tab goes to `/login` on its next request.
  3. Log in and reopen the application: Restore brings the text back.
- [ ] **Step 6: Commit** `feat(frontend): keep unsaved edits through a session ending`.
- [ ] **Step 7: Ask the user** before pushing or opening the PR.
