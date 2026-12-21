# Feature 3: Auth frontend — design

Date: 2026-12-21 · Status: awaiting approval · Spec reference: *JobTrack AI — Project Documentation*, M1, FR-01–FR-03, §5 (frontend libraries), §8.2, §10 (pages 2–4 and design guidelines), §12.2, Week 2 ("Frontend: layout, sidebar, login and register pages, protected routes, token handling")

## Objective and the problem it solves

Feature 2 gave us a working auth API, but nobody can use it without curl. The frontend is still the placeholder from Feature 1: no routing, no styling, no API code. This feature lets a person register, log in, stay logged in, log out and reset a forgotten password in the browser. It also builds the app shell (the sidebar layout) and the "who is logged in" plumbing that every later page uses.

**Done means:** against the real API (native and Docker), a person can register, land on the dashboard, refresh and stay logged in, log out, log back in, request a reset email from Mailpit, follow its link, set a new password and log in with it. A protected page opened while logged out goes to `/login` and comes back after login. Vitest tests cover each flow, and CI stays green (oxlint, Prettier, `tsc`, Vitest, build, `npm audit`).

## Goals

- Tailwind CSS and shadcn/ui set up (spec §5); one primary colour and neutral greys (spec §10).
- Routing with React Router and server data with TanStack Query (spec §5).
- One API client used by every request: base URL, Bearer token, JSON, and the §8.2 error shape turned into one typed error.
- Pages: `/login`, `/register`, `/reset-password` (both steps), `/dashboard` (placeholder), and placeholder pages for the other five sidebar links.
- An app layout: a left sidebar with all six links (spec §10), which becomes a bottom menu on phones.
- Protected routes, a "your session expired" path, and returning to the page you wanted after login.

## Non-goals (later features)

- **The Settings page** (profile, change password, follow-up days, reminders, delete account). The spec puts it in Week 8. The API for it already exists.
- **The landing page** at `/`. It needs screenshots of features that don't exist yet. For now `/` redirects.
- **Scramble API docs and the Filament admin panel.** That's Feature 4.
- **Playwright end-to-end tests.** Weeks 10–11.
- **Dark mode, translations, and remembering which device a token belongs to beyond `"web"`.**

## Anti-goals

- **A token that outlives logout or an expired session in this browser.** Logout, any 401 on an authenticated call, and a successful password reset all remove it from `localStorage`.
- **Rendering API or user text as HTML.** No `dangerouslySetInnerHTML` anywhere (spec §12.2). This is our main XSS defence, and with the token in `localStorage` it matters more.
- **Logging the token** to the console, to an error message or to a URL.
- **"Session expired" after a wrong password.** Login's `401 invalid_credentials` must show "Wrong email or password", not trigger the expired-session redirect.
- **Tests that call a real API.** All tests go through MSW.

## Approaches considered

| Option | Trade-off | Chosen? |
|---|---|---|
| **A. TanStack Query owns the current user** (`useQuery(['me'])`); a `<RequireAuth>` component guards routes | The user loads the same way every later resource will; one short loading state on first page load | **Yes** |
| B. React Router loaders guard routes and fetch `/me` | No loading flash, but data loads in two systems (router loaders and TanStack Query) that you'd have to keep in step; more to learn for no gain yet | No |
| C. A plain React Context with `useEffect` | Simplest today, but the user would live outside the TanStack Query cache that every other resource uses, and would be rewritten in Feature 5 | No |

Where the token lives:

