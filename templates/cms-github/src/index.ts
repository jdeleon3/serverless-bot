import { Hono } from "hono";
import { z } from "zod";
import {
  githubLoginHandler,
  githubCallbackHandler,
  requireGithubSession,
  type GithubSession,
} from "@serverless-bot/core";

type Bindings = {
  DB: D1Database;
  GITHUB_CLIENT_ID: string;
  GITHUB_CLIENT_SECRET: string;
  SESSION_SECRET: string;
  ADMIN_GITHUB_LOGINS: string;
};

type Variables = {
  session: GithubSession;
};

type Env = { Bindings: Bindings; Variables: Variables };

const ContentInput = z.object({
  slug: z
    .string()
    .min(1)
    .regex(/^[a-z0-9-]+$/, "slug must be lowercase letters, numbers, and hyphens only"),
  title: z.string().min(1),
  body_md: z.string(),
  status: z.enum(["draft", "published"]).default("draft"),
});

// slug comes from the URL param on PUT, not the body, and every other field
// is optional since a PUT here is a partial update.
const ContentUpdateInput = ContentInput.omit({ slug: true }).partial();

const app = new Hono<Env>();

app.get("/health", (c) => c.json({ ok: true }));

app.get("/auth/github/login", githubLoginHandler<Env>());
app.get("/auth/github/callback", githubCallbackHandler<Env>({ onSuccessRedirect: "/admin/content" }));

// Public, read-only: only ever serves published rows.
app.get("/api/content/:slug", async (c) => {
  const row = await c.env.DB.prepare(
    `SELECT slug, title, body_md, updated_at FROM content WHERE slug = ? AND status = 'published'`
  )
    .bind(c.req.param("slug"))
    .first();

  if (!row) return c.json({ error: "not found" }, 404);
  return c.json(row);
});

const admin = new Hono<Env>();
admin.use("*", requireGithubSession<Env>());

admin.get("/content", async (c) => {
  const rows = await c.env.DB.prepare(`SELECT * FROM content ORDER BY updated_at DESC`).all();
  return c.json(rows.results);
});

admin.post("/content", async (c) => {
  const parsed = ContentInput.safeParse(await c.req.json());
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues.map((i) => i.message).join("; ") }, 400);
  }
  const { slug, title, body_md, status } = parsed.data;

  const existing = await c.env.DB.prepare(`SELECT id FROM content WHERE slug = ?`).bind(slug).first();
  if (existing) return c.json({ error: `slug "${slug}" already exists` }, 409);

  await c.env.DB.prepare(
    `INSERT INTO content (slug, title, body_md, status, updated_at) VALUES (?, ?, ?, ?, datetime('now'))`
  )
    .bind(slug, title, body_md, status)
    .run();

  return c.json({ ok: true, slug }, 201);
});

admin.put("/content/:slug", async (c) => {
  const parsed = ContentUpdateInput.safeParse(await c.req.json());
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues.map((i) => i.message).join("; ") }, 400);
  }
  const slug = c.req.param("slug");
  const { title, body_md, status } = parsed.data;

  const existing = await c.env.DB.prepare(`SELECT id FROM content WHERE slug = ?`).bind(slug).first();
  if (!existing) return c.json({ error: "not found" }, 404);

  await c.env.DB.prepare(
    `UPDATE content SET
       title = COALESCE(?, title),
       body_md = COALESCE(?, body_md),
       status = COALESCE(?, status),
       updated_at = datetime('now')
     WHERE slug = ?`
  )
    .bind(title ?? null, body_md ?? null, status ?? null, slug)
    .run();

  return c.json({ ok: true, slug });
});

admin.delete("/content/:slug", async (c) => {
  const slug = c.req.param("slug");
  const result = await c.env.DB.prepare(`DELETE FROM content WHERE slug = ?`).bind(slug).run();
  if (result.meta.changes === 0) return c.json({ error: "not found" }, 404);
  return c.json({ ok: true });
});

admin.get("/whoami", (c) => c.json(c.get("session")));

app.route("/admin", admin);

export default app;
