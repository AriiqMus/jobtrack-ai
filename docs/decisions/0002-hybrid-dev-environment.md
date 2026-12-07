# 0002. Hybrid development environment

Date: 2026-12-07
Status: Accepted

## Context

Development happens on Windows 11. NFR-06 requires the full system to run locally with one `docker compose up` command. When Docker runs Laravel from a bind-mounted folder on the Windows drive, every file read crosses from Windows into the Linux VM; Laravel reads thousands of files per request, so pages take 1–3 seconds and Vite's file watcher can miss changes.

## Decision

Two ways to run, from one `docker-compose.yml`:

- **Daily development:** `docker compose up -d db redis mailpit` starts only the backing services. Laravel (`php artisan serve`, PHP 8.3 from Laragon) and Vite (`npm run dev`, Node 26) run natively, which is fast and easy to debug.
- **Full stack:** `docker compose up --build` builds images and runs the API (FrankenPHP), queue worker, scheduler and frontend alongside the services, with no bind mounts: the same way production runs images.

The full-stack path is part of the definition of done: run it, and check `/api/v1/health`, before merging each feature and at least weekly. CI also builds both images on every push.

## Alternatives considered

- **Everything in Docker, code on the C: drive.** Closest to production; slow file access and unreliable hot reload on Windows.
- **Everything in Docker, code inside a WSL Ubuntu distribution.** Fast; requires installing a distribution and working across the Windows–Linux boundary while also learning Laravel, React and Docker.

## Consequences

- Fast edit–refresh loop.
- Two ways to run the app; both use the same host ports, so only one runs at a time.
- Risk: the Docker path silently breaks while native development keeps working. Mitigated by the definition of done and the CI image builds.
- Local PHP and Node versions must match the images (PHP 8.3, Node 26).
