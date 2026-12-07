# Feature 1: Project Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An empty but production-shaped monorepo (Laravel 12 API + React/TS frontend) where `GET /api/v1/health` works natively, in Docker, and in CI.

**Architecture:** Hybrid dev environment — Postgres/Redis/Mailpit in Docker Compose, Laravel and Vite run natively for daily work; the same Compose file also builds and runs the full stack (api, queue, scheduler, frontend) from images. GitHub Actions lints, tests (≥70% coverage) and builds both images on every push.

**Tech Stack:** PHP 8.3, Laravel 12, Pest, Pint, Larastan, predis · React + TypeScript (Vite), ESLint, Prettier, Vitest, React Testing Library · Docker Compose, FrankenPHP, Postgres 16, Redis 7, Mailpit · GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-07-foundation-design.md` (and the project spec PDF, §6, §11, Week 1).

## Global Constraints

- PHP **8.3** everywhere (local Laragon, CI, Docker image).
- Node **26** everywhere (`.nvmrc`, CI, frontend image).
- Redis client **predis** everywhere: `REDIS_CLIENT=predis`. No phpredis extension.
- `.gitattributes` with `* text=auto eol=lf` is in the **first** commit; no file in the repo may have CRLF endings.
- API routes live under `/api/v1/`; routes are written without trailing slashes (Laravel also matches the trailing-slash form).
- Backend coverage gate: **70%** minimum, enforced in CI from day one.
- Larastan level **5**.
- Ports: API 8000, frontend 5173, Postgres 5432, Redis 6379, Mailpit UI 8025 / SMTP 1025.
- Out of scope: Sanctum, auth, Filament, Scramble, Tailwind/shadcn, deployment, domain tables.
- Ask the user before: editing anything outside `c:\jobtrack-ai` (Laragon `php.ini`), and before creating/pushing the GitHub repo.
- **Mentor protocol (user requirement):** before each task, explain its objective, the problem it solves, files touched, approach, alternatives and risks; after each task, give a summary, files changed, how it works, how to test, likely errors and how to debug them, the concepts to understand, and 1–2 small exercises. Never assume the user understands generated code.

## Review Focus

1. **A dependency that hangs (not refuses)** — an uptime monitor calling `/health` expects an answer in seconds, not a 30 s PDO default. → Task 4 test `answers within 5 seconds when the database host does not respond`.
2. **Health output leaking internals** — a 503 must not show SQLSTATE/host/password text. → Task 4 test `does not expose error details`.
3. **Tests wiping the dev database** — `RefreshDatabase` in later weeks must hit `jobtrack_test`, never `jobtrack`. → Task 4 test `runs tests against the test database`.
4. **Local `backend/.env` baked into the Docker image** — the container would then try `127.0.0.1` for Postgres and fail. → Task 7 verification `docker compose exec api test ! -f .env`.
5. **Spec-style trailing slash** (`/api/v1/health/`) returning 404 — the PDF writes every endpoint with one. → Task 4 test `also answers with a trailing slash`.

---

### Task 1: Repository bootstrap

**Files:**
- Create: `.gitattributes`, `.editorconfig`, `.nvmrc`, `.gitignore`, `docs/decisions/0001-sanctum-not-jwt.md`
- Already exists (commit it): `docs/superpowers/specs/2026-12-07-foundation-design.md`, this plan, `JobTrack AI — Project Documentation.pdf`

**Interfaces:**
- Produces: a git repo on branch `main` with LF line endings enforced for every later task.

- [ ] **Step 1: Write the repo hygiene files**
  - `.gitattributes`: `* text=auto eol=lf`, plus `*.pdf binary`, `*.png binary`, `*.jpg binary`.
  - `.editorconfig`: `root = true`; `[*]` utf-8, `end_of_line = lf`, `insert_final_newline = true`, indent 4 spaces; `[*.{js,jsx,ts,tsx,json,yml,yaml,css}]` indent 2.
  - `.nvmrc`: `26`.
  - `.gitignore` (root): `.env`, `.DS_Store`, `Thumbs.db`, `.idea/`, `.vscode/*` except `extensions.json`.
- [ ] **Step 2: Write ADR 0001** — format for all ADRs: `# Title`, `Date`, `Status: Accepted`, `## Context`, `## Decision`, `## Alternatives considered`, `## Consequences`. Content: Sanctum DB-backed tokens, 7-day expiry, no refresh tokens; supersedes FR-02's "JWT access and refresh tokens" and the "JWT secret" config entry in spec §11.5.
- [ ] **Step 3: Init and commit**

```bash
cd /c/jobtrack-ai
git init -b main
git add .gitattributes && git commit -m "chore: enforce LF line endings"
git add -A && git commit -m "docs: add project spec, foundation design, plan and ADR 0001"
```

- [ ] **Step 4: Verify no CRLF in the index**

Run: `git ls-files --eol | grep -v "i/lf" | grep -v "i/-text"`
Expected: no output.

---

### Task 2: Local services (Postgres, Redis, Mailpit) and prerequisites

**Files:**
- Create: `docker-compose.yml` (services `db`, `redis`, `mailpit` only; Task 7 adds the rest), `docker/postgres/init/01-create-test-db.sql`, `.env.example` (root)

**Interfaces:**
- Produces: Postgres at `127.0.0.1:5432` with databases `jobtrack` and `jobtrack_test`, user `jobtrack` / password `secret`; Redis at `127.0.0.1:6379`; Mailpit SMTP `1025`, UI `8025`. Compose service names `db`, `redis`, `mailpit` (Task 7 containers use these as hostnames).

- [ ] **Step 1: Check prerequisites (report to the user, change nothing)**

Run: `php -m | grep -i pdo_pgsql` → Expected after fix: `pdo_pgsql`. Currently missing: **ask the user** to enable it (Laragon → Menu → PHP → Extensions → `pdo_pgsql`) or for permission to uncomment `extension=pdo_pgsql` in `C:\laragon\bin\php\php-8.3.13-nts-Win32-vs16-x64\php.ini`.
Run: `netstat -ano | grep -E ":(5432|6379|8000|5173|8025|1025) .*LISTENING"` → Expected: no output. If Laragon's Redis holds 6379, ask the user to stop it in Laragon rather than remapping.
Ask the user to start Docker Desktop; `docker info` must succeed.

- [ ] **Step 2: Write `docker-compose.yml`** with:
  - `db`: `postgres:16-alpine`, env `POSTGRES_DB=jobtrack`, `POSTGRES_USER=jobtrack`, `POSTGRES_PASSWORD=secret`, named volume `pgdata`, mount `./docker/postgres/init:/docker-entrypoint-initdb.d:ro`, healthcheck `pg_isready -U jobtrack`, port `5432:5432`.
  - `redis`: `redis:7-alpine`, healthcheck `redis-cli ping`, port `6379:6379`.
  - `mailpit`: `axllent/mailpit`, ports `8025:8025`, `1025:1025`.
- [ ] **Step 3: Write `01-create-test-db.sql`**: `CREATE DATABASE jobtrack_test OWNER jobtrack;`
- [ ] **Step 4: Root `.env.example`** — documents variables Compose substitutes (Task 7 fills in the rest): `APP_KEY=` with a comment "generate with `php artisan key:generate --show`".
- [ ] **Step 5: Start and verify**

Run: `docker compose up -d db redis mailpit && docker compose ps`
Expected: all three `running (healthy)` (mailpit has no healthcheck: `running`).
Run: `docker compose exec db psql -U jobtrack -lqt | cut -d'|' -f1 | grep jobtrack`
Expected: `jobtrack` and `jobtrack_test`.

- [ ] **Step 6: Commit** — `git commit -m "chore: add docker compose services for postgres, redis and mailpit"`

---

### Task 3: Laravel 12 backend skeleton

**Files:**
- Create: `backend/` via `composer create-project laravel/laravel:^12.0 backend`
- Modify: `backend/.env.example`, `backend/.env` (local, ignored), `backend/phpunit.xml`, `backend/config/database.php` (pgsql `options`), `backend/bootstrap/app.php` (api routing), `backend/composer.json`
- Create: `backend/routes/api.php`, `docs/decisions/0003-predis.md`
- Delete: `backend/tests/Feature/ExampleTest.php`, `backend/tests/Unit/ExampleTest.php`

**Interfaces:**
- Consumes: Task 2 services and credentials.
- Produces: `routes/api.php` registered with prefix `api`; a `Route::prefix('v1')` group inside it that Task 4 adds to. Pest available as `vendor/bin/pest`; `php artisan test` runs it.

- [ ] **Step 1: Create project and packages**

```bash
cd /c/jobtrack-ai
composer create-project laravel/laravel:^12.0 backend
cd backend
composer remove --dev phpunit/phpunit
composer require --dev pestphp/pest pestphp/pest-plugin-laravel --with-all-dependencies
vendor/bin/pest --init
composer require predis/predis
```

- [ ] **Step 2: Configure `.env` and `.env.example`**: `APP_NAME="JobTrack AI"`, `DB_CONNECTION=pgsql`, `DB_HOST=127.0.0.1`, `DB_PORT=5432`, `DB_DATABASE=jobtrack`, `DB_USERNAME=jobtrack`, `DB_PASSWORD=secret`, `REDIS_CLIENT=predis`, `REDIS_HOST=127.0.0.1`, `QUEUE_CONNECTION=redis`, `CACHE_STORE=redis`, `MAIL_MAILER=smtp`, `MAIL_HOST=127.0.0.1`, `MAIL_PORT=1025`. Delete `database/database.sqlite` if created.
- [ ] **Step 3: `phpunit.xml`** — replace the sqlite env lines with `DB_CONNECTION=pgsql`, `DB_DATABASE=jobtrack_test`; keep `CACHE_STORE=array`, `QUEUE_CONNECTION=sync`.
- [ ] **Step 4: Connect timeout** — in `config/database.php` `pgsql` connection add `'options' => [PDO::ATTR_TIMEOUT => (int) env('DB_CONNECT_TIMEOUT', 2)]` (pdo_pgsql maps this to `connect_timeout`). In `database.redis.default` add `'timeout' => env('REDIS_TIMEOUT', 2)`.
- [ ] **Step 5: API routing** — in `bootstrap/app.php` `withRouting(...)` add `api: __DIR__.'/../routes/api.php'`. Create `routes/api.php` containing an empty `Route::prefix('v1')->group(function () { });`. (Sanctum's `install:api` is deliberately not used — that's week 2.)
- [ ] **Step 6: Delete the example tests; write ADR 0003 (predis).**
- [ ] **Step 7: Verify**

Run: `php artisan migrate` → Expected: Laravel's default migrations run on `jobtrack` without error.
Run: `php artisan route:list --path=api` → Expected: no error (no routes yet).

- [ ] **Step 8: Commit** — `git commit -m "feat(backend): scaffold Laravel 12 API with Pest and predis"`

---

### Task 4: Health endpoint (TDD)

**Files:**
- Create: `backend/tests/Feature/HealthCheckTest.php`, `backend/app/Http/Controllers/Api/V1/HealthController.php`
- Modify: `backend/routes/api.php`

**Interfaces:**
- Consumes: Task 3 `v1` route group.
- Produces: `GET /api/v1/health` → `200 {"status":"ok","database":"ok","redis":"ok"}` or `503` with the failing check(s) as `"error"` and `"status":"error"`. Used by Task 7 (Compose check), Task 8 (CI), and week 9 (deploy smoke test, UptimeRobot).

- [ ] **Step 1: Write the failing tests** (Pest, `HealthCheckTest.php`, no `RefreshDatabase`):

```php
it('reports ok when database and redis are reachable', function () {
    $this->getJson('/api/v1/health')->assertOk()
        ->assertExactJson(['status' => 'ok', 'database' => 'ok', 'redis' => 'ok']);
});

it('also answers with a trailing slash', function () {
    $this->getJson('/api/v1/health/')->assertOk();
});

it('returns 503 when the database is unreachable', function () {
    config(['database.connections.pgsql.port' => 1]);
    DB::purge('pgsql');
    $this->getJson('/api/v1/health')->assertStatus(503)
        ->assertExactJson(['status' => 'error', 'database' => 'error', 'redis' => 'ok']);
});

it('returns 503 when redis is unreachable', function () {
    config(['database.redis.default.port' => 1]);
    Redis::purge('default');
    $this->getJson('/api/v1/health')->assertStatus(503)
        ->assertExactJson(['status' => 'error', 'database' => 'ok', 'redis' => 'error']);
});

it('does not expose error details', function () {
    config(['database.connections.pgsql.port' => 1]);
    DB::purge('pgsql');
    $this->getJson('/api/v1/health')->assertDontSee('SQLSTATE')->assertDontSee('secret');
});

it('answers within 5 seconds when the database host does not respond', function () {
    config(['database.connections.pgsql.host' => '10.255.255.1']); // non-routable: hangs, not refused
    DB::purge('pgsql');
    $start = microtime(true);
    $this->getJson('/api/v1/health')->assertStatus(503);
    expect(microtime(true) - $start)->toBeLessThan(5);
});

it('runs tests against the test database', function () {
    expect(DB::connection()->getDatabaseName())->toBe('jobtrack_test');
});
```

- [ ] **Step 2: Run to verify failure**

Run: `php artisan test --filter=HealthCheck`
Expected: route tests FAIL with 404; `runs tests against the test database` PASSES (it guards config from Task 3).

- [ ] **Step 3: Implement** single-action controller `HealthController::__invoke(): JsonResponse`. Two private checks `databaseIsUp(): bool` (`DB::connection()->getPdo()`) and `redisIsUp(): bool` (`Redis::connection()->ping()`), each catching `Throwable`, logging the message with `Log::warning('health check failed', ['check' => ..., 'error' => ...])`, and returning false. Status 200 if both true, else 503. Register `Route::get('/health', HealthController::class)` in the `v1` group.
- [ ] **Step 4: Run to verify pass**

Run: `php artisan test`
Expected: 7 passed. Then `php artisan serve` and `curl -s localhost:8000/api/v1/health` → `{"status":"ok","database":"ok","redis":"ok"}`. Stop Redis (`docker compose stop redis`), curl again → 503 with `"redis":"error"`; `docker compose start redis`.

- [ ] **Step 5: Commit** — `git commit -m "feat(api): add /api/v1/health endpoint checking postgres and redis"`

---

### Task 5: Backend code quality (Pint, Larastan, coverage)

**Files:**
- Create: `backend/phpstan.neon`, `backend/pint.json`
- Modify: `backend/composer.json` (scripts)

**Interfaces:**
- Produces: composer scripts used verbatim by CI (Task 8): `composer lint` (`pint --test`), `composer format` (`pint`), `composer analyse` (`phpstan analyse --memory-limit=1G`), `composer test` (`pest`), `composer test:coverage` (`pest --coverage --min=70`).

- [ ] **Step 1:** `composer require --dev larastan/larastan`. `phpstan.neon`: include `vendor/larastan/larastan/extension.neon`, `level: 5`, `paths: [app, config, database, routes, tests]`. `pint.json`: `{"preset": "laravel"}`.
- [ ] **Step 2: Add the composer scripts above.**
- [ ] **Step 3: Verify**

Run: `composer format && composer lint && composer analyse`
Expected: Pint "PASS", PHPStan "[OK] No errors".
Coverage needs a driver: locally, check `php -m | grep -iE "pcov|xdebug"`. If neither is present, skip local coverage (CI has pcov) and tell the user; do not install extensions without asking.

- [ ] **Step 4: Commit** — `git commit -m "chore(backend): add Pint, Larastan level 5 and composer scripts"`

---

### Task 6: React + TypeScript frontend skeleton

**Files:**
- Create: `frontend/` via `npm create vite@latest frontend -- --template react-ts`
- Create: `frontend/.prettierrc.json`, `frontend/.prettierignore`, `frontend/src/test/setup.ts`, `frontend/src/App.test.tsx`, `docs/decisions/0004-node-26.md`
- Modify: `frontend/package.json` (scripts, `engines.node: ">=26"`), `frontend/vite.config.ts` (test block), `frontend/eslint.config.js` (prettier compat), `frontend/src/App.tsx` (replace Vite demo)

**Interfaces:**
- Produces: npm scripts used by CI (Task 8): `lint` (`eslint .`), `format:check` (`prettier --check .`), `format`, `typecheck` (`tsc -b --noEmit`), `test` (`vitest run`), `build`, `dev`.

- [ ] **Step 1: Scaffold and install**

```bash
cd /c/jobtrack-ai
npm create vite@latest frontend -- --template react-ts
cd frontend && npm install
npm install -D prettier eslint-config-prettier vitest jsdom @testing-library/react @testing-library/jest-dom @testing-library/user-event
```

- [ ] **Step 2: Write the failing test** `src/App.test.tsx`:

```tsx
it('shows the app name', () => {
  render(<App />);
  expect(screen.getByRole('heading', { name: 'JobTrack AI' })).toBeInTheDocument();
});
```

`vite.config.ts` test block: `environment: 'jsdom'`, `globals: true`, `setupFiles: './src/test/setup.ts'` (which imports `@testing-library/jest-dom/vitest`). Add `"types": ["vitest/globals"]` to `tsconfig.app.json`.

- [ ] **Step 3:** `npm test` → Expected: FAIL (no heading "JobTrack AI").
- [ ] **Step 4: Replace `App.tsx`** with a minimal page: `<h1>JobTrack AI</h1>` and one line of placeholder text. Remove `App.css`, the Vite/React logos, and the demo counter.
- [ ] **Step 5: Verify**

Run: `npm run format && npm run lint && npm run format:check && npm run typecheck && npm test && npm run build`
Expected: all exit 0; 1 test passed.

- [ ] **Step 6: Write ADR 0004 (Node 26 instead of the spec's Node 20). Commit** — `git commit -m "feat(frontend): scaffold React + TypeScript app with ESLint, Prettier and Vitest"`

---

### Task 7: Full stack in Docker

**Files:**
- Create: `backend/Dockerfile`, `backend/.dockerignore`, `frontend/Dockerfile`, `frontend/.dockerignore`, `docs/decisions/0002-hybrid-dev-environment.md`, `README.md`
- Modify: `docker-compose.yml` (add `api`, `queue`, `scheduler`, `frontend`), `.env.example` (root)

**Interfaces:**
- Consumes: Task 2 service names (`db`, `redis`, `mailpit`), Task 4 `/api/v1/health`.
- Produces: `docker compose up --build` → API at `localhost:8000`, frontend at `localhost:5173`. Image `backend` is reused by `queue` and `scheduler`; week 9 hardens this Dockerfile rather than replacing it.

- [ ] **Step 1: `backend/Dockerfile`** — base `dunglas/frankenphp:1-php8.3`; `install-php-extensions pdo_pgsql pcntl intl zip opcache`; copy Composer from `composer:2`; `composer install --no-dev --optimize-autoloader` with a layer that copies `composer.json`/`composer.lock` first (dependency cache); app in `/app`, `SERVER_NAME=:80`, document root `public`; `chown` `storage` and `bootstrap/cache` to the runtime user.
- [ ] **Step 2: `backend/.dockerignore`**: `.env`, `vendor`, `node_modules`, `storage/logs/*`, `tests`, `.phpunit.result.cache`.
- [ ] **Step 3: `frontend/Dockerfile`** — `node:26-alpine`, `npm ci`, `CMD ["npm","run","dev","--","--host","0.0.0.0"]`. `.dockerignore`: `node_modules`, `dist`.
- [ ] **Step 4: Compose services** — `api` (build `./backend`, `8000:80`), `queue` (same build, `command: php artisan queue:work --tries=3`), `scheduler` (same build, `command: php artisan schedule:work`), `frontend` (build `./frontend`, `5173:5173`). Backend services get `environment:` `APP_KEY: ${APP_KEY}`, `APP_ENV=local`, `DB_HOST=db`, `REDIS_HOST=redis`, `REDIS_CLIENT=predis`, `MAIL_HOST=mailpit`, `MAIL_PORT=1025`, plus the DB credentials from Task 2, and `depends_on` `db`/`redis` with `condition: service_healthy`. No bind mounts (images are what production runs).
- [ ] **Step 5: Verify** (stop native `php artisan serve` / `npm run dev` first)

```bash
cp .env.example .env   # then set APP_KEY from: cd backend && php artisan key:generate --show
docker compose up -d --build
curl -s localhost:8000/api/v1/health      # expect {"status":"ok","database":"ok","redis":"ok"}
curl -s -o /dev/null -w "%{http_code}" localhost:5173   # expect 200
docker compose exec api test ! -f .env && echo "no .env in image"   # expect: no .env in image
docker compose logs queue scheduler | tail -n 20          # expect no crash loop
docker compose stop db && curl -s localhost:8000/api/v1/health   # expect 503, "database":"error"
docker compose start db
```

- [ ] **Step 6: Write ADR 0002 and `README.md`** — sections: Overview (2 lines + link to spec PDF), Prerequisites (PHP 8.3 with `pdo_pgsql`, Composer, Node 26, Docker Desktop), Daily development (3 commands: `docker compose up -d db redis mailpit`; `cd backend && php artisan serve`; `cd frontend && npm run dev`), Full stack (`docker compose up --build`), Running checks (the composer and npm scripts), **Definition of done** (all checks pass **and** `docker compose up --build` + `/api/v1/health` returns ok before merging a feature, at least weekly), Decisions (link `docs/decisions/`), "Don't run native and Docker at once — same ports".
- [ ] **Step 7: Commit** — `git commit -m "feat(docker): run full stack with docker compose; add README and ADR 0002"`

---

### Task 8: CI pipeline and GitHub repo

**Files:**
- Create: `.github/workflows/ci.yml`

**Interfaces:**
- Consumes: Task 5 composer scripts, Task 6 npm scripts, Task 7 Dockerfiles.

- [ ] **Step 1: Write `ci.yml`** — triggers `push` and `pull_request`; three jobs:
  - `backend` (working-directory `backend`): services `postgres:16-alpine` (`POSTGRES_DB=jobtrack_test`, user `jobtrack`/`secret`, health-cmd `pg_isready`) and `redis:7-alpine`, both port-mapped; `shivammathur/setup-php@v2` with `php-version: '8.3'`, `extensions: pdo_pgsql`, `coverage: pcov`; Composer cache; `composer install`; `cp .env.example .env && php artisan key:generate`; `composer lint`; `composer analyse`; `composer audit`; `composer test:coverage`.
  - `frontend` (working-directory `frontend`): `actions/setup-node@v4` with `node-version-file: .nvmrc`, `cache: npm`, `cache-dependency-path: frontend/package-lock.json`; `npm ci`; `lint`; `format:check`; `typecheck`; `test`; `build`; `npm audit --audit-level=high`.
  - `docker`: `docker build ./backend` and `docker build ./frontend`.
- [ ] **Step 2: Commit** — `git commit -m "ci: lint, test with coverage gate and build images on every push"`
- [ ] **Step 3: Ask the user** for permission to create the public repo, then:

```bash
gh repo create jobtrack-ai --public --source=. --remote=origin --push
gh run watch --exit-status
```

Expected: all three jobs green. If coverage is under 70% because of framework skeleton files, show the user the report and propose an exclusion list in `phpunit.xml` `<source>` rather than lowering the threshold.

- [ ] **Step 4: Final check** — `git ls-files --eol | grep -v "i/lf" | grep -v "i/-text"` → no output. Add the CI badge to `README.md`; commit `docs: add CI badge`; push.
