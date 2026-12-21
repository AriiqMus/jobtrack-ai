# Feature 3: Auth Frontend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a person register, log in, stay logged in, log out and reset a forgotten password in the React app, inside the app's sidebar layout, against the Feature 2 API.

**Architecture:** One `fetch` wrapper (`src/api/client.ts`) adds the Bearer token, turns the §8.2 error body into a typed `ApiError`, and reports a 401 on an authenticated call. The token lives in `localStorage` behind a tiny subscribable store (`src/api/token.ts`). TanStack Query owns the current user (`['me']`), read through `useAuth()`. Route guards (`RequireAuth`, `GuestOnly`) and an `AuthEvents` component (401 → login, tab sync) sit in a React Router declarative route table. The forms use react-hook-form + zod on shadcn/ui components.

**Tech Stack:** React 19, TypeScript 7, Vite 8, React Router 8 (declarative mode), TanStack Query 5, Tailwind CSS 4 + shadcn/ui, react-hook-form, zod 4, @hookform/resolvers, lucide-react, Vitest + Testing Library + MSW 3.

**Spec:** `docs/superpowers/specs/2026-12-21-auth-frontend-design.md` (and the project spec PDF: M1, §5, §8.2, §10, §12.2).

## Global Constraints

- All work on branch `feature/auth-frontend`, in `frontend/` except the README and ADR. Conventional commit messages, each ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Versions:** the design said React Router 7, but the current release is 8.x. Use 8 in declarative mode (`<BrowserRouter>`, `<Routes>`, `<Route>`, imported from `react-router`). Use no loaders or actions.
- **API base:** `import.meta.env.VITE_API_URL ?? 'http://localhost:8000/api/v1'`. Tests use the default.
- **Token key:** `localStorage['jobtrack.token']`. Only `src/api/token.ts` touches `localStorage`.
- **Login and register send `device_name: 'web'`.**
- **Response shapes:**
  - `register` and `login`: `{ user, token }`.
  - `GET /me`: `{ data: user }`.
  - `logout`: 204.
  - `password-reset` and `password-reset/confirm`: `{ message }`.
- **Error body (§8.2):** `{ error: { code: string, message: string, fields?: Record<string, string[]> } }`.
- **A 401 on a request that carried a token** clears the token and calls the unauthorized handler. **A 401 on a request without a token is only thrown.**
- **No `dangerouslySetInnerHTML`.** Never log the token or put it in a URL.
- **`erasableSyntaxOnly` is on.** Write no TypeScript `enum`s and no constructor parameter properties. Declare class fields explicitly.
- **Tests:** colocated `*.test.ts(x)` under `src/`, as `App.test.tsx` is today. MSW runs with `onUnhandledRequest: 'error'`, and `localStorage` is cleared after every test. No test calls a real API.
- **Exact copy** (tests assert these strings):
  - `Wrong email or password.`
  - `Too many attempts. Please wait a minute and try again.`
  - `Can't reach the server. Check your connection and try again.`
  - `Something went wrong. Please try again.`
  - `Your session has expired. Please log in again.`
  - `Your password has been reset. Log in with your new password.`
  - `If that email is registered, a reset link has been sent.`
  - `This reset link is invalid or has expired.`
  - `Can't reach the server.` (the guard card heading, with a `Retry` button)
- **Validation copy:**
  - `Enter your name.`
  - `Name must be 150 characters or fewer.`
  - `Enter a valid email address.`
  - `Enter your password.`
  - `Password must be at least 8 characters.`
  - `Password must include a letter and a number.`
  - `Passwords don't match.`
- **Sidebar links, in order:** Dashboard `/dashboard`, Applications `/applications`, Resumes `/resumes`, Job Matcher `/matcher`, Reminders `/reminders`, Settings `/settings`.
- **Every commit passes:** `npm run lint && npm run format:check && npm run typecheck && npm test && npm run build`, run in `frontend/`.
- **Out of scope:** Settings page, landing page, Scramble, Filament, Playwright, dark mode.
- **Ask the user before:** pushing the branch, opening the PR, or downgrading Vite or TypeScript.
- **Mentor protocol (user requirement):** before each task, explain its objective, the problem it solves, files touched, approach, alternatives and risks. After each task, give a summary, files changed, how it works, how to test, likely errors and how to debug them, the concepts to understand, and 1–2 small exercises. Never assume the user understands generated code.

## Review Focus

1. **Double submit** (pressing Enter twice, or a double click) would create two tokens, or send two reset emails. The submit button must be disabled while a request is pending. → Task 6 test `disables the submit button while logging in`.
2. **Email with spaces or capitals at login** (`  Ann@X.com `) must pass client validation and be sent trimmed. The server lower-cases it. → Task 6 test `trims the email before sending it`.
3. **Returning after login to a URL with a query string** (`/applications?view=table`, which the spec uses) must restore both the path and the query. → Task 6 test `returns to the page and query you wanted after logging in`.
4. **A reset link with `+` in the email, or with a missing email**: `ann+jobs@x.com` arrives URL-encoded and must be sent back exactly. A link with a token but no email shows the invalid-link message. → Task 8 tests `sends the email from the link exactly` and `treats a link without an email as invalid`.
5. **The API is down when you submit a form** must show the network message, not a blank failure. → Task 6 test `shows a network message when the server can't be reached`.

