# AGENTS.md

## WHY

This repository is the frontend web application for **MediQ** — a medical Q&A social network (*mạng xã hội Hỏi & Đáp Y tế*) built for the SE214 course (Team 12). Requirements and design live in the `MediQ-Docs` repository (SRS, ADR-001, Component Diagram, wireframes, OpenAPI contract).

> **Core Mission:** Normal users ask medical questions and read articles; **Verified Doctors** answer and publish articles with a trusted **Doctor Badge**; **Admins** verify doctors and moderate reported content.

### Core Goals:
- **Clear, Trustworthy Reading Experience (*Trải nghiệm đọc rõ ràng, đáng tin*)**: Feed, Question and Article pages, Comments, Votes, Bookmarks, Tags, global search, with the Doctor Badge always visible and unambiguous.
- **Safe Authentication UX (*Xác thực an toàn*)**: Register, email verification, login with password, 2FA TOTP or Passkey (WebAuthn), password reset, session handling that never exposes tokens.
- **Doctor Verification Flow (*Xác minh bác sĩ*)**: Submit license documents, track status, resubmit; Admin review screens.
- **Admin & Moderation Tools (*Quản trị & Kiểm duyệt*)**: Dashboard, verification queue, reports, accounts, tags, audit log, restricted to `ADMIN`.
- **Accessible & Usable**: Targets users with basic to intermediate web skills (SRS 2.3); every error says what happened and what to do (NFR-08.2); works on Chromium and Firefox.
- **Privacy**: No tokens or personal data in `localStorage`, URLs or the console; role-aware UI that matches backend authorization.

---

## Tech Stack

Decided in `MediQ-Docs/Architecture-And-Database-Design/01-Architecture/ADR-001-Tech-Stack.md`.

- **Package Manager**: `pnpm` (pinned in `package.json` as `packageManager`; use the exact version, CI uses the same).
- **Runtime & UI**: React 19 with TypeScript, function components only.
- **Build Tool**: Vite 8 (`@vitejs/plugin-react`).
- **Linting**: `oxlint` configured in `.oxlintrc.json` (hooks rules and `only-export-components`).
- **Deployment**: static files served by a small Nginx container (`nginx.conf`, SPA fallback to `index.html`); the production gateway Nginx in `MediQ-Backend` routes `/` to it and `/api/v1` to the backend.

