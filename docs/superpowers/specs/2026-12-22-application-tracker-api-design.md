# Feature 4: Application tracker API — design

Date: 2026-12-22 · Status: awaiting approval · Spec reference: *JobTrack AI — Project Documentation*, M2, FR-04–FR-09, §7.1, §7.2 `applications` and `status_history`, §8, §8.2, Week 3

## Objective and the problem it solves

Problem 1 in the spec is "lost track of applications": people forget where they applied, when, and what happened next. This feature is the JSON API that fixes it. A logged-in person can record job applications, edit them, move them through the status pipeline (Saved → Applied → Interview → Offer / Rejected / Withdrawn), see each application's status history, and search, filter, sort and page through their list.

It is the backend for the Week 4 Kanban board, table and detail page. Reminders (Week 8), match analyses (Week 7) and the dashboard (Week 8) all hang off applications, so it is on the critical path to the Week 5 MVP milestone: a full tracker working end to end in Docker, without AI.

**Done means:** every endpoint below works against Postgres, natively and in Docker. A person can never read, change or even detect another person's application. Every status change, including the first, leaves exactly one history row. `php artisan db:seed` gives the demo user a realistic set of applications. Pest covers success, validation, ownership and history for each endpoint, coverage stays at or above 70%, and CI (Pint, Larastan level 5, Pest, `composer audit`) stays green.

## Goals

- `applications` and `status_history` tables matching spec §7.2.
- Endpoints under `/api/v1`, all behind `auth:sanctum`:

| Method | Path | Result |
|---|---|---|
| GET | `/applications` | 200, a page of the user's applications (filter, search, sort) |
| POST | `/applications` | 201, the new application with its first history row |
| GET | `/applications/{id}` | 200, the application with its status history |
| PATCH | `/applications/{id}` | 200, the updated application (every field except status) |
| POST | `/applications/{id}/status` | 200, the application after the status change, with history |
| DELETE | `/applications/{id}` | 204, application and its history gone |

- Ownership enforced by a policy, with policy tests.
- A factory and a seeder with demo data.

## Non-goals (later features)

- **Scheduling a follow-up reminder on status change.** Spec §8 says the status endpoint does this, but the `reminders` table, model and email arrive in Week 8. Week 8 adds one call inside the status change; nothing here should anticipate it beyond keeping the status change in one place (decision 6).
- **Linking match analyses to applications.** `match_analyses.application_id` arrives in Week 7.
- **Dashboard counts, response rate, interview rate.** Week 8. They will be computed from `applications` and `status_history`, which is why history is recorded from the first row.
- **Scramble API docs and the Filament admin panel.** Moved again, by your decision, to after the tracker. The earlier specs called these "Feature 4"; they now get a later feature number.
- **Any frontend.** The Kanban board, table and forms are Week 4.
- **Bulk actions, archiving, soft delete, CSV import/export, tags.** Not in the spec.

## Anti-goals

- **Leaking another user's data, or the fact that it exists.** Asking for someone else's application must look exactly like asking for one that was never created.
- **A status change without a history row**, or history that disagrees with the current status. The dashboard's rates in Week 8 depend on history being complete.
- **Free-text values in `status` or `source`.** Filters, Kanban columns and dashboard counts all group by these; one stray "linkedin" would split a column.
- **A list endpoint that falls over with real data**: unbounded result sets, or sorting by a column the client chose without checking it.

## Approaches considered