---

### Task 1: Tooling: Tailwind, shadcn/ui, libraries, test harness

**Files:**
- Modify: `frontend/package.json` (deps via npm), `frontend/vite.config.ts`, `frontend/tsconfig.json`, `frontend/tsconfig.app.json`, `frontend/src/index.css`, `frontend/src/test/setup.ts`, `frontend/src/App.tsx`
- Create: `frontend/components.json`, `frontend/src/lib/utils.ts`, `frontend/src/components/ui/*` (generated), `frontend/.env.example`, `frontend/src/vite-env.d.ts` (if missing), `frontend/src/test/server.ts`, `frontend/src/test/renderWithProviders.tsx`, `frontend/src/test/server.test.ts`

**Interfaces:**
- Produces:
  - `server` (MSW `setupServer()`) and `apiUrl(path: string): string` (returns `'http://localhost:8000/api/v1' + path`), both from `src/test/server.ts`.
  - `renderWithProviders(ui: ReactElement, options?: { route?: string; state?: unknown }): RenderResult & { queryClient: QueryClient; user: UserEvent }` from `src/test/renderWithProviders.tsx`. It wraps `ui` in a fresh `QueryClient` (`retry: false` for queries and mutations) and a `MemoryRouter` at `route` (default `/`) with `state`. It also renders `<LocationDisplay />`: `<div data-testid="location">{pathname + search}</div>`.
  - `cn(...)` from `@/lib/utils` (shadcn).
  - shadcn components under `@/components/ui/`: `button`, `input`, `label`, `card`, `alert`, plus the form component shadcn currently recommends for react-hook-form (`form`, or `field` if `form` is deprecated or missing; see design decision 12).
  - The `@/` path alias.

- [ ] **Step 1: Install libraries**

Run in `frontend/`:
```bash
npm i react-router @tanstack/react-query react-hook-form zod @hookform/resolvers lucide-react tailwindcss @tailwindcss/vite
npm i -D msw
```
Expected: installs cleanly. `npm audit --audit-level=high` exits 0.

- [ ] **Step 2: Add the `@/` alias and Tailwind**
  - Add `"paths": { "@/*": ["./src/*"] }` to `compilerOptions` in both `tsconfig.json` and `tsconfig.app.json`. Don't use `baseUrl`, which TypeScript 7 removed. shadcn's CLI reads the root `tsconfig.json`.
  - In `vite.config.ts`, add `tailwindcss()` to `plugins`, and `resolve.alias` `'@'` → `path.resolve(import.meta.dirname, './src')`.
  - Replace the contents of `src/index.css` with `@import "tailwindcss";`. shadcn adds its theme in Step 3.

- [ ] **Step 3: Initialise shadcn and add the components**

Run `npx shadcn@latest init` (base colour **Neutral**, CSS variables yes), then `npx shadcn@latest add button input label card alert`, then the form component (see Interfaces). If the CLI rejects Vite 8 or TypeScript 7, follow shadcn's manual installation page for Vite instead. If that fails too, stop and ask the user.

- [ ] **Step 4: Format and lint the generated files**

Run: `npm run format && npm run lint`
Expected: lint reports no errors. shadcn files that export variants, such as `buttonVariants`, may trigger the `only-export-components` *warning*, which is acceptable. If it's an error, add `src/components/ui/**` to that rule's `overrides` in `.oxlintrc.json`.

- [ ] **Step 5: Add `.env.example` and the env type**
  - `.env.example` holds `VITE_API_URL=http://localhost:8000/api/v1`, with a comment that the default applies when it's unset.
  - Declare `ImportMetaEnv { readonly VITE_API_URL?: string }` in `src/vite-env.d.ts`.

- [ ] **Step 6: Write the MSW harness test** (`src/test/server.test.ts`)

```ts
import { http, HttpResponse } from 'msw'
import { apiUrl, server } from './server'

it('intercepts API calls in tests', async () => {
  server.use(http.get(apiUrl('/health'), () => HttpResponse.json({ status: 'ok' })))

  const response = await fetch(apiUrl('/health'))

  expect(await response.json()).toEqual({ status: 'ok' })
})
```

- [ ] **Step 7: Run it to see it fail**

Run: `npm test -- src/test/server.test.ts`
Expected: FAIL, because `./server` doesn't exist.

- [ ] **Step 8: Implement `src/test/server.ts`, `src/test/renderWithProviders.tsx`, and wire MSW into `src/test/setup.ts`**

In `setup.ts`, keep the existing matcher code, and add:
- `beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))`
- `afterEach(() => { server.resetHandlers(); localStorage.clear() })`
- `afterAll(() => server.close())`

- [ ] **Step 9: Prove Tailwind is wired**

Give the placeholder `<main>` in `App.tsx` a utility class (`className="p-8"`).

- [ ] **Step 10: Run the full check**

