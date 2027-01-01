import type { Metadata } from "next";

import { AdminContentManager } from "@/components/AdminContentManager";
import { requireAdminOrRedirect } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Content Moderation — Admin",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminContentPage() {
  await requireAdminOrRedirect("/admin/content");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-stone-900 dark:text-zinc-100">
          Content Moderation &amp; Quick Edit
        </h1>
        <p className="mt-1 text-sm text-stone-600 dark:text-zinc-400">
          Hide, feature/pin, or quick-edit articles and govt jobs. Changes sync to Supabase, Redis, and Algolia.
        </p>
      </div>

      <AdminContentManager />
    </div>
  );
}
