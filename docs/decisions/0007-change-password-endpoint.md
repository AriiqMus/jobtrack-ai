# 0007. Change password is its own endpoint: PUT /me/password

Date: 2026-12-07
Status: Accepted

## Context

Module M1 in the spec includes "change password", but the endpoint list in spec §8 has no endpoint for it. The nearest candidate is `PATCH /me`, which updates profile and reminder settings.

## Decision

Add `PUT /api/v1/me/password`, taking `current_password`, `password` and `password_confirmation`, and returning `204 No Content`.

- `current_password` must match. A stolen or forgotten-open token alone isn't enough to lock the owner out.
- The new password must differ from the current one and pass the shared password rules (`Password::defaults()`).
- Every token **except the one making the request** is deleted. Other devices are logged out, and this one stays logged in.

`PATCH /me` ignores a `password` field.

**Changing the email in `PATCH /me` also needs `current_password`** (added after code review). Otherwise a stolen token could move the account to the attacker's inbox, request a password reset there, and lock the owner out for good, which is exactly what the current-password check above prevents. Re-sending your own email, in any letter case, needs no password.

## Alternatives considered

- **Accept `password` in `PATCH /me`.** One endpoint fewer, but the rules differ from the profile fields: it needs the current password and a confirmation, and it has a side effect (logging out other devices). Mixing them makes both the validation and the frontend form more complex.
- **`POST /auth/password-change`.** This would sit next to password reset, but changing the password is an action on your own account, like the rest of `/me`, and needs a token. Reset doesn't.

## Consequences

- The spec's §8 table gains one row. Scramble's generated docs (Feature 4) will list it automatically.
- The frontend Settings page uses two forms: profile and password.