Run: `npm run lint && npm run format:check && npm run typecheck && npm test && npm run build`
Expected: all pass, both tests are green, and the built CSS in `dist/assets/*.css` contains `padding`.

- [ ] **Step 11: Commit**

```bash
git add frontend
git commit -m "build(frontend): add tailwind, shadcn/ui, router, query, forms and msw test harness"
```

---

### Task 2: API layer: errors, token store, client, auth calls

**Files:**
- Create: `frontend/src/api/errors.ts`, `frontend/src/api/token.ts`, `frontend/src/api/client.ts`, `frontend/src/api/types.ts`, `frontend/src/api/auth.ts`, `frontend/src/test/fixtures.ts`
- Test: `frontend/src/api/token.test.ts`, `frontend/src/api/client.test.ts`, `frontend/src/api/auth.test.ts`
- Create: `docs/decisions/0008-token-in-localstorage.md`

**Interfaces:**
- Consumes: `server` and `apiUrl` from Task 1.
- Produces:
  - `errors.ts`: `class ApiError extends Error { readonly status: number; readonly code: string; readonly fields?: Record<string, string[]>; constructor(status: number, code: string, message: string, fields?: Record<string, string[]>) }`. Network failure is `status 0`, `code 'network_error'`.
  - `token.ts`:
    - `TOKEN_KEY = 'jobtrack.token'`
    - `getToken(): string | null`
    - `setToken(token: string): void`
    - `clearToken(): void`
    - `subscribeToken(listener: () => void): () => void`. It notifies on `setToken` and `clearToken` in this tab, and on a `window` `storage` event whose `key` is `TOKEN_KEY` (another tab). It returns an unsubscribe function. It's shaped for `useSyncExternalStore`.
  - `client.ts`:
    - `API_URL: string`
    - `apiFetch<T>(path: string, options?: { method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'; body?: unknown }): Promise<T>`
    - `setUnauthorizedHandler(handler: (() => void) | null): void`
  - `types.ts`:
    - `User { id: string; full_name: string; email: string; follow_up_days: number; email_reminders: boolean; created_at: string }`
    - `AuthResponse { user: User; token: string }`
    - `MessageResponse { message: string }`
  - `auth.ts`:
    - `LoginInput { email: string; password: string }`
    - `RegisterInput { full_name: string; email: string; password: string; password_confirmation: string }`
    - `ResetConfirmInput { token: string; email: string; password: string; password_confirmation: string }`
    - `login(input: LoginInput): Promise<AuthResponse>`
    - `register(input: RegisterInput): Promise<AuthResponse>`
    - `getMe(): Promise<User>`
    - `logout(): Promise<void>`
    - `requestPasswordReset(email: string): Promise<MessageResponse>`
    - `confirmPasswordReset(input: ResetConfirmInput): Promise<MessageResponse>`
  - `src/test/fixtures.ts`:
    - `ann: User` (`full_name: 'Ann Lee'`, `email: 'ann@example.com'`)
    - `bob: User` (`full_name: 'Bob Day'`, `email: 'bob@example.com'`)
    - `meHandler(usersByToken: Record<string, User>)`: an MSW handler for `GET /me` that returns `{ data: user }` for `Bearer <token>`, and a 401 `{ error: { code: 'unauthenticated', message: 'Unauthenticated.' } }` otherwise.

- [ ] **Step 1: Write the failing token tests** (`token.test.ts`)
  - `stores, reads and clears the token`: `setToken('t1')` → `getToken() === 't1'`; `clearToken()` → `null`.
  - `notifies subscribers on set and clear`: the listener is called twice.
  - `notifies subscribers when another tab changes the token`: `window.dispatchEvent(new StorageEvent('storage', { key: TOKEN_KEY, newValue: null }))` calls the listener once. The same event with `key: 'other'` doesn't call it.
  - `stops notifying after unsubscribe`.

- [ ] **Step 2: Write the failing client tests** (`client.test.ts`)
  - `sends the bearer token only when one is stored`: capture `request.headers.get('authorization')` in a handler. With no token it's `null`. After `setToken('t1')` it's `'Bearer t1'`. Both requests send `accept: application/json`.
  - `sends JSON bodies`: a POST with `{ a: 1 }` arrives with `content-type: application/json` and body `{ a: 1 }`.
  - `returns undefined for 204`.
  - `throws ApiError from the error body`: a 422 with `{ error: { code: 'validation_error', message: 'Invalid.', fields: { email: ['Taken.'] } } }` rejects with `status 422`, `code 'validation_error'`, `message 'Invalid.'`, `fields.email[0] === 'Taken.'`.
  - `falls back to http_error for a body in another shape`: a 502 with text `Bad gateway` rejects with `code 'http_error'` and message `Something went wrong. Please try again.`.
  - `maps a network failure to network_error`: `HttpResponse.error()` rejects with `status 0`, `code 'network_error'` and the exact network copy.
  - `clears the token and reports a 401 on an authenticated call`: with `setToken('t1')`, a handler registered by `setUnauthorizedHandler(spy)`, and a 401 response: the call rejects with `status 401`, `getToken() === null`, and `spy` is called once.
  - `only throws a 401 on a call without a token`: there's no token, the response is 401 `invalid_credentials`, and `spy` is not called.
  - Call `setUnauthorizedHandler(null)` in `afterEach`.

