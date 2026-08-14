import { Hono } from "hono";
import { z } from "zod";
import {
  telegramWebhookAuth,
  parseAdminAllowlist,
  isAdmin,
  parseEnv,
  EnvValidationError,
} from "@serverless-bot/core";
import { sendMessage, answerCallbackQuery, editMessageText } from "./telegram.js";
import type { TelegramCallbackQuery, TelegramMessage, TelegramUpdate } from "./types.js";

type Bindings = {
  DB: D1Database;
  TELEGRAM_BOT_TOKEN: string;
  TELEGRAM_WEBHOOK_SECRET: string;
  ADMIN_TELEGRAM_IDS: string;
};

const SecretsSchema = z.object({
  TELEGRAM_BOT_TOKEN: z.string().min(1),
  TELEGRAM_WEBHOOK_SECRET: z.string().min(1),
  ADMIN_TELEGRAM_IDS: z.string().min(1),
});

const app = new Hono<{ Bindings: Bindings }>();

app.get("/health", (c) => c.json({ ok: true }));

app.post("/webhook", telegramWebhookAuth<{ Bindings: Bindings }>(), async (c) => {
  let secrets: z.infer<typeof SecretsSchema>;
  try {
    secrets = parseEnv(SecretsSchema, c.env);
  } catch (err) {
    if (err instanceof EnvValidationError) {
      return c.json({ error: err.message }, 500);
    }
    throw err;
  }

  const allowlist = parseAdminAllowlist(secrets.ADMIN_TELEGRAM_IDS);
  const update = await c.req.json<TelegramUpdate>();

  if (update.callback_query) {
    await handleCallbackQuery(c.env.DB, update.callback_query, allowlist, secrets.TELEGRAM_BOT_TOKEN);
    return c.json({ ok: true });
  }

  if (update.message?.text) {
    await handleIncomingMessage(c.env.DB, update.message, allowlist, secrets.TELEGRAM_BOT_TOKEN);
    return c.json({ ok: true });
  }

  // Unsupported update type (non-text message, edited message, etc.) — v1 ignores it.
  return c.json({ ok: true });
});

async function handleIncomingMessage(
  db: D1Database,
  message: TelegramMessage,
  allowlist: Set<number>,
  botToken: string
): Promise<void> {
  if (!message.text) return;

  if (isAdmin(message.from.id, allowlist)) {
    // Admin messaging the bot directly (outside a callback) isn't handled in v1.
    return;
  }

  const row = await db
    .prepare(`INSERT INTO messages (telegram_user_id, chat_id, text, status) VALUES (?, ?, ?, 'pending') RETURNING id`)
    .bind(message.from.id, message.chat.id, message.text)
    .first<{ id: number }>();

  if (!row) return;

  const notifyText = `New message from ${message.from.username ?? message.from.first_name} (#${row.id}):\n\n${message.text}`;
  const keyboard = {
    inline_keyboard: [
      [
        { text: "✅ Resolve", callback_data: `resolve:${row.id}` },
        { text: "✖️ Dismiss", callback_data: `dismiss:${row.id}` },
      ],
    ],
  };

  // allSettled: one admin who hasn't started a chat with the bot shouldn't
  // block notifying the rest.
  const results = await Promise.allSettled(
    [...allowlist].map((adminId) => sendMessage(botToken, adminId, notifyText, keyboard))
  );
  for (const result of results) {
    if (result.status === "rejected") {
      console.error("Failed to notify admin (non-fatal):", result.reason);
    }
  }
}

async function handleCallbackQuery(
  db: D1Database,
  callbackQuery: TelegramCallbackQuery,
  allowlist: Set<number>,
  botToken: string
): Promise<void> {
  if (!isAdmin(callbackQuery.from.id, allowlist)) {
    await notifyBestEffort(() => answerCallbackQuery(botToken, callbackQuery.id, "Not authorized", true));
    return;
  }

  const [action, idStr] = (callbackQuery.data ?? "").split(":");
  const id = Number(idStr);
  if ((action !== "resolve" && action !== "dismiss") || !Number.isInteger(id)) {
    await notifyBestEffort(() => answerCallbackQuery(botToken, callbackQuery.id, "Unrecognized action", true));
    return;
  }

  // The D1 write is the source of truth. Once it succeeds, Telegram API calls
  // are best-effort: a failure there must not turn into a 500 to Telegram,
  // which would make it retry-deliver the same callback_query.
  const status = action === "resolve" ? "resolved" : "dismissed";
  await db.prepare(`UPDATE messages SET status = ? WHERE id = ?`).bind(status, id).run();
  await notifyBestEffort(() => answerCallbackQuery(botToken, callbackQuery.id, `Marked #${id} as ${status}`));

  if (callbackQuery.message) {
    const updatedText = `${callbackQuery.message.text ?? ""}\n\n— ${status} —`;
    await notifyBestEffort(() =>
      editMessageText(botToken, callbackQuery.message!.chat.id, callbackQuery.message!.message_id, updatedText)
    );
  }
}

async function notifyBestEffort(fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (err) {
    console.error("Telegram API call failed (non-fatal):", err);
  }
}

export default app;
