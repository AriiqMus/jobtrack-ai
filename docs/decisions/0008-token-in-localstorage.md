# 0008. The browser keeps the API token in localStorage

Date: 2026-12-21
Status: Accepted

## Context

Feature 2 issues Laravel Sanctum tokens that the client sends as `Authorization: Bearer <token>` (spec §12.2, ADR 0001). Tokens last 7 days, and there's no refresh token. Feature 3 is the first browser client, so it must decide where the browser keeps the token between page loads. The spec doesn't say.

## Decision

Store the token in `localStorage` under the key `jobtrack.token`. Only `frontend/src/api/token.ts` reads or writes it. These safeguards apply:

- **Our main defence against XSS is never rendering text as HTML.** React escapes everything it renders, and the code uses no `dangerouslySetInnerHTML` (spec §12.2). This matters more because an injected script could read the token.
- **The token is removed whenever it stops being valid:**
  - Any 401 on a request that sent a token clears it (`apiFetch`).
  - Logout clears it even if the API call fails, and the server revokes it.
  - A successful password reset clears it, because the server has logged out every device.
- **Tabs stay in sync.** The browser fires a `storage` event in every *other* tab when one tab changes `localStorage`. `subscribeToken` listens for it, including `key: null` from `localStorage.clear()`. A tab whose token was removed goes to login. A tab whose token was replaced empties its whole query cache and reloads the user, so it never shows one user's name or data with another user's token.
- **The token is never logged, and never put in a URL.**

## Alternatives considered

| Option | Why not |
|---|---|
| Memory only (a JavaScript variable) | An injected script can't read it later, but every refresh or new tab logs the user out. With no refresh token, there's no quiet way back in. |
| httpOnly cookie (Sanctum's SPA cookie mode) | Scripts can't read the token at all, but this reverses Feature 2's token design, needs CSRF handling, and needs the API and frontend on the same site, which Render + Vercel (§11) aren't by default. |

## Consequences

- Staying logged in across refreshes and tabs works with no extra endpoints.
- A successful XSS could steal a token that's valid for up to 7 days. The risk is accepted with the safeguards above, and can be reviewed in the Week 10 security checklist (spec §12.2).
- Tests clear `localStorage` after each test (`src/test/setup.ts`).
