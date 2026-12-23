# Feature 6: Application detail page — design

Date: 2026-12-23 · Status: Approved (router option A), with review changes · Spec reference: *JobTrack AI — Project Documentation*, M2, FR-04, FR-05, FR-06, FR-09, US-04, §10, Week 4 (part B). Search and filters (FR-08) belong to spec A. Follows spec A, `2026-12-23-applications-page-design.md`.

## Objective and the problem it solves

Clicking any application on the board or in the table opens `/applications/:id`, which still says "coming soon". This page is where one application's record lives: the interview time, your notes, the job details and the posting, and how long it has spent at each stage. The person mostly **reads it before an interview**, and edits it less often. Quick-add gets an application in fast; this page is where its details are filled in later.

**Done means:** against the real API, with the seeded demo user:
- opening an application shows its details in the agreed order, with its status history and the time spent in each stage;
- Edit changes any field except status, and only the changed fields are sent;
- leaving with unsaved changes always asks first: Cancel, an in-app link, Back, Log out, or closing the tab;
- the status menu works even when the page was opened directly;
- delete asks for confirmation and returns you to where you came from;
- quick-add's "Add and fill in details" lands in the edit form.

Vitest covers each behaviour in "Tests", and CI stays green (oxlint, Prettier, `tsc`, Vitest, build, `npm audit`).

## Goals

- **A read-first page** for one application, in this order: interview, notes, details, job description. Status history sits beside it.
- **View first, then Edit:** one form for every field except status, with Save and Cancel.
- **Change status from the page,** with the same move the board uses, without entering Edit.
- **Status history with the time spent in each stage** (US-04).
- **Delete** with a confirmation step.
- **Never lose typed changes by accident.**
- **A second quick-add button,** "Add and fill in details", which opens the new application in the edit form.
- **Back** returns to the board, or to the table with its filters, whichever you came from.

## Non-goals

- **A full "add application" page.** Quick-add stays the only way to create one.
- **Editing status in the form.** Status changes only through the status menu, which writes history.
- **Match analysis and the Analyse button** (Week 7).
- **Editing or deleting history entries,** multiple dated notes (notes is one text field), attachments, reminders (a later week), and toasts.

## Anti-goals

- **Losing typed text** to a stray click, Back, or a closed tab.
- **Saving an interview time in the wrong timezone.** A 10:00 interview must never be stored 8 hours off.
- **Sending fields the person didn't touch.** A save must not overwrite a value changed elsewhere since the page loaded.
- **A board or table that still shows the old status, details, or a deleted application** after a change here.
- **Status editable in two places.**

## Approaches considered

**Editing** (decided with the user):
- **A. View first, then Edit (chosen).** Calm to read, and nothing changes by accident. It fits a page that's read far more often than it's edited.
- **B. Always a form.** The fastest edits, but noisy to read, and easy to leave unsaved.
- **C. Edit each section in place.** The most flexible, but the most work and the most to test.

