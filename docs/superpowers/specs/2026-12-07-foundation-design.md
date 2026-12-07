# Feature 1: Project foundation — design

Date: 2026-12-07 · Status: awaiting approval · Spec reference: *JobTrack AI — Project Documentation*, §6, §11, Week 1

## Objective and the problem it solves

Create a working, empty project that every later feature builds on: a monorepo with a Laravel 12 API and a React + TypeScript frontend, a local environment, code-quality tools and a CI pipeline. Today nothing exists. Without this foundation, each feature would need its own setup, style rules would drift, and nothing would catch a broken build or a broken Docker setup until deployment week.

**Done means:** one real endpoint (`GET /api/v1/health`) runs natively, inside Docker, and in CI, and its test passes in all three.

## Goals

- Monorepo layout as in spec §11.1 (`backend/`, `frontend/`, `.github/workflows/`, `docker-compose.yml`, `.env.example`, `README.md`).
- Fast daily development with the **hybrid** setup (chosen 2026-12-07):
  - Postgres 16, Redis 7 and Mailpit run in Docker.
  - Laravel and Vite run natively, using PHP 8.3 from Laragon and Node.
- The full stack in Docker with one command, `docker compose up --build` (NFR-06).
- Quality gates on every push: Pint, Larastan, Pest, ESLint, Prettier, TypeScript check, Vitest, Docker image builds, and dependency audits.
- One endpoint, `GET /api/v1/health`, with a test. It's the smoke test for every later stage: CI, Docker, and deployment in week 9.

## Non-goals (later features)

- Sanctum, auth endpoints, Filament, Scramble: week 2.
- Tailwind, shadcn/ui, the layout and the sidebar: week 2, with the first real pages.
- Production hardening of the Dockerfile, deployment, the CD workflow, Sentry: week 9.
- Any domain tables, such as applications or resumes.

## Anti-goals

- A Docker setup that quietly stops working while native development keeps working. That would only show up in week 9.
- Line-ending problems (CRLF) that break shell scripts inside Linux containers.
- Setup steps that only work on this one laptop.

## Approaches considered (where the code runs during development)

| Option | Trade-off | Chosen? |
|---|---|---|
| A. Everything in Docker, code on C: | Closest to production, but slow file access from Windows into Linux (1–3 s page loads), and Vite can miss file changes | No |
| B. Everything in Docker, code inside WSL Ubuntu | Fast, but means installing a distro and working across the Windows–Linux boundary, on top of learning three frameworks | No |
| **C. Hybrid**: services in Docker, the app runs natively, the full Docker stack is still kept working | Fast feedback and easy debugging; the cost is two ways to run the app, so the full stack must be exercised regularly | **Yes** |

Auth decision recorded at the same time: **Laravel Sanctum** API tokens, not JWT. FR-02 and the config list in the spec will be corrected.

## Decisions

From you:

- Hybrid development setup.
- Sanctum.
- **predis**, not the phpredis extension. It's pure PHP, so nothing needs installing on Windows; set `REDIS_CLIENT=predis`.
- **`.gitattributes` with `* text=auto eol=lf` in the very first commit.** Your Git has `core.autocrlf=true`, so this is needed.
- **The full Docker path is run regularly, not only in CI.** Run `docker compose up --build` and hit `/api/v1/health` before merging each feature, and at least once a week. This goes in the README as part of the definition of done.
- **PHP 8.3 locally and in every image.**

My calls, which you can correct:

1. **predis in production too**, not phpredis. One Redis client everywhere means local and production behave the same. At this scale (a few queued jobs a minute), predis is fast enough.
2. **Node 26** in CI and the frontend image, not Node 20 as in spec §11.3. Node 20 reached end of life in April 2026. Node 26 is the current LTS and matches your machine. It's pinned in `.nvmrc`.
3. **No Compose profiles.**
   - `docker compose up --build` starts everything: api, queue, scheduler, frontend, db, redis, mailpit.
   - Daily development starts only the services: `docker compose up -d db redis mailpit`.
   - Both use the same ports (API 8000, frontend 5173), so run one or the other, not both.
