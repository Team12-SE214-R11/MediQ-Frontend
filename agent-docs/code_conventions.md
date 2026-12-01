# Code Conventions

This project uses React 19, TypeScript, Vite and oxlint. Layout rules are in [FOLDER_STRUCTURE.md](../FOLDER_STRUCTURE.md).

## General Rules

- Use function components and hooks. No class components.
- Keep code small, readable and easy to scan.
- Put each feature in the most specific folder that owns it.
- Check the nearest existing file before adding a new one; extend the file that owns the behaviour instead of adding wrappers.
- Match what the repository already uses for styling and libraries. Add a new dependency only when a task needs it, and commit the updated `pnpm-lock.yaml`.

## React Rules

- One responsibility per component. Page-level composition goes in `src/pages/`, reusable UI in `src/components/`.
- Pages do not call `fetch`. Data access goes through hooks in `src/hooks/`, which use the API client in `src/api/`.
- Use `src/auth/` (`AuthContext`) only for session state. Do not add a context for state that one page or a parent-child pair can pass through props.
- Follow the rules of hooks (enforced by oxlint as an error). Do not call hooks conditionally.
- Components files export components only (`react/only-export-components`); move constants and helpers to a separate file.
- Keep lists keyed by a stable id (the API `id`), never by index when items can reorder.
- Derive values during render instead of copying props into state. Use `useEffect` only to sync with external systems.

## TypeScript Rules

- Type component props explicitly. Prefer `type` for props and local shapes; use `interface` only when you need declaration merging.
- Avoid `any`. If a value is truly unknown, use `unknown` and narrow it.
- Do not use type assertions (`as`) to silence the compiler; fix the data shape.
- Use the types generated from `openapi.yaml` for API data. Do not hand-write copies of response types.
- Keep unions small and meaningful. Mirror backend enums exactly: roles `NORMAL_USER | VERIFIED_DOCTOR | ADMIN`, account status `ACTIVE | SUSPENDED | DELETED`, and so on, as defined in the SRS and the contract.
- Dates from the API are ISO 8601 UTC strings. Convert only at the display edge, in `src/utils/`.

## API Client & Error Handling

- All requests go through `src/api/`; base path `/api/v1` (same origin).
- Attach the access token from `AuthContext` in the `Authorization: Bearer` header; send cookies for the refresh endpoints.
- On `401 TOKEN_EXPIRED`: call `POST /auth/refresh` once, retry the original request once. On failure or `TOKEN_REVOKED`: clear the session and navigate to `/login`.
- Parse the error envelope `{ status, code, message, errors?, details?, timestamp }` into one typed `ApiError`. Branch on `code`, show `message` to the user, and map `errors[]` (`field`, `code`, `message`) to form fields. See `MediQ-Backend/ERROR_CODES.md`.
- Lists: offset responses `{ items, page, size, totalItems, totalPages }` and cursor responses `{ items, size, nextCursor, hasMore }`. Page size is at most 20. Pass `nextCursor` back unchanged; never parse or build cursors.
- Notification badge: poll `GET /notifications/unread-count` every 30–60 s with TanStack Query `refetchInterval`; pause when the tab is hidden.

## Styling Rules

- Use the design tokens from `src/styles/` (colour, spacing, type scale). Do not hard-code colours or font sizes in components.
- Keep class lists or style rules readable; extract a component when a pattern repeats.
- Global styles stay in `src/styles/` or `src/index.css`.
- Support the layouts in the wireframes at desktop and tablet widths, and do not break at narrow widths.
- Aim for WCAG AA contrast, including the Doctor Badge, error and warning states.

## Naming Rules

- PascalCase for components and their files (`QuestionCard.tsx`).
- camelCase for variables, functions, hooks and utility files; hooks start with `use` (`useUnreadCount.ts`).
- Page components end with `Page` (`LoginPage.tsx`); layouts end with `Layout`; route guards end with `Guard` or `Route`.
- Constants are `UPPER_SNAKE_CASE`.
- Use feature-oriented names, not `data`, `info`, `stuff`, `handle1`.
- Vietnamese for user-facing text; English for identifiers and comments.

## Accessibility Rules

- Use semantic HTML first (`button`, `a`, `label`, `nav`, `main`, headings in order).
- Every input has a visible label and an error message linked with `aria-describedby`.
- Every `button` has an explicit `type`; every image has meaningful `alt` text (or `alt=""` when decorative).
- Everything interactive works with the keyboard; keep visible focus styles; trap and restore focus in modals.
- Do not rely on colour alone to convey state (badge, vote, error).
- Announce async results (saved, error) with an `aria-live` region.

## Security & Privacy Rules

- Never store the access token or any personal data in `localStorage` or `sessionStorage`. A per-user convenience such as a remembered filter is fine.
- Never log tokens, passwords, TOTP codes, license images or personal data to the console. Remove debug logging before committing.
- Never use `dangerouslySetInnerHTML` with user-provided content.
- Validate on the client for fast feedback (length, format, image type and size), but always handle the server's `422 VALIDATION_FAILED` as the final word.
- Show the Doctor Badge only from the API field `verifiedDoctor`.
- Use synthetic data in mocks, stories and tests.

## Working Rules

- Run `pnpm lint` and `pnpm build` before every PR; CI runs the same.
- Keep changes consistent with the current structure; do not reorganise unrelated files in a feature PR.
- Comment the **why** (a rule id such as `BR-05`, a browser quirk), not the what.

## When to Read This File

Read it before changes that affect component structure, typing, styling, API access or shared architecture.