- [ ] **Step 3: Write the failing auth-call tests** (`auth.test.ts`)
  - `login sends device_name web and returns user and token`: assert the request body equals `{ email, password, device_name: 'web' }`.
  - `register sends device_name web`.
  - `getMe unwraps data`: resolves to `ann`.
  - `confirmPasswordReset posts token, email and both passwords` to `/auth/password-reset/confirm`.

- [ ] **Step 4: Run them to see them fail**

Run: `npm test -- src/api`
Expected: FAIL, because the modules aren't found.

- [ ] **Step 5: Implement `errors.ts`, `token.ts`, `client.ts`, `types.ts`, `auth.ts` and `fixtures.ts`** to the Interfaces above

In `client.ts`:
- Read the 401 condition as "this request sent an `Authorization` header".
- A response body that doesn't parse, or has no `error.code`, becomes `http_error` with the generic copy.

- [ ] **Step 6: Run the tests to see them pass**

Run: `npm test -- src/api`
Expected: PASS.

- [ ] **Step 7: Write ADR 0008**

Write `docs/decisions/0008-token-in-localstorage.md` in the same format as `0006`, using the three options and safeguards from the design's "Where the token lives" table. Include that tab sync uses the `storage` event.

- [ ] **Step 8: Run the full check, then commit**

```bash
git add frontend/src/api frontend/src/test/fixtures.ts docs/decisions/0008-token-in-localstorage.md
git commit -m "feat(frontend): add api client, token store and auth calls"
```

---

### Task 3: `useAuth`: the current user, login, register, logout

**Files:**
- Create: `frontend/src/hooks/useAuth.ts`
- Test: `frontend/src/hooks/useAuth.test.tsx`

**Interfaces:**
- Consumes: everything in `token.ts` and `auth.ts`, and `ApiError`, from Task 2. The fixtures and the MSW `server` from Tasks 1–2.
- Produces:
  - `ME_QUERY_KEY = ['me'] as const`
  - `type AuthStatus = 'loading' | 'authenticated' | 'guest' | 'error'`
  - `useAuth(): { status: AuthStatus; user: User | undefined; login(input: LoginInput): Promise<User>; register(input: RegisterInput): Promise<User>; logout(): Promise<void>; retry(): void }`

`useAuth` reads the token with `useSyncExternalStore(subscribeToken, getToken)`. It runs `useQuery({ queryKey: ME_QUERY_KEY, queryFn: getMe, enabled: token !== null, retry: false, staleTime: Infinity })`. The status is:
- no token → `guest`
- the query is pending → `loading`
- the query errored with `ApiError` status 401 → `guest`
- the query errored any other way → `error`
- there's data → `authenticated`

`login` and `register` call the API, `setToken`, and `queryClient.setQueryData(ME_QUERY_KEY, user)`. `logout` calls the API in a `try`, and in `finally` calls `clearToken()` and `queryClient.removeQueries()`. `retry` refetches `ME_QUERY_KEY`. The hook doesn't navigate; callers do.

- [ ] **Step 1: Write the failing tests** (use `renderHook` with a `QueryClientProvider` wrapper)
  - `is a guest without a token and makes no request`: `status === 'guest'`. MSW's `'error'` mode fails the test if any request is made.
  - `loads the user for a stored token`: `setToken('t-ann')` and `meHandler({ 't-ann': ann })` → waits for `status === 'authenticated'` and `user.full_name === 'Ann Lee'`.
  - `becomes a guest and drops the token when /me returns 401`.
  - `reports error and keeps the token when /me fails otherwise`: `/me` returns 500 → `status === 'error'`, `getToken() === 't-ann'`. Then `server.use(meHandler(...))` and `act(() => result.current.retry())` → `authenticated`.
  - `stores the token and user on login without calling /me`: count `/me` calls (0). After `login(...)` resolves: `getToken() === 'new-token'` and `status === 'authenticated'`.
  - `register works the same way`.
  - `logs out locally even when the API call fails`: logout returns 500 → `getToken() === null`, `status === 'guest'`, and the promise resolves without throwing.

- [ ] **Step 2: Run them to see them fail**

Run: `npm test -- src/hooks/useAuth.test.tsx` → FAIL (module not found).

- [ ] **Step 3: Implement `src/hooks/useAuth.ts`** as described above

- [ ] **Step 4: Run them to see them pass**, then run the full check

- [ ] **Step 5: Commit**

```bash
git add frontend/src/hooks
git commit -m "feat(frontend): add useAuth with tanstack query owning the current user"
```

---

### Task 4: Routes, guards, session events and placeholder pages