| Option | Trade-off | Chosen? |
|---|---|---|
| **A. Thin controller, Form Requests, a Policy, an API Resource, PHP enums for status and source, and one model method that owns status changes** | Same shape as the auth feature, so nothing new to learn except policies and enums; filtering is ~30 lines of plain query code you can read top to bottom | **Yes** |
| B. A plus a service or action class for status changes | Another layer for ~10 lines of logic. Worth it later if Week 8's reminder scheduling makes the status change grow | No |
| C. A, with `spatie/laravel-query-builder` for filter/sort/search | Less code for `?filter=` and `?sort=`, but it imposes its own parameter names (not the spec's `?status=`, `?ordering=`), adds a dependency, and hides the query you're meant to learn to write | No |

## Decisions

From you:

- Tracker first; Scramble and Filament come later.
- The design as proposed in conversation (endpoints, free moves between statuses, 404 for other users' records, status only through the status endpoint).

My calls, which you can correct, are numbered below.

1. **`applications` table** (one new migration):

| Column | Type | Rules |
|---|---|---|
| `id` | uuid, primary key | `HasUuids` (time-ordered UUIDv7), like `users` |
| `user_id` | uuid, FK → `users`, cascade delete | set from the logged-in user, never from input |
| `company` | varchar(150) | required |
| `job_title` | varchar(150) | required |
| `location` | varchar(150), nullable | e.g. "Kuala Lumpur", "Remote" |
| `job_url` | varchar(500), nullable | must be an `http`/`https` URL |
| `source` | varchar(30), nullable | one of the `ApplicationSource` enum values |
| `salary_min`, `salary_max` | integer, nullable | RM per month, 0–1,000,000; `salary_max` ≥ `salary_min` when both are given |
| `status` | varchar(20), default `Saved` | one of the `ApplicationStatus` enum values |
| `date_applied` | date, nullable | `Y-m-d` |
| `interview_at` | timestamptz, nullable | ISO 8601 with an offset, stored in UTC |
| `job_description` | text, nullable | up to 20,000 characters (my call: long enough for any real posting, short enough to keep the Week 6 AI prompt bounded) |
| `notes` | text, nullable | up to 10,000 characters |
| `created_at`, `updated_at` | timestamptz | |

   - **Indexes:** `(user_id, status)` for the Kanban board and status filter, and `(user_id, updated_at)` for the default sort. Both lead with `user_id`, so they also serve "all of this user's applications".
   - **`source` and `location` are optional** (my call). The spec doesn't mark them required, and someone saving a job they found on a friend's message shouldn't have to pick a source.

2. **`status_history` table:** `id` bigint (auto-increment), `application_id` uuid FK → `applications` with cascade delete, `from_status` varchar(20) nullable (null only on the first row), `to_status` varchar(20), `changed_at` timestamptz. No `created_at`/`updated_at`: a history row is written once and never changed, so `changed_at` is its only time. Index on `(application_id, changed_at)`.
   - The model is `StatusHistory`, with `$table = 'status_history'` (the spec's singular table name) and `$timestamps = false`.

3. **Two backed PHP enums** in `app/Enums/`, cast on the models:
   - `ApplicationStatus`: `Saved`, `Applied`, `Interview`, `Offer`, `Rejected`, `Withdrawn`.
   - `ApplicationSource`: `LinkedIn`, `JobStreet`, `Company site`, `Referral`, `Other`.
   - The stored and JSON values are exactly the spec's strings, capitalised (same style as the spec's `"status": "Pending"` for analyses). Validation uses `Rule::enum(...)`, so the allowed list lives in one place.

4. **Relationships:** `User hasMany Application`; `Application belongsTo User`; `Application hasMany StatusHistory` (as `statusHistory()`, ordered newest first); `StatusHistory belongsTo Application`.

5. **Ownership: a policy that denies as 404.** `ApplicationPolicy` has `view`, `update` and `delete`, each allowing only `$application->user_id === $user->id`, and otherwise returning `Response::denyAsNotFound()`. Laravel turns that into a 404 HttpException, which the existing `ApiExceptionRenderer` renders as `404 not_found`, the same as an ID that doesn't exist.
   - The controller calls `Gate::authorize(...)` (or `$this->authorize`) on every `{id}` route.
   - The list endpoint doesn't use the policy: it starts from `$request->user()->applications()`, so other users' rows are never in the query.
   - An ID that isn't a valid UUID returns 404, not a 500 from Postgres: the route gets `->whereUuid('application')`.
   - **An ADR records "other users' records are 404, not 403"**, because resumes, analyses and reminders will follow the same rule.

6. **One model method owns every status change: `Application::changeStatus(ApplicationStatus $to): bool`.**
   - Inside a database transaction it locks the row (`lockForUpdate`), and if the status really changes, it updates `status`, writes one `status_history` row (`from` = old status, `to` = new, `changed_at` = now) and returns `true`.
   - The same status again is a no-op: no update, no history row, returns `false`, and the endpoint still answers 200.
   - **Moving to `Applied` sets `date_applied` to today (in the app timezone) if it is empty.** It never overwrites a date the user entered.
   - Any status can move to any other, including back from `Rejected`: drag-and-drop on the Kanban board needs free moves, and people do get un-rejected.
   - Week 8 adds the reminder scheduling here, so there is exactly one place to change.

7. **Creating an application** (`POST /applications`) takes every field in decision 1 except `user_id`, plus an optional `status` (default `Saved`), so someone can log a job they applied to last week.
   - In one transaction: create the row, then write the first history row with `from_status = null` and `to_status` = the starting status.
   - The `Applied` rule from decision 6 applies here too: created as `Applied` with no `date_applied` means today. The rule lives in one private helper used by both paths.

8. **Editing** (`PATCH /applications/{id}`) accepts any subset of the decision-1 fields; only the fields sent change. Sending `status` returns `422 validation_error` on `status` with the message "Change the status with POST /applications/{id}/status." (rule: `prohibited`). This is what guarantees no status change skips history.
   - The `salary_max` ≥ `salary_min` check compares against the stored value when only one of the two is sent.
   - Sending `null` clears an optional field.

9. **Status change** (`POST /applications/{id}/status`) takes `{"status": "Interview"}`, required, one of the enum values. It returns the application with its history, so the detail page can redraw its timeline from one response.

10. **Listing** (`GET /applications`), all parameters optional and validated by a Form Request (bad values are a 422, not ignored):

| Parameter | Meaning |
|---|---|
| `status` | one enum value |
| `source` | one enum value |
| `search` | up to 100 characters; case-insensitive match anywhere in `company` or `job_title` (Postgres `ILIKE`, with `%` and `_` in the input escaped so they match literally) |
| `date_from`, `date_to` | `Y-m-d`, inclusive, on `date_applied`; `date_to` ≥ `date_from`. Rows with no `date_applied` are excluded when either is given |
| `ordering` | one of `created_at`, `updated_at`, `date_applied`, `company`, `job_title`, optionally prefixed with `-` for descending. Default `-updated_at`. `id` is always added as a tie-breaker so pages don't repeat or skip rows. Null `date_applied` sorts last in both directions |
| `page` | page number, default 1 |
| `per_page` | 1–100, default 20. The Kanban board asks for 100 |

   - Parameter names follow spec §8 (`?status=`, `?source=`, `?search=`, `?ordering=` with the `-` prefix). `date_from`/`date_to` are my names for the spec's "filter by date" (FR-08).
   - The response is Laravel's standard paginated resource shape: `{"data": [...], "links": {...}, "meta": {...}}`. `meta.total` lets the frontend show "42 applications".
   - List items don't include history (keeps the list query to one table); the detail endpoint does.

11. **`ApplicationResource`** returns `id`, `company`, `job_title`, `location`, `job_url`, `source`, `salary_min`, `salary_max`, `status`, `date_applied` (`Y-m-d` or null), `interview_at` (ISO 8601 or null), `job_description`, `notes`, `created_at`, `updated_at`, and `status_history` only when loaded (`whenLoaded`). Each history item is `{id, from_status, to_status, changed_at}`, newest first. `user_id` is not returned: the caller is always the owner.
    - Single responses use `{"data": {...}}`, the same as `/me`.

12. **Deleting** is permanent (my call; the spec has no archive or trash). Cascade deletes the history. Returns 204.

13. **Factory and seeder:**
    - `ApplicationFactory` with realistic Malaysian companies, titles and locations, and one state per status (for example `->interview()`), which also creates a consistent history (`null → Saved → Applied → Interview`) and fills `date_applied` from `Applied` onwards and `interview_at` for `Interview`.
    - `StatusHistoryFactory` for tests that need history rows directly.
    - `DatabaseSeeder` gives the existing `test@example.com` user about 25 applications spread across all six statuses and all sources, with `date_applied` over the last eight weeks, so the Week 4 board and the Week 8 weekly chart have something to show.

14. **Routes:** one `Route::apiResource('applications', ...)` (index, store, show, update, destroy) plus `Route::post('/applications/{application}/status', ...)`, inside the existing `auth:sanctum` group, all with `whereUuid`. No extra rate limit beyond Laravel's defaults (my call: these endpoints are authenticated and cheap).

15. **Docs:**
    - ADR `0009-other-users-records-are-404.md` (decision 5).
    - README gets an "Applications" section: the endpoints, the list parameters, and one curl example of creating an application and changing its status.
    - The spec's §8 table isn't changed: everything here fits rows it already has. `date_from`/`date_to` are listed in the README.

## What gets built

```
backend/
├── app/Enums/ApplicationStatus.php, ApplicationSource.php
├── app/Models/Application.php                      # changeStatus(), casts, relations
├── app/Models/StatusHistory.php
├── app/Models/User.php                             # + applications() relation
├── app/Policies/ApplicationPolicy.php              # view/update/delete, deny as 404
├── app/Http/Controllers/Api/V1/ApplicationController.php       # index, store, show, update, destroy
├── app/Http/Controllers/Api/V1/ApplicationStatusController.php # invokable, POST …/status
├── app/Http/Requests/Applications/
│   ├── ListApplicationsRequest.php
│   ├── StoreApplicationRequest.php
│   ├── UpdateApplicationRequest.php
│   └── ChangeStatusRequest.php
├── app/Http/Resources/ApplicationResource.php, StatusHistoryResource.php
├── database/migrations/…_create_applications_table.php
├── database/migrations/…_create_status_history_table.php
├── database/factories/ApplicationFactory.php, StatusHistoryFactory.php
├── database/seeders/DatabaseSeeder.php             # + demo applications
├── routes/api.php
└── tests/
    ├── Feature/Applications/…                      # one file per endpoint + ownership
    └── Unit/…                                      # changeStatus, enums
docs/decisions/0009-other-users-records-are-404.md
README.md
```

Policies are found automatically by Laravel's naming convention (`Application` → `ApplicationPolicy`); no registration needed.

## Tests (Pest, against `jobtrack_test`)

- **Create:** 201 with defaults (`Saved`, one history row from null); created as `Applied` gets today's `date_applied`; an explicit `date_applied` is kept; each validation rule (missing company/title, bad URL, unknown status or source, `salary_max` < `salary_min`, over-long text); `user_id` in the body is ignored.
- **List:** only the caller's rows; each filter alone and combined; search is case-insensitive, matches company or title, and treats `%` literally; each `ordering` value both ways, with nulls last; the default order; `per_page` bounds (0 and 101 are 422); bad parameter values are 422; the paginated shape.
- **Show:** includes history newest first; another user's ID and a random UUID both give the same 404 body; a non-UUID gives 404.
- **Update:** partial update; clearing a field with null; `status` in the body is 422 with the pointer message; salary check against the stored value; another user's application is 404 and unchanged.
- **Status change:** writes one row with correct from/to; same status is 200 and writes nothing; moving to `Applied` fills an empty `date_applied` and keeps an existing one; moving back from `Rejected` works; another user's is 404 and writes nothing; invalid status is 422.
- **Delete:** 204, row and history gone; another user's is 404 and still exists.
- **Auth:** every endpoint without a token is `401 unauthenticated`.
- **Unit:** `changeStatus` return values and history rows; enum values match the spec strings.
- **Seeder:** `db:seed` runs and every seeded application's latest history row matches its status.

## Risks and how they're handled

- **Postgres-only `ILIKE`.** Tests already run on Postgres (`jobtrack_test`), never SQLite, so this is safe. If that ever changed, search would need `LOWER(...) LIKE`.
- **Two status changes at once** (two tabs dragging the same card) could both read the same old status and write wrong `from_status` values. `lockForUpdate` inside the transaction serialises them.
- **Timezones.** `interview_at` is stored in UTC and returned with an offset. "Today" for `date_applied` uses the app timezone (`config/app.php` hard-codes `'timezone' => 'UTC'`). Between midnight and 8 a.m. Malaysian time, UTC is still on the previous day, so an application moved to Applied then gets yesterday's date. The fix is changing that setting to `Asia/Kuala_Lumpur`. It's noted here but not done, because it changes every timestamp the app writes.
- **Schedule.** The Week 3 slot (14–20 Dec) has passed. Holding scope to the table above, with Scramble and Filament deferred, is how this catches up.

## Left to the builder

- Exact file split of the tests and helper names.
- Faker data lists for the factory.
- Whether the filters live in the Form Request, a local query scope on `Application`, or the controller, as long as the controller stays readable.
