import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

function renderHtmlPage(title: string, heading: string, message: string, ok: boolean) {
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex,nofollow" />
    <title>${title} — Uttarakhand Daily</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #fafaf9; color: #1c1917; padding: 24px; }
      @media (prefers-color-scheme: dark) {
        body { background: #09090b; color: #f4f4f5; }
        .card { background: #18181b; border-color: #27272a; }
        .muted { color: #a1a1aa; }
      }
      .card { max-width: 440px; width: 100%; background: #ffffff; border: 1px solid #e7e5e4; border-radius: 16px; padding: 28px; text-align: center; box-shadow: 0 1px 3px rgba(0,0,0,.06); }
      .badge { display: inline-block; padding: 4px 12px; border-radius: 999px; font-size: 12px; font-weight: 600; background: ${ok ? "#ecfdf5" : "#fef2f2"}; color: ${ok ? "#065f46" : "#991b1b"}; margin-bottom: 12px; }
      h1 { font-size: 20px; margin: 0 0 8px; }
      p { font-size: 14px; line-height: 1.5; margin: 0 0 20px; }
      .muted { color: #57534e; }
      a { display: inline-block; padding: 10px 20px; border-radius: 999px; background: #065f46; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: 600; }
    </style>
  </head>
  <body>
    <div class="card">
      <div class="badge">${ok ? "Unsubscribed" : "Invalid Link"}</div>
      <h1>${heading}</h1>
      <p class="muted">${message}</p>
      <a href="/">Back to Uttarakhand Daily</a>
    </div>
  </body>
</html>`;

  return new NextResponse(html, {
    status: ok ? 200 : 400,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

export async function GET(request: NextRequest) {
  const token = (request.nextUrl.searchParams.get("token") || "").trim();
  if (!TOKEN_PATTERN.test(token)) {
    return renderHtmlPage(
      "Invalid Link",
      "Invalid unsubscribe link",
      "This unsubscribe link is malformed or incomplete.",
      false
    );
  }

  const supabaseUrl =
    process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const serviceKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    "";

  if (!supabaseUrl || !serviceKey) {
    return renderHtmlPage(
      "Service Unavailable",
      "Unable to process request",
      "Subscription service is currently unavailable. Please try again later.",
      false
    );
  }

  try {
    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false },
    });

    const { data, error } = await supabase
      .from("subscribers")
      .update({ is_active: false })
      .eq("unsubscribe_token", token)
      .select("id")
      .maybeSingle();

    if (error || !data) {
      return renderHtmlPage(
        "Link Not Found",
        "Subscription not found",
        "This unsubscribe link may have already been used or expired.",
        false
      );
    }

    return renderHtmlPage(
      "Unsubscribed",
      "You have been unsubscribed",
      "You will no longer receive Uttarakhand Daily email digests or govt job alerts.",
      true
    );
  } catch {
    return renderHtmlPage(
      "Error",
      "Unable to unsubscribe",
      "Something went wrong while updating your preferences.",
      false
    );
  }
}
