import type { MiddlewareHandler } from "hono";
import { timingSafeEqual } from "../util/timing-safe-equal.js";

const SECRET_HEADER = "X-Telegram-Bot-Api-Secret-Token";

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
