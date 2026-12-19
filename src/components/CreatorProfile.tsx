import Link from "next/link";
import {
  CONTENT_ACCURACY_PARAGRAPHS,
  EDITORIAL_PRINCIPLES,
  ENGINEERING_PHILOSOPHY,
  MISSION_PARAGRAPHS,
  PLATFORM_FOCUS_AREAS,
  SITE_CONFIG,
} from "@/lib/site";

export function BrandOverview() {
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900">
      <div
        aria-hidden="true"
        className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-cyan-200 bg-cyan-50 font-mono text-xl font-bold text-cyan-700 dark:border-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-300"
      >
        SP
      </div>

      <div className="space-y-1">
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          {SITE_CONFIG.brand}
        </h2>
        <p className="text-sm font-medium text-cyan-700 dark:text-cyan-400">
          {SITE_CONFIG.tagline}
        </p>
        <p className="text-xs text-slate-600 dark:text-slate-400">{SITE_CONFIG.supportingLine}</p>
      </div>
    </div>
  );
}

export function PhilosophyGrid() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {ENGINEERING_PHILOSOPHY.map((item) => (
        <div
          key={item.title}
          className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {item.title}
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {item.description}
          </p>
        </div>
      ))}
    </div>
  );
}

export function EditorialPrinciples() {
  return (
    <ul className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-6 text-sm leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
      {EDITORIAL_PRINCIPLES.map((principle, idx) => (
        <li key={idx} className="flex gap-2.5">
          <span
            aria-hidden="true"
            className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-600 dark:bg-cyan-400"
          />
          <span>{principle}</span>
        </li>
      ))}
    </ul>
  );
}

export function ContentAccuracy() {
  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 text-sm leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
      {CONTENT_ACCURACY_PARAGRAPHS.map((paragraph, idx) => (
        <p key={idx}>{paragraph}</p>
      ))}
    </div>
  );
}

export function ExpertiseChips({ items = PLATFORM_FOCUS_AREAS }: { items?: string[] }) {
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Core focus areas">
      {items.map((area) => (
        <li
          key={area}
          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
        >
          {area}
        </li>
      ))}
    </ul>
  );
}

export function MissionStatement() {
  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 text-sm leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
      {MISSION_PARAGRAPHS.map((paragraph, idx) => (
        <p key={idx}>{paragraph}</p>
      ))}
    </div>
  );
}

export function IndependenceDisclaimer() {
  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-6 text-sm leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">
      <p>{SITE_CONFIG.disclaimer}</p>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Learning progress is stored locally in your browser only. Visit the{" "}
        <Link href="/progress/" className="underline hover:text-cyan-700 dark:hover:text-cyan-300">
          Progress
        </Link>{" "}
        page to export or import it.
      </p>
    </div>
  );
}

export function OrganizationByline({
  publishedAt,
  updatedAt,
}: {
  publishedAt?: string;
  updatedAt?: string;
}) {
  return (
    <aside className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          Published by{" "}
          <Link
            href="/about/"
            className="font-semibold text-slate-900 underline decoration-cyan-500/60 underline-offset-2 hover:text-cyan-700 dark:text-slate-100 dark:hover:text-cyan-300"
          >
            {SITE_CONFIG.brand}
          </Link>{" "}
          <span>· {SITE_CONFIG.positioning}</span>
        </div>
        {(publishedAt || updatedAt) && (
          <div className="flex flex-wrap gap-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
            {publishedAt ? <span>Published {publishedAt}</span> : null}
            {updatedAt ? <span>Updated {updatedAt}</span> : null}
          </div>
        )}
      </div>
    </aside>
  );
}
