/**
 * Admin identity lives inside the Telegram update body (message.from.id or
 * callback_query.from.id), not a request header — so unlike telegram-webhook-auth
 * this can't be a pre-body-parse Hono middleware. Callers parse the update first,
 * then check the sender's id against the allowlist.
 */

export function parseAdminAllowlist(raw: string | undefined): Set<number> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(",")
      .map((id) => id.trim())
      .filter((id) => id.length > 0)
      .map((id) => Number(id))
      .filter((id) => Number.isInteger(id))
  );
}

export function isAdmin(telegramUserId: number, allowlist: Set<number>): boolean {
  return allowlist.has(telegramUserId);
}
