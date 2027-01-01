import "server-only";

import crypto from "node:crypto";

import { getSiteBaseUrl } from "./jobs-utils";

export interface InlineKeyboardButton {
  text: string;
  callback_data?: string;
  url?: string;
}

export interface InlineKeyboardMarkup {
  inline_keyboard: InlineKeyboardButton[][];
}

const TELEGRAM_TIMEOUT_MS = 8000;

function getBotToken(): string {
  return (process.env.TELEGRAM_BOT_TOKEN || "").trim();
}

export function escapeTelegramHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function sha256(value: string): Buffer {
  return crypto.createHash("sha256").update(value, "utf8").digest();
}

/**
 * Constant-time validation of `X-Telegram-Bot-Api-Secret-Token`.
 * Fails closed (returns false) if TELEGRAM_WEBHOOK_SECRET is missing/empty.
 */
export function verifyTelegramSecret(headerValue: string | null): boolean {
  const expected = (process.env.TELEGRAM_WEBHOOK_SECRET || "").trim();
  if (!expected || !headerValue) return false;
  const provided = headerValue.trim();
  if (!provided) return false;
  return crypto.timingSafeEqual(sha256(provided), sha256(expected));
}

/**
 * Validates and builds an absolute http(s) URL for Telegram inline buttons.
 */
export function safeTelegramButtonUrl(pathOrUrl: string): string | null {
  if (!pathOrUrl) return null;
  const trimmed = pathOrUrl.trim();
  let candidate = trimmed;
  if (trimmed.startsWith("/")) {
    candidate = `${getSiteBaseUrl()}${trimmed}`;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

async function callTelegramApi(
  method: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: number }> {
  const token = getBotToken();
  if (!token) {
    console.warn(`[telegram] TELEGRAM_BOT_TOKEN unset; skipping ${method}.`);
    return { ok: false, status: 0 };
  }

  try {
    const response = await fetch(
      `https://api.telegram.org/bot${token}/${method}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(TELEGRAM_TIMEOUT_MS),
        cache: "no-store",
      }
    );
    return { ok: response.ok, status: response.status };
  } catch (err) {
    console.warn(`[telegram] ${method} failed:`, err);
    return { ok: false, status: 0 };
  }
}

export async function sendMessage(
  chatId: number | string,
  text: string,
  replyMarkup?: InlineKeyboardMarkup
): Promise<boolean> {
  const res = await callTelegramApi("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
  return res.ok;
}

export async function editMessageText(
  chatId: number | string,
  messageId: number,
  text: string,
  replyMarkup?: InlineKeyboardMarkup
): Promise<boolean> {
  const res = await callTelegramApi("editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
  return res.ok;
}

export async function answerCallbackQuery(
  callbackQueryId: string,
  text?: string
): Promise<boolean> {
  const res = await callTelegramApi("answerCallbackQuery", {
    callback_query_id: callbackQueryId,
    ...(text ? { text: text.slice(0, 180) } : {}),
  });
  return res.ok;
}
