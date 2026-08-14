# serverless.bot — Cloudflare Workers + D1 Starter Boilerplate

Status: architecture approved 2026-08-14. Build order: `core` + `bot-telegram` first; `cms-github` and `proxy-api` follow once both are verified.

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
          github-oauth.ts       # OAuth code exchange + signed session cookie (HMAC via SESSION_SECRET) — added when cms-github is built
          api-key.ts            # header-based API key check, supports comma-separated key rotation — added when proxy-api is built
        env/
          define-env.ts         # zod schema wrapper — validates required bindings/secrets at request start, fails fast with a clear error instead of an undefined deep in a handler
        http/
          responses.ts          # small json()/error() helpers
      package.json
    cli/                      # create-serverless-bot — built after templates are verified
      src/
        index.ts                # entry point, arg parsing
        prompts.ts               # @clack/prompts flow: pick preset, project name, collect secret values
        scaffold.ts               # copy templates/<preset> -> ./<project-name>, string-replace project name
        wrangler-setup.ts          # `wrangler d1 create`, inject database_id into wrangler.toml, `wrangler d1 migrations apply --local`, write .dev.vars
        deploy.ts                   # --deploy flag: `wrangler deploy` + loop `wrangler secret put` for each collected secret
      package.json
  templates/
    bot-telegram/
      src/index.ts             # Hono app: POST /webhook (telegram-webhook auth) + admin callback_query actions
      migrations/0001_init.sql # messages(id, telegram_user_id, chat_id, text, status, created_at, resolved_reply_url)
      wrangler.toml
      .dev.vars.example        # TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, ADMIN_TELEGRAM_IDS
      README.md
    cms-github/                # not yet built
      src/index.ts             # Hono app: /auth/github/login, /auth/github/callback, /admin/* (session-protected), /api/content/:slug (public read)
      migrations/0001_init.sql # content(id, slug, title, body_md, status, updated_at) — no sessions table, stateless signed-cookie sessions instead
      wrangler.toml
      .dev.vars.example        # GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, SESSION_SECRET
      README.md
    proxy-api/                 # not yet built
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
- `@serverless-bot/core` consumed via workspace linking during development; publishing to npm with a pinned semver is a prerequisite before templates can be used standalone outside the monorepo.

## Verification

- `core` typechecks clean (`tsc --noEmit`) and `bot-telegram` builds against it via the local workspace link.
- `wrangler dev` against `bot-telegram`: `/health` responds, `/webhook` rejects a request missing the `X-Telegram-Bot-Api-Secret-Token` header, and the D1 migration applies cleanly.
- Once verified, repeat the same pattern for `cms-github` (OAuth flow round-trips a signed session cookie against a throwaway GitHub OAuth App) and `proxy-api` (simplest — good CLI scaffold smoke test once the CLI is built).
- `--deploy` flag (CLI, later): dry-run against a scratch Cloudflare account before trusting it against anything real, since it calls `wrangler deploy` and `wrangler secret put` directly.

## Preset feature scope (bot-telegram v1)

Matches the reference bot's core loop — inbound message → admin review → resolve/dismiss — without its "attach a destination URL to a resolved reply" extra, which is deferred:

- `POST /webhook`: Telegram sends all updates here, gated by `telegram-webhook` auth (secret header, constant-time compare).
- Inbound text message from a non-admin: insert into D1 `messages` (`status = 'pending'`), notify every ID in `ADMIN_TELEGRAM_IDS` via `sendMessage` with inline `Resolve`/`Dismiss` buttons carrying the row id as `callback_data`.
- `callback_query` from an admin (checked via `telegram-admin` allowlist): update the row's `status`, `answerCallbackQuery` to acknowledge, edit the admin's message to reflect the new status.
- `GET /health`: unauthenticated liveness check, used for the `wrangler dev` smoke test.
- `resolved_reply_url` stays in the schema for the deferred "attach a link on resolve" feature — not written by v1 code.
