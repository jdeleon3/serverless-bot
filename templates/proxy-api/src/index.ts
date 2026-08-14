import { Hono } from "hono";
import { z } from "zod";
import { apiKeyAuth, parseEnv, EnvValidationError } from "@serverless-bot/core";

type Bindings = {
  API_KEY: string;
  UPSTREAM_API_URL: string;
  UPSTREAM_API_KEY: string;
};

const SecretsSchema = z.object({
  API_KEY: z.string().min(1),
  UPSTREAM_API_URL: z.string().url(),
  UPSTREAM_API_KEY: z.string().min(1),
});

const app = new Hono<{ Bindings: Bindings }>();

app.get("/health", (c) => c.json({ ok: true }));

app.get("/", apiKeyAuth<{ Bindings: Bindings }>(), async (c) => {
  let env: z.infer<typeof SecretsSchema>;
  try {
    env = parseEnv(SecretsSchema, c.env);
  } catch (err) {
    if (err instanceof EnvValidationError) {
      return c.json({ error: err.message }, 500);
    }
    throw err;
  }

  const upstreamUrl = new URL(env.UPSTREAM_API_URL);
  upstreamUrl.search = new URL(c.req.url).search;

  const upstreamRes = await fetch(upstreamUrl.toString(), {
    headers: {
      authorization: `Bearer ${env.UPSTREAM_API_KEY}`,
      accept: "application/json",
    },
  });

  const body = await upstreamRes.text();
  return new Response(body, {
    status: upstreamRes.status,
    headers: { "content-type": upstreamRes.headers.get("content-type") ?? "application/json" },
  });
});

export default app;
