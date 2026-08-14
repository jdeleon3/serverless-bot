# bot-telegram

Telegram feedback inbox on Cloudflare Workers + D1, built on `@serverless-bot/core`.

Users message the bot in a private chat. Every admin in `ADMIN_TELEGRAM_IDS` gets notified with **Resolve** / **Dismiss** buttons. No web dashboard, no polling — Telegram pushes updates to `/webhook`.

## Setup

From the repo root (this template is part of the `serverless.bot` npm workspace):

```bash
npm install
```

### 1. Create a bot with BotFather

Message [@BotFather](https://t.me/BotFather), send `/newbot`, follow the prompts. Copy the token it gives you — treat it as a password.

### 2. Configure secrets

```bash
cp templates/bot-telegram/.dev.vars.example templates/bot-telegram/.dev.vars
```

Fill in `.dev.vars`:
- `TELEGRAM_BOT_TOKEN` — from BotFather.
- `TELEGRAM_WEBHOOK_SECRET` — generate your own, e.g. `openssl rand -hex 32`. Not the bot token.
- `ADMIN_TELEGRAM_IDS` — comma-separated numeric Telegram user IDs (not usernames). Verify each ID with a trusted method before entering it.

### 3. Create the D1 database and apply migrations

```bash
cd templates/bot-telegram
npx wrangler d1 create bot-telegram-db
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
- `POST /webhook` → requires the `X-Telegram-Bot-Api-Secret-Token` header; rejects with 401 otherwise.

### 5. Deploy and register the webhook

```bash
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
npx wrangler secret put ADMIN_TELEGRAM_IDS
npm run db:migrate:remote
npm run deploy
```

Then point Telegram at the deployed URL (replace both placeholders):

```bash
curl "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook?url=https://<your-worker>.workers.dev/webhook&secret_token=<TELEGRAM_WEBHOOK_SECRET>"
```

## What v1 does not do

- No reply-to-user flow and no `resolved_reply_url` write path yet — the column exists in the schema for a fast-follow, but resolving/dismissing today only updates `status`.
- Non-text messages (photos, stickers, etc.) are acknowledged and ignored.
- An admin messaging the bot directly (outside tapping a button) is a no-op in v1.
