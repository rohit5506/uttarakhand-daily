import type { Metadata } from "next";

import { AdminBannerForm } from "@/components/AdminBannerForm";
import { requireAdminOrRedirect } from "@/lib/admin-auth";
import { getBreakingBannerData } from "@/lib/breaking-banner";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Breaking Banner — Admin",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminBannerPage() {
  await requireAdminOrRedirect("/admin/banner");
  const initial = await getBreakingBannerData();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-stone-900 dark:text-zinc-100">
          Pinned Breaking Banner
        </h1>
        <p className="mt-1 text-sm text-stone-600 dark:text-zinc-400">
          Pin a bilingual alert or announcement right below the navbar across `/` and `/jobs`.
        </p>
      </div>

      <AdminBannerForm initial={initial} />
    </div>
  );
}
