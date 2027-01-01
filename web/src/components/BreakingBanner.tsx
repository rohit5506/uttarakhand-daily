import { getBreakingBannerData } from "@/lib/breaking-banner";
import { BreakingBannerClient } from "./BreakingBannerClient";

export async function BreakingBanner() {
  const data = await getBreakingBannerData();
  return <BreakingBannerClient data={data} />;
}
