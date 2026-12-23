# 0009. Other users' records are 404, not 403

Date: 2026-12-22
Status: Accepted

## Context

From Feature 4 on, most data belongs to one user: applications now, and resumes, match analyses and reminders later. Every query is filtered by the logged-in user (spec §7). When someone asks for a record that exists but belongs to another user, the API has to answer something.

A `403 Forbidden` is the textbook answer, but it tells the caller that the ID exists. IDs are UUIDs, so guessing them is impractical, but they still leak: in browser history, logs, screenshots, or a shared link. A 403 confirms that a leaked ID is real.

## Decision

- **Policies for user-owned models deny with `Response::denyAsNotFound()`.** Laravel turns the denial into a 404, which `ApiExceptionRenderer` (ADR 0006) renders as `{"error": {"code": "not_found", "message": "Not found."}}`, byte for byte the same as an ID that doesn't exist.
- **Requests with a body check ownership before validation.** Their Form Request's `authorize()` returns `Gate::inspect(...)`, so an invalid body sent to someone else's record is a 404, never a 422 that would show the record exists.
- **List endpoints start from the user's relation** (`$request->user()->applications()`), so other users' rows are never in the query at all.
- **Route IDs are constrained with `whereUuid`**, so a malformed ID is a 404 at the router, not a database error.

Tests for each resource check that another user's ID and a random UUID return identical responses.

## Alternatives considered

- **403 for other users' records.** More honest about why the request failed, but confirms that the ID exists. The owner never sees this response, so the honesty helps no one.
- **Scope every lookup by query, with no policy** (`$user->applications()->findOrFail($id)`). This also gives a 404, but each new controller method has to remember to do it, and there's no single rule to read or test.

## Consequences

- Resumes, analyses and reminders use the same pattern: a policy with `denyAsNotFound()`, `authorize()` on Form Requests with a body, and lists built from the user's relation.
- A user who mistypes an ID and one who probes someone else's ID see the same response. Support can't tell them apart from the response alone, which is the point.
