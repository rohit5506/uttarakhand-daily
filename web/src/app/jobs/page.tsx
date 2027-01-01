import type { Metadata } from "next";

import { BreakingBanner } from "@/components/BreakingBanner";
import { JobsFeed } from "@/components/JobsFeed";

export const metadata: Metadata = {
  title: "Uttarakhand Govt Jobs & Exams",
  description:
    "Latest UKPSC, UKSSSC, Uttarakhand Police, and High Court Nainital vacancies, admit cards, results, answer keys, and syllabus notices.",
};

export default function JobsPage() {
  return <JobsFeed banner={<BreakingBanner />} />;
}
