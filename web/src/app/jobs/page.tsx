import type { Metadata } from "next";

import { JobsFeed } from "@/components/JobsFeed";

export const metadata: Metadata = {
  title: "Uttarakhand Govt Jobs & Exams — Uttarakhand Daily",
  description:
    "Latest UKPSC, UKSSSC, Uttarakhand Police, and High Court Nainital vacancies, admit cards, results, answer keys, and syllabus notices.",
};

export default function JobsPage() {
  return <JobsFeed />;
}
