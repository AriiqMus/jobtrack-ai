# Feature 4: Application Tracker API Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Create, list (filter, search, sort, paginate), view, edit and delete job applications, and move them through the status pipeline with a complete status history, as a token-authenticated JSON API under `/api/v1/applications`.

**Architecture:** Same shape as the auth feature: a thin `ApplicationController` plus an invokable `ApplicationStatusController`, validation in Form Requests, output through `ApplicationResource`. Ownership is an `ApplicationPolicy` that denies as 404. Status and source are PHP backed enums. All status writes go through two `Application` model methods (`createFor`, `changeStatus`), which write `status_history` rows in the same transaction.

**Tech Stack:** PHP 8.3, Laravel 12, laravel/sanctum, Pest 4 (+ pest-plugin-laravel), Postgres 16.

**Spec:** `docs/superpowers/specs/2026-12-22-application-tracker-api-design.md` (and the project spec PDF: M2, FR-04–FR-09, §7.2, §8, §8.2).

## Global Constraints

- All work on branch `feature/application-tracker-api`, created from `main`. Conventional commit messages; each ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- All commands below run from `backend/`.
- Routes are under `/api/v1`, inside the existing `auth:sanctum` group, no trailing slashes, `{application}` constrained with `whereUuid`.
- Status values, exactly: `Saved`, `Applied`, `Interview`, `Offer`, `Rejected`, `Withdrawn`. Source values, exactly: `LinkedIn`, `JobStreet`, `Company site`, `Referral`, `Other`.
- Field limits: `company`, `job_title`, `location` max 150; `job_url` max 500, `http`/`https` only; `salary_min`/`salary_max` integers 0–1,000,000 with max ≥ min; `job_description` max 20,000; `notes` max 10,000; `search` max 100; `per_page` 1–100, default 20.
- Another user's application, an unknown UUID and a non-UUID id all return the same `404 {"error": {"code": "not_found", "message": "Not found."}}`.
- Every status change, including the first on create, writes exactly one `status_history` row; the same status again writes nothing.
- Moving to (or creating as) `Applied` sets `date_applied` to today only if it is empty. "Today" is `now(config('app.user_timezone'))->toDateString()`; `app.user_timezone` reads env `APP_USER_TIMEZONE`, default `Asia/Kuala_Lumpur`. The app timezone (`app.timezone`) stays `UTC`.
- All timestamps are stored in UTC: app timezone UTC, the `pgsql` connection pinned with `'timezone' => 'UTC'`, and `interview_at` converted to UTC by one set mutator on `Application`.
- Ownership before validation: requests with a body on `{application}` routes check the policy in the Form Request's `authorize()`, so another user's application is 404 whatever the body.
- Reminder hooks (Week 8, not built here) will go in `Application::changeStatus`, `Application::createFor`, and wherever `interview_at` is set; keep each of those in one place.
- Error shape is the existing one (`ApiExceptionRenderer`); controllers never build error JSON.
- Tests run against `jobtrack_test` (Postgres) only. Tests that touch the database live under `tests/Feature/` (Pest binds `TestCase` only there) and use `RefreshDatabase`. Authenticate with `Sanctum::actingAs($user)` unless a test is about tokens.
- CI must stay green: `composer lint` (Pint), `composer analyse` (Larastan level 5), `composer test:coverage` (≥ 70%), `composer audit`.
- Out of scope: reminder scheduling, match analyses, dashboard, Scramble, Filament, frontend, soft delete, bulk actions.
- Ask the user before: pushing the branch, opening the PR, and running `migrate:fresh` or `db:seed` on their dev database.
- **Execution (user requirement):** inline in the main session, no subagents. Stop after each task, explain it, and wait for the user's OK before starting the next.
- **Mentor protocol (user requirement):** before each task, explain its objective, the problem it solves, files touched, approach, alternatives and risks; after each task, give a summary, files changed, how it works, how to test, likely errors and how to debug them, the concepts to understand, and 1–2 small exercises. Never assume the user understands generated code.

## Review Focus