**Files:**
- Create:
  - `frontend/src/components/auth/RequireAuth.tsx`
  - `frontend/src/components/auth/GuestOnly.tsx`
  - `frontend/src/components/auth/AuthEvents.tsx`
  - `frontend/src/components/auth/ServerErrorCard.tsx`
  - `frontend/src/components/auth/FullPageSpinner.tsx`
  - `frontend/src/components/auth/loginState.ts`
  - `frontend/src/pages/LoginPage.tsx` (stub), `frontend/src/pages/DashboardPage.tsx`, `frontend/src/pages/ComingSoonPage.tsx`, `frontend/src/pages/NotFoundPage.tsx`
  - `frontend/src/lib/queryClient.ts`
- Modify: `frontend/src/App.tsx` (now the route table), `frontend/src/main.tsx` (providers)
- Test: `frontend/src/App.test.tsx` (replaces the placeholder test)

**Interfaces:**
- Consumes: `useAuth`, `ME_QUERY_KEY` (Task 3), `setUnauthorizedHandler` (Task 2), `TOKEN_KEY`, `getToken` (Task 2).
- Produces:
  - `loginState.ts`: `type LoginState = { from?: { pathname: string; search: string }; reason?: 'expired' | 'password-reset' }`. This is the `location.state` that `/login` reads.
  - `App(): JSX.Element` (default export): renders `<AuthEvents />` plus `<Routes>`. **It has no providers**, so tests wrap it with `renderWithProviders`.
  - `createQueryClient(): QueryClient` from `src/lib/queryClient.ts`. `main.tsx` renders `<QueryClientProvider client={createQueryClient()}><BrowserRouter><App/></BrowserRouter></QueryClientProvider>`.
  - `ComingSoonPage({ title }: { title: string })`: an `h1` with `title`, and the text `This page is coming in a later update.`
  - `DashboardPage`: an `h1` `Hi, {user.full_name}`, and the text `Your dashboard is coming soon.`
  - `NotFoundPage`: an `h1` `Page not found`, and a link `Go home` to `/`.
  - `LoginPage` (stub, replaced in Task 6): an `h1` `Log in`. It shows the expired copy when `state.reason === 'expired'`, and the reset copy when `state.reason === 'password-reset'`, each in a shadcn `Alert`.
  - `ServerErrorCard({ onRetry }: { onRetry: () => void })`: the heading `Can't reach the server.` and a `Retry` button.
  - `FullPageSpinner`: `role="status"` with the accessible name `Loading`.

**Behaviour:**
- **`RequireAuth`** renders `<Outlet />` when the status is authenticated, a spinner when loading, and the error card when the status is error. For a guest, it renders `<Navigate to="/login" replace state={{ from: { pathname, search } }} />`.
- **`GuestOnly`** sends an authenticated user to `/dashboard` (replace), shows a spinner or the error card the same way, and otherwise renders `<Outlet />`.
- **`/`** renders `<Navigate>` to `/dashboard` if `getToken()` returns a token, and to `/login` otherwise.
- **`/reset-password`** has no guard. Until Task 8 it renders an `h1` `Reset your password`.
- **Route table:** as in design decision 11. Protected routes nest under `<Route element={<RequireAuth/>}>`, and later under the layout from Task 5. For now `/register` reuses the stub with an `h1` `Create your account`.
- **`AuthEvents`** uses `useNavigate`, `useLocation` and `useQueryClient`:
  - **On mount** it calls `setUnauthorizedHandler`, and resets it to `null` on unmount. The handler calls `queryClient.removeQueries()`, then navigates to `/login` (replace) with `state: { from: { pathname, search }, reason: 'expired' }`. Read the location through a ref, so the handler always sees the current page.
  - **It listens for `storage` events for `TOKEN_KEY`.** On `newValue === null`, it calls `removeQueries()` and navigates to `/login` (replace). On a new value, it calls `queryClient.resetQueries({ queryKey: ME_QUERY_KEY })`, so `/me` refetches with the new token.

- [ ] **Step 1: Write the failing tests** (`App.test.tsx`, each using `renderWithProviders(<App />, { route })` and the fixtures)
  - `sends a logged-out visitor from a protected page to login`: `/applications` → `h1` `Log in`. The location (`getByTestId('location')`) is `/login`.
  - `shows the dashboard for a stored, valid token`: `setToken('t-ann')`, `meHandler` → `Hi, Ann Lee`.
  - `redirects / by token`: with no token, `/` → `Log in`. With a token, `/` → `Hi, Ann Lee`.
  - `ends an expired session on login with a message`: the token is set but `/me` returns 401 → `Log in`, the expired copy, and `getToken() === null`.
  - `keeps the token and offers retry when the server is unreachable`: `/me` returns `HttpResponse.error()` → `Can't reach the server.`, and the token is still set. Then switch the handler, click `Retry` → `Hi, Ann Lee`.
  - `sends a logged-in user away from login`: token + `/me` 200, route `/login` → `Hi, Ann Lee`.
  - `shows coming-soon pages behind the login`: `/resumes` while authenticated → `h1` `Resumes` and the coming-soon text.
  - `shows not found for unknown paths`: `/nope` → `Page not found`.
  - `goes to login when a later call gets a 401`: authenticated on `/resumes`, then `await act(() => apiFetch('/me').catch(() => {}))` against a handler that now returns 401 → `Log in`, the expired copy.
  - `follows a logout in another tab`: authenticated on `/dashboard`. `localStorage.removeItem(TOKEN_KEY)`, then dispatch `StorageEvent('storage', { key: TOKEN_KEY, newValue: null })` → `Log in`.
  - `follows a different user logging in in another tab`: authenticated as Ann. `localStorage.setItem(TOKEN_KEY, 't-bob')`, dispatch the event with `newValue: 't-bob'` → `Hi, Bob Day`.