**Router, needed for the unsaved-changes guard** (the builder's call, flagged for review):
- **A. Keep the route table, and wrap it in a data router as one catch-all route (chosen).** `useBlocker` only needs the data-router context to exist. `App`'s `<Routes>` keeps working as descendant routes, and `renderWithProviders` keeps its API, so every existing test keeps its shape. Cost: descendant routes can't use loaders or actions. Nothing uses them, and the full conversion stays available later.
- **B. Convert the whole route table to route objects** (`createBrowserRouter([...])`). It's the "proper" data-router setup, but it rewrites `App.tsx` and touches every test that renders `<App/>`, for no feature this spec needs.
- **C. No blocker:** only `beforeunload` and a guarded Cancel. Rejected: in-app links and Back would discard edits silently.

## Decisions

### Router move (first task, on its own)

1. **What changes:**
   - `main.tsx` replaces `<BrowserRouter><App/></BrowserRouter>` with `<RouterProvider router={createBrowserRouter([{ path: '*', element: <App /> }])} />`.
   - `renderWithProviders` replaces `<MemoryRouter>` with `createMemoryRouter([{ path: '*', element: <>{ui}<LocationDisplay/></> }], { initialEntries: [...] })` and `<RouterProvider>`. Its signature and return value don't change.
   - `App.tsx` doesn't change, apart from its comment.
2. **Why it's its own task:** it changes how every page is mounted, so it lands with no feature in it. The whole existing suite must pass unchanged as the proof, plus one new test showing `useBlocker` can be called inside `<App/>`'s routes. The user wants it explained when it's done.

### Data layer

3. **API calls** (`src/api/applications.ts`):
   - `getApplication(id): Promise<Application>`, from `GET /applications/{id}`, includes `status_history`.
   - `updateApplication(id, changes: ApplicationChanges): Promise<Application>`, a `PATCH` sending only the given keys.
   - `deleteApplication(id): Promise<void>`, a `DELETE` returning 204.
   - The status change already returns the full application with its history (`changeStatus`).
4. **Queries and mutations.** The detail query uses the key `['applications','detail', id]`, already reserved in `queryKeys.ts`, with `refetchOnWindowFocus: false` and a **`staleTime` of 5 minutes**. Every change made in this app writes or removes that cache entry itself, so the only staleness left is an edit made in another tab. The `staleTime` is also what lets "Add and fill in details" open the page from the cached response with **no GET**: with the default `staleTime` of 0, mounting the page would refetch at once. Mutation keys extend `['boardChange']`, so the board's refresh rule counts them:

   | Mutation | Key |
   |---|---|
   | Save | `['boardChange','update']` |
   | Delete | `['boardChange','delete']` |
   | Status | the existing `['boardChange','move']` |

5. **Status change from this page** (user point 8):
   - It uses `useMoveApplication().move`.
   - Its `onSuccess` writes the response into the detail cache (`setQueryData(detail(id), app)`), so the history updates from the server's answer. This **replaces** the move's current `invalidateQueries(detail(id))`: the response already holds the full application with its history, so a refetch would only repeat it. This applies to moves from the board too.
   - It still updates the board card when the board is cached; the `boardCache` helpers already do nothing when it isn't. That's why it works on a page opened directly.
   - The badge here isn't optimistic: the menu shows "Saving…" and is disabled until the server answers. **Edit** is disabled too until then, so the form never starts from a status that's about to change. A failure shows the existing move banner on this page.
   - A 404 removes the card from the board and the detail query, so the page shows "doesn't exist".
6. **Save** (user point 7):
   - The form compares its values with a snapshot of the application taken when Edit opened. It sends only the fields that differ. An emptied optional field is sent as `null`. Strings are trimmed before the comparison.
   - Nothing changed: Save just leaves edit mode, with no request.
   - On success: write the response into the detail cache, `replaceCard` on the board (as a list item), invalidate `['applications','table']`, then `refreshBoardIfIdle` in `onSettled`.
   - A 422 goes through `applyApiErrors`: field errors under their fields, anything else as a form alert. A 404 shows the "doesn't exist" state.
7. **Delete** (user point 9). After the server confirms, in this order:
   1. **Disable the detail query at once**: the page sets a `deleted` flag that turns the query's `enabled` off, and cancels any fetch in flight. Nothing can refetch the deleted application while the page is still on screen.
   2. `removeCard` on the board, invalidate the table, and `refreshBoardIfIdle`.
   3. **Navigate** to the Back target with `replace: true`, so Back can't return to a deleted page.
   4. **Remove the cached detail** (`removeQueries(detail(id))`) **after the page has closed**, from the page's unmount cleanup when `deleted` is set. Removing it while the page is still mounted would make the page show its loading or "doesn't exist" state for a moment.

   A 404 on delete counts as success: the application is gone either way.

### The page (view mode)

8. **Layout** (as in the approved mockups), at `lg` and up: main column plus side column. Narrower, it's one column, with history after the main sections.
   - **Header:**
     - the Back link: "← Back to board", or "← Back to table";
     - an `h1` of "{company}, {job title}";
     - a meta line with location · source · "Applied {date}", parts shown only when set;
     - at the right: the status badge as a menu ("Move to {status}" items), **Edit**, and a "⋯" menu with **Delete**.
   - **Main column, in this order** (user point 4):
     1. **Interview:** shown in the browser's timezone, e.g. "Tue, 5 Jan 2027, 10:00 am". A time in the past gets a quiet "(past)" mark.
     2. **Notes:** shown as plain text, line breaks kept.
     3. **Details:** salary ("RM 6,000 – 8,000 / month"; one end alone reads "From RM 6,000" or "Up to RM 8,000"), then the job link, then the date applied.
     4. **Job description:** plain text, folded to about 8 lines with Show more / Show less.
   - **Empty fields** (user point 2):
     - a missing interview time, notes or job description shows "+ Add interview time", "+ Add notes" or "+ Add job description", which opens the edit form focused on that field;
     - every other empty field is hidden, and a Details box with nothing in it is hidden too.
   - **The job link** opens in a new tab (`rel="noopener noreferrer"`). It's only a link when it starts with `http://` or `https://`; otherwise it's plain text.
   - **All text is rendered by React, never as HTML.**
9. **Status history** (US-04, user point 3). One row per entry, newest first: the status, the date the change was **recorded** in JobTrack, and the time spent there. The box says so: a caption reads "Dates are when each change was recorded.", and each row's date reads "recorded 12 Dec 2026". This keeps it honest when a change was recorded late (see Risks).
   - **The time spent** in an entry is the gap to the next (newer) entry. The current status measures to now, and reads "so far".
   - **Wording:** "under a day", "1 day", "{n} days". Gaps of 60 days or more read in weeks, e.g. "9 weeks".
   - **The first entry** has no "from" status (created). It's shown the same way.
10. **States:**
    - a skeleton while loading;
    - **a 404, including an invalid id:** "This application doesn't exist", with "Back to applications" (the same for someone else's application, ADR 0009);
    - **other errors:** the existing `LoadError` with Retry.

### Edit mode

11. **One form, react-hook-form with zod,** in the page's order: interview, notes, details, job description. The fields:

    | Field | Rules |
    |---|---|
    | Company, job title | required, trimmed, max 150 |
    | Location | max 150 |
    | Source | select with "None" plus the five sources |
    | Job link | `http(s)` URL, max 500 |
    | Minimum / maximum salary (RM / month) | whole numbers, 0–1,000,000 |
    | Date applied | date input, not before 1900-01-01 |
    | Interview time | `datetime-local` |
    | Notes | max 10,000 |
    | Job description | max 20,000 |

    - **Half-typed dates** (user point 1): a date or `datetime-local` input whose `validity.badInput` is true (the browser couldn't read what was typed; its `value` is then `''`) shows **"Enter a complete date"** (date applied) or **"Enter a complete date and time"** (interview), and blocks Save. The check reads the input element's `validity` at validation time, because the form's value alone can't tell half-typed from empty. **Only a truly empty field** (no `badInput`) counts as cleared and sends `null`.
    - **Salary range:** maximum below minimum shows "The maximum salary must be at least the minimum salary." under the maximum, the server's own wording.
    - **Status isn't in the form.** The status menu is disabled while editing (user point 6), with a line: "Status isn't edited here. Use the status menu after saving." The "⋯" menu (Delete) is disabled while editing too: delete is a view-mode action.
12. **Interview time** (user point 7):
    - It's entered and shown in the browser's timezone, with the hint "In your timezone (GMT+08:00)", the offset worked out by `Intl`.
    - Opening the form converts the stored time to the browser's local `YYYY-MM-DDTHH:mm` for the input.
    - On save, the local value is converted to ISO 8601 with that moment's own offset (so a DST zone gets the right one), e.g. `2027-01-05T10:00:00+08:00`.
    - Clearing it sends `null`.
13. **Buttons:** a sticky bar with "● Unsaved changes" (when dirty), **Cancel** and **Save**. While saving, Save reads "Saving…" and is disabled. The guard below stays active while saving: leaving during a save asks first. A successful save resets the form to clean, so nothing asks afterwards.
14. **Entering edit mode:**
    - **Edit**, a "+ Add …" prompt (which focuses its field), or arriving from "Add and fill in details".
    - Edit mode is page state, not part of the URL. The "open in edit mode" flag travels in `location.state` and is used once, then cleared with a `replace` navigation to the same URL whose state **keeps `from`** (`{ from }` with only `edit` dropped), so a refresh shows the view and Back still knows where to go.
15. **Unsaved-changes guard** (user point 5). It's active while the form is dirty, **including while a save is in flight**. The token check lets the login redirect through when the session ends.
    - **Cancel:** asks "Discard your changes?" with **Keep editing** / **Discard**.
    - **In-app links, the sidebar, the Back link and browser Back:** `useBlocker` shows the same dialog. Discard lets the navigation through (`blocker.proceed`); Keep editing stays (`blocker.reset`).
    - **Log out** (sidebar and mobile menu): asks with the same dialog first; Discard then logs out. Logging out isn't a navigation (it clears the token, and `RequireAuth` removes the page), so `useBlocker` can't see it. The guard publishes "a form is dirty" to a small store (`src/lib/unsavedChanges.ts`, read with `useSyncExternalStore`), and `LogoutButton` checks that store before logging out.
    - **Closing or reloading the tab:** a `beforeunload` handler, so the browser shows its own prompt (its text can't be customised).
    - **Clean form:** no prompt anywhere.
15b. **Keeping typed text when the session ends: a draft in this tab** (user point 2; option A chosen). Today a 401 on any authenticated request (Save, or a background `/me` check) clears the token and empties the cache. `RequireAuth` then redirects to `/login` in the same render, unmounting the edit page, so typed text was lost. A logout in another tab does the same. The draft keeps it:
    1. **What's stored:** `sessionStorage` key `jobtrack.draft.{userId}.{applicationId}`, holding `{ savedAt, changes }`. `changes` holds **only the changed fields**, as form values (exactly what was typed); `savedAt` is an ISO time.
    2. **When it's written:**
       - 500 ms after typing stops, while the form is dirty;
       - **immediately** when Save is pressed (before the request, so a 401 on Save can't beat it);
       - **immediately** when a dirty form unmounts **unexpectedly**, meaning without Save, Discard, delete, or a navigation the person confirmed. The page sets a "leaving on purpose" flag for those, and the unmount cleanup writes the draft only when it's unset.
    3. **When it's cleared:**
       - **Save success, Discard** (Cancel, the blocker's or Log out's) and **delete** first cancel any pending 500 ms write, then remove the draft.
       - **A failed Save keeps it** (401, 422, network, 500).
       - **A deliberate Log out** (clean, or after Discard) removes every draft in the tab. Only a session that *ended* (401, another tab) keeps them.
    4. **The session ending redirects to login without the discard dialog.** The blocker's condition includes "the session is still active" (a token is stored), so `RequireAuth`'s redirect is never blocked. The unexpected-unmount write (rule 2) saves the text instead.
    5. **Offering it back:**
       - When the page opens and a draft exists for this user and application, a notice at the top reads "You have unsaved changes from {time}." with **Restore** and **Discard**.
       - **Restore** puts the draft's fields **on top of the latest server data** and opens Edit. The form's baseline is the server data, so Save sends exactly the restored fields that still differ; a field not in the draft shows the server's current value. Discard removes the draft.
       - **While the notice is showing, Edit and the "+ Add …" prompts are disabled** until the choice is made, so a new edit can't overwrite the draft. "Add and fill in details" never meets a draft: the application is brand new.
    6. **Another user on the tab:** whenever the logged-in user becomes known (the `/me` response), every draft whose key holds a **different user id is deleted** (`pruneDrafts(userId)`), not just hidden.
    7. **Storage full or blocked:** every read and write is wrapped. If `sessionStorage` throws (quota, privacy mode, disabled), editing works exactly as without drafts, and nothing is shown to the person.
    8. **Privacy:** the draft lives only in this tab's `sessionStorage`, gone when the tab closes; the same exposure as the token already in `localStorage`. It's never sent anywhere.
    9. **Scheduling:** built as the plan's last task, so it can be postponed if Week 4 runs late without blocking the rest.

### Back and quick-add

16. **Back target** (user point 10):
    - Every link into the page carries `state.from`, the location it came from (pathname plus search). These are the board card's link and click, the table's link and row click, the card menu's Open, and quick-add's new button.
    - The page's Back link navigates to `state.from`, and reads "Back to table" when that has `view=table`, otherwise "Back to board".
    - With no `state.from` (opened directly, a bookmark, a new tab), it goes to `/applications`, the board.
    - Delete returns to the same place.
17. **Quick-add** (user point 1):
    - The dialog's buttons become **Cancel**, **Add and fill in details** and **Add**, with Add as the primary.
    - **Only Add is a submit button** (`type="submit"`), so Enter always means Add. In a form, Enter fires the *first* submit button, so "Add and fill in details" is `type="button"` and calls the same `handleSubmit` with a "then open it" flag.
    - **"Add and fill in details"** creates the application exactly like Add (same validation, same cache updates and refresh rule). It also puts the response into the detail cache, so there's no second request. Then it closes the dialog and navigates to `/applications/{id}` with `state: { edit: true, from: current location }`.
    - Both buttons are disabled while saving, so one submit sends one POST.

### Files

18. **New files:**
    - `src/pages/ApplicationDetailPage.tsx`;
    - `src/components/application-detail/`, for the header, the sections, the history, the edit form, the discard dialog and the delete dialog;
    - `src/hooks/useApplication.ts`, `useUpdateApplication.ts`, `useDeleteApplication.ts` and `useUnsavedChangesGuard.ts`;
    - `src/lib/applicationForm.ts`, with the zod schema, `toFormValues`, `toChanges`, and the interview-time conversions;
    - `src/lib/stageDurations.ts`;
    - `src/lib/unsavedChanges.ts`, the dirty-form store `LogoutButton` reads;
    - `src/lib/drafts.ts` (`readDraft`, `writeDraft`, `clearDraft`, `clearAllDrafts`, `pruneDrafts`, all safe when storage throws) and `src/hooks/useEditDraft.ts`.
19. **Changed files:**
    - `App.tsx`, routing `/applications/:id` to `ApplicationDetailPage`;
    - `main.tsx` and `renderWithProviders.tsx`, for the router move;
    - `QuickAddDialog.tsx` and `useCreateApplication.ts`;
    - the board card, the table and the card menu, to pass `state.from`;
    - `useMoveApplication.ts`, to write the detail cache instead of invalidating it, and for 404 removal;
    - `LogoutButton.tsx`, to ask when a form is dirty, and to clear drafts on a deliberate logout;
    - `useAuth.ts` (or `AuthEvents`), to call `pruneDrafts` when the user is known;
    - the README.
20. **shadcn components** added as generated files: `textarea` and `alert-dialog`, built on the existing `radix-ui` package. **No new npm dependency.**

## Tests (Vitest + Testing Library + MSW)

- **Router move:**
  - the whole existing suite passes unchanged;
  - a test component calling `useBlocker` renders inside `<App/>` without throwing.
- **View:**
  - sections appear in the order interview, notes, details, job description;
  - empty optional fields are hidden;
  - the three "+ Add …" prompts appear when their field is empty, and each opens the form focused on its field;
  - the job link opens in a new tab, and a non-http value isn't a link;
  - text like `<b>x</b>` renders literally;
  - the interview time is shown in the browser's timezone (with `vi.stubEnv('TZ', …)`).
- **History:**
  - dates are labelled as recorded;
  - `stageDurations` gives the right gaps and "so far" for the current stage, plus "under a day", "1 day", days and weeks (pure tests);
  - the page shows them newest first.
- **States:**
  - skeleton, then content;
  - a 404 or an invalid id shows "This application doesn't exist" with the link back;
  - a 500 shows LoadError, and Retry works.
- **Status menu:**
  - works with no board cached;
  - the history updates from the server's response, with no GET of the detail afterwards (the response is written, not invalidated), also for a move from the board;
  - disabled while saving and in edit mode, and Edit is disabled while a status change saves;
  - a failure shows the banner and keeps the old status;
  - a 404 shows "doesn't exist";
  - a cached board card moves too.
- **Save:**
  - only the changed fields are sent;
  - a cleared field is sent as `null`;
  - no request when nothing changed;
  - the interview time is sent with the browser's offset (TZ stubbed to Asia/Kuala_Lumpur and to a DST zone);
  - the salary range error;
  - a half-typed date or interview time (`validity.badInput` stubbed on the input, as jsdom never sets it) shows "Enter a complete date" / "Enter a complete date and time", and sends nothing; a truly emptied one sends `null`;
  - a 422 field error shows under its field;
  - "Saving…" is disabled while saving;
  - after save, the view shows the new values, the cached board card updates, the table is invalidated, and the board refreshes once under the refresh rule.
- **Unsaved changes:**
  - Cancel when dirty asks (Keep editing keeps the text; Discard leaves edit mode);
  - Cancel when clean doesn't ask;
  - an in-app link and Back (a test Back button) are blocked when dirty and go through after Discard;
  - Log out asks when dirty (Keep editing stays logged in, with no logout request; Discard logs out), and doesn't ask when clean;
  - `beforeunload` is prevented only when dirty;
  - no prompt after a successful save.
- **Delete:**
  - unavailable in edit mode;
  - confirm first; Cancel keeps it;
  - after confirming: navigates to the Back target with `replace`;
  - the card leaves the cached board;
  - the table is invalidated;
  - the detail query is disabled as soon as the delete succeeds: no GET after the DELETE, and no loading or "doesn't exist" flash before leaving;
  - the cached detail is removed once the page has closed;
  - a 404 counts as success.
- **Back:**
  - from the table with filters, it returns to that exact URL;
  - from the board, it returns to the board;
  - opened directly, it goes to `/applications`;
  - the label matches.
- **Quick-add:**
  - "Add and fill in details" sends one POST, lands in edit mode on the new application without a GET, and Back returns to where the dialog was opened;
  - Enter in the dialog means Add, not "Add and fill in details";
  - a refresh after that shows the view, not edit mode;
  - Add still stays on the page;
  - double submit still sends one POST.

- **Draft (15b):**
  - a 401 on Save redirects to `/login` with no discard dialog; after logging in again, opening the application offers the draft, and Restore opens Edit with the typed values;
  - a 401 while typing (a background request), after the 500 ms write, keeps the draft the same way;
  - no draft is offered after a successful Save, or after Discard or delete;
  - Restore keeps a field that was changed elsewhere (a field not in the draft shows the server's new value, and Save doesn't send it);
  - another user logging in on the tab is never offered the draft, and the old user's draft key is gone from `sessionStorage`;
  - Edit and "+ Add …" are disabled while the Restore/Discard notice shows;
  - a failed Save (500) keeps the draft;
  - the pending 500 ms write is cancelled by Save success (no draft appears afterwards);
  - with `sessionStorage.setItem` throwing, editing and saving still work, and no draft is offered.

## Risks and dependencies

- **The router move touches every page's mounting.** That's why it lands alone, proven by the unchanged suite. Risk: `useBlocker` inside descendant routes behaves differently from route-object routes. The new blocker tests cover in-app links and Back.
- **`beforeunload` prompts can't be tested in jsdom beyond "default prevented"**, and browsers ignore custom text. The manual walk-through checks closing the tab in Chrome.
- **Timezone conversion** relies on `Intl` and `Date`. Tests stub `TZ` for a fixed-offset zone and a DST zone.
- **A backdated `date_applied` doesn't change the history.** Setting "date applied" to last month in the form leaves the Applied entry at the day the move was recorded, so "time in Saved" can disagree with the date shown in Details. The history is labelled as recorded dates for this reason, and changing it would need a backend change (out of scope).
- **Concurrent edits elsewhere** (another tab) aren't detected. Sending only changed fields limits the damage. Last write wins.
- **Schedule:** Week 4 ends 27 Dec; Week 5's MVP milestone needs this page.

## Left to the builder

- Exact Tailwind styling, icons, spacing, and the skeleton's shape.
- How the edit form is split into components.
- Whether `toChanges` normalises line endings in long text before comparing (it should, if browsers differ).
- Wording of small hints not fixed above, kept plain and short.