1. **Empty query parameters from a form** (`?status=&search=&ordering=`): the frontend's filter bar will send blanks. They must behave as if absent (Laravel's `ConvertEmptyStringsToNull` makes them null; the rules must be `nullable` and the filters must skip nulls), not 422 and not "match empty string". → Task 6 test `treats empty filter parameters as absent`.
2. **A search containing a backslash** (`C:\` or `a\_b`): with backslash as the `ILIKE` escape character, an unescaped `\` at the end of the pattern makes Postgres throw, which becomes a 500. → Task 6 test `searches literally for percent, underscore and backslash`.
3. **`interview_at` without a timezone offset** (`2027-01-05T10:00`, what a bare `<input type="datetime-local">` sends): stored as UTC silently, it would be 8 hours off for a Malaysian user. Reject with 422 so the frontend must send an offset. → Task 3 test `rejects an interview time without a timezone offset`.
4. **Blanking a required field**: `"company": "   "` on create (trimmed to null) or `"company": null` on PATCH must be a 422, not a database not-null error (500). → Task 3 test `rejects a whitespace-only company`, Task 4 test `refuses to clear a required field`.
5. **A page past the end** (`?page=999` after deleting cards): 200 with `data: []` and correct `meta.total`, not a 404 or an error. → Task 6 test `returns an empty page past the last page`.

---

### Task 1: Enums, tables, models and factories

**Files:**
- Create: `app/Enums/ApplicationStatus.php`, `app/Enums/ApplicationSource.php`
- Create: `database/migrations/<timestamp>_create_applications_table.php`, `database/migrations/<timestamp>_create_status_history_table.php` (status_history timestamp after applications)
- Create: `app/Models/Application.php`, `app/Models/StatusHistory.php`
- Modify: `app/Models/User.php` (add `applications()`)
- Create: `database/factories/ApplicationFactory.php`, `database/factories/StatusHistoryFactory.php`
- Modify: `config/database.php` (`pgsql.timezone`), `config/app.php` (`user_timezone`), `.env.example` (`APP_USER_TIMEZONE=Asia/Kuala_Lumpur`)
- Test: `tests/Unit/EnumsTest.php`, `tests/Feature/Applications/ApplicationModelTest.php`, `tests/Feature/DatabaseTimezoneTest.php`

**Interfaces:**
- Produces:
  - `enum App\Enums\ApplicationStatus: string` with cases `Saved = 'Saved'`, `Applied = 'Applied'`, `Interview = 'Interview'`, `Offer = 'Offer'`, `Rejected = 'Rejected'`, `Withdrawn = 'Withdrawn'`.
  - `enum App\Enums\ApplicationSource: string` with cases `LinkedIn = 'LinkedIn'`, `JobStreet = 'JobStreet'`, `CompanySite = 'Company site'`, `Referral = 'Referral'`, `Other = 'Other'`.
  - `App\Models\Application` (`HasFactory`, `HasUuids`):
    - `$fillable`: `company, job_title, location, job_url, source, salary_min, salary_max, status, date_applied, interview_at, job_description, notes` (not `user_id`).
    - `$attributes = ['status' => 'Saved']` (same reason as `User::$attributes`).
    - casts: `status => ApplicationStatus::class`, `source => ApplicationSource::class`, `salary_min`/`salary_max => integer`, `date_applied => date`, `interview_at => immutable_datetime`.
    - `user(): BelongsTo`, `statusHistory(): HasMany` ordered `changed_at` desc then `id` desc (Postgres stores whole seconds here, so ties are common).
    - `protected function interviewAt(): Attribute`: a set mutator that turns any accepted input (string with offset, `DateTimeInterface`, or null) into the same instant in UTC before it's stored. Laravel's date cast alone formats the value without its offset, so `10:00+08:00` would be stored as `10:00 UTC`; this mutator is the one place that prevents it, for create and edit alike.
  - `config('app.user_timezone')`: `env('APP_USER_TIMEZONE', 'Asia/Kuala_Lumpur')`. `config('database.connections.pgsql.timezone')`: `'UTC'`.
  - `App\Models\StatusHistory`: `$table = 'status_history'`, `$timestamps = false`, `$fillable = ['from_status', 'to_status', 'changed_at']`, casts `from_status`/`to_status => ApplicationStatus::class`, `changed_at => immutable_datetime`, `application(): BelongsTo`.
  - `User::applications(): HasMany`.
  - `ApplicationFactory`: `definition()` gives a `User::factory()` owner, Malaysian company/title/location, a random source or null, status `Saved`. State `withStatus(ApplicationStatus $status)` sets the status. An `afterCreating` hook writes the history path for the final status (below) with `changed_at` one or more days apart, and fills `interview_at` (a future time) for `Interview`. When the path includes `Applied`: if `date_applied` was given, the `Applied` row's `changed_at` is on that date, earlier steps are before it and later steps after it; if not, `date_applied` is set to the date of the `Applied` row, and the path ends no later than now. The spec's "one state per status" is met by this one parameterised state (my call: one method instead of six).
    - Paths: `Saved` → [Saved]; `Applied` → [Saved, Applied]; `Interview` → [Saved, Applied, Interview]; `Offer` → [Saved, Applied, Interview, Offer]; `Rejected` → [Saved, Applied, Rejected]; `Withdrawn` → [Saved, Applied, Withdrawn]. Each row's `from_status` is the previous step, `null` for the first.
  - `StatusHistoryFactory`: `application_id` from `Application::factory()`, `from_status` null, `to_status` `Saved`, `changed_at` now.

- [ ] **Step 1: Create the branch.** `git switch -c feature/application-tracker-api main`

- [ ] **Step 2: Write the failing tests**

`tests/Unit/EnumsTest.php`:
- `it('uses the spec status values')`: `array_column(ApplicationStatus::cases(), 'value')` toBe `['Saved', 'Applied', 'Interview', 'Offer', 'Rejected', 'Withdrawn']`.
- `it('uses the spec source values')`: toBe `['LinkedIn', 'JobStreet', 'Company site', 'Referral', 'Other']`.

`tests/Feature/Applications/ApplicationModelTest.php`:
- `it('casts status and source to enums')`: factory with `source => ApplicationSource::CompanySite`; fresh model's `status` is `ApplicationStatus::Saved`, `source` is `ApplicationSource::CompanySite`.
- `it('ignores user_id in fill')`: `(new Application)->fill(['user_id' => 'x'])->user_id` is null.
- `it('writes the history path for the factory status')`: `Application::factory()->withStatus(ApplicationStatus::Interview)->create()`; `statusHistory` mapped to `[from?->value, to->value]` toBe `[['Applied','Interview'], ['Saved','Applied'], [null,'Saved']]`; `date_applied` not null; `interview_at` not null.
- `it('dates the Applied history row on a given date_applied')`: `withStatus(Offer)->create(['date_applied' => '2026-11-03'])`; the `Applied` row's `changed_at->toDateString()` is `'2026-11-03'`; the `Saved` row's `changed_at` is before it; the `Interview` and `Offer` rows are after it; `date_applied` is still `2026-11-03`.
- `it('stores interview_at in UTC')`: factory with `interview_at => '2027-01-05T10:00:00+08:00'`; the raw column (`DB::table('applications')->value('interview_at')`, parsed) is the instant `2027-01-05 02:00:00 UTC`, and the model's `interview_at->toIso8601String()` is `'2027-01-05T02:00:00+00:00'`.
- `it('deletes history with the application')`: delete the model; `StatusHistory::count()` is 0.
- `it('deletes applications with their user')`: delete the owner; `Application::count()` is 0.

`tests/Feature/DatabaseTimezoneTest.php`:
- `it('talks to Postgres in UTC')`: `DB::selectOne('SHOW timezone')->TimeZone` toBe `'UTC'`.
- `it('keeps the app in UTC and users in Kuala Lumpur')`: `config('app.timezone')` is `'UTC'`; `config('app.user_timezone')` is `'Asia/Kuala_Lumpur'`.

- [ ] **Step 3: Run them to see them fail**

Run: `php artisan test tests/Unit/EnumsTest.php tests/Feature/Applications/ApplicationModelTest.php tests/Feature/DatabaseTimezoneTest.php`
Expected: FAIL, classes `ApplicationStatus` / `Application` not found; `user_timezone` null. `talks to Postgres in UTC` may already pass because the container defaults to UTC; that's expected, and the config pin is what keeps it true on other servers (ledger it).

- [ ] **Step 4: Write the enums, migrations, models, relation and factories** to the Interfaces block and spec decisions 1–4.
  - `applications`: `uuid('id')->primary()`, `foreignUuid('user_id')->constrained()->cascadeOnDelete()`, columns and lengths per spec decision 1, `string('status', 20)->default('Saved')`, `timestampsTz()`; indexes `['user_id', 'status']` and `['user_id', 'updated_at']`.
  - `status_history`: `id()`, `foreignUuid('application_id')->constrained()->cascadeOnDelete()`, `string('from_status', 20)->nullable()`, `string('to_status', 20)`, `timestampTz('changed_at')`; index `['application_id', 'changed_at']`.
  - Add `@property` docblocks on both models (as on `User`) so Larastan level 5 knows the enum/date types.

- [ ] **Step 5: Run the tests to see them pass**

Run: `php artisan test tests/Unit/EnumsTest.php tests/Feature/Applications/ApplicationModelTest.php tests/Feature/DatabaseTimezoneTest.php`
Expected: PASS. Then `composer lint` and `composer analyse`: no errors.

- [ ] **Step 6: Check the Docker path too (only if Docker is running).** `docker compose exec db psql -U jobtrack -d jobtrack -c "SHOW timezone"` → `UTC`. If Docker is not running, say so in the task report; the full-stack check in Task 7 covers it.

- [ ] **Step 7: Commit**

```bash
git add app/Enums app/Models database/migrations database/factories config/app.php config/database.php .env.example tests/Unit/EnumsTest.php tests/Feature/Applications tests/Feature/DatabaseTimezoneTest.php
git commit -m "feat(backend): add applications and status history tables, models and factories"
```

---

### Task 2: Status changes on the model

**Files:**
- Modify: `app/Models/Application.php`
- Test: `tests/Feature/Applications/ApplicationModelTest.php`

**Interfaces:**
- Consumes: Task 1 models and enums.
- Produces:
  - `public static function createFor(User $owner, array $attributes): self`: in one `DB::transaction`, applies the Applied rule, creates the row for `$owner` (set `user_id` directly, it's not fillable), writes the first history row (`from_status` null, `to_status` = the starting status, `changed_at` now), and returns the model refreshed from the database (`->refresh()`), so every column, including unsent ones as null, is on it. `$attributes['status']` may be an `ApplicationStatus`, a string, `null`, or absent; `null` and absent both mean `Saved` (never pass `null` through to the not-null column). Week 8 adds the follow-up reminder for "created as Applied" here.
  - `public function changeStatus(ApplicationStatus $to): bool`: in one `DB::transaction`, re-reads its own row with `lockForUpdate()`; if the locked row's status equals `$to`, returns `false` and writes nothing. Otherwise sets `status`, applies the Applied rule, saves, writes one history row (`from` = locked row's status), and returns `true`. After it returns, `$this` reflects the saved values.
  - `private function fillDateAppliedIfApplying(): void`: if `status` is `Applied` and `date_applied` is null, sets it to `now(config('app.user_timezone'))->toDateString()`. Used by both methods. Week 8 adds the follow-up reminder for "moved to Applied" inside `changeStatus`.

- [ ] **Step 1: Write the failing tests** (add to `ApplicationModelTest.php`; use `$this->travelTo(...)` to pin "today"):
- `it('creates with a first history row from null')`: `Application::createFor($user, ['company' => 'Grab', 'job_title' => 'Backend Developer'])`; `status` is `Saved`; one history row `[null, 'Saved']`; `user_id` is `$user->id`.
- `it('treats a null status as Saved')`: `createFor($user, [..., 'status' => null])`; `status` is `Saved`; history `[null, 'Saved']`.
- `it('uses the Kuala Lumpur date for date_applied')`: `$this->travelTo(CarbonImmutable::parse('2027-01-09 17:30:00', 'UTC'))`; `createFor(..., ['status' => 'Applied', ...])`; `date_applied->toDateString()` is `'2027-01-10'`. Also `changeStatus(Applied)` on a `Saved` app at the same instant gives `'2027-01-10'`.
- `it('keeps an explicit date_applied on create')`: `status Applied`, `date_applied 2026-12-01` stays `2026-12-01`.
- `it('changes status and writes one history row')`: factory `Saved` app; `changeStatus(Applied)` returns `true`; `status` is `Applied` (on `$this` and in the DB); history newest row `['Saved','Applied']`; history count 2.
- `it('does nothing when the status is the same')`: returns `false`; history count unchanged; `updated_at` unchanged.
- `it('fills an empty date_applied when moving to Applied but keeps an existing one')`: two cases in one test or a dataset.
- `it('allows moving back from Rejected')`: `withStatus(Rejected)` → `changeStatus(Interview)` is `true`, newest row `['Rejected','Interview']`.
- `it('uses the stored status as from even if the model is stale')`: load the same row twice as `$a` and `$b`; `$a->changeStatus(Interview)`; `$b->changeStatus(Offer)`; newest row is `['Interview','Offer']`.

- [ ] **Step 2: Run them to see them fail**

Run: `php artisan test tests/Feature/Applications/ApplicationModelTest.php`
Expected: FAIL, undefined methods `createFor` / `changeStatus`.

- [ ] **Step 3: Implement `createFor`, `changeStatus` and `fillDateAppliedIfApplying`** per the Interfaces block.

- [ ] **Step 4: Run the tests to see them pass**

Run: `php artisan test tests/Feature/Applications/ApplicationModelTest.php`
Expected: PASS. `composer analyse`: no errors.

- [ ] **Step 5: Commit**

```bash
git add app/Models/Application.php tests/Feature/Applications/ApplicationModelTest.php
git commit -m "feat(backend): record status history on create and status change"
```

---

### Task 3: Ownership, show, delete and create endpoints

The routes, policy and resource arrive with the first endpoints that use them.

**Files:**
- Create: `app/Policies/ApplicationPolicy.php`
- Create: `app/Http/Resources/ApplicationResource.php`, `app/Http/Resources/StatusHistoryResource.php`
- Create: `app/Http/Requests/Concerns/ApplicationFieldRules.php`, `app/Http/Requests/Applications/StoreApplicationRequest.php`
- Create: `app/Http/Controllers/Api/V1/ApplicationController.php` (`show`, `destroy`, `store` in this task)
- Modify: `routes/api.php`
- Create: `docs/decisions/0009-other-users-records-are-404.md` (repo root `docs/`)
- Test: `tests/Feature/Applications/ShowApplicationTest.php`, `DeleteApplicationTest.php`, `CreateApplicationTest.php`

**Interfaces:**
- Consumes: `Application::createFor`, `statusHistory()`.
- Produces:
  - `ApplicationPolicy::view|update|delete(User $user, Application $application): Response`: `Response::allow()` if `$application->user_id === $user->id`, else `Response::denyAsNotFound()`.
  - `ApplicationResource` fields exactly as spec decision 11: `date_applied` as `Y-m-d` or null, `interview_at`/`created_at`/`updated_at` as `->toIso8601String()` in UTC or null, enums as their string values, `status_history` via `StatusHistoryResource::collection($this->whenLoaded('statusHistory'))`, and `job_description` / `notes` via `$this->whenHas(...)`, so they're left out when the query didn't select them (Task 6's list). `StatusHistoryResource`: `id, from_status, to_status, changed_at`.
  - Trait `ApplicationFieldRules`:
    - `protected function applicationFieldRules(): array<string, list<mixed>>`: rules for every decision-1 field except `company`/`job_title` presence and except `status` (each request sets its own `status` rule): each optional field `nullable` plus its type and limit; `job_url` uses `url:http,https`; `source` uses `Rule::enum(ApplicationSource::class)`; `date_applied` `date_format:Y-m-d`; `interview_at` `date` plus `regex:/(Z|[+-]\d{2}:\d{2})$/` (Review Focus 3).
    - `protected function salaryRangeError(mixed $min, mixed $max): ?string`: casts each value to `int` if it is numeric (`is_numeric`), then returns `'The maximum salary must be at least the minimum salary.'` when both are ints and `$max < $min`, else null. Without the cast, `"5000"` and `"4000"` would be compared as strings or skipped. Requests call it from `after()` and add the message to `salary_max`.
  - `StoreApplicationRequest`: `authorize()` returns `true`; rules = the trait's, plus `company`/`job_title` `required`, plus `status` `nullable`, `Rule::enum(ApplicationStatus::class)`.
  - Routes: `Route::apiResource('applications', ApplicationController::class)->whereUuid('application')` inside the `auth:sanctum` group. Route names are Laravel's defaults (`applications.index` and so on).
  - `ApplicationController::show(Application $application): ApplicationResource`, `destroy(Application $application): Response` (204), `store(StoreApplicationRequest $request): JsonResponse` (201, body `{"data": {...}}` with `status_history` loaded).

- [ ] **Step 1: Write the failing tests**

`ShowApplicationTest.php`:
- `it('shows an application with its history newest first')`: `withStatus(Applied)`, with `notes` and `job_description` set; 200; `data.status` `'Applied'`; `data.status_history.0.to_status` `'Applied'`, `.1.to_status` `'Saved'`, `.1.from_status` null; `data.notes` and `data.job_description` present; `data` has no `user_id` key.
- `it('returns the same 404 for another user\'s application and an unknown id')`: both responses `assertNotFound()` and `->json()` equal to `['error' => ['code' => 'not_found', 'message' => 'Not found.']]`.
- `it('returns 404 for an id that is not a uuid')`: `GET /api/v1/applications/123` → 404.
- `it('requires a token')`: no `actingAs` → 401, `error.code` `'unauthenticated'`.

`DeleteApplicationTest.php`:
- `it('deletes the application and its history')`: 204; `Application::count()` 0; `StatusHistory::count()` 0.
- `it('does not delete another user\'s application')`: 404; the row still exists.

`CreateApplicationTest.php`:
- `it('creates a Saved application with one history row')`: POST `{company: 'Grab', job_title: 'Backend Developer'}` → 201; `data.status` `'Saved'`; `data.status_history` count 1 with `from_status` null; DB row's `user_id` is the caller.
- `it('creates as Applied with the Kuala Lumpur date')`: travel to `2027-01-09 17:30:00` UTC; POST with `status: 'Applied'`; `data.date_applied` `'2027-01-10'`.
- `it('treats status null as Saved')`: POST with `status: null` → 201, `data.status` `'Saved'`.
- `it('returns every field, with unsent ones as null')`: POST only `company` and `job_title` → 201; `data` has the keys `job_description` and `notes` (`assertJsonPath('data.job_description', null)` plus `toHaveKeys(['job_description', 'notes'])` on `json('data')`), both null.
- `it('ignores user_id in the body')`: send another user's id; the row belongs to the caller.
- `it('compares numeric-string salaries as numbers')`: `salary_min: "5000", salary_max: "4000"` → 422 on `salary_max`; `salary_min: "900", salary_max: "1000"` → 201 (as strings, `"900" > "1000"`).
- `it('validates the fields', function (array $body, string $field) {...})->with([...])`: each case asserts 422, `error.code` `'validation_error'`, and `error.fields` has `$field`. Cases: missing company; missing job_title; `company` 151 chars; `job_url` `'ftp://x.com'`; `job_url` `'not a url'`; `source` `'linkedin'`; `status` `'Hired'`; `salary_min` -1; `salary_max` 1000001; `salary_min 5000, salary_max 4000` (field `salary_max`); `date_applied` `'10/01/2027'`; `job_description` 20001 chars; `notes` 10001 chars.
- `it('accepts salary_max alone')`: `salary_max 5000` only → 201.
- `it('rejects a whitespace-only company')`: `company: '   '` → 422 on `company` (Review Focus 4).
- `it('rejects an interview time without a timezone offset')`: `interview_at: '2027-01-05T10:00'` → 422 on `interview_at`; `'2027-01-05T10:00:00+08:00'` → 201 and `data.interview_at` `'2027-01-05T02:00:00+00:00'` (Review Focus 3).

- [ ] **Step 2: Run them to see them fail**

Run: `php artisan test tests/Feature/Applications`
Expected: the new files FAIL with 404s (no routes yet); Task 1–2 tests still pass.

- [ ] **Step 3: Implement the policy, resources, trait, store request, the three controller methods and the route.** Each `{application}` method calls `Gate::authorize('view'|'delete', $application)` first. `store` passes `$request->validated()` to `Application::createFor($request->user(), ...)`.

- [ ] **Step 4: Write ADR `docs/decisions/0009-other-users-records-are-404.md`** in the format of 0006/0007 (Date, Status: Accepted, Context, Decision, Alternatives considered, Consequences). Decision: policies on user-owned resources return `Response::denyAsNotFound()`; list endpoints start from the user's relation. Alternatives: 403 (honest but confirms the ID exists); scoping only by query with no policy (works, but each new controller must remember it, and there's nothing to test in isolation). Consequence: resumes, analyses and reminders follow the same pattern.

- [ ] **Step 5: Run the tests to see them pass**

Run: `php artisan test tests/Feature/Applications`
Expected: PASS. `composer lint` and `composer analyse`: no errors.

- [ ] **Step 6: Commit**

```bash
git add app/Policies app/Http routes/api.php tests/Feature/Applications ../docs/decisions/0009-other-users-records-are-404.md
git commit -m "feat(backend): add create, show and delete application endpoints with 404 ownership"
```

---

### Task 4: Edit endpoint

**Files:**
- Create: `app/Http/Requests/Applications/UpdateApplicationRequest.php`
- Modify: `app/Http/Controllers/Api/V1/ApplicationController.php` (add `update`)
- Test: `tests/Feature/Applications/UpdateApplicationTest.php`

**Interfaces:**
- Consumes: `ApplicationFieldRules`, `ApplicationPolicy::update`, `ApplicationResource`.
- Produces:
  - `UpdateApplicationRequest::authorize(): \Illuminate\Auth\Access\Response` returns `Gate::inspect('update', $this->route('application'))`. Laravel runs `authorize()` before validation and calls `->authorize()` on a returned `Response`, so a denial throws the policy's 404 before any rule runs.
  - Rules: the trait's rules with `sometimes` prepended; `company`/`job_title` `sometimes|required`; `status` `missing` only (no enum rule), with the custom message `Change the status with POST /applications/{id}/status.` (`messages()` key `status.missing`). `missing` fails whenever the key is present, including `"status": null`.
  - Salary check in `after()` uses the sent value if the key is present (even null), else the stored value, through `salaryRangeError` (which casts numeric strings).
  - `ApplicationController::update(UpdateApplicationRequest $request, Application $application): ApplicationResource` (200, history loaded). No `Gate` call in the controller: the request already authorized.

- [ ] **Step 1: Write the failing tests**
- `it('updates only the fields sent')`: change `notes`; `company` unchanged; 200; `data.notes` new value.
- `it('clears an optional field with null')`: app with `location 'Penang'`; PATCH `location: null` → `data.location` null.
- `it('refuses a status change', ...)->with(['Offer', null])`: PATCH `status: <value>` → 422; `error.fields.status.0` toBe `'Change the status with POST /applications/{id}/status.'`; DB status and history count unchanged.
- `it('refuses to clear a required field')`: `company: null` → 422 on `company` (Review Focus 4).
- `it('checks salary_max against the stored salary_min')`: stored `salary_min 5000`; PATCH `salary_max 4000` → 422 on `salary_max`; PATCH `salary_min null, salary_max 4000` → 200.
- `it('compares numeric-string salaries as numbers')`: PATCH `salary_min: "5000", salary_max: "4000"` → 422 on `salary_max`; PATCH `salary_min: "900", salary_max: "1000"` → 200.
- `it('stores an edited interview_at in UTC')`: PATCH `interview_at: '2027-01-05T10:00:00+08:00'` → 200, `data.interview_at` `'2027-01-05T02:00:00+00:00'`, and the raw column is that UTC instant.
- `it('does not update another user\'s application')`: valid body → 404; row unchanged.
- `it('answers an invalid body for another user\'s application with the same 404 as an unknown id')`: PATCH `{company: null, status: 'Offer', salary_min: -1}` to another user's application and to `Str::uuid()`; both 404, and the two `->json()` bodies are equal.

- [ ] **Step 2: Run them to see them fail**

Run: `php artisan test tests/Feature/Applications/UpdateApplicationTest.php`
Expected: FAIL (`update` missing; 500 or 405).

- [ ] **Step 3: Implement `UpdateApplicationRequest` and `update`.**

- [ ] **Step 4: Run the tests to see them pass**

Run: `php artisan test tests/Feature/Applications`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/Http tests/Feature/Applications/UpdateApplicationTest.php
git commit -m "feat(backend): add edit application endpoint"
```

---

### Task 5: Status change endpoint

**Files:**
- Create: `app/Http/Requests/Applications/ChangeStatusRequest.php`
- Create: `app/Http/Controllers/Api/V1/ApplicationStatusController.php`
- Modify: `routes/api.php`
- Test: `tests/Feature/Applications/ChangeStatusTest.php`

**Interfaces:**
- Consumes: `Application::changeStatus`, `ApplicationPolicy::update`.
- Produces: invokable `ApplicationStatusController::__invoke(ChangeStatusRequest $request, Application $application): ApplicationResource` (200, history loaded, whether or not the status changed); it passes `$request->enum('status', ApplicationStatus::class)` to `changeStatus`. Route `Route::post('/applications/{application}/status', ApplicationStatusController::class)->whereUuid('application')->name('applications.status')`. `ChangeStatusRequest::authorize()` returns `Gate::inspect('update', $this->route('application'))` (same as Task 4). Rule: `status` `required`, `Rule::enum(ApplicationStatus::class)`.

- [ ] **Step 1: Write the failing tests**
- `it('changes the status and returns the new history')`: `Saved` app → POST `{status: 'Interview'}` → 200; `data.status` `'Interview'`; `data.status_history.0` has `from_status 'Saved'`, `to_status 'Interview'`.
- `it('returns 200 and writes nothing for the same status')`: history count unchanged.
- `it('fills date_applied with the Kuala Lumpur date when moving to Applied')`: travel to `2027-01-09 17:30:00` UTC; `data.date_applied` `'2027-01-10'`.
- `it('rejects an unknown or missing status', ...)->with(['Hired', 'applied', null])`: 422 on `status`.
- `it('does not change another user\'s application')`: 404; status and history count unchanged.
- `it('answers an invalid body for another user\'s application with the same 404 as an unknown id')`: POST `{status: 'Hired'}` to another user's application and to `Str::uuid()`; both 404 with equal `->json()` bodies; the other user's history count unchanged.

- [ ] **Step 2: Run them to see them fail**

Run: `php artisan test tests/Feature/Applications/ChangeStatusTest.php`
Expected: FAIL with 404 (no route).

- [ ] **Step 3: Implement the request, controller and route.**

- [ ] **Step 4: Run the tests to see them pass**

Run: `php artisan test tests/Feature/Applications`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/Http routes/api.php tests/Feature/Applications/ChangeStatusTest.php
git commit -m "feat(backend): add application status change endpoint"
```

---

### Task 6: List endpoint with filters, search, ordering and pagination

**Files:**
- Create: `app/Http/Requests/Applications/ListApplicationsRequest.php`
- Modify: `app/Models/Application.php` (two local scopes), `app/Http/Controllers/Api/V1/ApplicationController.php` (add `index`)
- Test: `tests/Feature/Applications/ListApplicationsTest.php`

**Interfaces:**
- Consumes: `User::applications()`, `ApplicationResource`.
- Produces:
  - `ListApplicationsRequest` rules (all `nullable`): `status`/`source` enum; `search` string max 100; `date_from`/`date_to` `date_format:Y-m-d`, `date_to` `after_or_equal:date_from`; `ordering` in the ten allowed values (`created_at`, `updated_at`, `date_applied`, `company`, `job_title`, each with and without `-`); `page` integer min 1; `per_page` integer 1–100.
  - `Application::scopeFilter(Builder $query, array $filters): void`: applies each non-null key of `status`, `source`, `search`, `date_from`, `date_to`. Search: escape `\` first, then `%` and `_`, each with a backslash, then `whereAny(['company', 'job_title'], 'ilike', "%{$term}%")`.
  - `Application::scopeOrderByParam(Builder $query, ?string $ordering): void`: null means `-updated_at`; strips a leading `-` for descending; `date_applied` uses `orderByRaw("date_applied {$dir} NULLS LAST")` (the column name comes only from the validated allow-list); then always `orderBy('id', $dir)`.
  - `Application::LIST_COLUMNS`: a `public const` list of every `applications` column except `job_description` and `notes`.
  - `ApplicationController::index(ListApplicationsRequest $request): AnonymousResourceCollection`: `$request->user()->applications()->select(Application::LIST_COLUMNS)->filter(...)->orderByParam(...)->paginate($perPage ?? 20)->withQueryString()`, returned through `ApplicationResource::collection`. No history loaded. The resource's `whenHas` (Task 3) leaves the two unselected fields out of each item.

- [ ] **Step 1: Write the failing tests**
- `it('lists only the caller\'s applications')`: 3 for the caller, 2 for another user → `data` count 3, `meta.total` 3.
- `it('leaves job_description, notes and history out of list items')`: one application with both fields set; `data.0` has keys `company`, `status`, `date_applied`, and has none of `job_description`, `notes`, `status_history`.
- `it('filters by status')`, `it('filters by source')`.
- `it('filters by date_applied range inclusively and drops rows without a date')`: dates `2026-12-01`, `2026-12-15`, `2026-12-31`, and null; `date_from=2026-12-01&date_to=2026-12-15` → the first two.
- `it('searches company and job title case-insensitively')`: `search=grab` matches company `Grab`; `search=BACKEND` matches title `Backend Developer`.
- `it('searches literally for percent, underscore and backslash')`: companies `100% Tech`, `1000 Tech`, `A_B`, `AxB`, `C:\Data`; `search=%` → only `100% Tech`; `search=_` → only `A_B`; `search=\` → only `C:\Data`, status 200 (Review Focus 2).
- Ordering tests use three fixed rows, never random factory values, and hard-code the expected order. A `beforeEach` (or helper) creates, in this insertion order:

| company | job_title | created_at | updated_at | date_applied |
|---|---|---|---|---|
| `Bravo` | `Analyst` | `2026-12-02 09:00` | `2026-12-12 09:00` | `2026-12-05` |
| `Charlie` | `Backend Developer` | `2026-12-01 09:00` | `2026-12-13 09:00` | null |
| `Alpha` | `Cloud Engineer` | `2026-12-03 09:00` | `2026-12-11 09:00` | `2026-12-04` |

  Set the timestamps explicitly after creating (for example `->forceFill([...])->saveQuietly()`), so saving doesn't overwrite `updated_at`.
- `it('orders by each allowed field', ...)->with([...])`: `data.*.company` equals the expected list:
  - `company` → `[Alpha, Bravo, Charlie]`; `-company` → `[Charlie, Bravo, Alpha]`
  - `job_title` → `[Bravo, Charlie, Alpha]`; `-job_title` → `[Alpha, Charlie, Bravo]`
  - `created_at` → `[Charlie, Bravo, Alpha]`; `-created_at` → `[Alpha, Bravo, Charlie]`
  - `updated_at` → `[Alpha, Bravo, Charlie]`; `-updated_at` → `[Charlie, Bravo, Alpha]`
- `it('sorts applications without date_applied last in both directions')`: `date_applied` → `[Alpha, Bravo, Charlie]`; `-date_applied` → `[Bravo, Alpha, Charlie]`.
- `it('defaults to most recently updated first')`: no `ordering` → `[Charlie, Bravo, Alpha]`.
- `it('paginates with 20 per page by default and per_page up to 100')`: 25 rows → `data` 20, `meta.last_page` 2; `per_page=100` → 25.
- `it('returns an empty page past the last page')`: `page=999` → 200, `data` `[]`, `meta.total` 25 (Review Focus 5).
- `it('rejects bad parameters', ...)->with([['status','Hired'], ['ordering','password'], ['per_page','0'], ['per_page','101'], ['date_from','yesterday'], ['search', str_repeat('a', 101)]])`: 422 on that field.
- `it('rejects date_to before date_from')`.
- `it('treats empty filter parameters as absent')`: `?status=&source=&search=&ordering=&date_from=` → 200, all rows (Review Focus 1).
- `it('keeps filters in the pagination links')`: `status=Applied&per_page=1` with 2 matches → `links.next` contains `status=Applied`.

- [ ] **Step 2: Run them to see them fail**

Run: `php artisan test tests/Feature/Applications/ListApplicationsTest.php`
Expected: FAIL (`index` missing).

- [ ] **Step 3: Implement the request, the two scopes and `index`.**

- [ ] **Step 4: Run the tests to see them pass**

Run: `php artisan test tests/Feature/Applications`
Expected: PASS. `composer analyse`: no errors (add `@param Builder<Application>` on the scopes if Larastan asks).

- [ ] **Step 5: Commit**

```bash
git add app tests/Feature/Applications/ListApplicationsTest.php
git commit -m "feat(backend): add application list with filters, search, ordering and pagination"
```

---

### Task 7: Demo seeder, README and full check

**Files:**
- Modify: `database/seeders/DatabaseSeeder.php`
- Modify: `README.md` (repo root)
- Test: `tests/Feature/DatabaseSeederTest.php`

**Interfaces:**
- Consumes: `ApplicationFactory::withStatus`.
- Produces: `DatabaseSeeder` keeps the `test@example.com` user and gives it 25 applications: per status 6 Saved, 7 Applied, 5 Interview, 2 Offer, 3 Rejected, 2 Withdrawn; sources cycled through all five enum values; `date_applied` (where set) spread over the last 8 weeks.

- [ ] **Step 1: Write the failing test**
- `it('seeds 25 consistent demo applications')`: `$this->seed()`; the `test@example.com` user has 25 applications; every status appears; every source appears; for each application, `statusHistory()->first()->to_status` equals its `status`; every non-Saved application has a `date_applied` within the last 8 weeks; no `status_history` row has `changed_at` after now (`StatusHistory::where('changed_at', '>', now())->count()` is 0).
- In `tests/Feature/Applications/AuthRequiredTest.php`, `it('requires a token on every applications endpoint', ...)->with([...])` over all six method/path pairs (use a real application's id): each returns 401 with `error.code` `'unauthenticated'`. This one passes immediately; it guards against a route later moving outside the `auth:sanctum` group.

- [ ] **Step 2: Run it to see it fail**

Run: `php artisan test tests/Feature/DatabaseSeederTest.php`
Expected: FAIL, 0 applications.

- [ ] **Step 3: Implement the seeder.** It must run twice without failing only if the user runs `migrate:fresh --seed`; plain re-seeding is not required (the existing user row would collide already).

- [ ] **Step 4: Run it to see it pass**

Run: `php artisan test tests/Feature/DatabaseSeederTest.php`
Expected: PASS.

- [ ] **Step 5: Add the README "Applications" section** after the existing "Auth" section: the six endpoints in a table, the list parameters (including `date_from`/`date_to` and the `-` prefix on `ordering`), the rule that status changes only through `POST /applications/{id}/status`, and one curl example that creates an application and then moves it to `Applied`.

- [ ] **Step 6: Run the full CI set**

Run: `composer lint && composer analyse && composer test:coverage && composer audit`
Expected: all pass; coverage ≥ 70%.

- [ ] **Step 7: Commit**

```bash
git add database/seeders/DatabaseSeeder.php tests/Feature/DatabaseSeederTest.php tests/Feature/Applications/AuthRequiredTest.php ../README.md
git commit -m "feat(backend): seed demo applications and document the applications api"
```

- [ ] **Step 8: Manual check (ask the user first).** With their OK, run `php artisan migrate:fresh --seed` on the dev database, log in as `test@example.com` / `password`, and curl `GET /api/v1/applications?status=Interview&ordering=-date_applied` and one status change. Then run the full stack (`docker compose up --build`, ADR 0002), check `/api/v1/health`, and confirm the API container's connection is UTC: `docker compose exec api php artisan tinker --execute="echo DB::selectOne('SHOW timezone')->TimeZone;"` → `UTC`. Then ask before pushing and opening the PR.
