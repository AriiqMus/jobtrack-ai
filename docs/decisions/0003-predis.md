# 0003. predis as the Redis client everywhere

Date: 2026-12-07
Status: Accepted

## Context

Laravel talks to Redis (queue and cache) through one of two clients:

- **phpredis**, a C extension: fastest, but on Windows it needs a DLL that matches the exact PHP build (version, thread safety, compiler). That often fails, and Laragon's PHP doesn't ship it.
- **predis**, a pure-PHP Composer package: no extension needed.

Development runs natively on Windows (ADR 0002); CI and production run on Linux.

## Decision

Use predis (`predis/predis`) with `REDIS_CLIENT=predis` in every environment: local, CI and the Docker image.

## Alternatives considered

- **phpredis everywhere.** Fastest, but requires installing a matching DLL on every Windows machine.
- **predis locally, phpredis in production.** Easy to install on Linux, but local and production would then run different clients with slightly different behavior (error types, option names, timeouts) — exactly the kind of difference that only appears after deployment.

## Consequences

- No PHP extension to install for Redis on any machine.
- predis is slower per call than phpredis; at JobTrack AI's load (a few queued jobs a minute) the difference is not measurable.
- phpredis-only options in `config/database.php` (`max_retries`, `backoff_*`) are ignored by predis. Connection timeout uses predis's `timeout` option.