- [ ] **Step 2: Run them to see them fail** (`npm test -- src/App.test.tsx`)

- [ ] **Step 3: Implement the files listed above**

- [ ] **Step 4: Run them to see them pass**, then run the full check

- [ ] **Step 5: Manual smoke test**

Run `npm run dev` with the API running. `/dashboard` redirects to `/login`. Stop the API, put a fake token in `localStorage` through DevTools, and reload: you see the Retry card.

- [ ] **Step 6: Commit**

```bash
git add frontend/src
git commit -m "feat(frontend): add routes, auth guards and session-expiry and tab-sync handling"
```

---

### Task 5: App layout: sidebar, phone menu, logout

**Files:**
- Create:
  - `frontend/src/components/layout/nav.ts`
  - `frontend/src/components/layout/AppLayout.tsx`
  - `frontend/src/components/layout/Sidebar.tsx`
  - `frontend/src/components/layout/BottomNav.tsx`
  - `frontend/src/components/layout/LogoutButton.tsx`
  - `frontend/src/components/layout/AuthLayout.tsx`
- Modify: `frontend/src/App.tsx` (nest the protected routes in `AppLayout`, and the login, register and reset routes in `AuthLayout`)
- Test: `frontend/src/components/layout/AppLayout.test.tsx`

**Interfaces:**
- Consumes: `useAuth` (Task 3), the route table (Task 4).
- Produces:
  - `NAV_ITEMS: readonly { label: string; to: string; icon: LucideIcon }[]`, in the Global Constraints order. Suggested icons: `LayoutDashboard`, `Briefcase`, `FileText`, `Sparkles`, `Bell`, `Settings`.
  - `AppLayout`: renders `<Outlet/>`.
  - `AuthLayout`: a centred card area around `<Outlet/>`. The page owns the card's contents.
  - `LogoutButton`: a button labelled `Log out`. It awaits `logout()`, then `navigate('/login', { replace: true })`.

**Layout:**
- **From `md` up:** `<aside>` holds the app name, `<nav aria-label="Main">` with a `NavLink` per item, and, at the bottom, `user.full_name` and `LogoutButton`.
- **Below `md`:** a top bar with the app name and `LogoutButton`, and a fixed `<nav aria-label="Main (mobile)">` at the bottom with an icon and short label for each item.
- Hide each with Tailwind (`hidden md:flex`, `md:hidden`). jsdom renders both, so tests scope with `within`.
- `NavLink` sets `aria-current="page"` on the active link. Give it a distinct style.

- [ ] **Step 1: Write the failing tests**
  - `shows the six links in order`: `within(getByRole('navigation', { name: 'Main' })).getAllByRole('link')` gives the names `['Dashboard', 'Applications', 'Resumes', 'Job Matcher', 'Reminders', 'Settings']`. The `Main (mobile)` navigation has the same.
  - `marks the current page`: on `/resumes`, the `Resumes` link in `Main` has `aria-current="page"` and `Dashboard` doesn't.
  - `shows the user's name`: `Ann Lee` appears in the sidebar.
  - `logs out to the login page even if the API call fails`: the logout handler returns 500. Click the first `Log out` → `Log in`, the location is `/login`, `getToken() === null`, and there's **no** expired copy.
  - `does not show the sidebar on auth pages`: on `/login` (logged out), there's no `navigation` named `Main`.

- [ ] **Step 2: Run them to see them fail**

- [ ] **Step 3: Implement the layout files and nest the routes**

- [ ] **Step 4: Run them to see them pass**, then run the full check

- [ ] **Step 5: Manual check**

With `npm run dev`, check that the browser's phone view (DevTools device toolbar, about 390 px wide) shows the top bar and bottom menu, and that desktop width shows the sidebar.

- [ ] **Step 6: Commit**

```bash
git add frontend/src
git commit -m "feat(frontend): add sidebar layout with mobile bottom menu and logout"
```

---

### Task 6: Form helpers and the login page

**Files:**
- Create: `frontend/src/lib/schemas.ts`, `frontend/src/lib/forms.ts`, `frontend/src/components/auth/FormAlert.tsx`
- Modify: `frontend/src/pages/LoginPage.tsx` (replace the stub, keeping its notices)
- Test: `frontend/src/lib/forms.test.ts`, `frontend/src/pages/LoginPage.test.tsx`

**Interfaces:**
- Consumes:
  - `ApiError` (Task 2), `useAuth().login` (Task 3), `LoginState` (Task 4).
  - The shadcn form components (Task 1).
