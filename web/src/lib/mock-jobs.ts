import type { GovtJob } from "./types";

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

function daysFromNow(days: number): string {
  const target = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return target.toISOString().slice(0, 10);
}

export const MOCK_JOBS: GovtJob[] = [
  {
    id: "job-001",
    title: "UKSSSC Draftsman & Surveyor Recruitment 2026",
    organization: "UKSSSC",
    update_type: "Vacancy",
    vacancies: "186 Posts",
    qualification: "Diploma / ITI",
    last_date: daysFromNow(3),
    summary:
      "Uttarakhand Subordinate Service Selection Commission has invited online applications for Draftsman and Surveyor posts across state engineering departments.",
    apply_url: "https://sssc.uk.gov.in/recruitment-notification/",
    published_at: hoursAgo(2),
    created_at: hoursAgo(2),
  },
  {
    id: "job-002",
    title: "UKPSC Combined State Civil / Upper Subordinate Prelims Admit Card",
    organization: "UKPSC",
    update_type: "Admit Card",
    vacancies: "189 Posts",
    qualification: "Graduate",
    last_date: daysFromNow(10),
    summary:
      "Candidates appearing for the Uttarakhand PCS preliminary examination can download their hall tickets directly using their registration number and date of birth.",
    apply_url: "https://psc.uk.gov.in/",
    published_at: hoursAgo(5),
    created_at: hoursAgo(5),
  },
  {
    id: "job-003",
    title: "Uttarakhand Police Constable Written Examination Result Declared",
    organization: "Uttarakhand Police",
    update_type: "Result",
    vacancies: "1521 Posts",
    qualification: "12th Pass",
    last_date: null,
    summary:
      "The provisional merit list for Uttarakhand Police Constable recruitment has been published with roll numbers shortlisted for document verification.",
    apply_url: "https://sssc.uk.gov.in/",
    published_at: hoursAgo(12),
    created_at: hoursAgo(12),
  },
  {
    id: "job-004",
    title: "High Court of Uttarakhand Nainital Stenographer & Clerk Vacancy",
    organization: "High Court Nainital",
    update_type: "Vacancy",
    vacancies: "64 Posts",
    qualification: "Graduate",
    last_date: daysFromNow(18),
    summary:
      "Online applications are open for Junior Assistant, Clerk, and Stenographer positions under the district courts and High Court Nainital establishment.",
    apply_url: "https://highcourtofuttarakhand.gov.in/",
    published_at: hoursAgo(20),
    created_at: hoursAgo(20),
  },
  {
    id: "job-005",
    title: "UKSSSC Assistant Teacher (LT) Provisional Answer Key Released",
    organization: "UKSSSC",
    update_type: "Answer Key",
    vacancies: "Not Specified",
    qualification: "Graduate / B.Ed",
    last_date: daysFromNow(4),
    summary:
      "Candidates may review the subject-wise provisional answer key for the LT grade examination and submit online objections with supporting documents.",
    apply_url: "https://sssc.uk.gov.in/",
    published_at: hoursAgo(28),
    created_at: hoursAgo(28),
  },
  {
    id: "job-006",
    title: "UKPSC Junior Engineer Revised Exam Pattern & Syllabus Notice",
    organization: "UKPSC",
    update_type: "Syllabus / Notice",
    vacancies: "Not Specified",
    qualification: "Diploma / B.Tech",
    last_date: null,
    summary:
      "UKPSC has issued an updated syllabus notification outlining revised technical paper weights and negative marking guidelines for upcoming JE exams.",
    apply_url: "https://psc.uk.gov.in/",
    published_at: hoursAgo(40),
    created_at: hoursAgo(40),
  },
];
