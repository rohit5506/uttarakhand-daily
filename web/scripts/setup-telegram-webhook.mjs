#!/usr/bin/env node
/**
 * Safe Telegram Webhook Registration Helper for ShikharSetu.
 *
 * Usage:
 *   node web/scripts/setup-telegram-webhook.mjs --info
 *   node web/scripts/setup-telegram-webhook.mjs --register
 *   node web/scripts/setup-telegram-webhook.mjs --delete
 *
 * Required env vars:
 *   TELEGRAM_BOT_TOKEN
 *   TELEGRAM_WEBHOOK_SECRET (for --register; matches /^[A-Za-z0-9_-]{1,256}$/)
 *   SITE_URL                (for --register; must start with https://)
 */

const args = process.argv.slice(2);
const mode = args.includes("--register")
  ? "register"
  : args.includes("--delete")
    ? "delete"
    : "info";

const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
const secret = (process.env.TELEGRAM_WEBHOOK_SECRET || "").trim();
const siteUrl = (
  process.env.SITE_URL ||
  process.env.NEXT_PUBLIC_SITE_URL ||
  ""
)
  .trim()
  .replace(/\/+$/, "");

if (!token) {
  console.error("ERROR: TELEGRAM_BOT_TOKEN is missing.");
  process.exit(1);
}

async function tg(method, body = {}) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    console.error(`Telegram ${method} failed (HTTP ${res.status}):`, data.description || "unknown error");
    process.exit(1);
  }
  return data.result;
}

if (mode === "info") {
  const info = await tg("getWebhookInfo");
  console.log(
    JSON.stringify(
      {
        url: info.url || "(not set)",
        has_custom_certificate: Boolean(info.has_custom_certificate),
        pending_update_count: info.pending_update_count ?? 0,
        last_error_date: info.last_error_date || null,
        last_error_message: info.last_error_message || null,
        allowed_updates: info.allowed_updates || [],
      },
      null,
      2
    )
  );
  process.exit(0);
}

if (mode === "delete") {
  await tg("deleteWebhook", { drop_pending_updates: false });
  console.log("Webhook deleted cleanly.");
  process.exit(0);
}

// mode === "register"
if (!siteUrl || !siteUrl.startsWith("https://")) {
  console.error("ERROR: SITE_URL must be set and start with https://");
  process.exit(1);
}
if (!/^[A-Za-z0-9_-]{1,256}$/.test(secret)) {
  console.error(
    "ERROR: TELEGRAM_WEBHOOK_SECRET must match /^[A-Za-z0-9_-]{1,256}$/."
  );
  process.exit(1);
}

const webhookUrl = `${siteUrl}/api/telegram/webhook`;
await tg("setWebhook", {
  url: webhookUrl,
  secret_token: secret,
  allowed_updates: ["message", "callback_query"],
  drop_pending_updates: true,
});

await tg("setMyCommands", {
  commands: [
    { command: "start", description: "Open ShikharSetu main menu" },
    { command: "jobs", description: "Latest Uttarakhand govt jobs" },
    { command: "closing", description: "Jobs closing within 7 days" },
    { command: "district", description: "Browse news by 13 districts" },
    { command: "news", description: "Top 5 recent Uttarakhand stories" },
    { command: "help", description: "Command list & site link" },
  ],
});

console.log(`Webhook registered -> ${webhookUrl}`);
console.log("Bot commands registered (start, jobs, closing, district, news, help).");
