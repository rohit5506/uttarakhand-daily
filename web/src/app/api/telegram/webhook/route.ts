import * as Sentry from "@sentry/nextjs";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { NextResponse } from "next/server";

import { getDeadlineCountdown, getSiteBaseUrl, getTodayIstIso } from "@/lib/jobs-utils";
import { formatIST } from "@/lib/news-utils";
import { getSupabaseClient } from "@/lib/supabase";
import {
  answerCallbackQuery,
  editMessageText,
  escapeTelegramHtml,
  safeTelegramButtonUrl,
  sendMessage,
  verifyTelegramSecret,
  type InlineKeyboardMarkup,
} from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface TelegramUpdate {
  update_id?: number;
  message?: {
    message_id?: number;
    text?: string;
    chat?: { id?: number; type?: string };
    from?: { id?: number; is_bot?: boolean };
  };
  callback_query?: {
    id?: string;
    data?: string;
    from?: { id?: number; is_bot?: boolean };
    message?: {
      message_id?: number;
      chat?: { id?: number; type?: string };
    };
  };
}

const DISTRICT_MAP: Array<{ code: string; label: string; dbName: string }> = [
  { code: "nainital", label: "Nainital", dbName: "Nainital" },
  { code: "udham-singh-nagar", label: "U.S. Nagar", dbName: "Udham Singh Nagar" },
  { code: "dehradun", label: "Dehradun", dbName: "Dehradun" },
  { code: "haridwar", label: "Haridwar", dbName: "Haridwar" },
  { code: "almora", label: "Almora", dbName: "Almora" },
  { code: "pithoragarh", label: "Pithoragarh", dbName: "Pithoragarh" },
  { code: "bageshwar", label: "Bageshwar", dbName: "Bageshwar" },
  { code: "champawat", label: "Champawat", dbName: "Champawat" },
  { code: "pauri", label: "Pauri Garhwal", dbName: "Pauri Garhwal" },
  { code: "tehri", label: "Tehri Garhwal", dbName: "Tehri Garhwal" },
  { code: "rudraprayag", label: "Rudraprayag", dbName: "Rudraprayag" },
  { code: "chamoli", label: "Chamoli", dbName: "Chamoli" },
  { code: "uttarkashi", label: "Uttarkashi", dbName: "Uttarkashi" },
];

let cachedTgLimiter: Ratelimit | null | undefined;

function getTelegramRatelimit(): Ratelimit | null {
  if (cachedTgLimiter !== undefined) return cachedTgLimiter;
  const url = (process.env.UPSTASH_REDIS_REST_URL || "").trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || "").trim();
  if (!url || !token || !/^https?:\/\//i.test(url)) {
    cachedTgLimiter = null;
    return null;
  }
  cachedTgLimiter = new Ratelimit({
    redis: new Redis({ url, token }),
    limiter: Ratelimit.slidingWindow(20, "60 s"),
    prefix: "rl:tg-bot",
    timeout: 1500,
    analytics: false,
  });
  return cachedTgLimiter;
}

async function checkTelegramRateLimit(key: string): Promise<boolean> {
  const limiter = getTelegramRatelimit();
  if (!limiter) return true;
  try {
    const { success } = await limiter.limit(key);
    return success;
  } catch {
    return true; // fail open on Redis blips
  }
}

function mainMenuKeyboard(): InlineKeyboardMarkup {
  return {
    inline_keyboard: [
      [
        { text: "Latest Jobs", callback_data: "j:open" },
        { text: "Closing This Week", callback_data: "j:soon" },
      ],
      [
        { text: "District News", callback_data: "d:menu" },
        { text: "60-Sec Brief", callback_data: "n:brief" },
      ],
    ],
  };
}

function welcomeView(): { text: string; markup: InlineKeyboardMarkup } {
  const siteUrl = safeTelegramButtonUrl("/") || getSiteBaseUrl();
  const text = [
    "<b>🏔️ ShikharSetu (शिखरसेतु)</b>",
    "Independent Uttarakhand portal for regional news, govt job alerts, and exam tools across all 13 districts.",
    "",
    "Choose an option below or send /jobs, /closing, /district, or /news:",
    `<a href="${escapeTelegramHtml(siteUrl)}">Visit ShikharSetu →</a>`,
  ].join("\n");
  return { text, markup: mainMenuKeyboard() };
}

