"use client";

import Link from "next/link";
import { useProgress } from "@/lib/progress";
import type { TocHeading } from "@/components/Markdown";
import { CompletionDot } from "@/components/LessonInteractive";

export interface SidebarTopicItem {
  slug: string;
  number: number;
  title: string;
}

export interface TocSectionLink {
  id: string;
  label: string;
}

export function TrackSidebar({
  trackSlug,
  trackTitle,
  streamTitle,
  topics,
  currentSlug,
}: {
  trackSlug: string;
  trackTitle: string;
  streamTitle?: string;
  topics: SidebarTopicItem[];
  currentSlug: string;
}) {
  return (
    <aside
      aria-label="Track topics"
      className="hidden xl:sticky xl:top-20 xl:block xl:max-h-[calc(100vh-6rem)] xl:self-start xl:overflow-y-auto xl:pr-3"
    >
      <div className="space-y-3">
        <div>
          {streamTitle ? (
            <p className="font-mono text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
              {streamTitle}
            </p>
          ) : null}
          <Link
            href={`/tracks/${trackSlug}/`}
            className="mt-0.5 block text-sm font-semibold text-slate-900 hover:text-cyan-700 dark:text-slate-100 dark:hover:text-cyan-400"
          >
            {trackTitle}
          </Link>
        </div>

        <ul className="space-y-0.5 border-l border-slate-200 dark:border-slate-800">
          {topics.map((t) => {
            const active = t.slug === currentSlug;
            return (
              <li key={t.slug}>
                <Link
                  href={`/topics/${t.slug}/`}
                  aria-current={active ? "page" : undefined}
                  className={`-ml-px flex items-center gap-2 border-l-2 py-1.5 pl-3 pr-2 text-xs leading-snug transition ${
                    active
                      ? "border-cyan-600 bg-cyan-50/70 font-semibold text-cyan-800 dark:border-cyan-400 dark:bg-cyan-950/40 dark:text-cyan-200"
                      : "border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:text-slate-400 dark:hover:border-slate-600 dark:hover:text-slate-200"
                  }`}
                >
                  <CompletionDot slug={t.slug} />
                  <span className="min-w-0 truncate">
                    <span className="mr-1 font-mono text-[10px] text-slate-400">
                      #{t.number}
                    </span>
                    {t.title}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </aside>
  );
}

export function TopicToc({
  beginnerHeadings,
  intermediateHeadings,
  sectionLinks,
}: {
  beginnerHeadings: TocHeading[];
  intermediateHeadings: TocHeading[];
  sectionLinks: TocSectionLink[];
}) {
  const progress = useProgress();
  const level = progress.preferredLevel ?? "beginner";
  const headings = level === "beginner" ? beginnerHeadings : intermediateHeadings;

  if (headings.length === 0 && sectionLinks.length === 0) return null;

  return (
    <aside
      aria-label="On this page"
      className="hidden xl:sticky xl:top-20 xl:block xl:max-h-[calc(100vh-6rem)] xl:self-start xl:overflow-y-auto xl:pl-3"
    >
      <div className="space-y-4">
        <div>
          <p className="font-mono text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
            On this page
          </p>
          <p className="mt-1 text-[11px] font-medium text-cyan-700 capitalize dark:text-cyan-400">
            {level} lesson
          </p>
        </div>

        {headings.length > 0 ? (
          <ul className="space-y-1 border-l border-slate-200 text-xs dark:border-slate-800">
            {headings.map((h) => (
              <li key={h.id}>
                <a
                  href={`#${h.id}`}
                  className={`block border-l border-transparent py-1 leading-snug text-slate-600 transition hover:border-cyan-500 hover:text-cyan-700 dark:text-slate-400 dark:hover:border-cyan-400 dark:hover:text-cyan-300 ${
                    h.level === 3 ? "pl-5 text-[11px]" : "pl-3 font-medium"
                  }`}
                >
                  {h.text}
                </a>
              </li>
            ))}
          </ul>
        ) : null}

        {sectionLinks.length > 0 ? (
          <div className="space-y-1.5 border-t border-slate-200 pt-3 dark:border-slate-800">
            <p className="font-mono text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
              Practice &amp; sources
            </p>
            <ul className="space-y-1 text-xs">
              {sectionLinks.map((s) => (
                <li key={s.id}>
                  <a
                    href={`#${s.id}`}
                    className="block py-0.5 text-slate-600 hover:text-cyan-700 dark:text-slate-400 dark:hover:text-cyan-300"
                  >
                    {s.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
