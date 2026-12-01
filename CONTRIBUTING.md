# Contributing Guide

## Code of Conduct

Be respectful, professional, and constructive in all discussions, reviews, and issue threads. Keep feedback focused on the work, avoid personal attacks, and help create a welcoming environment for every team member.

## How to Report a Bug

Open an issue with the **Bug report** template (`.github/ISSUE_TEMPLATE`). Include a short description, steps to reproduce, expected and actual results, the page URL, browser and version (Chromium or Firefox), and screenshots or console errors if possible. Remove tokens and personal data from anything you paste.

## Local Development Setup

1. Install **Node.js 24** (the version CI uses; 20+ also works) and **pnpm**. The exact pnpm version is pinned in `package.json` (`packageManager`); `corepack enable` picks it up automatically.
2. From the `MediQ-Frontend` folder, install dependencies:
   ```bash
   pnpm install --frozen-lockfile
   ```
3. Start the development server:
   ```bash
   pnpm dev
   ```
4. To work against a real API, run the backend and its services (see `MediQ-Backend/CONTRIBUTING.md`) and make Vite proxy `/api/v1` and `/media` to it (when the proxy is added to `vite.config.ts`, document the target port there).
5. Before opening a PR, make sure both checks pass:
   ```bash
   pnpm lint
   pnpm build
   ```

## Branching Strategy & Git Workflow

This project is built by a team. We follow ADR-001 section 3.3.

### 1. Branch Hierarchy
- **`main`**: default integration branch. Direct commits are forbidden; changes arrive by PR only.
- **`production`**: stable, accepted releases. Updated only by a PR from `main`.
- **`ph5/<short-topic>`**: work branches created from `main` (for example `ph5/login-page`). Use `ph4/<short-topic>` for design-phase work and `fix/<short-topic>` for bug fixes.

### 2. Workflow Steps
1. **Sync with main**:
   ```bash
   git checkout main
   git pull origin main
   ```
2. **Create your branch**:
   ```bash
   git checkout -b ph5/<short-topic>
   ```
3. **Commit your work** following the commit convention below.
4. **Push and open a PR** targeting `main`.
5. **Release**: once `main` is validated, a release PR merges `main` into `production`.

---

## Commit Format (Scope-Based)

`<type>(<scope>): <short summary in imperative mood>`

### Allowed Types:
- `feat`: A new feature
- `fix`: A bug fix
- `refactor`: Code change that neither fixes a bug nor adds a feature
- `style`: Formatting or visual-only change that does not affect logic
- `perf`: Performance improvement
- `chore`: Dependencies, tooling, configuration, Docker, CI
- `docs`: Documentation only
- `test`: Adding or updating tests

### Common Scopes:
- **Features**: `auth`, `feed`, `content`, `comment`, `profile`, `verification`, `notification`, `search`, `admin`
- **Cross-cutting**: `router`, `layout`, `api`, `ui`, `hooks`, `styles`, `config`, `deps`, `docker`, `ci`

### Examples:
- `feat(auth): add 2FA code step to login`
- `fix(feed): stop duplicate items when loading the next cursor page`
- `chore(deps): update vite and oxlint`
- `style(ui): align button focus ring with design tokens`

Keep individual commits small, focused, and descriptive.

---

## Pull Request (PR) Convention

### 1. PR Title Format
`<type>(<scope>): <short description in imperative mood>`, for example `feat(admin): add verification queue page`.

### 2. PR Target Branch Rule
- Feature and fix PRs target **`main`**.
- Only release PRs from `main` target **`production`**.

### 3. PR Description
Use `.github/pull_request_template.md`: description, type of change, how it was tested, checklist, and `Closes #<issue>`. For UI changes add a before / after screenshot and name the wireframe (for example `WF-AUTH-04`) the page implements.

### 4. PR Guidelines & Review Policy
- **Atomic PRs**: one responsibility per PR (*một PR chỉ giải quyết một mục tiêu*).
- **Pre-flight**: `pnpm lint` and `pnpm build` pass locally. CI runs `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm build` and must be green before merge.
- **Lockfile**: commit `pnpm-lock.yaml` with any dependency change; never edit it by hand.
- **Contract**: if an API shape seems wrong, raise it against `openapi.yaml` in `MediQ-Docs` instead of working around it in the UI.
- **Review**: at least one peer approval before merging into `main`.
- **Merge Strategy**: **Squash and Merge** (or Rebase and Merge) to keep history linear.

---

## Code Style and Testing Requirements

- Follow the patterns in `agent-docs/code_conventions.md` and the layout in `FOLDER_STRUCTURE.md`.
- Use TypeScript strictly (no `any` without a reason), keep components small, put reusable code in the right folder.
- Keep UI accessible: semantic HTML, labels, keyboard support, visible focus.
- Never commit secrets, tokens or real personal data.
- Verify every UI change in the browser (Chromium and, for risky changes, Firefox) in addition to `pnpm build`.
- Tests: there is no test runner yet. When Vitest is added (see `agent-docs/testing.md`), changes must ship with tests and keep them passing.