| Option | Trade-off | Chosen? |
|---|---|---|
| **`localStorage`**, with safeguards | Survives refresh and new tabs; an XSS script could read it, for up to 7 days | **Yes** |
| Memory only | Not readable by injected script at rest, but every refresh logs you out (there's no refresh token) | No |
| httpOnly cookie (Sanctum SPA mode) | Not readable by script, but reverses Feature 2's token design and adds CSRF handling | No |

## Decisions

From you:

- Approach A.
- The token is kept in `localStorage`. It's cleared on any 401 from an authenticated call, and logout also revokes it on the server.
- Scope as listed in Goals and Non-goals.

My calls, which you can correct:

1. **Libraries** (latest stable at build time):
   - `react-router` (v7, *declarative* mode: `<BrowserRouter>` + `<Routes>`; no loaders, see approach A).
   - `@tanstack/react-query`.
   - `tailwindcss` v4 with `@tailwindcss/vite`, then `npx shadcn init` and only the components used: `button`, `input`, `label`, `form`, `card`, `alert`.
   - `react-hook-form`, `zod` and `@hookform/resolvers` (shadcn's `<Form>` is built on them).
   - `lucide-react` for sidebar icons (shadcn's default icon set).
   - Dev only: `msw` for faking the API in tests.
2. **Path alias `@/` → `src/`** in `tsconfig.app.json` and `vite.config.ts`. shadcn requires it, and it keeps imports short.
3. **Colours:** shadcn's *neutral* theme, whose primary colour is near-black. It's one primary colour with neutral greys, and it doesn't clash with the status colours the spec reserves (blue, purple, green, red, grey).
4. **API base URL from `VITE_API_URL`**, defaulting to `http://localhost:8000/api/v1`. Add a `frontend/.env.example`. Docker needs no change, because the browser (not the container) calls the API at `localhost:8000`.
5. **The API client (`src/api/client.ts`)** is a small wrapper around `fetch`, with no axios:
   - Sends `Accept: application/json` and, for bodies, `Content-Type: application/json`.
   - Adds `Authorization: Bearer <token>` when a token is stored.
   - Returns parsed JSON, or `undefined` for `204 No Content`.
   - On any non-2xx response, throws an `ApiError` with `status`, `code`, `message` and optional `fields` (`Record<string, string[]>`), read from the §8.2 body. If the body isn't in that shape, it uses `code: 'http_error'` and a generic message.
   - On a network failure, throws `ApiError` with `status: 0`, `code: 'network_error'` and "Can't reach the server. Check your connection and try again."
   - **On a 401 to a request that carried a token**, it clears the token and calls a registered `onUnauthorized` handler. A 401 to a request without a token (a wrong login) is just thrown, which is how login's `invalid_credentials` avoids the expired-session path.
6. **Token storage (`src/api/token.ts`):** `getToken`, `setToken` and `clearToken` over `localStorage` key `jobtrack.token`. Nothing else touches `localStorage`.
7. **Auth calls (`src/api/auth.ts`)**, typed with a `User` type matching `UserResource` (`id`, `full_name`, `email`, `follow_up_days`, `email_reminders`, `created_at`):
   - `register` and `login` send `device_name: "web"` and return `{ user, token }`.
   - `getMe` unwraps `/me`'s `{ data: {...} }`.
   - `logout`, `requestPasswordReset(email)` and `confirmPasswordReset({ token, email, password, password_confirmation })`.
8. **`useAuth()` (`src/hooks/useAuth.ts`)** is the only way components touch auth:
   - `user` comes from `useQuery({ queryKey: ['me'], queryFn: getMe, enabled: hasToken, retry: false, staleTime: Infinity })`. Without a token it never calls the API.
   - `login` and `register` mutations store the token, then put the returned user into `['me']` with `setQueryData`, so there's no extra `/me` call.
   - `logout` calls the API, and **whatever the result**, clears the token and the whole query cache, then goes to `/login`.
   - It exposes one `status`: `'loading' | 'authenticated' | 'guest' | 'error'`.
     - `guest`: no token is stored. A 401 from `/me` also ends here, because the client clears the token.
     - `error`: a token is stored but `/me` failed some other way (the API is down, a network error, a 500). **The token is kept.** `RequireAuth`, `GuestOnly` and `/` all show a centred "Can't reach the server" card with a Retry button that refetches `['me']`. Sending the user to the login form here would be wrong: the token is still valid, and logging in again would create a second `"web"` token. (Added after the builder check.)
9. **Navigation after a 401.** An `<AuthEvents>` component, mounted inside the router, registers the client's `onUnauthorized` handler. That handler clears the query cache and navigates to `/login` with `state: { from: <current location>, reason: 'expired' }`. Login then shows "Your session has expired. Please log in again."
    - **Keeping tabs in sync.** `<AuthEvents>` also listens for the browser's `storage` event on `jobtrack.token`, which fires when *another* tab changes the token. Any change clears this tab's query cache. If the token was removed, this tab goes to `/login`. If it was replaced (another user logged in), `['me']` refetches, so a tab never shows one user's name with another user's token. That matters from Feature 5, when real data appears. The rule that "a 401 without a token is just thrown" stays unchanged, because the `storage` event covers the other-tab case. (Added after the builder check.)
10. **Route guards:**
    - `<RequireAuth>` wraps the app layout. While `/me` loads it shows a centred spinner. With no user it redirects to `/login` with `state.from`. After login you're sent to `from`, or `/dashboard` if there's none.
    - `<GuestOnly>` wraps `/login` and `/register`. A logged-in user is sent to `/dashboard`.
    - `/reset-password` has no guard. A reset link must work even if this browser is logged in.
11. **Routes:**

| Path | Guard | Page |
|---|---|---|
| `/` | none | Redirect: `/dashboard` if a token is stored, else `/login` |
| `/login` | GuestOnly | LoginPage |
| `/register` | GuestOnly | RegisterPage |
| `/reset-password` | none | ResetPasswordPage |
| `/dashboard` | RequireAuth + layout | DashboardPage: "Hi, {full_name}" and a line that the dashboard arrives later |
| `/applications`, `/resumes`, `/matcher`, `/reminders`, `/settings` | RequireAuth + layout | ComingSoonPage, titled with the page name |
| `*` | none | NotFoundPage with a link home |

12. **Forms** use react-hook-form and a zod schema, rendered with whichever shadcn form component shadcn currently recommends for react-hook-form. If `form` is marked deprecated or isn't in the registry, use `field` with react-hook-form's `Controller`. `applyApiErrors` only uses react-hook-form's `setError`, so it works with either. (Settled after the builder check.) The client-side rules mirror the server's (the server stays the source of truth):
    - Email: required and valid.
    - Password on register and reset: at least 8 characters, with a letter and a number. Confirmation must match.
    - `full_name`: required, at most 150 characters.
    - Login password: required only.

    A shared helper, `applyApiErrors(form, error)` in `src/lib/forms.ts`, puts each `fields` entry from a 422 under the matching input. It shows anything else as one alert above the submit button:
    - 401 `invalid_credentials`: "Wrong email or password."
    - 429: "Too many attempts. Please wait a minute and try again."
    - Network and other errors: the error's message.

    The submit button is disabled and shows "…ing" text while the request runs.
13. **`/reset-password` decides its step from the URL:**
    - **No `token`:** an email field. On success it always shows "If that email is registered, a reset link has been sent", matching the API, which never reveals whether an account exists.
    - **With `token` and `email`:** the email is shown read-only, with new password and confirm fields. On success it clears any stored token (the API has just logged out every device) and the query cache, then goes to `/login` with "Your password has been reset. Log in with your new password."
    - **A 422 on confirm with a `token` or `email` field error** (an expired or used link): "This reset link is invalid or has expired", with a link to request a new one.
14. **Layout:**
    - From the `md` breakpoint (768 px) up: a fixed left sidebar with the app name, six links with icons (the active one highlighted), and at the bottom the user's name and a Logout button.
    - Below `md`: a slim top bar with the app name and Logout, and a fixed bottom menu with the six icons and short labels.
    - Page content goes in an `<Outlet>`.
    - The auth pages (login, register, reset) use a separate centred-card layout with no sidebar.
15. **Folders**, following spec §11.1 `src/(pages, components, api, hooks)`:

```
frontend/
├── .env.example                          # VITE_API_URL
├── components.json                       # shadcn config
├── vite.config.ts, tsconfig*.json        # tailwind plugin, @/ alias
└── src/
    ├── main.tsx                          # QueryClientProvider, BrowserRouter
    ├── App.tsx                           # route table
    ├── index.css                         # tailwind + shadcn theme
    ├── api/      client.ts, errors.ts (ApiError), token.ts, auth.ts, types.ts
    ├── hooks/    useAuth.ts
    ├── components/
    │   ├── auth/    RequireAuth.tsx, GuestOnly.tsx, AuthEvents.tsx
    │   ├── layout/  AppLayout.tsx, Sidebar.tsx, BottomNav.tsx, AuthLayout.tsx, nav.ts (the six links)
    │   └── ui/      shadcn components (generated)
    ├── lib/      utils.ts (shadcn cn), forms.ts (applyApiErrors)
    ├── pages/    LoginPage, RegisterPage, ResetPasswordPage, DashboardPage, ComingSoonPage, NotFoundPage
    └── test/     setup.ts (existing + MSW), server.ts, renderWithProviders.tsx
```

16. **Docs:**
    - ADR `0008-token-in-localstorage.md` records the storage decision, the three options and the safeguards.
    - The README gets a short "Frontend" section: env var, routes, and how to walk through register → reset password locally.

## Tests (Vitest + Testing Library + MSW)

Each test renders through `renderWithProviders`, which supplies a fresh QueryClient (no retries) and a `MemoryRouter` at a given URL. `localStorage` is cleared between tests, and MSW fails on any unhandled request.

- **API client:**
  - It adds the Bearer header only when a token exists.
  - It parses a §8.2 error into `ApiError`, including `fields`.
  - A non-JSON error body becomes `http_error`.
  - A network failure becomes `network_error`.
  - A 204 returns `undefined`.
  - A 401 with a token clears it and calls `onUnauthorized`. A 401 without a token does neither.
- **Login:**
  - Success stores the token and lands on `/dashboard`, showing the user's name.
  - Wrong credentials show "Wrong email or password" and stay on the page.
  - A 429 shows the wait message.
  - Client-side validation blocks an empty submit with no request sent.
  - Coming from a protected page returns you to it.
- **Register:**
  - Success lands on `/dashboard`.
  - The server's 422 `email` error appears under the email field.
  - Mismatched passwords are caught client-side.
- **Guards:**
  - Visiting `/applications` logged out goes to `/login`.
  - A stored token with `/me` returning 200 renders the layout.
  - A stored token with `/me` returning 401 ends on `/login` with the expired message and no token.
  - Visiting `/login` while logged in goes to `/dashboard`.
  - A stored token with `/me` failing as a network error or a 500 shows "Can't reach the server" and keeps the token. Retry with `/me` then returning 200 renders the page.
- **Tab sync:**
  - A `storage` event that removes the token sends the tab to `/login`.
  - A `storage` event with a new token refetches `/me` and shows the new name.
- **Logout:** the token is cleared and you're on `/login`, even if the logout call fails.
- **Reset password:**
  - The request step shows the same message for any email.
  - The confirm step reads `token` and `email` from the URL, and success goes to `/login` with the reset message and no stored token.
  - An invalid link shows the expired-link message.
- **Layout:** the six links render, and the current one is marked active (`aria-current="page"`).
- The existing `App.test.tsx` placeholder test is replaced.
- **Manual:**
  - The full walk-through in "Done means", natively (`npm run dev` + `php artisan serve`) and with `docker compose up --build`.
  - Check the bottom menu in the browser's phone view.

## Risks and dependencies

- **Tailwind v4 and shadcn setup on Vite 8 and TypeScript 7.** These are new majors. If `shadcn init` or `@tailwindcss/vite` doesn't support them yet, follow shadcn's manual install steps instead of downgrading Vite or TypeScript. If that fails too, stop and ask.
- **Generated shadcn files must pass oxlint and Prettier** in CI. Format them after generating, and don't hand-edit them beyond that.
- **MSW in jsdom.** MSW v2 uses Node's `fetch` in tests. If jsdom's globals clash, use MSW's documented Vitest setup (`setupServer` in `src/test/setup.ts`) rather than mocking `fetch` by hand.
- **CORS:** the API only allows `FRONTEND_URL` (`http://localhost:5173`). Opening the app on `127.0.0.1:5173` instead of `localhost` fails CORS. The README should say so.
- **Dependency audit:** CI fails on high-severity `npm audit` findings, so check after installing.

## Left to the builder

The exact copy text not quoted above, icon choices, spacing and sizes within the shadcn defaults, how tests are split across files, and the README wording.
