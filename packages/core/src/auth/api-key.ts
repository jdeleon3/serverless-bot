import type { MiddlewareHandler } from "hono";
import { timingSafeEqual } from "../util/timing-safe-equal.js";

export interface ApiKeyAuthOptions {
  /** Request header carrying the caller's key. Defaults to X-API-Key. */
  headerName?: string;
  /** Env binding holding valid keys, comma-separated to support rotation. Defaults to API_KEY. */
  envKey?: string;
}

/**
 * Hono middleware checking a caller-supplied header against one or more valid
 * keys. Comma-separate multiple keys in the env binding to rotate without a
 * window where every caller is rejected.
 */
export function apiKeyAuth<E extends { Bindings: Record<string, unknown> }>(
  options: ApiKeyAuthOptions = {}
): MiddlewareHandler<E> {
  const headerName = options.headerName ?? "X-API-Key";
  const envKey = options.envKey ?? "API_KEY";

  return async (c, next) => {
    const raw = c.env[envKey];
    if (typeof raw !== "string" || raw.length === 0) {
      return c.json({ error: `Missing ${envKey} binding` }, 500);
    }

    const validKeys = raw
      .split(",")
      .map((key) => key.trim())
      .filter((key) => key.length > 0);

    const provided = c.req.header(headerName);
    const isValid = typeof provided === "string" && validKeys.some((key) => timingSafeEqual(provided, key));
    if (!isValid) {
      return c.json({ error: "unauthorized" }, 401);
    }

    await next();
  };
}
