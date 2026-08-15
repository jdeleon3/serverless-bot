# cms-github

GitHub-authenticated content store on Cloudflare Workers + D1, built on `@serverless-bot/core`.

Real OAuth (state-verified, HMAC-signed session cookie) instead of hand-generated tokens — and an explicit `ADMIN_GITHUB_LOGINS` allowlist, since a successful GitHub login only proves identity, not that someone should be allowed to edit content.

Admin routes are a JSON API in v1, not an HTML dashboard — curl/Postman/a thin frontend of your own choosing. A built-in UI is a fast-follow.

## Setup

From the repo root:

```bash
npm install
```

### 1. Create a GitHub OAuth App

[github.com/settings/developers](https://github.com/settings/developers) → New OAuth App.

- **Homepage URL**: anything for now, e.g. `http://localhost:8787`.
- **Authorization callback URL**: must exactly match `http(s)://<your-worker>/auth/github/callback` — for local dev, `http://localhost:8787/auth/github/callback`.

Copy the generated Client ID and Client Secret.

### 2. Configure secrets

```bash
cp templates/cms-github/.dev.vars.example templates/cms-github/.dev.vars
```

Fill in `.dev.vars`:
- `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` — from the OAuth App.
- `SESSION_SECRET` — generate your own (e.g. `openssl rand -hex 32`). Signs the session cookie; treat it like a password.
- `ADMIN_GITHUB_LOGINS` — comma-separated GitHub usernames allowed into `/admin/*`. Logging in with GitHub and *not* being on this list gets a 403, not access.

### 3. Create the D1 database and apply migrations

```bash
cd templates/cms-github
npx wrangler d1 create cms-github-db
```

Copy the returned `database_id` into `wrangler.toml`, replacing `REPLACE_WITH_D1_DATABASE_ID`. Then:

```bash
npm run db:migrate:local
```

### 4. Run locally

```bash
npm run dev
```

- `GET /health` → `{"ok":true}`, no auth.
- `GET /auth/github/login` → redirects to GitHub.
- `GET /auth/github/callback` → GitHub redirects back here after consent; sets the session cookie, redirects to `/admin/content`.
- `GET /admin/*` → requires a session cookie **and** an allowlisted login. Unauthenticated visitors are redirected to `/auth/github/login`; authenticated-but-not-allowlisted visitors get 403.
  - `GET /admin/whoami` — returns the current session, useful for confirming login worked.
  - `GET /admin/content` — list all content (draft + published).
  - `POST /admin/content` — create: `{ "slug": "...", "title": "...", "body_md": "...", "status": "draft" | "published" }`.
  - `PUT /admin/content/:slug` — partial update (any subset of `title` / `body_md` / `status`).
  - `DELETE /admin/content/:slug`.
- `GET /api/content/:slug` → public, no auth, only ever returns `status = 'published'` rows.

### 5. Deploy

```bash
npx wrangler secret put GITHUB_CLIENT_ID
npx wrangler secret put GITHUB_CLIENT_SECRET
npx wrangler secret put SESSION_SECRET
npx wrangler secret put ADMIN_GITHUB_LOGINS
npm run db:migrate:remote
npm run deploy
```

Then update the OAuth App's callback URL to the deployed `https://<your-worker>.workers.dev/auth/github/callback`.

## What v1 does not do

- No HTML admin UI — the admin routes are a JSON API.
- No content versioning/revision history.
- Session is a signed cookie, not a server-side store — revoking a session before its TTL expires means rotating `SESSION_SECRET` (which invalidates every session, not just one).
