import type { MiddlewareHandler } from "hono";

const SECRET_HEADER = "X-Telegram-Bot-Api-Secret-Token";

/**
 * Telegram calls the webhook secret a "secret token", not an HMAC signature —
 * it's sent back verbatim on every request, so comparison must be constant-time
 * to avoid leaking the secret one byte at a time via response-time side channels.
 */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export interface TelegramWebhookAuthOptions {
  /** Env binding name holding the secret configured via setWebhook's secret_token. Defaults to TELEGRAM_WEBHOOK_SECRET. */
  envKey?: string;
}

/**
 * Hono middleware verifying Telegram's webhook secret header. Register the same
 * value with Telegram via `setWebhook?...&secret_token=<value>` at deploy time.
 */
export function telegramWebhookAuth<E extends { Bindings: Record<string, unknown> }>(
  options: TelegramWebhookAuthOptions = {}
): MiddlewareHandler<E> {
  const envKey = options.envKey ?? "TELEGRAM_WEBHOOK_SECRET";

  return async (c, next) => {
    const expected = c.env[envKey];
    if (typeof expected !== "string" || expected.length === 0) {
      return c.json({ error: `Missing ${envKey} binding` }, 500);
    }

    const provided = c.req.header(SECRET_HEADER);
    if (typeof provided !== "string" || !timingSafeEqual(provided, expected)) {
      return c.json({ error: "unauthorized" }, 401);
    }

    await next();
  };
}
