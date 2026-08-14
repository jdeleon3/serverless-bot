# proxy-api

An API-key-gated proxy to any upstream JSON API, on Cloudflare Workers. Callers hit this worker with your own `API_KEY`; the worker forwards their query string upstream with your `UPSTREAM_API_KEY`, so the upstream credential never reaches the caller. No D1 — this is the simplest template.

## Setup

From the repo root:

```bash
npm install
```

### 1. Configure secrets

```bash
cp templates/proxy-api/.dev.vars.example templates/proxy-api/.dev.vars
```

Fill in `.dev.vars`:
- `API_KEY` — generate your own (e.g. `openssl rand -hex 32`), hand it to callers. Comma-separate multiple keys to rotate.
- `UPSTREAM_API_URL` — the upstream endpoint to proxy to.
- `UPSTREAM_API_KEY` — your upstream provider's key. Sent as `Authorization: Bearer <value>` by default — if the upstream expects a different header or scheme, edit that one line in `src/index.ts`.

### 2. Run locally

```bash
cd templates/proxy-api
npm run dev
```

- `GET /health` → `{"ok":true}`, no auth.
- `GET /?<query>` → requires the `X-API-Key` header; forwards `<query>` to `UPSTREAM_API_URL` and returns the upstream response as-is.

### 3. Deploy

```bash
npx wrangler secret put API_KEY
npx wrangler secret put UPSTREAM_API_URL
npx wrangler secret put UPSTREAM_API_KEY
npm run deploy
```

## What v1 does not do

- No caching or rate limiting — every request round-trips to the upstream.
- One upstream per deployed worker; proxying to multiple upstreams means deploying this template more than once.