- Produces:
  - `schemas.ts` (zod 4, with the exact validation copy from Global Constraints):
    - `emailField`: trimmed, then a valid email.
    - `newPasswordField`: at least 8 characters, and must match both `/[A-Za-z]/` and `/\d/`, with the "letter and a number" message.
    - `loginSchema { email, password }`: password is non-empty.
    - `registerSchema { full_name, email, password, password_confirmation }`: name trimmed, 1–150 characters, and a refinement on `password_confirmation` for "Passwords don't match."
    - `resetRequestSchema { email }`
    - `resetConfirmSchema { password, password_confirmation }`, with the same match refinement.
    - Each has an exported `z.infer` type: `LoginValues`, `RegisterValues`, `ResetRequestValues`, `ResetConfirmValues`.
  - `forms.ts`: `applyApiErrors<T extends FieldValues>(form: UseFormReturn<T>, error: unknown, fieldNames: readonly Path<T>[]): string | null`. It works as follows:
    - It calls `form.setError(name, { message: fields[name][0] })` for each 422 field in `fieldNames`, and returns `null` if that covered every field.
    - Otherwise it returns the form-level message:
      - `invalid_credentials` → `Wrong email or password.`
      - status 429 → `Too many attempts. Please wait a minute and try again.`
      - `network_error` → the network copy.
      - another `ApiError` → its `message`.
      - anything that isn't an `ApiError` → `Something went wrong. Please try again.`
  - `FormAlert({ message }: { message: string | null })`: a destructive shadcn `Alert` with `role="alert"` when `message` is set. It renders nothing otherwise.

**LoginPage:**
- An `h1` `Log in`, with email and password inputs (labels `Email` and `Password`).
- A submit button `Log in`, which becomes `Logging in…` and is disabled while the request is pending.
- Links: `Forgot your password?` → `/reset-password`, and `Create an account` → `/register`.
- On success it navigates (replace) to `from.pathname + from.search`, or to `/dashboard` if there's no `from`.
- It keeps the notices from `state.reason`.

- [ ] **Step 1: Write the failing `applyApiErrors` tests** (`forms.test.ts`, with `renderHook(() => useForm<{ email: string }>())`)
  - It sets a field error for a 422 on a known field and returns `null`.
  - It returns `error.message` for a 422 whose fields aren't on the form.
  - It maps `invalid_credentials`, 429, `network_error` and a plain `Error` to the exact copy.

- [ ] **Step 2: Write the failing LoginPage tests** (`renderWithProviders(<App />, { route: '/login' })`, with a `/auth/login` handler returning `{ user: ann, token: 't-ann' }` plus `meHandler`)
  - `logs in and lands on the dashboard`: type the email and password, click `Log in` → `Hi, Ann Lee`, location `/dashboard`, `getToken() === 't-ann'`.
  - `shows wrong credentials without a session-expired message`: a 401 `invalid_credentials` → the alert says `Wrong email or password.`, the location is still `/login`, and there's no expired copy.
  - `shows the wait message when rate limited`: 429 `too_many_requests` → the exact copy.
  - `shows a network message when the server can't be reached`: `HttpResponse.error()` → the network copy. *(Review Focus 5)*
  - `validates before sending`: click `Log in` on an empty form → `Enter a valid email address.` and `Enter your password.`. MSW's error mode proves no request was sent.
  - `trims the email before sending it`: type `  Ann@Example.com ` → the request body's `email === 'Ann@Example.com'`. *(Review Focus 2)*
  - `disables the submit button while logging in`: the handler awaits a promise the test controls. After clicking, the button is named `Logging in…` and is disabled. Resolve it, and you're on the dashboard. *(Review Focus 1)*
  - `returns to the page and query you wanted after logging in`: start at `/applications?view=table` with no token, log in → location `/applications?view=table`. *(Review Focus 3)*

- [ ] **Step 3: Run them to see them fail**

- [ ] **Step 4: Implement `schemas.ts`, `forms.ts`, `FormAlert.tsx` and `LoginPage.tsx`**

Use `zodResolver` from `@hookform/resolvers/zod`.

- [ ] **Step 5: Run them to see them pass**, then run the full check

- [ ] **Step 6: Commit**

```bash
git add frontend/src
git commit -m "feat(frontend): add login page with form validation and api error mapping"
```

---

### Task 7: Register page

**Files:**
- Create: `frontend/src/pages/RegisterPage.tsx`
- Modify: `frontend/src/App.tsx` (replace the `/register` stub)
- Test: `frontend/src/pages/RegisterPage.test.tsx`

**Interfaces:**
- Consumes: `registerSchema`, `RegisterValues`, `applyApiErrors`, `FormAlert` (Task 6), `useAuth().register` (Task 3).

**RegisterPage:**
- An `h1` `Create your account`.
- Inputs labelled `Full name`, `Email`, `Password` and `Confirm password`, with the hint `At least 8 characters, with a letter and a number.` under the password field.
- A submit button `Create account`, which becomes `Creating account…` and is disabled while pending.
- A link `Log in` → `/login`.
- On success it goes to `/dashboard` (replace).
- It passes `['full_name', 'email', 'password', 'password_confirmation']` as `fieldNames`.

