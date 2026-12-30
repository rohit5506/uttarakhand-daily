import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AdminLoginForm } from "@/components/AdminLoginForm";
import { requireAdminSession } from "@/lib/admin-auth";

export const metadata: Metadata = {
  title: "Admin Sign In | Uttarakhand Daily",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const session = await requireAdminSession();
  if (session) {
    redirect("/admin");
  }

  const params = await searchParams;
  const rawNext = typeof params.next === "string" ? params.next : "/admin";
  const safeNext =
    rawNext.startsWith("/admin") && !rawNext.startsWith("//")
      ? rawNext
      : "/admin";

  return <AdminLoginForm nextPath={safeNext} />;
}
