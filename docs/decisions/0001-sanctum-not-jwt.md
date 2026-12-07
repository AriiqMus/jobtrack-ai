# 0001. Laravel Sanctum API tokens instead of JWT

Date: 2026-12-07
Status: Accepted

## Context

The project spec contradicts itself. FR-02 and module M1 say the API issues "JWT access and refresh tokens", and §11.5 lists a "JWT secret". The technology stack (§6) and the security table (§12.2) specify Laravel Sanctum with 7-day token expiry. JobTrack AI has exactly one API and one frontend (a single-page app that sends the token in the `Authorization` header).

## Decision

Use Laravel Sanctum personal access tokens:

- On login the API creates a random token, stores its SHA-256 hash in the `personal_access_tokens` table and returns the plain token once.
- The frontend sends it as `Authorization: Bearer <token>`.
- Tokens expire after 7 days. There are no refresh tokens; the user logs in again.
- Logout deletes the token row, so it stops working immediately.

This supersedes FR-02's "JWT access and refresh tokens" and the "JWT secret" configuration entry.

## Alternatives considered

- **JWT (e.g. php-open-source-saver/jwt-auth).** Signed, self-contained tokens the server verifies without a database lookup. Useful when many services must verify tokens without shared storage, and it teaches access/refresh rotation. Costs: a third-party package, a signing secret to manage, refresh-token logic, and a blocklist to make logout effective before expiry.
- **Sanctum SPA cookie authentication.** Session cookie plus CSRF protection. Needs the frontend and API on the same top-level domain; the spec hosts them on Vercel and Render, which are different domains.

## Consequences

- One lookup in `personal_access_tokens` per request; negligible at this scale.
- Revocation is instant (delete the row).
- No refresh flow: a user active for more than 7 days logs in again. Acceptable for v1.0.
- If the system later splits into several services, this decision should be revisited.
