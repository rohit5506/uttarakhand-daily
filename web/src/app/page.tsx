import { BreakingBanner } from "@/components/BreakingBanner";
import { NewsFeed } from "@/components/NewsFeed";

export default function HomePage() {
  return <NewsFeed banner={<BreakingBanner />} />;
}
