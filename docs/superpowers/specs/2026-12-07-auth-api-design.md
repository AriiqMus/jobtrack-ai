# Feature 2: Authentication API — design

Date: 2026-12-07 · Status: awaiting approval · Spec reference: *JobTrack AI — Project Documentation*, M1, FR-01–FR-03, §7.2 `users`, §8, §8.2, §12.2, Week 2

## Objective and the problem it solves

Let a person create an account, log in, stay logged in on several devices, log out, manage their profile and reset a forgotten password, all through the JSON API. Every later endpoint (applications, resumes, analyses) needs to know *who* is calling, so nothing in Weeks 3–8 can be built until this exists.

**Done means:** every endpoint below works against Postgres, natively and in Docker; a reset email shows up in Mailpit; all errors use the §8.2 shape; Pest covers success, validation and auth failures for each endpoint; coverage stays at or above 70%.

## Goals

- The `users` table matches spec §7.2: UUID primary key, `full_name`, `follow_up_days`, `email_reminders`.
- Laravel Sanctum API tokens that expire after 7 days and are revoked on logout (FR-02).
- Endpoints under `/api/v1`:

| Method | Path | Auth | Result |
|---|---|---|---|
| POST | `/auth/register` | No | 201, user + token |
| POST | `/auth/login` | No | 200, user + token |
| POST | `/auth/logout` | Yes | 204, current token revoked |
| POST | `/auth/password-reset` | No | 200, always the same message |
| POST | `/auth/password-reset/confirm` | No | 200, password changed |
| GET | `/me` | Yes | 200, user |
| PATCH | `/me` | Yes | 200, updated user |
| PUT | `/me/password` | Yes | 204, password changed |

- One error shape for every API error (§8.2), set up once so all later features inherit it.

## Non-goals (later features)

- Any frontend: login and register pages, token storage, protected routes. That's Feature 3.
- Scramble API docs and the Filament admin panel, including any admin role or flag on users. That's Feature 4.
- Email verification. It isn't in the spec.
- Deleting an account. It's on the Settings page, in Week 8.
- Queued emails. Reminder emails in Week 8 introduce the queue for mail.

## Anti-goals

- **Leaking whether an email is registered.** Password reset must answer the same way for known and unknown addresses.
- **Error responses that differ by endpoint**, or that show a stack trace or an HTML page to an API client.
- **A test that passes against the dev database or sends real email.** This is already prevented: phpunit forces `jobtrack_test`, and `MAIL_MAILER=array`.

## Approaches considered

| Option | Trade-off | Chosen? |
|---|---|---|
| **A. Thin hand-written controllers**, Form Requests, an API Resource, Laravel's built-in Password broker, and one exception renderer for the error shape | 6–8 small files; every line is visible and explainable; matches spec §11.1 | **Yes** |
| B. Laravel Fortify (headless) | Ready-made endpoints, but built around sessions; login still needs custom code, the routes need overriding, and you'd learn its configuration rather than how auth works | No |
| C. A plus a service/action layer | Extra classes for logic that is 3–5 lines per action; worth adding later where logic is reused (the Week 6 AI pipeline) | No |

## Decisions

From you:

- Approach A.
- Password reset is part of this feature.

My calls, which you can correct:

1. **Edit the original `users` migration instead of adding an `alter` migration.** Nothing is deployed and no data exists, so a clean base migration is easier to read. You'll need to run `php artisan migrate:fresh` once.
   - **Columns:** `id` uuid (primary key, via the `HasUuids` trait, which gives time-ordered UUIDv7), `full_name` varchar(150), `email` (unique), `password`, `follow_up_days` smallint default 7, `email_reminders` boolean default true, timestamps.
   - **Dropped:** `email_verified_at` and `remember_token`. Neither is used by token-based API auth or by the spec.
   - **`sessions.user_id`** becomes a nullable UUID. The sessions table stays, because Filament in Feature 4 uses sessions.
2. **Sanctum's `personal_access_tokens` migration uses `uuidMorphs('tokenable')`** (spec Week 2), and `config/sanctum.php` sets `expiration` to 10080 minutes (7 days). The scheduler runs `sanctum:prune-expired` daily, so old tokens don't pile up.
3. **One token per login, named by the client.** Login takes an optional `device_name` (default `"web"`), so a phone and a laptop each get their own token. Logout deletes only the token that made the request.
4. **Register logs you in.** It returns `201` with the user and a token, so the frontend doesn't need a second call.
5. **Response bodies:**
   - Auth endpoints return `{"user": {...}, "token": "..."}`.
   - `/me` returns `{"data": {...}}`, from `UserResource`: id, full_name, email, follow_up_days, email_reminders, created_at.
   - The password hash is never serialised.
6. **The error shape is `{"error": {"code", "message", "fields"?}}`**, rendered in `bootstrap/app.php` for every `api/*` request, which is always answered as JSON:

| Exception | HTTP | code |
|---|---|---|
| ValidationException | 422 | `validation_error` (with `fields`) |
| AuthenticationException | 401 | `unauthenticated` |
| AuthorizationException / 403 | 403 | `forbidden` |
| ModelNotFound / 404 | 404 | `not_found` |
| ThrottleRequestsException | 429 | `too_many_requests` |
| other HttpException | its status | `http_error` |
| anything else | 500 | `server_error` (message hidden unless `APP_DEBUG`) |

   Wrong login credentials return `401 invalid_credentials`, not a 422 tied to a field. That way the response doesn't say which part was wrong.
