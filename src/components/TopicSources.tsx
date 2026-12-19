import { ExternalLink, Flag, ShieldCheck } from "lucide-react";
import type { TopicSource } from "@/lib/schema";
import { getIssueReportUrl } from "@/lib/site";

const SOURCE_TYPE_LABELS: Record<NonNullable<TopicSource["type"]>, string> = {
  standard: "Standard / Spec",
  "official-doc": "Official Docs",
  "engineering-guide": "Engineering Guide",
  paper: "Research Paper",
};

export function TopicSources({
  slug,
  title,
  sources,
  verifiedAt,
  updatedAt,
}: {
  slug: string;
  title: string;
  sources?: TopicSource[];
  verifiedAt?: string;
  updatedAt?: string;
}) {
  const issueUrl = getIssueReportUrl(slug, title, verifiedAt ?? updatedAt);
  const hasSources = Boolean(sources && sources.length > 0);

  if (!hasSources && !verifiedAt && !issueUrl) {
    return null;
  }

  return (
    <section
      aria-labelledby="topic-sources-heading"
      className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-900/60"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck
            className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
            aria-hidden="true"
          />
          <h2
            id="topic-sources-heading"
            className="text-sm font-semibold text-slate-800 dark:text-slate-200"
          >
            Primary Sources &amp; Industrial References
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {verifiedAt ? (
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-medium text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300">
              Verified {verifiedAt}
            </span>
          ) : null}

          {issueUrl ? (
            <a
              href={issueUrl}
              target={issueUrl.startsWith("http") ? "_blank" : undefined}
              rel={issueUrl.startsWith("http") ? "noopener noreferrer" : undefined}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 underline decoration-slate-300 underline-offset-2 hover:text-cyan-700 dark:text-slate-400 dark:decoration-slate-700 dark:hover:text-cyan-300"
            >
              <Flag className="h-3 w-3" aria-hidden="true" />
              Report an inaccuracy
            </a>
          ) : null}
        </div>
      </div>

      {hasSources ? (
        <ul className="space-y-2">
          {sources!.map((src) => (
            <li
              key={src.url}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/70"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {src.org}
                </span>
                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-cyan-700 hover:underline dark:text-cyan-400"
                >
                  <span>{src.title}</span>
                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                </a>
              </div>

              <div className="flex items-center gap-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {src.type ? <span>{SOURCE_TYPE_LABELS[src.type]}</span> : null}
                {src.verifiedAt ? <span>· checked {src.verifiedAt}</span> : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
