# serverless.bot

Cloudflare Workers + D1 starter boilerplate: a shared auth/env core package, a CLI scaffolder, and ready-made templates for common serverless patterns — Telegram-style bots, GitHub-authenticated CMS, API proxies.

Full design and rationale: [`docs/DESIGN.md`](docs/DESIGN.md).

## Status

v1 complete. All three presets and the CLI are built and verified.

- ✅ `packages/core` — Telegram webhook + admin-allowlist auth, GitHub OAuth + admin-allowlist auth, API-key auth, env validation, response helpers.
- ✅ `templates/bot-telegram` — Telegram feedback inbox, verified end-to-end against local D1 + `wrangler dev`.
- ✅ `templates/proxy-api` — API-key-gated upstream proxy, verified end-to-end (auth rejection, query forwarding, key rotation) against a real upstream.
- ✅ `templates/cms-github` — GitHub-authenticated content store, verified end-to-end (CSRF state, session/allowlist auth matrix, content CRUD, draft/publish visibility). The GitHub consent-screen + code exchange itself needs a real OAuth App and a manual once-over before production use.
- ✅ `packages/cli` (`create-serverless-bot`) — scaffolds a standalone project from any preset, vendoring `core` directly so the output doesn't depend on an (unpublished) npm package. Verified end-to-end for `proxy-api` and `bot-telegram`, including a real `wrangler dev` smoke test on the scaffolded output. `wrangler d1 create` and `--deploy` need a real Cloudflare account and weren't run here — see `docs/DESIGN.md`'s Verification section.

## Layout

```
packages/core/          @serverless-bot/core — shared auth middleware, env validation
packages/cli/           create-serverless-bot — scaffolds a standalone project from a preset
templates/bot-telegram/ Telegram feedback bot (see its README for setup)
templates/proxy-api/    API-key-gated upstream proxy (see its README for setup)
templates/cms-github/   GitHub-authenticated content store (see its README for setup)
docs/DESIGN.md           architecture, decisions, non-goals
```

## Requirements

- Node.js 22+
- npm (workspaces; this repo doesn't use pnpm despite `docs/DESIGN.md`'s original plan — pnpm isn't installed in the dev environment)
- A Cloudflare account with Workers + D1 enabled (`wrangler login`), for `wrangler d1 create` or deploying any template

## Getting started

Scaffold a new standalone project (recommended — works outside this repo):

```bash
cd packages/cli
node src/index.js
```

Or work directly in this monorepo:

```bash
npm install
npm run typecheck
```

Then follow the setup steps in a given template's own README, e.g. [`templates/bot-telegram/README.md`](templates/bot-telegram/README.md).
