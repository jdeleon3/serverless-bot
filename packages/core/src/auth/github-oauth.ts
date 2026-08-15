import type { Context, MiddlewareHandler } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { timingSafeEqual } from "../util/timing-safe-equal.js";
import { base64UrlEncode, base64UrlEncodeString, base64UrlDecodeToString } from "../util/base64url.js";
import { parseGithubAdminAllowlist, isAllowedGithubLogin } from "./github-admin.js";

export interface GithubSession {
  login: string;
  id: number;
  /** Unix seconds. */
  exp: number;
}

export interface GithubOAuthOptions {
  clientIdEnvKey?: string;
  clientSecretEnvKey?: string;
  sessionSecretEnvKey?: string;
  adminLoginsEnvKey?: string;
  /** Path this worker mounts the callback route at — must match the GitHub OAuth App's registered callback URL. */
  callbackPath?: string;
  /** Where requireGithubSession sends unauthenticated visitors. */
  loginPath?: string;
  scope?: string;
  cookieName?: string;
  stateCookieName?: string;
  sessionTtlSeconds?: number;
}

type ResolvedOptions = Required<GithubOAuthOptions>;

const DEFAULTS: ResolvedOptions = {
  clientIdEnvKey: "GITHUB_CLIENT_ID",
  clientSecretEnvKey: "GITHUB_CLIENT_SECRET",
  sessionSecretEnvKey: "SESSION_SECRET",
  adminLoginsEnvKey: "ADMIN_GITHUB_LOGINS",
  callbackPath: "/auth/github/callback",
  loginPath: "/auth/github/login",
  scope: "read:user",
  cookieName: "session",
  stateCookieName: "oauth_state",
  sessionTtlSeconds: 60 * 60 * 24 * 7,
};

function resolve(options: GithubOAuthOptions): ResolvedOptions {
  return { ...DEFAULTS, ...options };
}

async function hmacSign(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return base64UrlEncode(new Uint8Array(signature));
}

async function signSession(secret: string, session: GithubSession): Promise<string> {
  const payload = base64UrlEncodeString(JSON.stringify(session));
  const signature = await hmacSign(secret, payload);
  return `${payload}.${signature}`;
}

async function verifySessionCookie(secret: string, cookieValue: string): Promise<GithubSession | null> {
  const [payload, signature] = cookieValue.split(".");
  if (!payload || !signature) return null;

  const expected = await hmacSign(secret, payload);
  if (!timingSafeEqual(signature, expected)) return null;

  let session: GithubSession;
  try {
    session = JSON.parse(base64UrlDecodeToString(payload));
  } catch {
    return null;
  }

  if (typeof session.exp !== "number" || session.exp < Math.floor(Date.now() / 1000)) return null;
  return session;
}

function isHttps(c: Context): boolean {
  return new URL(c.req.url).protocol === "https:";
}

/**
 * Hono handler: redirects to GitHub's authorize screen with a random CSRF
 * state, stashed in a short-lived cookie the callback verifies.
 */
export function githubLoginHandler<E extends { Bindings: Record<string, unknown> }>(
  options: GithubOAuthOptions = {}
) {
  const opts = resolve(options);

  return async (c: Context<E>) => {
    const clientId = c.env[opts.clientIdEnvKey];
    if (typeof clientId !== "string" || clientId.length === 0) {
      return c.json({ error: `Missing ${opts.clientIdEnvKey} binding` }, 500);
    }

    const state = crypto.randomUUID();
    setCookie(c, opts.stateCookieName, state, {
      httpOnly: true,
      secure: isHttps(c),
      sameSite: "Lax",
      maxAge: 600,
      path: "/",
    });

    const redirectUri = new URL(opts.callbackPath, new URL(c.req.url).origin).toString();
    const authorizeUrl = new URL("https://github.com/login/oauth/authorize");
    authorizeUrl.searchParams.set("client_id", clientId);
    authorizeUrl.searchParams.set("redirect_uri", redirectUri);
    authorizeUrl.searchParams.set("scope", opts.scope);
    authorizeUrl.searchParams.set("state", state);

    return c.redirect(authorizeUrl.toString());
  };
}

export interface GithubCallbackOptions extends GithubOAuthOptions {
  /** Where to send the browser after a successful login. Defaults to /admin. */
  onSuccessRedirect?: string;
}

