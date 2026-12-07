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
