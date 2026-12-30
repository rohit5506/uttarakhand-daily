import { NextResponse } from "next/server";

import { verifyAdminSession } from "@/lib/admin-auth";
import { getAdminHealthSummary } from "@/lib/admin-health";

export async function GET() {
  const session = await verifyAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const summary = await getAdminHealthSummary();
  return NextResponse.json(summary, {
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
