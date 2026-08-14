export interface InlineKeyboardButton {
  text: string;
  callback_data?: string;
}

export interface InlineKeyboardMarkup {
  inline_keyboard: InlineKeyboardButton[][];
}

const apiUrl = (token: string, method: string) => `https://api.telegram.org/bot${token}/${method}`;

async function call(token: string, method: string, body: Record<string, unknown>): Promise<void> {
  const res = await fetch(apiUrl(token, method), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`Telegram API ${method} failed (${res.status}): ${detail}`);
  }
}

export function sendMessage(
  token: string,
  chatId: number,
  text: string,
  replyMarkup?: InlineKeyboardMarkup
): Promise<void> {
  return call(token, "sendMessage", { chat_id: chatId, text, reply_markup: replyMarkup });
}

export function answerCallbackQuery(
  token: string,
  callbackQueryId: string,
  text?: string,
  showAlert = false
): Promise<void> {
  return call(token, "answerCallbackQuery", { callback_query_id: callbackQueryId, text, show_alert: showAlert });
}

export function editMessageText(token: string, chatId: number, messageId: number, text: string): Promise<void> {
  return call(token, "editMessageText", { chat_id: chatId, message_id: messageId, text });
}