function helpView(): { text: string; markup: InlineKeyboardMarkup } {
  const siteUrl = safeTelegramButtonUrl("/") || getSiteBaseUrl();
  const text = [
    "<b>ShikharSetu Bot Commands</b>",
    "• /start — Main menu",
    "• /jobs — Latest Uttarakhand govt jobs",
    "• /closing — Jobs closing within 7 days",
    "• /district — Browse news by 13 districts",
    "• /news — Top 5 recent news stories",
    "• /help — This help guide",
    "",
    `<a href="${escapeTelegramHtml(siteUrl)}">Open ShikharSetu Website →</a>`,
  ].join("\n");
  return { text, markup: mainMenuKeyboard() };
}

async function jobsView(
  orgFilter?: "UKPSC" | "UKSSSC"
): Promise<{ text: string; markup: InlineKeyboardMarkup }> {
  const supabase = getSupabaseClient();
  let query = supabase
    .from("govt_jobs")
    .select("slug, title, organization, update_type, last_date, apply_url")
    .eq("is_hidden", false)
    .order("is_pinned", { ascending: false })
    .order("published_at", { ascending: false })
    .limit(5);

  if (orgFilter) {
    query = query.eq("organization", orgFilter);
  }

  const { data } = await query;
  const rows = (data ?? []) as Array<{
    slug: string | null;
    title: string;
    organization: string;
    update_type: string;
    last_date: string | null;
    apply_url: string;
  }>;

  const heading = orgFilter
    ? `<b>🏛️ Latest ${escapeTelegramHtml(orgFilter)} Jobs</b>`
    : "<b>🏛️ Latest Uttarakhand Govt Jobs</b>";

  if (rows.length === 0) {
    return {
      text: `${heading}\n\nNo open updates found right now.`,
      markup: {
        inline_keyboard: [
          [
            { text: "All Jobs", callback_data: "j:open" },
            { text: "Closing Soon", callback_data: "j:soon" },
            { text: "Menu", callback_data: "m:main" },
          ],
        ],
      },
    };
  }

  const lines = [heading, ""];
  const linkRows: Array<Array<{ text: string; url: string }>> = [];

  for (const job of rows) {
    const cd = getDeadlineCountdown(job.last_date);
    const deadlineText = job.last_date
      ? `${cd.label} (${cd.badgeText})`
      : "Date TBA";
    const href = job.slug
      ? safeTelegramButtonUrl(`/jobs/${encodeURIComponent(job.slug)}`)
      : safeTelegramButtonUrl(job.apply_url);

    lines.push(
      `• <b>${escapeTelegramHtml(job.title)}</b>\n  ${escapeTelegramHtml(job.organization)} · ${escapeTelegramHtml(job.update_type)} · ${escapeTelegramHtml(deadlineText)}`
    );

    if (href && linkRows.length < 3) {
      const shortTitle =
        job.title.length > 26 ? `${job.title.slice(0, 26)}…` : job.title;
      linkRows.push([{ text: `Open: ${shortTitle}`, url: href }]);
    }
  }

  return {
    text: lines.join("\n"),
    markup: {
      inline_keyboard: [
        ...linkRows,
        [
          { text: "UKPSC", callback_data: "j:ukpsc" },
          { text: "UKSSSC", callback_data: "j:uksssc" },
        ],
        [
          { text: "Closing Soon", callback_data: "j:soon" },
          { text: "Menu", callback_data: "m:main" },
        ],
      ],
    },
  };
}

async function closingSoonView(): Promise<{
  text: string;
  markup: InlineKeyboardMarkup;
}> {
  const todayIso = getTodayIstIso();
  const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  const supabase = getSupabaseClient();
  const { data } = await supabase
    .from("govt_jobs")
    .select("slug, title, organization, last_date, apply_url")
    .eq("is_hidden", false)
    .not("last_date", "is", null)
    .gte("last_date", todayIso)
    .lte("last_date", nextWeek)
    .order("last_date", { ascending: true })
    .limit(6);

  const rows = (data ?? []) as Array<{
    slug: string | null;
    title: string;
    organization: string;
    last_date: string;
    apply_url: string;
  }>;

  if (rows.length === 0) {
    return {
      text: "<b>⏳ Closing This Week</b>\n\nNo govt jobs are closing within the next 7 days. Check /jobs for all open updates.",
      markup: {
        inline_keyboard: [
          [
            { text: "Latest Jobs", callback_data: "j:open" },
            { text: "Menu", callback_data: "m:main" },
          ],
        ],
      },
    };
  }

  const lines = ["<b>⏳ Jobs Closing Within 7 Days</b>", ""];
  const buttons: Array<Array<{ text: string; url: string }>> = [];

  for (const job of rows) {
    const cd = getDeadlineCountdown(job.last_date);
    const href = job.slug
      ? safeTelegramButtonUrl(`/jobs/${encodeURIComponent(job.slug)}`)
      : safeTelegramButtonUrl(job.apply_url);
    lines.push(
      `• <b>${escapeTelegramHtml(job.title)}</b>\n  ${escapeTelegramHtml(job.organization)} · <b>${escapeTelegramHtml(cd.badgeText)}</b> (${escapeTelegramHtml(cd.label)})`
    );
    if (href && buttons.length < 3) {
      const short =
        job.title.length > 26 ? `${job.title.slice(0, 26)}…` : job.title;
      buttons.push([{ text: `Apply: ${short}`, url: href }]);
    }
  }

  return {
    text: lines.join("\n"),
    markup: {
      inline_keyboard: [
        ...buttons,
        [
          { text: "All Open Jobs", callback_data: "j:open" },
          { text: "Menu", callback_data: "m:main" },
        ],
      ],
    },
  };
}

