# 0006. One JSON error format, rendered in one place

Date: 2026-12-07
Status: Accepted

## Context

Spec §8.2 says all errors use one shape: `{"error": {"code": "...", "message": "...", "fields": {...}}}`. Laravel's defaults don't do this:

- Validation errors come back as `{"message", "errors"}`; other errors as `{"message"}` only.
- A client that doesn't send `Accept: application/json` (curl, a misconfigured fetch) can get an HTML error page.
- An unauthenticated request without that header makes Laravel redirect to a `login` route. This API has no such route, so the client gets a 500 instead of a 401.

Feature 2 is the first feature with validation and authentication errors, so the decision is needed now.

## Decision

One invokable class, `App\Exceptions\ApiExceptionRenderer`, registered in `bootstrap/app.php`, renders every exception on `api/*`:

| Exception | HTTP | `code` |
|---|---|---|
| `ValidationException` | 422 | `validation_error` (with `fields`) |
| `AuthenticationException` | 401 | `unauthenticated` |
| HTTP 403 (including failed policies) | 403 | `forbidden` |
| HTTP 404 (including missing models) | 404 | `not_found` |
| HTTP 405 | 405 | `method_not_allowed` |
| HTTP 429 (rate limits; `Retry-After` kept) | 429 | `too_many_requests` |
| any other HTTP error | its status | `http_error` |
| anything else | 500 | `server_error`, with the message hidden unless `APP_DEBUG` |

`api/*` requests are always answered in JSON, and API guests are never redirected.

A controller that needs its own code returns it directly in the same shape. The only case so far is login's `401 invalid_credentials`.

## Alternatives considered

- **Build error responses in each controller.** It's easy to forget one, and errors Laravel throws itself (404, 405, 429) would still use the default shape.
- **Keep Laravel's default `{message, errors}`.** It's the most familiar to Laravel developers, but it contradicts the spec, and the frontend would need two parsers.

## Consequences

- Every later endpoint gets the shape for free: throw, or let Laravel throw.
- The frontend reads `error.code` to decide what to do, and `error.fields` to show messages next to form inputs.
- `tests/Feature/ErrorFormatTest.php` guards the shape.