/**
 * Hono handler: verifies CSRF state, exchanges the code for a GitHub access
 * token, fetches the user's login, and sets a signed session cookie. Does not
 * check the admin allowlist — that's requireGithubSession's job, so a
 * non-admin GitHub user can still authenticate, just can't reach admin routes.
 */
export function githubCallbackHandler<E extends { Bindings: Record<string, unknown> }>(
  options: GithubCallbackOptions = {}
) {
  const opts = resolve(options);
  const onSuccessRedirect = options.onSuccessRedirect ?? "/admin";

  return async (c: Context<E>) => {
    const clientId = c.env[opts.clientIdEnvKey];
    const clientSecret = c.env[opts.clientSecretEnvKey];
    const sessionSecret = c.env[opts.sessionSecretEnvKey];
    if (
      typeof clientId !== "string" ||
      typeof clientSecret !== "string" ||
      typeof sessionSecret !== "string" ||
      !clientId ||
      !clientSecret ||
      !sessionSecret
    ) {
      return c.json({ error: "Missing GitHub OAuth env bindings" }, 500);
    }

    const url = new URL(c.req.url);
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    const expectedState = getCookie(c, opts.stateCookieName);
    deleteCookie(c, opts.stateCookieName, { path: "/" });

    if (!code || !state || !expectedState || !timingSafeEqual(state, expectedState)) {
      return c.json({ error: "invalid oauth state" }, 400);
    }

    const redirectUri = new URL(opts.callbackPath, url.origin).toString();
    const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code, redirect_uri: redirectUri }),
    });
    const tokenData = await tokenRes.json<{ access_token?: string; error?: string }>();
    if (!tokenData.access_token) {
      return c.json({ error: tokenData.error ?? "oauth token exchange failed" }, 400);
    }

    const userRes = await fetch("https://api.github.com/user", {
      headers: {
        authorization: `Bearer ${tokenData.access_token}`,
        "user-agent": "serverless-bot-cms",
        accept: "application/vnd.github+json",
      },
    });
    if (!userRes.ok) {
      return c.json({ error: "failed to fetch GitHub user" }, 502);
    }
    const user = await userRes.json<{ login: string; id: number }>();

    const session: GithubSession = {
      login: user.login,
      id: user.id,
      exp: Math.floor(Date.now() / 1000) + opts.sessionTtlSeconds,
    };
    const cookieValue = await signSession(sessionSecret, session);
    setCookie(c, opts.cookieName, cookieValue, {
      httpOnly: true,
      secure: isHttps(c),
      sameSite: "Lax",
      maxAge: opts.sessionTtlSeconds,
      path: "/",
    });

    return c.redirect(onSuccessRedirect);
  };
}

/**
 * Hono middleware: verifies the signed session cookie, then checks the
 * session's login against ADMIN_GITHUB_LOGINS. Authentication alone doesn't
 * pass — a valid GitHub login that isn't on the allowlist gets 403, not 200.
 */
export function requireGithubSession<
  E extends { Bindings: Record<string, unknown>; Variables: { session: GithubSession } }
>(options: GithubOAuthOptions = {}): MiddlewareHandler<E> {
  const opts = resolve(options);

  return async (c, next) => {
    const sessionSecret = c.env[opts.sessionSecretEnvKey];
    const adminLoginsRaw = c.env[opts.adminLoginsEnvKey];
    if (typeof sessionSecret !== "string" || sessionSecret.length === 0) {
      return c.json({ error: `Missing ${opts.sessionSecretEnvKey} binding` }, 500);
    }
    if (typeof adminLoginsRaw !== "string" || adminLoginsRaw.length === 0) {
      return c.json({ error: `Missing ${opts.adminLoginsEnvKey} binding` }, 500);
    }

    const cookieValue = getCookie(c, opts.cookieName);
    const session = cookieValue ? await verifySessionCookie(sessionSecret, cookieValue) : null;
    if (!session) {
      const loginUrl = new URL(opts.loginPath, new URL(c.req.url).origin).toString();
      return c.redirect(loginUrl, 302);
    }

    const allowlist = parseGithubAdminAllowlist(adminLoginsRaw);
    if (!isAllowedGithubLogin(session.login, allowlist)) {
      return c.json({ error: "forbidden" }, 403);
    }

    c.set("session", session);
    await next();
  };
}