**Planned for Phase 5** (decided in the design docs, not yet in `package.json`; add them when you build the feature that needs them):
- **Routing**: React Router (route tree with `PublicRoute`, `AuthGuard`, `RoleGuard`).
- **Server state**: TanStack Query (cache, mutations, polling for notifications every 30–60 s).
- **API client**: types generated from `openapi.yaml` with `openapi-typescript` (contract-first, ADR #21).
- **UI**: the Phase 3 Design System (tokens + 15 components). The UI library / styling tool is chosen by the team when coding starts, so follow what the repo already uses.

> **Current state**: the repository is still the Vite starter (`App.tsx`, `main.tsx`, default CSS and assets). Build the structure in `FOLDER_STRUCTURE.md` as features arrive.

---

## WHAT

33 screens in 9 groups (Screen Inventory): AUTH 6, USR 5, SOC 7, FEED 2, SEARCH 1, TAGS 1, DV 2, NTF 1, ADM 8. Wireframes are in `MediQ-Docs/System-Analysis-And-Design/06-UX-UI-Design/03-Wireframes/`.

### 1. Authentication (`WF-AUTH-01..06`)
- Register, verify email, login, 2FA TOTP step (`challengeToken`, 5 min), Passkey login, forgot / reset password.
- Guests may only see these screens; any other URL redirects to `/login?redirect=<target>`.

### 2. Content & Social (`WF-FEED`, `WF-SOC-01..07`, `WF-SEARCH`, `WF-TAGS`)
- Feed of questions and articles with cursor pagination, tag filter, global search (offset pagination).
- Create / edit Question (up to 5 images) and Article (Verified Doctor only, with revision history), comments and replies, upvote / downvote, bookmark, report.
- Image upload with preview, size and type checks before sending.

### 3. User Management (`WF-USR-01..05`)
- Profile, edit profile and avatar, security settings (change password, 2FA, Passkeys), delete account, doctor profile visibility toggle.

### 4. Doctor Verification (`WF-DV-01..02`)
- Submit and resubmit license documents, view status and history.

### 5. Notifications (`WF-NTF-01`)
- Notification list plus an unread badge refreshed by polling `GET /api/v1/notifications/unread-count`. No WebSocket.

### 6. Administration (`WF-ADM-01..08`)
- Dashboard, verification queue and detail, reports and resolution (cascade delete), account suspend / unsuspend, tag management, audit log. Admin routes are `ADMIN` only, and Admin cannot use content features (BR-03).

---

## HOW

### 1. Architectural Guidelines & Source Layout
Organise `src/` as described in `FOLDER_STRUCTURE.md`:

- `src/api/`: generated client, fetch wrapper, 401 → refresh → retry handling, error mapping.
- `src/auth/`: `AuthContext` (access token in memory), login / logout / refresh, route guards.
- `src/routes/`: route tree, `PublicRoute`, `AuthGuard`, `RoleGuard`.
- `src/layouts/`: `AuthLayout`, `AppLayout`, `AdminLayout`.
- `src/pages/`: one folder per feature group (`auth`, `feed`, `content`, `profile`, `verification`, `notification`, `search`, `admin`).
- `src/components/`: shared Design System components.
- `src/hooks/`: hooks wrapping TanStack Query (`useQuestions`, `useUnreadCount`, ...).
- `src/styles/`: design tokens and global styles.

Data flow: **Page → custom hook → TanStack Query → API client → backend**. Pages never call `fetch` directly.

### 2. UI & Medical-Content Design Principles
- **Clarity over decoration**: readable type, strong hierarchy, enough contrast (aim for WCAG AA).
- **Doctor Badge is a trust signal**: show it only when the API says `verifiedDoctor: true`; never infer it on the client, never fake it in mock data that reaches production code.
- **Medical disclaimer**: content is community information, not a diagnosis; keep the disclaimer pattern from the wireframes where specified.
- **Explicit states**: every screen handles loading, empty, error and success. Distinguish "no data yet" from "failed to load".
- **Helpful errors (NFR-08.2)**: show the backend `message`, and map field errors from `errors[]` to the matching inputs. Branch on `code`, never on message text. Codes are listed in `MediQ-Backend/ERROR_CODES.md`.
- **Time**: the API sends UTC ISO 8601 strings; format them to GMT+7 for display (ADR #9).

### 3. Security & Privacy Constraints
- **Tokens**: the access token lives **in memory only** (`AuthContext`), never in `localStorage` / `sessionStorage`. The refresh token is an `HttpOnly` cookie the browser sends; JavaScript never reads it.
- **On `401 TOKEN_EXPIRED`**: call `POST /auth/refresh` once, then retry the request. If it fails, or on `TOKEN_REVOKED`, clear the session and go to `/login`.
- **Role guards are UX, not security**: the backend enforces permissions. Still hide actions the user cannot perform (`NORMAL_USER`, `VERIFIED_DOCTOR`, `ADMIN`).
- **No secrets or personal data in the console**, URLs, or the repository. Never log tokens, passwords, TOTP codes or license images.
- **Render user content safely**: no `dangerouslySetInnerHTML` with user text; sanitise if rich text is ever introduced.
- **Environment**: the app calls the same-origin `/api/v1` and `/media`. No API keys in the frontend bundle.
- **Synthetic data only** in mocks and docs.

### 4. Git Workflow, Commits, and PRs
- **Branch Hierarchy**:
  - `main`: default integration branch. Direct commits are forbidden; changes arrive by PR with green CI and at least one review.
  - `production`: stable, accepted releases. Updated only by a PR from `main`.
  - `ph5/<short-topic>` (or `ph4/<short-topic>` for design work): work branches created from `main`.
- **Commit Format (Scope-based)**: `<type>(<scope>): <short description in imperative mood>`, for example `feat(auth): add 2FA code step`.
- **Pull Request**: same `<type>(<scope>): <description>` title, target `main`, link the issue with `Closes #<issue>`, follow `.github/pull_request_template.md`.

### 5. Verification Commands
Before completing any task, run and verify (this is what CI runs):
```bash
pnpm install --frozen-lockfile
pnpm lint
pnpm build        # tsc -b && vite build
```
`pnpm dev` starts the dev server. There is no `pnpm test` yet (see `agent-docs/testing.md`).

---

## Progressive Disclosure

Read further documentation only when relevant to your current subtask:
- `FOLDER_STRUCTURE.md`: Current and target folder layout.
- `agent-docs/code_conventions.md`: Typing, component, hook, styling, API-client and accessibility rules.
- `agent-docs/testing.md`: Testing plan and rules (Vitest is planned, not yet installed).
- `CONTRIBUTING.md`: Setup, branching, commit and PR rules.
- `MediQ-Backend/ERROR_CODES.md`: Error envelope and codes to handle in the UI.
- `MediQ-Docs`: wireframes (`06-UX-UI-Design`), Sitemap, Screen Inventory, OpenAPI (`04-API-Specification`).
