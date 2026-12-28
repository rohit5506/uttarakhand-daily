import { ExternalLink, ShieldCheck } from "lucide-react";

const OFFICIAL_PORTALS = [
  {
    name: "UKSSSC",
    subtitle: "sssc.uk.gov.in",
    href: "https://sssc.uk.gov.in/",
  },
  {
    name: "UKPSC",
    subtitle: "psc.uk.gov.in",
    href: "https://psc.uk.gov.in/",
  },
  {
    name: "Employment Portal",
    subtitle: "emp.uk.gov.in",
    href: "https://emp.uk.gov.in/",
  },
] as const;

export function OfficialPortalsBar() {
  return (
    <section
      aria-label="Verified Official Portals"
      className="mb-8 rounded-2xl border border-emerald-200/80 bg-emerald-50/60 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/25 sm:p-5"
    >
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-700 text-stone-50 dark:bg-emerald-600 dark:text-zinc-50">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-stone-900 dark:text-zinc-100">
              Verified Official Portals
            </h2>
            <p className="text-xs text-stone-600 dark:text-zinc-400">
              Always confirm final deadlines and PDF notices directly on official
              government websites.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:flex-nowrap">
          {OFFICIAL_PORTALS.map((portal) => (
            <a
              key={portal.name}
              href={portal.href}
              target="_blank"
              rel="noopener noreferrer"
              className="group inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-stone-800 shadow-sm transition-colors hover:border-emerald-400 hover:text-emerald-800 dark:border-emerald-800/70 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-emerald-600 dark:hover:text-emerald-300"
            >
              <span>{portal.name}</span>
              <span className="hidden font-normal text-stone-400 dark:text-zinc-500 xl:inline">
                {portal.subtitle}
              </span>
              <ExternalLink className="h-3 w-3 text-emerald-700 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 dark:text-emerald-400" />
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
