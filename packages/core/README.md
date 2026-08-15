# @serverless-bot/core

Shared auth middleware, env validation, and response helpers consumed by the templates in `../../templates`.

Ships as TypeScript source (no build step) — Wrangler's esbuild bundler consumes the linked workspace package directly. A compiled build is only needed once this package is published to npm for standalone (non-monorepo) use.

## Auth modules

- `telegramWebhookAuth` — Hono middleware. Verifies Telegram's `X-Telegram-Bot-Api-Secret-Token` header with a constant-time compare against an env binding (default `TELEGRAM_WEBHOOK_SECRET`).
- `parseAdminAllowlist` / `isAdmin` — plain functions, not middleware. Telegram admin identity (`message.from.id` / `callback_query.from.id`) lives inside the parsed update body, not a header, so it can't run before the body is read. Callers parse the update first, then check the sender against the allowlist.
- `apiKeyAuth` — Hono middleware. Checks a caller header (default `X-API-Key`) against one or more valid keys in an env binding (default `API_KEY`, comma-separated for rotation).
- `githubLoginHandler` / `githubCallbackHandler` / `requireGithubSession` — GitHub OAuth. Login sets a CSRF `state` cookie and redirects to GitHub; callback verifies state, exchanges the code, and sets an HMAC-signed session cookie (`SESSION_SECRET`, Web Crypto `HMAC-SHA256`, no KV/D1-backed session store). `requireGithubSession` verifies the cookie **and** checks the login against `parseGithubAdminAllowlist` (`ADMIN_GITHUB_LOGINS`) — a valid GitHub login alone does not pass; authentication and authorization are separate checks, same as the Telegram admin allowlist.
- Constant-time comparisons share one implementation: `util/timing-safe-equal.ts`. Session payload encoding: `util/base64url.ts`.
