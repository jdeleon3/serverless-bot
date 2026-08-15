/**
 * Mirrors telegram-admin.ts: authorization is a separate check from
 * authentication. A verified GitHub session proves who someone is, not that
 * they're allowed to edit content — that's this allowlist's job.
 */

export function parseGithubAdminAllowlist(raw: string | undefined): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(",")
      .map((login) => login.trim().toLowerCase())
      .filter((login) => login.length > 0)
  );
}

export function isAllowedGithubLogin(login: string, allowlist: Set<string>): boolean {
  return allowlist.has(login.toLowerCase());
}
