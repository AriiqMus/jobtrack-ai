# JobTrack AI

[![CI](https://github.com/AriiqMus/jobtrack-ai/actions/workflows/ci.yml/badge.svg)](https://github.com/AriiqMus/jobtrack-ai/actions/workflows/ci.yml)

Track every job application in one place and compare your resume against each job description: a match score, matched and missing skills, and tailored suggestions.

Full specification: [JobTrack AI — Project Documentation.pdf](JobTrack%20AI%20—%20Project%20Documentation.pdf). Decisions that change or clarify the spec: [docs/decisions/](docs/decisions/).

## Stack

| Part | Technology |
|---|---|
| API | PHP 8.3, Laravel 12, Pest, Pint, Larastan |
| Frontend | React 19, TypeScript, Vite, Vitest, oxlint, Prettier |
| Data | PostgreSQL 16, Redis 7 (predis client) |
| Local email | Mailpit |
| Containers | Docker Compose, FrankenPHP |
| CI | GitHub Actions |

## Prerequisites

- PHP 8.3 with the `pdo_pgsql` extension enabled, and Composer 2
- In `php.ini`, `upload_max_filesize` at least `8M` and `post_max_size` at least `10M` (`php --ini` shows which file; a test checks this). With `display_errors = Off` too, PHP doesn't print a warning before the JSON when an upload is over `post_max_size`
- Node.js 26 (see `.nvmrc`)
- Docker Desktop

## First-time setup

```bash
cp .env.example .env                       # Compose settings
cd backend && cp .env.example .env && composer install && php artisan key:generate
php artisan key:generate --show            # paste this into APP_KEY in the root .env
cd ../frontend && npm install
```

## Daily development (hybrid)

Services in Docker, the app running natively ([why](docs/decisions/0002-hybrid-dev-environment.md)):

```bash
docker compose up -d db redis mailpit      # Postgres, Redis, Mailpit
cd backend && php artisan migrate && php artisan serve   # API on http://localhost:8000
cd frontend && npm run dev                 # app on http://localhost:5173
```

- Health check: http://localhost:8000/api/v1/health
- Mailpit inbox: http://localhost:8025 (or the `MAILPIT_UI_PORT` you set in `.env`)

## Auth

The API uses [Laravel Sanctum](https://laravel.com/docs/sanctum) tokens ([why not JWT](docs/decisions/0001-sanctum-not-jwt.md)). Send the token as `Authorization: Bearer <token>`. Every error uses one JSON shape ([ADR 0006](docs/decisions/0006-api-error-format.md)).

| Method | Endpoint (under `/api/v1`) | Token | Does |
|---|---|---|---|
| POST | `/auth/register` | No | Create an account; returns `{user, token}` |
| POST | `/auth/login` | No | Returns `{user, token}`; one token per device (`device_name`) |
| POST | `/auth/logout` | Yes | Revokes this device's token |
| POST | `/auth/password-reset` | No | Emails a link to `FRONTEND_URL/reset-password` |
| POST | `/auth/password-reset/confirm` | No | New password from the emailed token; logs out every device |
| GET / PATCH | `/me` | Yes | Profile and reminder settings |
| PUT | `/me/password` | Yes | Change password; logs out other devices ([ADR 0007](docs/decisions/0007-change-password-endpoint.md)) |

Tokens expire after 7 days. Login allows 5 attempts per minute; register and password reset allow 5 requests per minute.

Try it (Git Bash):

```bash
TOKEN=$(curl -s localhost:8000/api/v1/auth/register -H "Content-Type: application/json" \
  -d '{"full_name":"Ann Lee","email":"ann@example.com","password":"secret123","password_confirmation":"secret123"}' \
  | sed -E 's/.*"token":"([^"]+)".*/\1/')
curl -s localhost:8000/api/v1/me -H "Authorization: Bearer $TOKEN"
curl -s -X POST localhost:8000/api/v1/auth/logout -H "Authorization: Bearer $TOKEN" -w "%{http_code}\n"
curl -s localhost:8000/api/v1/auth/password-reset -H "Content-Type: application/json" -d '{"email":"ann@example.com"}'
```

The reset email shows up in Mailpit.

## Applications

Job applications belong to the logged-in user. Someone else's application answers exactly like one that doesn't exist: `404 not_found` ([ADR 0009](docs/decisions/0009-other-users-records-are-404.md)). Every endpoint needs a token.

| Method | Endpoint (under `/api/v1`) | Does |
|---|---|---|
| GET | `/applications` | A page of your applications (parameters below) |
| POST | `/applications` | Create one; `status` is optional (default `Saved`); 201 |
| GET | `/applications/{id}` | One application with its status history, newest first |
| PATCH | `/applications/{id}` | Change any field except `status`; only the fields sent change |
| DELETE | `/applications/{id}` | Delete it and its history; 204 |
| POST | `/applications/{id}/status` | Change the status: `{"status": "Interview"}` |

**Status changes only through `POST /applications/{id}/status`.** Every change, including the first one on create, is recorded in the history; sending the current status again changes nothing. `PATCH` with a `status` key (even `null`) is a 422. Statuses: `Saved`, `Applied`, `Interview`, `Offer`, `Rejected`, `Withdrawn`. Sources: `LinkedIn`, `JobStreet`, `Company site`, `Referral`, `Other`.

When an application becomes `Applied` without a `date_applied`, it gets today's date in Malaysian time (`APP_USER_TIMEZONE`, default `Asia/Kuala_Lumpur`). `interview_at` must include a timezone offset (`2027-01-05T10:00:00+08:00`) and is stored and returned in UTC.

List parameters, all optional:

| Parameter | Meaning |
|---|---|
| `status`, `source` | One of the values above |
| `search` | Case-insensitive match in company or job title (up to 100 characters) |
| `date_from`, `date_to` | `YYYY-MM-DD`, inclusive, on `date_applied`; rows without a date are left out |
| `ordering` | `company`, `job_title`, `created_at`, `updated_at` or `date_applied`; prefix `-` for descending. Default `-updated_at` |
| `page`, `per_page` | Page number; 1–100 per page, default 20 |

List items leave out `job_description`, `notes` and the history; fetch one application for those. Invalid parameters are a 422.

Try it (with `$TOKEN` from the Auth example):

```bash
ID=$(curl -s localhost:8000/api/v1/applications -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"company":"Grab","job_title":"Backend Developer","source":"LinkedIn"}' \
  | sed -E 's/^\{"data":\{"id":"([^"]+)".*/\1/')
curl -s localhost:8000/api/v1/applications/$ID/status -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"status":"Applied"}'
curl -s "localhost:8000/api/v1/applications?status=Applied&ordering=-date_applied" -H "Authorization: Bearer $TOKEN"
```

`php artisan migrate:fresh --seed` creates `test@example.com` (password `password`) with 25 demo applications. It wipes the database first.

## Resumes

Users upload their resume as a PDF, and the API reads its text, which the AI will later compare with job descriptions. Every endpoint needs a token, and someone else's resume is a `404 not_found`, as with applications.

| Method | Endpoint (under `/api/v1`) | Does |
|---|---|---|
| GET | `/resumes` | All your resumes, newest first, without their text |
| POST | `/resumes` | Upload a PDF (`multipart/form-data`: `file`, optional `title`); 201 |
| GET | `/resumes/{id}` | One resume with the text read from it (`raw_text`) |
| GET | `/resumes/{id}/file` | The original PDF ([ADR 0010](docs/decisions/0010-resume-file-download.md)) |
| POST | `/resumes/{id}/activate` | Make it the active resume in place of the current one |
| DELETE | `/resumes/{id}` | Delete it and its file; 204 |

- **Active resume:** at most one. An upload becomes active only if you have no active resume. Deleting the active one leaves none active.
- **Title:** up to 100 characters. Without one, the file's name is used, minus `.pdf`.
- **Limits:** 10 resumes per user, and 20 uploads an hour (then a 429).
- `parse_status` stays `Pending` and `parsed_data` stays `null` until the AI is added.

A refused upload is a 422 with the reason in `error.fields.file`, and nothing is stored:

| Problem | Message |
|---|---|
| No file | Choose a PDF to upload. |
| Not a PDF (checked by content, not by name) | The resume must be a PDF file. |
| Over 2 MB | The resume must be a PDF of at most 2 MB. |
| The upload was cut off | The upload didn't complete. Please try again. |
| Password-protected or locked | This PDF is password-protected or locked. Export a new copy without protection and upload it again. |
| Damaged | This file couldn't be read as a PDF. Try exporting it again. |
| Scanned, or fewer than 200 letters and digits | We couldn't find enough text in this PDF. Scanned resumes aren't supported yet; export it from Word or Google Docs as a PDF instead. |
| Over 50,000 characters of text | This PDF has too much text for a resume. Upload a shorter version. |
| You already have 10 | You can keep up to 10 resumes. Delete one to upload another. |

Files are kept on the disk named by `RESUME_DISK` (default `local`, which is `backend/storage/app/private`). It must be a private disk.

Try it from the repository root (with `$TOKEN` from the Auth example):

```bash
RESUME=$(curl -s localhost:8000/api/v1/resumes -H "Authorization: Bearer $TOKEN" \
  -F "file=@backend/tests/Fixtures/pdfs/normal.pdf" -F "title=Backend CV" \
  | sed -E 's/^\{"data":\{"id":"([^"]+)".*/\1/')
curl -s localhost:8000/api/v1/resumes -H "Authorization: Bearer $TOKEN"
curl -s -X POST localhost:8000/api/v1/resumes/$RESUME/activate -H "Authorization: Bearer $TOKEN"
curl -s localhost:8000/api/v1/resumes/$RESUME/file -H "Authorization: Bearer $TOKEN" -o /tmp/resume.pdf
curl -s -X DELETE localhost:8000/api/v1/resumes/$RESUME -H "Authorization: Bearer $TOKEN" -w "%{http_code}\n"
```

## Frontend

The React app talks to the API at `VITE_API_URL`, which defaults to `http://localhost:8000/api/v1`. To change it, copy `frontend/.env.example` to `frontend/.env.local`.

Open the app at **http://localhost:5173**, not `127.0.0.1:5173`. The API only accepts requests from `FRONTEND_URL` (CORS), and the browser treats those two addresses as different sites.

| Route | Who | Page |
|---|---|---|
| `/` | anyone | Redirects to `/dashboard` or `/login` |
| `/login`, `/register` | logged out only | Log in; create an account |
| `/reset-password` | anyone | Request a reset link; from the emailed link, choose a new password |
| `/dashboard`, `/applications`, `/resumes`, `/matcher`, `/reminders`, `/settings` | logged in only | Sidebar pages. All except the dashboard and applications say "coming soon" for now |
| `/applications/:id` | logged in only | One application: read it, edit it, change its status, delete it (see below) |

How it handles login ([ADR 0008](docs/decisions/0008-token-in-localstorage.md)):

- The token is kept in `localStorage` (`jobtrack.token`), so a refresh or a new tab stays logged in.
- A 401 on any request ends the session. You land on `/login` with "Your session has expired", and after logging in you return to the page you were on.
- Logging out, or a password reset, in one tab logs out the other tabs too.

Walk through it locally, with the API and `npm run dev` running:

1. Register at http://localhost:5173/register. You land on the dashboard. Refresh: you're still logged in.
2. Log out from the sidebar. Log back in.
3. Log out. On `/login`, choose **Forgot your password?** and request a link. Open the email in Mailpit (http://localhost:8025, or the `MAILPIT_UI_PORT` you set). Follow its link, set a new password, and log in with it.
4. Open the app in two tabs and log out in one: the other goes to `/login`.
5. In DevTools' device toolbar (about 390 px wide), the sidebar becomes a top bar and a bottom menu.

### Applications page

`/applications` shows your applications as a **board** (the default) or a **table** (`?view=table`).

- **Board:** one column per status, newest first, with every application loaded. Move a card by dragging it (mouse, or a press-and-hold on touch), with the keyboard (focus a card, Space to pick it up, arrow keys, Space to drop), or from its **⋯ → Move to…** menu. A card is locked while its move saves. If the save fails, only that card goes back and a message says why. The board reloads once no move or add is still saving.
- **Table:** sorted, filtered and paged by the API, 20 rows a page. Its state is in the URL, so refresh, Back and bookmarks keep the view:

  | Param | Values | Default |
  |---|---|---|
  | `view` | `table` (anything else means the board) | board |
  | `search` | text in company or job title, up to 100 characters; written 300 ms after you stop typing | none |
  | `status` | `Saved`, `Applied`, `Interview`, `Offer`, `Rejected`, `Withdrawn` | all |
  | `source` | `LinkedIn`, `JobStreet`, `Company site`, `Referral`, `Other` | all |
  | `date_from`, `date_to` | `YYYY-MM-DD`, on the date applied; written when you leave the field | none |
  | `ordering` | `created_at`, `updated_at`, `date_applied`, `company`, `job_title`; `-` in front for descending | `-updated_at` |
  | `page` | 1, 2, … | 1 |

  Invalid values are ignored rather than sent to the API. Changing the page adds a Back step; changing a filter, the search or the sort replaces it and returns to page 1. **Clear filters** keeps the sort.
- **Quick-add:** **Add application** in the header (status Saved), or **+ Add** under a column (that column's status), asks for the company, job title and status. **Add** stays where you are; **Add and fill in details** opens the new application's page straight in its edit form.

Filters and search are on the table only for now.

### Application page

`/applications/:id` is built for reading before an interview: view first, then **Edit**.

- **View:** the interview time (in your timezone, marked "(past)" once it has passed), notes, details (salary, job link, date applied) and the job description, which folds behind **Show more** when it's over 600 characters or 8 lines. A missing interview time, notes or job description shows a **+ Add …** prompt that opens the form at that field; other empty fields are hidden. Job links open in a new tab, and only `http(s)` links are clickable. All text is shown as text, never as HTML.
- **Status history:** newest first, with the time spent in each status ("3 days so far" for the current one). Its dates are when each change was **recorded** in JobTrack, which can differ from when it really happened (a backdated date applied doesn't change the history).
- **Status menu:** the badge in the header is a menu, **Move to …**. It works when the page was opened directly, and keeps a loaded board in step. The history and "Applied {date}" update from the server's answer.
- **Edit:** one form for every field except status, in the page's order, checked against the API's limits. **Save** sends only the fields you changed; a cleared field is saved as empty. A half-typed date or interview time shows "Enter a complete date" / "Enter a complete date and time" instead of saving. The interview time is typed in your timezone and sent with its offset.
- **Unsaved changes:** with changes not yet saved, Cancel, any link, browser Back and **Log out** ask "Discard your changes?" first, and closing or reloading the tab shows the browser's own prompt. Nothing asks once the form is saved or unchanged. If your session ends while you edit, you go straight to the login page, and your typed changes are kept in this tab: after logging in again, the application offers them back ("You have unsaved changes from 2:49 pm.", **Restore** or **Discard**). A deliberate **Log out** keeps no changes behind.
- **Delete:** **⋯ → Delete** asks first (it also deletes the history), then returns you to where you came from. If it fails, the dialog stays open with the reason and you can try again.
- **Back:** "← Back to board", or "← Back to table" with the exact filters, sort and page you opened it from. Opened directly (a bookmark or a pasted link), it goes to the board.

The seeder (`php artisan db:seed`) creates `test@example.com` with the password `password`.

## Full stack in Docker

Runs everything from images, the way production does:

```bash
docker compose up --build
docker compose exec api php artisan migrate
```

Stop native `php artisan serve` and `npm run dev` first: both setups use ports 8000 and 5173.

## Checks

| Backend (`cd backend`) | Frontend (`cd frontend`) |
|---|---|
| `composer format`: fix code style | `npm run format`: fix code style |
| `composer lint`: check code style | `npm run format:check`, `npm run lint` |
| `composer analyse`: static analysis (Larastan) | `npm run typecheck` |
| `composer test`: tests (`test:coverage` needs pcov) | `npm test` |
| | `npm run build` |

Tests use the separate `jobtrack_test` database, so they never touch development data.

## Definition of done

A feature is ready to merge when:

1. All backend and frontend checks above pass, and CI is green.
2. `docker compose up --build` starts and http://localhost:8000/api/v1/health returns `{"status":"ok",...}`. Run this before each merge, and at least once a week.
3. New decisions are recorded in `docs/decisions/`.
