# serverless.bot — Cloudflare Workers + D1 Starter Boilerplate

Status: v1 complete 2026-08-15. All three presets (`bot-telegram`, `proxy-api`, `cms-github`) and `packages/cli` (`create-serverless-bot`) built and verified. Not verified: `wrangler d1 create` and `--deploy` against a real Cloudflare account — this environment has no Cloudflare auth (see Verification).

## Context

A trend-digest entry flagged three unrelated solo-built GitHub repos that landed within 48 hours, all converging on the same stack — Cloudflare Workers + D1 — for zero-cost serverless bots/tools:

- [`tg-feedback-bot`](https://github.com/ruguevara/tg-feedback-bot) — Telegram feedback inbox, Python Workers, webhook + numeric-admin-ID auth, D1-backed.
- [`serverless-github-cms`](https://github.com/DupeSoft/serverless-github-cms) — GitHub OAuth admin CMS, D1 content store, deployed via Cloudflare's dashboard "Deploy to Cloudflare" flow.
- [`web_search`](https://github.com/Ciahshi/web_search) — single-file API-key-gated proxy to Serper.dev, no D1.

The digest's "build this" suggestion is a reusable starter template/CLI that packages these three patterns (bot / CMS / proxy) into one boilerplate with auth, a DB schema, and one-command deploy.

Pulled from reading the three repos directly (not just the digest summary): they differ meaningfully in auth model and polish. `tg-feedback-bot` is the most rigorous (explicit secret-handling docs, `uv`, GitHub template-repo flow, single-admin allowlist). `serverless-github-cms` is GUI-click-driven with rough edges (three ambiguously-named "random" secrets, manual PowerShell string generation, video hosted on a non-standard site). `web_search` is a minimal single-file toy. The boilerplate should standardize the good parts (secret hygiene, D1 + Wrangler conventions) and fix the rough ones (proper OAuth session handling instead of ad-hoc tokens, multi-admin support, generalized proxy config instead of Serper-specific).

User decisions locked in for this design:
- **Deliverable shape**: shared core package + thin template repos, plus a CLI that scaffolds from them (not template repos alone — avoids duplicated fixes across repos).
- **Language**: TypeScript (standard Workers runtime, best D1/Wrangler tooling, matches 2 of 3 reference repos).
- **V1 scope**: all three presets — bot, cms, proxy. Building order: bot-telegram first (highest value — it's the digest headline, and exercises both webhook-secret and admin-allowlist auth without OAuth's added complexity), then cms-github and proxy-api once `core` is verified against it.

## Architecture

npm workspaces monorepo (substituted for the originally-planned pnpm workspace — pnpm isn't installed in this environment; npm 11 handles workspaces natively with no behavior difference for this project):

```
serverless.bot/
  packages/
    core/                     # @serverless-bot/core
      src/
        auth/
          telegram-webhook.ts   # validates X-Telegram-Bot-Api-Secret-Token (constant-time compare)
          telegram-admin.ts     # allowlist check against ADMIN_TELEGRAM_IDS (comma-separated, multi-admin)
          github-oauth.ts       # login/callback handlers + requireGithubSession middleware — CSRF state cookie, signed session cookie (HMAC via SESSION_SECRET)
          github-admin.ts       # allowlist check against ADMIN_GITHUB_LOGINS — separate from authentication, mirrors telegram-admin.ts
          api-key.ts            # header-based API key check, supports comma-separated key rotation
        env/
          define-env.ts         # zod schema wrapper — validates required bindings/secrets at request start, fails fast with a clear error instead of an undefined deep in a handler
        http/
          responses.ts          # small json()/error() helpers
        util/
          timing-safe-equal.ts  # shared constant-time string compare, used by telegram-webhook, api-key, and github-oauth's state/session checks
          base64url.ts          # session cookie payload encoding, Workers-native btoa/atob
      package.json
    cli/                      # create-serverless-bot. Plain ESM JS, no build step — no Workers-specific typing needs here, so a TS compile step would be pure overhead.
      src/
        index.js                 # entry point, arg parsing, orchestrates the rest
        prompts.js                # @clack/prompts flow: pick preset, project name, collect secret values
        scaffold.js                # copy templates/<preset> -> ./<project-name>; vendors packages/core/src into <project>/src/core (core isn't published — see below) and rewrites the import, package.json name, and wrangler.toml name accordingly; also makes tsconfig.json's "extends" self-contained (see Verification — this was a real bug)
        wrangler-setup.js           # `wrangler d1 create`, inject database_id into wrangler.toml, `wrangler d1 migrations apply --local`
        deploy.js                    # --deploy flag: `wrangler secret put` per collected secret, then `wrangler deploy`, parses the deployed *.workers.dev URL
        exec.js                       # spawnSync wrapper — shell:true on Windows, npm.cmd/npx.cmd fail with EINVAL otherwise (see Verification)
        next-steps.js                  # preset-specific post-deploy instructions (setWebhook curl, GitHub OAuth callback reminder, etc.)
      package.json
  templates/
    bot-telegram/
      src/index.ts             # Hono app: POST /webhook (telegram-webhook auth) + admin callback_query actions
      migrations/0001_init.sql # messages(id, telegram_user_id, chat_id, text, status, created_at, resolved_reply_url)
      wrangler.toml
      .dev.vars.example        # TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, ADMIN_TELEGRAM_IDS
      README.md
    cms-github/
      src/index.ts             # Hono app: /auth/github/login, /auth/github/callback, /admin/* (session + allowlist protected), /api/content/:slug (public read)
      migrations/0001_init.sql # content(id, slug, title, body_md, status, updated_at) — no sessions table, stateless signed-cookie sessions instead
      wrangler.toml
      .dev.vars.example        # GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, SESSION_SECRET, ADMIN_GITHUB_LOGINS
      README.md
    proxy-api/
      src/index.ts             # Hono app: GET / proxies to UPSTREAM_API_URL, gated by api-key middleware
      wrangler.toml
      .dev.vars.example        # API_KEY (caller-facing), UPSTREAM_API_URL, UPSTREAM_API_KEY
      README.md
  package.json
```

**Framework**: Hono for all templates — the de facto router for Workers, has first-class D1 helpers, and lets each auth strategy be a composable middleware.

**Migrations**: use Wrangler's built-in `d1 migrations` feature rather than inventing a custom runner — `core` only ships typed query helpers, not a migration engine.

**One-command deploy** (the digest's explicit ask, deferred until the CLI is built): `create-serverless-bot <preset> --deploy` will run the full chain — scaffold → `wrangler d1 create` → inject binding → apply migrations → collect secrets → `wrangler secret put` × N → `wrangler deploy` → print preset-specific next steps (e.g. bot preset prints the ready-to-run `setWebhook` curl command with the deployed URL and secret already filled in). Until the CLI exists, each template's README documents the equivalent manual steps.

## Non-goals for v1 (explicit, to keep scope tight)

- No hosted dashboard/SaaS layer — pure local scaffolding tool.
- Cloudflare-only, no multi-cloud abstraction.
- No generated test suites per template beyond a `wrangler dev` smoke check.
- `@serverless-bot/core` is vendored into each scaffolded project by the CLI (copied to `<project>/src/core/`) rather than depended on as an npm package — this superseded the originally-planned "publish to npm first" approach. Inside this monorepo, templates still consume it via workspace linking (`"@serverless-bot/core": "*"`).

## Verification

- `core` typechecks clean (`tsc --noEmit`) and each template builds against it via the local workspace link. ✅
- `wrangler dev` against `bot-telegram`: `/health` responds, `/webhook` rejects a request missing the `X-Telegram-Bot-Api-Secret-Token` header, and the D1 migration applies cleanly. ✅
- `wrangler dev` against `proxy-api`: `/health` responds, `/` rejects a missing/wrong `X-API-Key`, a valid key forwards the query string to a real upstream (tested against `httpbin.org`) with `UPSTREAM_API_KEY` attached as `Authorization: Bearer`, and the caller's own key never reaches the upstream. Comma-separated key rotation confirmed — both an old and new key validate simultaneously. ✅
- `wrangler dev` against `cms-github`: `/health` responds; `/auth/github/login` redirects to GitHub with the correct `client_id`/`redirect_uri`/`state` and sets the CSRF state cookie; `/auth/github/callback` rejects a missing or mismatched state with 400. `requireGithubSession`'s full decision matrix verified — no cookie, a garbage cookie, and an expired-but-correctly-signed cookie all redirect to login (no crash on malformed input); a validly-signed session for a login *not* on `ADMIN_GITHUB_LOGINS` gets 403; an allowlisted login gets through. Content CRUD verified end-to-end: draft creation, drafts invisible on the public `/api/content/:slug` route, publish via partial `PUT`, published content visible publicly, duplicate-slug 409, delete + idempotent re-delete 404. ✅ **Not verified**: the actual GitHub consent-screen + code exchange, since that requires a real OAuth App and a browser login — everything downstream of a successful callback was tested by minting a session cookie with the same HMAC scheme the worker itself uses, isolating our code from GitHub's actual availability/behavior. Recommend a manual once-over against a real GitHub OAuth App before relying on this in production.
- CLI (`create-serverless-bot`) scaffolded all three presets and ran `npm install` successfully; typechecked clean standalone (outside the monorepo, own `tsconfig.json`/`tsconfig.base.json` copy, no workspace context). Full request-level `wrangler dev` smoke test on the scaffolded, vendored output for `proxy-api` and `bot-telegram` — identical behavior to the monorepo originals (auth rejection, D1 writes, upstream forwarding). **Not verified**: `wrangler d1 create` and `--deploy`, since both require a real Cloudflare account (`wrangler login`) that isn't available in this environment (confirmed via `wrangler whoami`: not authenticated). Recommend a manual run of `--deploy` against a scratch Cloudflare account before trusting it against anything real.
- Three real bugs were caught and fixed during CLI verification, not hypothesized in advance:
  1. **Stale `@cloudflare/workers-types` range.** `^4.20241004.0` conflicted with `wrangler@^4.0.0`'s current resolution (4.123.0), which peer-wants `^5.x`. A workspace-root `npm install` masked it; a fresh standalone `npm install` (what every real user of the CLI's output does) hit it immediately. Fixed by bumping to `^5.0.0` in `core` and all three templates.
  2. **`spawnSync("npm.cmd", ...)` → `EINVAL` on Windows.** Direct `.cmd` invocation without a shell is unreliable on Windows; fixed with `shell: true` in `exec.js` instead of manually appending `.cmd`.
  3. **Scaffolded `tsconfig.json` pointed outside the project.** Templates' `"extends": "../../tsconfig.base.json"` only resolves inside this monorepo; outside it, `tsc` silently fell back to ES5-with-no-lib defaults on the missing file instead of erroring, cascading into hundreds of unrelated-looking type errors. Fixed by copying `tsconfig.base.json` into the scaffolded project and rewriting `extends` to a local relative path.

## Preset feature scope (bot-telegram v1)

Matches the reference bot's core loop — inbound message → admin review → resolve/dismiss — without its "attach a destination URL to a resolved reply" extra, which is deferred:

- `POST /webhook`: Telegram sends all updates here, gated by `telegram-webhook` auth (secret header, constant-time compare).
- Inbound text message from a non-admin: insert into D1 `messages` (`status = 'pending'`), notify every ID in `ADMIN_TELEGRAM_IDS` via `sendMessage` with inline `Resolve`/`Dismiss` buttons carrying the row id as `callback_data`.
- `callback_query` from an admin (checked via `telegram-admin` allowlist): update the row's `status`, `answerCallbackQuery` to acknowledge, edit the admin's message to reflect the new status.
- `GET /health`: unauthenticated liveness check, used for the `wrangler dev` smoke test.
- `resolved_reply_url` stays in the schema for the deferred "attach a link on resolve" feature — not written by v1 code.

## Preset feature scope (proxy-api v1)

Generalizes the reference proxy beyond one hardcoded provider (Serper.dev) to any keyed JSON upstream:

- `GET /`: gated by `apiKeyAuth` (caller header, default `X-API-Key`, comma-separated `API_KEY` env for rotation); forwards the request's query string unchanged to `UPSTREAM_API_URL` with `Authorization: Bearer <UPSTREAM_API_KEY>` attached, returning the upstream response body and status as-is.
- `GET /health`: unauthenticated liveness check.
- No D1, no caching, no rate limiting — one upstream per deployed worker. If the upstream needs a different auth header/scheme than bearer, that's a one-line edit in `src/index.ts`, not a config option — not worth the abstraction for a single call site.

## Preset feature scope (cms-github v1)

Fixes the reference CMS's biggest gap directly: it never distinguished *authenticated* (any GitHub login) from *authorized* (should this login be able to edit content). This template adds `ADMIN_GITHUB_LOGINS` — an explicit allowlist, checked separately from the session cookie's validity, same pattern as `bot-telegram`'s `ADMIN_TELEGRAM_IDS`.

- `GET /auth/github/login` → CSRF `state` cookie + redirect to GitHub's authorize screen.
- `GET /auth/github/callback` → verifies `state`, exchanges the code, fetches the GitHub login, sets an HMAC-signed session cookie (`SESSION_SECRET`). Does not check the allowlist — any GitHub user can authenticate, establishing *who* they are.
- `GET /admin/*` → `requireGithubSession` checks the session cookie **and** the allowlist; only an admin's requests reach the route handlers. JSON API, not an HTML dashboard, in v1: `GET /admin/whoami`, `GET/POST /admin/content`, `PUT/DELETE /admin/content/:slug`.
- `GET /api/content/:slug` → public, no auth, only ever returns `status = 'published'` rows — drafts are invisible outside `/admin`.
- Session is a signed cookie, not a server-side store — no `sessions` table, matching the original plan. Revoking one session early isn't possible without rotating `SESSION_SECRET` for everyone; acceptable for v1, documented as a known limitation in the template's README.
