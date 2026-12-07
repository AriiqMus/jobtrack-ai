# 0005. oxlint instead of ESLint for the frontend

Date: 2026-12-07
Status: Accepted (revisit if a needed rule is missing)

## Context

Spec §6 lists ESLint. Since 2026 the official Vite `react-ts` template ships **oxlint** (from the Oxc project, written in Rust) with a ready configuration, including React's `rules-of-hooks`. Switching back to ESLint means writing its configuration by hand.

## Decision

Keep the template's oxlint (`frontend/.oxlintrc.json`); `npm run lint` runs it locally and in CI. Prettier stays the formatter. The spec's intent — "code linted and formatted in CI" (NFR-05) — is met.

## Alternatives considered

- **ESLint with typescript-eslint and eslint-plugin-react-hooks.** The largest rule and plugin ecosystem, the most tutorials. Slower, and more configuration to own.
- **Biome.** Linter and formatter in one tool; would also replace Prettier. A larger change than the template default.

## Consequences

- Linting takes milliseconds.
- Fewer plugins than ESLint. If week 2+ needs a rule oxlint lacks (for example accessibility checks via `jsx-a11y`, which oxlint does support as a plugin), enable it in `.oxlintrc.json`, or revisit this decision.