4. **Pest instead of PHPUnit** (spec), installed right after `composer create-project`.
5. **Larastan at level 5 to start**, raised as the code grows. Starting at level 9 on generated framework code produces errors that teach nothing.
6. **The 70% backend coverage gate is on from day one** (pcov in CI), so it never has to be retrofitted.
7. **The backend Dockerfile is FrankenPHP-based** (`dunglas/frankenphp`, PHP 8.3). The same image serves api, queue and scheduler. Week 9 hardens it for production rather than writing a new one.
   - **Frontend Dockerfile:** runs the Vite dev server, for Compose only. Production frontend hosting is Vercel.
8. **Documentation:**
   - `README.md` covers setup in three commands, the two ways to run, and the definition of done.
   - `docs/decisions/` holds short decision records (ADRs): `0001-sanctum-not-jwt.md`, `0002-hybrid-dev-environment.md`, `0003-predis.md`, `0004-node-26.md`. They record why each choice was made, which is the point of this project for you.

## What gets built

```
jobtrack-ai/
├── .gitattributes         # * text=auto eol=lf (first commit)
├── .editorconfig
├── .nvmrc                 # 26
├── .env.example           # documents every variable for Compose
├── docker-compose.yml     # api, queue, scheduler, frontend, db, redis, mailpit
├── README.md
├── docs/decisions/        # ADRs 0001–0004
├── docs/superpowers/specs/  # this file
├── .github/workflows/ci.yml
├── backend/               # laravel new (API only) + Pest, Pint, Larastan, predis
│   ├── Dockerfile
│   ├── routes/api.php     # /api/v1/health
│   └── tests/Feature/HealthCheckTest.php
└── frontend/              # Vite react-ts + ESLint, Prettier, Vitest
    ├── Dockerfile
    └── src/App.test.tsx   # one smoke test
```

**Health endpoint:** `GET /api/v1/health` returns 200 with
`{"status":"ok","database":"ok","redis":"ok"}`. It returns 503 with the failing part marked if Postgres or Redis can't be reached. Checking the dependencies, not just returning "ok", lets it catch a misconfigured Docker setup or a misconfigured deployment.

**CI (`ci.yml`, on every push and pull request):**

- **backend job:** PHP 8.3 with pcov, `composer install`, then `pint --test`, Larastan, `composer audit`, and Pest with coverage of at least 70% against Postgres and Redis service containers.
- **frontend job:** Node 26, `npm ci`, then ESLint, Prettier check, `tsc --noEmit`, Vitest, `npm run build`, `npm audit --audit-level=high`.
- **docker job:** builds both images.

## Risks and dependencies

- **`pdo_pgsql` isn't enabled in your Laragon PHP.** It needs turning on. In Laragon: Menu → PHP → Extensions → `pdo_pgsql`, or uncomment it in `php.ini`. I'll ask before touching anything outside the repo.
- **Docker Desktop is stopped.** It must be running for the database and for the full-stack check.
- **CI only runs once the code is on GitHub.** Creating a public GitHub repo (the spec requires public, for free Actions minutes) is outward-facing, so I'll ask before running `gh repo create` and pushing.
- **Port clashes.** Laragon's own MySQL, Redis or Apache may already use ports 6379 or 8000. I'll check, and remap in `.env` if needed.
- **The first commit happens after approval**, together with `.gitattributes`, so no file is ever committed with CRLF endings.

## Testing this feature

- `php artisan test`: the health test covers both cases, all-ok and database-down.
- `npm test`: the frontend smoke test.
- `curl localhost:8000/api/v1/health`, natively and then under `docker compose up --build`.
- A green CI run on GitHub.

## Left to the builder

Exact linter rule sets (framework defaults plus Prettier compatibility), the image tags' patch versions, and README wording.
