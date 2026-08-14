# serverless.bot

Cloudflare Workers + D1 starter boilerplate: a shared auth/env core package, a CLI scaffolder (planned), and ready-made templates for common serverless patterns — Telegram-style bots, GitHub-authenticated CMS, API proxies.

Full design and rationale: [`docs/DESIGN.md`](docs/DESIGN.md).

## Status

- ✅ `packages/core` — Telegram webhook + admin-allowlist auth, API-key auth, env validation, response helpers.
- ✅ `templates/bot-telegram` — Telegram feedback inbox, verified end-to-end against local D1 + `wrangler dev`.
- ✅ `templates/proxy-api` — API-key-gated upstream proxy, verified end-to-end (auth rejection, query forwarding, key rotation) against a real upstream.
- ⏳ `templates/cms-github` (and `core`'s `github-oauth` module) — not yet built.
- ⏳ `packages/cli` (`create-serverless-bot`) — not yet built.

## Layout

```
packages/core/          @serverless-bot/core — shared auth middleware, env validation
templates/bot-telegram/ Telegram feedback bot (see its README for setup)
templates/proxy-api/    API-key-gated upstream proxy (see its README for setup)
docs/DESIGN.md           architecture, decisions, non-goals
```

## Requirements

- Node.js 22+
- npm (workspaces; this repo doesn't use pnpm despite `docs/DESIGN.md`'s original plan — pnpm isn't installed in the dev environment)
- A Cloudflare account with Workers + D1 enabled, for deploying any template

## Getting started

```bash
npm install
npm run typecheck
```

Then follow the setup steps in a given template's own README, e.g. [`templates/bot-telegram/README.md`](templates/bot-telegram/README.md).
