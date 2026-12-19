import Link from "next/link";
import {
  STREAMS,
  TOPICS,
  TRACKS,
  getTopicsByStream,
  getTopicsByTrack,
  getTracksByStream,
} from "@/lib/catalog";
import { LEARNING_PATHS } from "@/lib/paths";
import { ContinueLearning, ProgressBar } from "@/components/LessonInteractive";

export default function HomePage() {
  const simTopicsCount = TOPICS.filter((t) => Boolean(t.simulator)).length;
  const allSlugs = TOPICS.map((t) => t.slug);

  return (
    <div className="space-y-12">
      <section className="rounded-3xl border border-slate-200 bg-gradient-to-br from-slate-50 via-white to-sky-50/60 p-6 sm:p-10 dark:border-slate-800 dark:from-slate-950 dark:via-slate-900 dark:to-sky-950/25">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-center lg:gap-10">
          <div className="max-w-3xl space-y-4">
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-5xl dark:text-white">
              Design for Scale.
              <span className="block text-cyan-600 dark:text-cyan-400">
                Engineer for Reliability.
              </span>
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-300">
              Learn system design, distributed systems and the engineering patterns behind modern
              infrastructure.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/streams/system-design/"
                className="rounded-xl bg-cyan-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-cyan-700 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400"
              >
                Start Learning
              </Link>
              <Link
                href="/#tracks"
                className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:border-cyan-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-cyan-500"
              >
                Explore Topics
              </Link>
            </div>
            <div className="flex flex-wrap gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              <span className="rounded-lg border border-slate-200 bg-white px-3 py-1 dark:border-slate-700/80 dark:bg-slate-800/80">
                System Design
              </span>
              <span className="rounded-lg border border-slate-200 bg-white px-3 py-1 dark:border-slate-700/80 dark:bg-slate-800/80">
                AI Engineering
              </span>
              <span className="rounded-lg border border-slate-200 bg-white px-3 py-1 dark:border-slate-700/80 dark:bg-slate-800/80">
                Security Engineering
              </span>
              <span className="rounded-lg border border-slate-200 bg-white px-3 py-1 dark:border-slate-700/80 dark:bg-slate-800/80">
                Forward Deployed
              </span>
              <span className="rounded-lg border border-slate-200 bg-white px-3 py-1 dark:border-slate-700/80 dark:bg-slate-800/80">
                Distributed Systems
              </span>
              <span className="rounded-lg border border-slate-200 bg-white px-3 py-1 dark:border-slate-700/80 dark:bg-slate-800/80">
                SRE
              </span>
            </div>
            <div className="flex flex-wrap gap-3 pt-1 text-xs font-medium text-slate-600 dark:text-slate-400">
              <span>{TOPICS.length} topics</span>
              <span>·</span>
              <span>{TRACKS.length} tracks</span>
              <span>·</span>
              <span>{simTopicsCount} interactive simulators</span>
            </div>
            <div className="max-w-md pt-2">
              <ProgressBar slugs={allSlugs} />
            </div>
            <div className="pt-2">
              <ContinueLearning />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {STREAMS.map((s) => {
              const streamTracks = getTracksByStream(s.id);
              const streamTopicCount = new Set(
                streamTracks.flatMap((t) => getTopicsByTrack(t.slug, true).map((topic) => topic.slug))
              ).size;
              return (
                <Link
                  key={s.id}
                  href={`/streams/${s.id}/`}
                  className="group rounded-2xl border border-slate-200/90 bg-white/90 p-4 transition hover:border-cyan-400 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900/90 dark:hover:border-cyan-600"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-cyan-100 px-2 py-0.5 text-[10px] font-semibold text-cyan-800 dark:bg-cyan-950 dark:text-cyan-300">
                      {s.shortTitle}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {streamTracks.length} {s.id === "fde" ? "mod" : "trk"}
                    </span>
                  </div>
                  <div className="mt-2.5 text-sm font-semibold text-slate-900 group-hover:text-cyan-600 dark:text-slate-100 dark:group-hover:text-cyan-400">
                    {s.title}
                  </div>
                  <div className="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400">
                    {streamTopicCount} topics
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      <section
        id="about"
        className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-center lg:gap-10">
          <div className="max-w-3xl space-y-3">
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              About ScalePatterns
            </h2>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              <strong>ScalePatterns</strong> is an independent educational platform dedicated to
              making system design, distributed systems, cloud infrastructure, and site reliability
              engineering accessible through practical, accurate, and structured learning.
            </p>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Every topic bridges foundational theory and production trade-offs using concise
              explanations, architecture diagrams, interactive simulators, and primary-source
              references.
            </p>
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Learn the principles. Understand the trade-offs. Design for scale.
            </p>
            <div className="pt-1">
              <Link
                href="/about/"
                className="inline-flex items-center text-sm font-medium text-cyan-700 hover:underline dark:text-cyan-400"
              >
                Learn more about ScalePatterns →
              </Link>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="font-mono text-lg font-bold text-cyan-700 dark:text-cyan-400">
                {TOPICS.length}
              </div>
              <div className="mt-0.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                Structured topics
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="font-mono text-lg font-bold text-cyan-700 dark:text-cyan-400">
                {simTopicsCount}
              </div>
              <div className="mt-0.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                Interactive simulators
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="font-mono text-lg font-bold text-cyan-700 dark:text-cyan-400">
                {TRACKS.length}
              </div>
              <div className="mt-0.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                Curated tracks
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="streams" className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Learning Streams
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Choose a domain stream or explore shared infrastructure foundations across all four.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {STREAMS.map((s) => {
            const streamTracks = getTracksByStream(s.id);
            const streamTopicSlugs = Array.from(
              new Set(
                streamTracks.flatMap((t) => getTopicsByTrack(t.slug, true).map((topic) => topic.slug))
              )
            );
            return (
              <Link
                key={s.id}
                href={`/streams/${s.id}/`}
                className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 transition hover:border-cyan-400 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-cyan-600"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-cyan-100 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-800 dark:bg-cyan-950 dark:text-cyan-300">
                      {s.shortTitle}
                    </span>
                    <span className="font-mono text-xs text-slate-400">
                      {streamTracks.length} {s.id === "fde" ? "modules" : "tracks"} · {streamTopicSlugs.length} topics
                    </span>
                  </div>
                  <h3 className="mt-3 text-lg font-semibold text-slate-900 group-hover:text-cyan-600 dark:text-white dark:group-hover:text-cyan-400">
                    {s.title}
                  </h3>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{s.description}</p>
                </div>
                <div className="mt-4">
                  <ProgressBar slugs={streamTopicSlugs} />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      <section id="paths" className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Learning Paths</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Curated sequences for beginner foundations and intermediate production engineering.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {LEARNING_PATHS.map((p) => (
            <Link
              key={p.slug}
              href={`/paths/${p.slug}/`}
              className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 transition hover:border-cyan-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-cyan-700"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      p.level === "Beginner"
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                        : "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300"
                    }`}
                  >
                    {p.level}
                  </span>
                  <span className="font-mono text-xs text-slate-400">{p.topics.length} topics</span>
                </div>
                <h3 className="mt-2.5 text-base font-semibold text-slate-900 group-hover:text-cyan-600 dark:text-slate-100 dark:group-hover:text-cyan-400">
                  {p.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {p.description}
                </p>
              </div>
              <div className="mt-4">
                <ProgressBar slugs={p.topics} />
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section id="tracks" className="space-y-8">
        {STREAMS.map((stream) => {
          const tracks = getTracksByStream(stream.id);
          return (
            <div key={stream.id} className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                    {stream.title} Tracks
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400">{stream.description}</p>
                </div>
                <Link
                  href={`/streams/${stream.id}/`}
                  className="text-xs font-medium text-cyan-600 hover:underline dark:text-cyan-400"
                >
                  Open {stream.shortTitle} stream →
                </Link>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {tracks.map((track, idx) => {
                  const topics = getTopicsByTrack(track.slug, true);
                  return (
                    <Link
                      key={track.slug}
                      href={`/tracks/${track.slug}/`}
                      className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 transition hover:border-cyan-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-cyan-700"
                    >
                      <div>
                        <div className="flex items-center justify-between text-xs text-slate-400">
                          <span className="font-mono font-semibold">
                            {stream.shortTitle} · {String(idx + 1).padStart(2, "0")}
                          </span>
                          <span>{topics.length} topics</span>
                        </div>
                        <h3 className="mt-2 font-semibold text-slate-900 group-hover:text-cyan-600 dark:text-slate-100 dark:group-hover:text-cyan-400">
                          {track.title}
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                          {track.description}
                        </p>
                      </div>
                      <div className="mt-4">
                        <ProgressBar slugs={topics.map((t) => t.slug)} />
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}
