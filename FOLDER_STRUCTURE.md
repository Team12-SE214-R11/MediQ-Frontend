# Folder Structure - MediQ Frontend

This project is the Vite + React 19 + TypeScript single-page app for **MediQ**, located in `MediQ-Frontend`.

## Current Layout (what exists today)

- `.github/` - CI workflow (`ci.yml`: lint, build), Dependabot, PR and issue templates.
- `public/` - Static files served as-is by Vite.
- `src/` - Application source.
  - `src/assets/` - Starter images (`hero.png`, `react.svg`, `vite.svg`); replace with real assets.
  - `src/App.tsx`, `src/main.tsx` - Root component and entry point.
  - `src/App.css`, `src/index.css` - Starter styles.
- `index.html` - Vite entry HTML.
- `vite.config.ts` - Vite configuration (React plugin).
- `tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json` - TypeScript project references.
- `.oxlintrc.json` - `oxlint` rules.
- `Dockerfile` - Build with Node 24 + pnpm, serve `dist/` with Nginx.
- `nginx.conf` - Container Nginx config with SPA fallback (`try_files … /index.html`).
- `package.json`, `pnpm-lock.yaml` - Dependencies and scripts (`dev`, `build`, `lint`, `preview`).
- `AGENTS.md`, `CONTRIBUTING.md`, `FOLDER_STRUCTURE.md`, `agent-docs/` - Contributor and agent documentation.

## Target Layout (built in Phase 5)

Source: `MediQ-Docs/Architecture-And-Database-Design/02-Component-Diagram/Component-Diagram.md` section 3.

```text
src/
├── api/            # OpenAPI-generated types, fetch client, 401 → refresh → retry, error mapping
├── auth/           # AuthContext (access token in memory), login / logout / refresh, session state
├── routes/         # React Router tree, PublicRoute, AuthGuard, RoleGuard
├── layouts/        # AuthLayout, AppLayout, AdminLayout
├── pages/          # One folder per feature group
│   ├── auth/            # Register, verify email, login, 2FA, Passkey, forgot / reset password (WF-AUTH)
│   ├── feed/            # Home feed, tag feed, tags (WF-FEED, WF-TAGS)
│   ├── content/         # Question and Article create / edit / detail, comments (WF-SOC)
│   ├── profile/         # Profile, edit, security settings, delete account (WF-USR)
│   ├── verification/    # Doctor verification submit and status (WF-DV)
│   ├── notification/    # Notification list (WF-NTF)
│   ├── search/          # Global search (WF-SEARCH)
│   └── admin/           # Dashboard, verifications, reports, accounts, tags, audit logs (WF-ADM)
├── components/     # Shared Design System components (buttons, inputs, modal, badge, pagination, ...)
├── hooks/          # Hooks wrapping TanStack Query (useQuestions, useUnreadCount polling, ...)
├── utils/          # Pure helpers (date formatting to GMT+7, validators, image checks)
├── styles/         # Design tokens and global styles
├── assets/         # Static images and icons
├── App.tsx         # Root component (providers, router)
└── main.tsx        # Entry point
```

### Placement Rules
- Put a file in the **most specific folder that owns it**. A component used by one page lives next to that page; move it to `components/` when a second feature needs it.
- Pages compose components and hooks; they do not call `fetch` directly.
- `src/api/` is the only place that knows URLs and the generated types. Generated files are never edited by hand.
- Route paths and guards are defined only in `src/routes/`.
- Co-locate tests: `Thing.tsx` next to `Thing.test.tsx` (once a test runner is added).

### Route Groups

| Group | Guard | Examples |
| :--- | :--- | :--- |
| Public | `PublicRoute` (redirect away when logged in) | `/login`, `/login/2fa`, register, verify email, forgot / reset password |
| Authenticated | `AuthGuard` (Guest goes to `/login?redirect=<target>`) | feed, search, tags, questions, articles, profile, verification, notifications |
| Admin | `AuthGuard` + `RoleGuard` (`ADMIN`) | `/admin`, `/admin/verifications`, `/admin/reports`, `/admin/accounts`, `/admin/tags`, `/admin/audit-logs` |

## Where Things Come From

| Need | Look here |
| :--- | :--- |
| Screen layout and states | `MediQ-Docs/System-Analysis-And-Design/06-UX-UI-Design/03-Wireframes/` and `Screen-Inventory.md` |
| Navigation and route tree | `.../02-UX-Flow-And-Sitemap/Sitemap-Information-Architecture.md` |
| API paths and types | `MediQ-Docs/Architecture-And-Database-Design/04-API-Specification/openapi.yaml` |
| Error codes to handle | `MediQ-Backend/ERROR_CODES.md` |