function districtMenuView(): { text: string; markup: InlineKeyboardMarkup } {
  const rows: InlineKeyboardMarkup["inline_keyboard"] = [];
  for (let i = 0; i < DISTRICT_MAP.length; i += 2) {
    const pair = DISTRICT_MAP.slice(i, i + 2).map((d) => ({
      text: d.label,
      callback_data: `d:${d.code}`,
    }));
    rows.push(pair);
  }
  rows.push([{ text: "« Main Menu", callback_data: "m:main" }]);

  return {
    text: "<b>🗺️ Uttarakhand District News</b>\nSelect a district to read its latest 4 updates:",
    markup: { inline_keyboard: rows },
  };
}

async function districtNewsView(
  code: string
): Promise<{ text: string; markup: InlineKeyboardMarkup }> {
  const found = DISTRICT_MAP.find((d) => d.code === code);
  if (!found) return districtMenuView();

  const supabase = getSupabaseClient();
  const { data } = await supabase
    .from("articles")
    .select("slug, headline, source_name, published_at, original_url")
    .eq("is_hidden", false)
    .eq("district", found.dbName)
    .order("published_at", { ascending: false })
    .limit(4);

  const rows = (data ?? []) as Array<{
    slug: string | null;
    headline: string;
    source_name: string;
    published_at: string;
    original_url: string;
  }>;

  if (rows.length === 0) {
    return {
      text: `<b>📍 ${escapeTelegramHtml(found.dbName)}</b>\n\nNo recent updates available for this district right now.`,
      markup: {
        inline_keyboard: [
          [
            { text: "All Districts", callback_data: "d:menu" },
            { text: "Menu", callback_data: "m:main" },
          ],
        ],
      },
    };
  }

  const lines = [`<b>📍 Latest from ${escapeTelegramHtml(found.dbName)}</b>`, ""];
  for (const item of rows) {
    const href = item.slug
      ? safeTelegramButtonUrl(`/news/${encodeURIComponent(item.slug)}`)
      : safeTelegramButtonUrl(item.original_url);
    const title = escapeTelegramHtml(item.headline);
    const meta = escapeTelegramHtml(
      `${item.source_name} · ${formatIST(item.published_at)}`
    );
    if (href) {
      lines.push(`• <a href="${escapeTelegramHtml(href)}">${title}</a>\n  ${meta}`);
    } else {
      lines.push(`• ${title}\n  ${meta}`);
    }
  }

  return {
    text: lines.join("\n"),
    markup: {
      inline_keyboard: [
        [
          { text: "All Districts", callback_data: "d:menu" },
          { text: "Menu", callback_data: "m:main" },
        ],
      ],
    },
  };
}

