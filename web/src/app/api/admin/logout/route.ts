import { NextResponse, type NextRequest } from "next/server";

import { clearAdminSessionCookie, verifyAdminSession } from "@/lib/admin-auth";

export async function POST(request: NextRequest) {
  const session = await verifyAdminSession();
  const origin = request.headers.get("origin");
  const expectedOrigin = request.nextUrl.origin;

  if (!session && origin && origin !== expectedOrigin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await clearAdminSessionCookie();
  return NextResponse.json({ ok: true });
}
