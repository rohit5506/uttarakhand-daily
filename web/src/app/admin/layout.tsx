import type { Metadata } from "next";

import { AdminShell } from "@/components/AdminShell";
import { requireAdminSession } from "@/lib/admin-auth";

export const metadata: Metadata = {
  title: "Admin | Uttarakhand Daily",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireAdminSession();

  if (!session) {
    return <>{children}</>;
  }

  return <AdminShell username={session.username}>{children}</AdminShell>;
}