async function newsBriefView(): Promise<{
  text: string;
  markup: InlineKeyboardMarkup;
}> {
  const supabase = getSupabaseClient();
  const { data } = await supabase
    .from("articles")
    .select("slug, headline, district, source_name, original_url")
    .eq("is_hidden", false)
    .order("is_featured", { ascending: false })
    .order("published_at", { ascending: false })
    .limit(5);

  const rows = (data ?? []) as Array<{
    slug: string | null;
    headline: string;
    district: string;
    source_name: string;
    original_url: string;
  }>;

  if (rows.length === 0) {
    return {
      text: "<b>📰 ShikharSetu Top News</b>\n\nNo recent stories found right now.",
      markup: { inline_keyboard: [[{ text: "Menu", callback_data: "m:main" }]] },
    };
  }

  const lines = ["<b>📰 Top Uttarakhand Stories</b>", ""];
  for (const item of rows) {
    const href = item.slug
      ? safeTelegramButtonUrl(`/news/${encodeURIComponent(item.slug)}`)
      : safeTelegramButtonUrl(item.original_url);
    const label = `[${escapeTelegramHtml(item.district)}] ${escapeTelegramHtml(item.headline)}`;
    if (href) {
      lines.push(`• <a href="${escapeTelegramHtml(href)}">${label}</a>`);
    } else {
      lines.push(`• ${label}`);
    }
  }

  return {
    text: lines.join("\n"),
    markup: {
      inline_keyboard: [
        [
          { text: "District News", callback_data: "d:menu" },
          { text: "Latest Jobs", callback_data: "j:open" },
        ],
        [{ text: "« Main Menu", callback_data: "m:main" }],
      ],
    },
  };
}

export async function POST(request: Request) {
  // Step 1: Verify secret token BEFORE reading/parsing JSON body
  const secretHeader = request.headers.get("x-telegram-bot-api-secret-token");
  if (!verifyTelegramSecret(secretHeader)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let update: TelegramUpdate;
  try {
    update = (await request.json()) as TelegramUpdate;
  } catch {
    return NextResponse.json({ ok: true });
  }

  try {
    // Handle inline button callback_query
    if (update.callback_query) {
      const cq = update.callback_query;
      const cqId = cq.id;
      const chatId = cq.message?.chat?.id;
      const messageId = cq.message?.message_id;
      const data = (cq.data || "").trim();
      const userKey = String(cq.from?.id || chatId || "unknown");

      if (cqId) {
        const allowed = await checkTelegramRateLimit(userKey);
        if (!allowed) {
          await answerCallbackQuery(cqId, "Please wait a moment before tapping again.");
          return NextResponse.json({ ok: true });
        }
        await answerCallbackQuery(cqId);
      }

      if (!chatId || !messageId) {
        return NextResponse.json({ ok: true });
      }

      let view: { text: string; markup: InlineKeyboardMarkup };
      if (data === "m:main") view = welcomeView();
      else if (data === "j:open") view = await jobsView();
      else if (data === "j:ukpsc") view = await jobsView("UKPSC");
      else if (data === "j:uksssc") view = await jobsView("UKSSSC");
      else if (data === "j:soon") view = await closingSoonView();
      else if (data === "d:menu") view = districtMenuView();
      else if (data.startsWith("d:")) view = await districtNewsView(data.slice(2));
      else if (data === "n:brief") view = await newsBriefView();
      else view = welcomeView();

      await editMessageText(chatId, messageId, view.text, view.markup);
      return NextResponse.json({ ok: true });
    }

    // Handle chat command message
    const msg = update.message;
    if (!msg?.chat?.id || msg.from?.is_bot) {
      return NextResponse.json({ ok: true });
    }
    if (msg.chat.type && msg.chat.type !== "private") {
      return NextResponse.json({ ok: true });
    }

    const chatId = msg.chat.id;
    const userKey = String(msg.from?.id || chatId);
    const allowed = await checkTelegramRateLimit(userKey);
    if (!allowed) {
      await sendMessage(
        chatId,
        "You're sending commands a little fast. Please wait a few seconds and try again."
      );
      return NextResponse.json({ ok: true });
    }

    const rawText = (msg.text || "").trim();
    const cmd = rawText.split(/\s+/)[0].split("@")[0].toLowerCase();

    let view: { text: string; markup: InlineKeyboardMarkup };
    if (cmd === "/start") view = welcomeView();
    else if (cmd === "/jobs") view = await jobsView();
    else if (cmd === "/closing") view = await closingSoonView();
    else if (cmd === "/district") view = districtMenuView();
    else if (cmd === "/news") view = await newsBriefView();
    else if (cmd === "/help") view = helpView();
    else {
      view = {
        text: "Send /start to open the ShikharSetu menu, or try /jobs, /closing, /district, or /news.",
        markup: mainMenuKeyboard(),
      };
    }

    await sendMessage(chatId, view.text, view.markup);
  } catch (err) {
    Sentry.captureException(err, {
      tags: { area: "telegram_webhook" },
    });
    console.warn("[telegram/webhook] Handled error:", err instanceof Error ? err.message : "unknown");
  }

  return NextResponse.json({ ok: true });
}