7. **Email is trimmed and lower-cased** before it's saved and before login. `Ann@X.com` and `ann@x.com` are the same account.
8. **Password rules** live in one place, `Password::defaults()` in `AppServiceProvider`:
   - At least 8 characters, with letters and numbers.
   - In production only, `uncompromised()` is added. It checks the Have I Been Pwned breach list, sending only a 5-character hash prefix. It's left out of tests and local development because it makes a network call.
   - Passwords are hashed with bcrypt, via Laravel's `hashed` cast (NFR-02).
9. **Rate limits:**
   - Login: 5 attempts per minute per email + IP (spec §12.2).
   - Register and password-reset request: 5 per minute per IP.
   - Requests over the limit get `429 too_many_requests`.
10. **Password reset uses Laravel's Password broker.** It brings the existing `password_reset_tokens` table, hashed tokens, a 60-minute expiry and a throttle.
    - The emailed link is changed, via `ResetPassword::createUrlUsing`, to `{FRONTEND_URL}/reset-password?token=…&email=…`.
    - A successful reset deletes all of the user's tokens, logging out every device.
    - The email is sent synchronously for now. Mail moves to the queue in Week 8, together with reminders, so the queue worker isn't required yet.
11. **Change password is a separate `PUT /me/password`.** It takes `current_password`, `password` and `password_confirmation`. It doesn't go through `PATCH /me` because it needs the current password and different rules. It deletes every token except the current one.
    - Spec §8 lists no endpoint for this, though M1 asks for it. An ADR records the addition.
12. **`PATCH /me` fields:**
    - `full_name`: 1–150 characters.
    - `email`: unique, ignoring the user's own row. Changing it also requires `current_password` (added after code review; see ADR 0007).
    - `follow_up_days`: an integer from 1 to 60.
    - `email_reminders`: boolean.
    - Every field is optional; only the fields sent are changed.
13. **New environment variable: `FRONTEND_URL`** (default `http://localhost:5173`), added to both `.env.example` files.
    - It's used for the reset link.
    - It's also the only origin allowed in `config/cors.php` (spec §12.2). Feature 3 needs this anyway, and it's one line.
14. **Docs:**
    - ADR `0006-api-error-format.md` records the error shape and why it's global.
    - ADR `0007-change-password-endpoint.md` records the endpoint added to spec §8.
    - The README gets a short "Auth" section with a curl example.

## What gets built

```
backend/
├── config/sanctum.php, config/cors.php            # published, edited
├── database/migrations/
│   ├── 0001_01_01_000000_create_users_table.php    # edited: uuid, full_name, settings
│   └── …_create_personal_access_tokens_table.php   # uuidMorphs
├── database/factories/UserFactory.php              # full_name, no verified/remember
├── app/Models/User.php                             # HasApiTokens, HasUuids, casts
├── app/Providers/AppServiceProvider.php            # Password::defaults, reset URL, rate limiters
├── app/Http/Controllers/Api/V1/
│   ├── AuthController.php                          # register, login, logout
│   ├── PasswordResetController.php                 # request, confirm
│   └── MeController.php                            # show, update, updatePassword
├── app/Http/Requests/Auth/…, app/Http/Requests/Me/…
├── app/Http/Resources/UserResource.php
├── bootstrap/app.php                               # JSON error renderer
├── routes/api.php, routes/console.php              # routes; daily token prune
└── tests/Feature/Auth/…, tests/Feature/Me/…, tests/Feature/ErrorFormatTest.php
```

## Tests (Pest, against `jobtrack_test`)

- **Register:**
  - Success returns 201 and a token, and the password is stored hashed.
  - Duplicate email (in any letter case) fails.
  - Missing or weak fields return a 422 with `fields`.
- **Login:**
  - Success.
  - Wrong password and unknown email both return the same 401.
  - The 6th attempt in a minute returns 429.
  - The token works on `/me`.
- **Token expiry:** a token older than 7 days gets a 401, tested with `travel()`.
- **Logout:** that token stops working; the same user's other token still works.
- **Password reset:**
  - A request for a known email sends the notification with a frontend link (`Notification::fake()`).
  - An unknown email gets the same response and nothing is sent.
  - Confirm with a valid token changes the password and revokes all tokens.
  - Confirm with a bad token returns 422.
- **`/me`:** a guest gets 401; GET returns the resource; PATCH validates fields, and its email-uniqueness check ignores the user's own address.
- **`/me/password`:** a wrong current password returns 422; other tokens are revoked; the current token keeps working.
- **Error format:** a 404 on an unknown route, a 401, a 422 and a forced 500 all return the §8.2 shape, with no HTML or trace.
- **Manual:** curl through register → /me → logout natively and under `docker compose up --build`, and see the reset email in Mailpit at :8025.

## Risks and dependencies

- **`migrate:fresh` wipes the local dev database.** It holds no real data yet.
- **Sanctum package version** must support Laravel 12. `composer require laravel/sanctum` resolves it, and `php artisan install:api` is avoided because it would overwrite `routes/api.php`.
- **Rate-limit tests use the cache.** Tests use the `array` cache store, which is cleared per test, so the tests don't interfere with each other.
- **Docker parity.** The root `.env.example` and the compose `api` service also need `FRONTEND_URL`, or reset links break only in Docker.

## Left to the builder

The exact Form Request file names, response messages, how tests are split across files, and the README wording.
