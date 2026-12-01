# Testing Guide

## Current State

There is **no automated test runner yet**. `package.json` has no test library, and CI runs `pnpm lint` and `pnpm build` only. Today the checks are:

| Check | Command | What it proves |
| :--- | :--- | :--- |
| Lint | `pnpm lint` | `oxlint` rules (hooks rules, exports) |
| Type-check + build | `pnpm build` | `tsc -b` type safety, then `vite build` |
| Manual check | `pnpm dev` | The changed flow works in Chromium (and Firefox for risky changes) |

Every UI change must pass all three before a PR.

## Planned Setup (add with the first feature that needs tests)

Use **Vitest** with **React Testing Library** and `jsdom`, plus **MSW** to mock the API:

1. `pnpm add -D vitest jsdom @testing-library/react @testing-library/user-event @testing-library/jest-dom msw`
2. Add a `test` section to `vite.config.ts` (`environment: 'jsdom'`, a setup file for `jest-dom`) and a `"test": "vitest run"` script.
3. Add a `pnpm test` step to `.github/workflows/ci.yml` after `pnpm build`.
4. Update this file to remove the "Current State" section.

## Key Principles (apply once tests exist)

- **Co-locate tests**: `QuestionCard.tsx` next to `QuestionCard.test.tsx`. Hooks: `useX.test.ts`. Use `.test.ts` or `.test.tsx`.
- **Test behaviour, not implementation**: query by role, label and text the way a user would; do not assert on internal state or class names.
- **One behaviour per test**: a test name containing "and" should be split.
- **Mock the network, not your own code**: use MSW handlers that return the real error envelope and pagination shapes. No real network calls, timers or randomness.
- **Independent tests**: no shared mutable state, no order dependency.
- **Synthetic data only**: fake names and emails, no real personal or medical data.

## What to Test First (highest risk)

1. **Auth and session** (`src/auth/`, `src/api/`)
   - A `401 TOKEN_EXPIRED` triggers exactly one refresh and one retry.
   - Refresh failure or `TOKEN_REVOKED` clears the session and redirects to `/login`.
   - The access token is never written to `localStorage` / `sessionStorage`.
2. **Route guards** (`src/routes/`)
   - Guest is redirected to `/login?redirect=<target>`.
   - A non-admin cannot see `/admin/*`; a logged-in user is redirected away from `/login`.
3. **Forms and error mapping**
   - `422 VALIDATION_FAILED` `errors[]` appear on the matching fields and are announced to assistive tech.
   - Client rules: password policy (8–64, lower, upper, digit, special), content length limits, image type and size (10 MB, at most 5 per question).
   - 2FA step: `TOTP_INVALID` and `CHALLENGE_EXPIRED` show the right message and recovery action.
4. **Lists and pagination**
   - Cursor lists append pages using `nextCursor` and stop when `hasMore` is false; offset lists render page controls from `totalPages`.
5. **Trust UI**
   - The Doctor Badge renders only when `verifiedDoctor` is `true`.
   - Notification badge shows the polled unread count.
6. **Utilities** (`src/utils/`): date conversion UTC → GMT+7, validators, formatters (pure functions, test edge cases).

## Running Tests (after setup)

```bash
pnpm test                       # run once, same as CI
pnpm test -- --watch            # watch mode while developing
pnpm test -- --coverage         # coverage report; aim for 80%+ on statements, functions and lines of the code you touch
```

Full pre-PR pipeline:
```bash
pnpm lint && pnpm build && pnpm test
```

## Best Practices

- Test edge cases and error paths, not just the happy path (empty list, network failure, 403, 409, 422).
- Test custom hooks through the components that use them, or with `renderHook` when they have their own logic.
- Test API integration with MSW against the contract in `openapi.yaml`; update handlers when the contract changes.
- Avoid snapshot tests for large trees; prefer explicit assertions.
- Check accessibility basics in component tests (labels, roles, focus after opening a modal).

## CI/CD Integration

CI (`.github/workflows/ci.yml`) runs on pushes and pull requests to `main` and `production`: install with `--frozen-lockfile`, `pnpm lint`, `pnpm build`. A PR cannot be merged while CI is red. There is no CD yet.