- [ ] **Step 1: Write the failing tests**
  - `creates an account and lands on the dashboard`: the body includes `device_name: 'web'` → `Hi, Ann Lee`.
  - `shows the server's email error under the email field`: a 422 with `fields: { email: ['The email has already been taken.'] }` → that text is present, and the Email input has `aria-invalid="true"`.
  - `catches mismatched passwords before sending`: `Passwords don't match.`, with no request sent.
  - `requires a letter and a number in the password`: `abcdefgh` → `Password must include a letter and a number.`

- [ ] **Step 2: Run them to see them fail**

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run them to see them pass**, then run the full check

- [ ] **Step 5: Commit**

```bash
git add frontend/src
git commit -m "feat(frontend): add register page"
```

---

### Task 8: Reset password page (both steps)

**Files:**
- Create: `frontend/src/pages/ResetPasswordPage.tsx`
- Modify: `frontend/src/App.tsx`
- Test: `frontend/src/pages/ResetPasswordPage.test.tsx`

**Interfaces:**
- Consumes:
  - `resetRequestSchema`, `resetConfirmSchema`, `applyApiErrors`, `FormAlert` (Task 6).
  - `requestPasswordReset`, `confirmPasswordReset` (Task 2), `clearToken` (Task 2).
  - `LoginState` (Task 4).

**ResetPasswordPage** reads `token` and `email` with `useSearchParams()`:
- **There's no `token`:** the request step.
  - An `h1` `Reset your password` and an `Email` input.
  - A button `Send reset link`, which becomes `Sending…` and is disabled while pending.
  - On success, the form is replaced by the exact "If that email is registered…" copy.
  - A link `Back to log in`.
- **There's a `token` and an `email`:** the confirm step.
  - An `h1` `Choose a new password`, the email shown as read-only text, and inputs `New password` and `Confirm new password`.
  - A button `Set new password`, which becomes `Saving…` and is disabled while pending.
  - On success: call `clearToken()` and `queryClient.removeQueries()`, then navigate (replace) to `/login` with `state: { reason: 'password-reset' }`.
  - A 422 whose `fields` include `token` or `email` shows the invalid-link copy and a link `Request a new link` → `/reset-password`.
  - Other errors go through `applyApiErrors` with `['password', 'password_confirmation']`.
- **There's a `token` but no `email`:** show the invalid-link copy and the `Request a new link` link, without a form.

- [ ] **Step 1: Write the failing tests**
  - `answers a reset request the same way for any email`: the request returns 200 with the message → the exact copy, and the form is gone.
  - `sets a new password from the emailed link`: route `/reset-password?token=abc&email=ann%40example.com`. Fill both fields and submit → the body equals `{ token: 'abc', email: 'ann@example.com', password, password_confirmation }`. You end on `/login` with `Your password has been reset. Log in with your new password.`
  - `logs this browser out after a reset`: with `setToken('t-ann')` first, a successful confirm leaves `getToken() === null`, and the page shows `Log in`, not the dashboard.
  - `sends the email from the link exactly`: `email=ann%2Bjobs%40example.com` → the body's `email === 'ann+jobs@example.com'`. *(Review Focus 4)*
  - `treats a link without an email as invalid`: `/reset-password?token=abc` → the invalid-link copy, with no password inputs. *(Review Focus 4)*
  - `explains an expired link`: confirm returns 422 with `fields: { email: ['This password reset token is invalid.'] }` → the invalid-link copy and `Request a new link`.
  - `works while logged in`: token + `meHandler`, route with token and email → `Choose a new password` is shown, not a redirect.

- [ ] **Step 2: Run them to see them fail**

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run them to see them pass**, then run the full check

- [ ] **Step 5: Commit**

```bash
git add frontend/src
git commit -m "feat(frontend): add password reset request and confirm page"
```

---

### Task 9: README and the end-to-end manual walk-through

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Add a "Frontend" section to the README**
  - `VITE_API_URL` (optional, with its default).
  - The route list.
  - Open the app at `http://localhost:5173`, **not** `127.0.0.1`, because CORS only allows `FRONTEND_URL`.
  - The walk-through from Step 2, as numbered steps.

- [ ] **Step 2: Run the manual walk-through natively**
  1. Start the services: `docker compose up -d db redis mailpit`, `php artisan serve`, `npm run dev`.
  2. Register → you land on the dashboard. Refresh → you're still logged in.
  3. Log out → you're on `/login`. Log in → you're on the dashboard.
  4. Request a reset → the email arrives in Mailpit (`:8025`). Its link opens the confirm step. Set a new password → you're on `/login` with the reset message. Log in with the new password.
  5. With the app open in two tabs, log out in one → the other goes to `/login`.
  6. Check the phone view in DevTools.

- [ ] **Step 3: Repeat the walk-through under `docker compose up --build`**

Expected: the same results.

- [ ] **Step 4: Run the full check one last time, then commit**

```bash
git add README.md
git commit -m "docs: document the frontend auth pages and local walk-through"
```

- [ ] **Step 5: Ask the user** whether to push `feature/auth-frontend` and open the PR
