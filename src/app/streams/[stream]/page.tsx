import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  STREAMS,
  getStreamById,
  getTopicsByStream,
  getTopicsByTrack,
  getTracksByStream,
} from "@/lib/catalog";
import { ProgressBar } from "@/components/LessonInteractive";

export const dynamicParams = false;

export function generateStaticParams() {
  return STREAMS.map((s) => ({ stream: s.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ stream: string }>;
}): Promise<Metadata> {
  const { stream } = await params;
  const streamDef = getStreamById(stream);
  if (!streamDef) return {};
  return {
    title: streamDef.title,
    description: streamDef.description,
    alternates: { canonical: `/streams/${streamDef.id}/` },
  };
}

export default async function StreamPage({
  params,
}: {
  params: Promise<{ stream: string }>;
}) {
  const { stream } = await params;
  const streamDef = getStreamById(stream);
  if (!streamDef) notFound();

  const tracks = getTracksByStream(streamDef.id);
  const streamTopicSlugs = Array.from(
    new Set(tracks.flatMap((t) => getTopicsByTrack(t.slug, true).map((topic) => topic.slug)))
  );

  return (
    <div className="space-y-8">
      <div className="text-xs text-slate-500 dark:text-slate-400">
        <Link href="/" className="hover:text-cyan-600 dark:hover:text-cyan-400">
          Home
        </Link>{" "}
        / <span>{streamDef.title}</span>
      </div>

      <section className="rounded-3xl border border-slate-200 bg-gradient-to-br from-slate-50 via-white to-sky-50/60 p-6 sm:p-8 dark:border-slate-800 dark:from-slate-950 dark:via-slate-900 dark:to-sky-950/25">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-2xl space-y-2">
            <span className="inline-block rounded-full bg-cyan-100 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-800 dark:bg-cyan-950 dark:text-cyan-300">
              {streamDef.badge}
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
              {streamDef.title}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300">{streamDef.description}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {STREAMS.map((s) => (
              <Link
                key={s.id}
                href={`/streams/${s.id}/`}
                className={`rounded-xl border px-3.5 py-2 text-xs font-medium transition ${
                  s.id === streamDef.id
                    ? "border-cyan-500 bg-cyan-50 text-cyan-900 dark:border-cyan-400 dark:bg-cyan-950/60 dark:text-cyan-100"
                    : "border-slate-200 bg-white text-slate-700 hover:border-cyan-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                }`}
              >
                {s.title}
              </Link>
            ))}
          </div>
        </div>
        <div className="mt-5 max-w-md">
          <ProgressBar slugs={streamTopicSlugs} />
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {tracks.map((track, idx) => {
          const trackTopics = getTopicsByTrack(track.slug, true);
          return (
            <Link
              key={track.slug}
              href={`/tracks/${track.slug}/`}
              className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 transition hover:border-cyan-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-cyan-700"
            >
              <div>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="font-mono font-semibold">
                    {track.duration
                      ? `MODULE ${String(idx + 1).padStart(2, "0")} · ${track.duration}`
                      : `TRACK ${String(idx + 1).padStart(2, "0")}`}
                  </span>
                  <span>
                    {trackTopics.length} topics
                    {track.sharedTopics?.length ? ` (${track.sharedTopics.length} shared)` : ""}
                  </span>
                </div>
                <h2 className="mt-2 font-semibold text-slate-900 group-hover:text-cyan-600 dark:text-slate-100 dark:group-hover:text-cyan-400">
                  {track.title}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {track.description}
                </p>
                {track.deliverables?.length ? (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {track.deliverables.map((d) => (
                      <span
                        key={d.title}
                        className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      >
                        Build: {d.title}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
              <div className="mt-4">
                <ProgressBar slugs={trackTopics.map((t) => t.slug)} />
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
