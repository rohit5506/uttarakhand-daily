import type { Metadata } from "next";

import { DistrictsExplorer } from "@/components/DistrictsExplorer";

export const metadata: Metadata = {
  title: "Districts — Uttarakhand Daily",
  description:
    "Explore live news across all 13 districts of Uttarakhand in Garhwal and Kumaon divisions.",
};

export default function DistrictsPage() {
  return <DistrictsExplorer />;
}
