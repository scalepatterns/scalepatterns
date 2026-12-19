import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  TOPIC_BY_SLUG,
  TRACKS,
  getStreamById,
  getTopicsByTrack,
  getTrackBySlug,
  type CatalogTopic,
} from "@/lib/catalog";
import { ProgressBar, TopicList } from "@/components/LessonInteractive";

export const dynamicParams = false;

export function generateStaticParams() {
  return TRACKS.map((t) => ({ slug: t.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const track = getTrackBySlug(slug);
  if (!track) return {};
  return {
    title: track.title,
    description: track.description,
    alternates: { canonical: `/tracks/${track.slug}/` },
  };
}

export default async function TrackPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const track = getTrackBySlug(slug);
  if (!track) notFound();

  const stream = getStreamById(track.stream);
  const topics = getTopicsByTrack(track.slug);
  const sharedTopics = (track.sharedTopics ?? [])
    .map((s) => TOPIC_BY_SLUG.get(s))
    .filter((t): t is CatalogTopic => Boolean(t));
  const allSlugs = [...topics, ...sharedTopics].map((t) => t.slug);

  return (
    <div className="space-y-6">
      <div className="text-xs text-slate-500 dark:text-slate-400">
        <Link href="/" className="hover:text-cyan-600 dark:hover:text-cyan-400">
          Home
        </Link>{" "}
        /{" "}
        {stream ? (
          <>
            <Link
              href={`/streams/${stream.id}/`}
              className="hover:text-cyan-600 dark:hover:text-cyan-400"
            >
              {stream.title}
            </Link>{" "}
            /{" "}
          </>
        ) : null}
        <span>Track {String(track.number).padStart(2, "0")}</span>
      </div>

      <div className="space-y-2">
        <p className="font-mono text-xs font-semibold text-cyan-600 uppercase dark:text-cyan-400">
          {stream?.shortTitle ?? "Track"} · Track {String(track.number).padStart(2, "0")}
          {track.duration ? ` · ${track.duration}` : ""}
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-slate-100">
          {track.title}
        </h1>
        <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-400">{track.description}</p>
        <div className="max-w-md pt-2">
          <ProgressBar slugs={allSlugs} />
        </div>
      </div>

      {track.deliverables?.length ? (
        <section className="rounded-2xl border border-cyan-200/80 bg-cyan-50/40 p-5 dark:border-cyan-900/60 dark:bg-cyan-950/20">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Build Deliverables
          </h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {track.deliverables.map((d) => (
              <div
                key={d.title}
                className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {d.title}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {d.description}
                </p>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <TopicList topics={topics} />

      {sharedTopics.length > 0 ? (
        <section className="space-y-3 pt-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Shared Core Foundations
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Core engineering topics shared across ScalePatterns streams.
            </p>
          </div>
          <TopicList topics={sharedTopics} />
        </section>
      ) : null}
    </div>
  );
}
