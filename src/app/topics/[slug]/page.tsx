import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import {
  TOPICS,
  TOPIC_BY_SLUG,
  getStreamById,
  getTopicBySlug,
  getTopicsByTrack,
  getTrackBySlug,
  type CatalogTopic,
} from "@/lib/catalog";
import { loadTopicBySlug } from "@/lib/content";
import { SITE_CONFIG } from "@/lib/site";
import { OrganizationByline } from "@/components/CreatorProfile";
import { Markdown, extractMarkdownHeadings } from "@/components/Markdown";
import { TopicToc, TrackSidebar, type TocSectionLink } from "@/components/TopicSidebar";
import { TopicSources } from "@/components/TopicSources";
import { SimulatorHost } from "@/components/sims/SimulatorHost";
import {
  LevelTabs,
  PrereqHint,
  Quiz,
  Scenario,
  TopicActions,
  TradeoffDrill,
} from "@/components/LessonInteractive";

export const dynamicParams = false;

export function generateStaticParams() {
  return TOPICS.map((t) => ({ slug: t.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const topic = getTopicBySlug(slug);
  if (!topic) return {};
  return {
    title: topic.title,
    description: topic.summary,
    alternates: {
      canonical: `/topics/${topic.slug}/`,
    },
    openGraph: {
      type: "article",
      title: `${topic.title} | ${SITE_CONFIG.brand}`,
      description: topic.summary,
      url: `${SITE_CONFIG.domain}/topics/${topic.slug}/`,
    },
  };
}

export default async function TopicPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const catalogTopic = getTopicBySlug(slug);
  if (!catalogTopic) notFound();

  const track = getTrackBySlug(catalogTopic.track);
  const parsed = loadTopicBySlug(slug);
  if (!track || !parsed) notFound();
  const stream = getStreamById(track.stream);

  const { frontmatter, beginner, intermediate, workedExample } = parsed;
  const trackTopics = getTopicsByTrack(track.slug);
  const idxInTrack = trackTopics.findIndex((t) => t.slug === slug);
  const prevTopic = idxInTrack > 0 ? trackTopics[idxInTrack - 1] : null;
  const nextTopic =
    idxInTrack >= 0 && idxInTrack < trackTopics.length - 1 ? trackTopics[idxInTrack + 1] : null;

  const relatedTopics = frontmatter.related
    .map((s) => TOPIC_BY_SLUG.get(s))
    .filter((t): t is CatalogTopic => Boolean(t));

  const articleJsonLd = {
    "@context": "https://schema.org",
    "@type": "TechArticle",
    headline: frontmatter.title,
    description: frontmatter.summary,
    url: `${SITE_CONFIG.domain}/topics/${frontmatter.slug}/`,
    publisher: {
      "@type": "Organization",
      "@id": `${SITE_CONFIG.domain}/#organization`,
      name: SITE_CONFIG.brand,
      url: SITE_CONFIG.domain,
    },
    author: {
      "@type": "Organization",
      "@id": `${SITE_CONFIG.domain}/#organization`,
      name: SITE_CONFIG.brand,
      url: `${SITE_CONFIG.domain}/`,
    },
    ...(frontmatter.publishedAt ? { datePublished: frontmatter.publishedAt } : {}),
    ...(frontmatter.updatedAt || frontmatter.verifiedAt
      ? { dateModified: frontmatter.updatedAt ?? frontmatter.verifiedAt }
      : {}),
    ...(frontmatter.sources && frontmatter.sources.length > 0
      ? {
          citation: frontmatter.sources.map((src) => ({
            "@type": "CreativeWork",
            name: src.title,
            url: src.url,
            publisher: {
              "@type": "Organization",
              name: src.org,
            },
          })),
        }
      : {}),
  };

  const beginnerHeadings = extractMarkdownHeadings(beginner, "beginner");
  const intermediateHeadings = extractMarkdownHeadings(intermediate, "intermediate");
  const sectionLinks: TocSectionLink[] = [
    ...(catalogTopic.simulator || workedExample ? [{ id: "section-try-it", label: "Try it" }] : []),
    { id: "section-quiz", label: "Quiz" },
    { id: "section-scenario", label: "Production Scenario" },
    ...(frontmatter.tradeoff ? [{ id: "section-tradeoff", label: "Trade-Off Drill" }] : []),
    ...(frontmatter.sources && frontmatter.sources.length > 0
      ? [{ id: "section-sources", label: "Primary Sources" }]
      : []),
    ...(relatedTopics.length > 0 ? [{ id: "section-related", label: "Related Topics" }] : []),
  ];

  return (
    <div className="xl:grid xl:grid-cols-[15rem_minmax(0,1fr)_13rem] xl:gap-8 2xl:grid-cols-[18rem_minmax(0,1fr)_16rem] 2xl:gap-12">
      <TrackSidebar
        trackSlug={track.slug}
        trackTitle={track.title}
        streamTitle={stream?.shortTitle}
        topics={trackTopics.map((t) => ({ slug: t.slug, number: t.number, title: t.title }))}
        currentSlug={frontmatter.slug}
      />

      <article className="min-w-0 space-y-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(articleJsonLd) }}
      />
      <nav className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
        <Link href="/" className="hover:text-cyan-600 dark:hover:text-cyan-400">
          Home
        </Link>
        {stream ? (
          <>
            <span>/</span>
            <Link
              href={`/streams/${stream.id}/`}
              className="hover:text-cyan-600 dark:hover:text-cyan-400"
            >
              {stream.title}
            </Link>
          </>
        ) : null}
        <span>/</span>
        <Link
          href={`/tracks/${track.slug}/`}
          className="hover:text-cyan-600 dark:hover:text-cyan-400"
        >
          {track.title}
        </Link>
        <span>/</span>
        <span className="text-slate-700 dark:text-slate-200">{frontmatter.title}</span>
      </nav>

      <header className="space-y-3 border-b border-slate-200 pb-6 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono text-xs font-semibold text-violet-600 uppercase dark:text-violet-400">
              Topic {frontmatter.number}
            </p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {frontmatter.title}
            </h1>
          </div>
          <TopicActions slug={frontmatter.slug} />
        </div>
        <p className="max-w-3xl text-base text-slate-600 dark:text-slate-400">
          {frontmatter.summary}
        </p>
        <PrereqHint prerequisites={frontmatter.prerequisites} />
        {frontmatter.publishedAt || frontmatter.updatedAt ? (
          <OrganizationByline
            publishedAt={frontmatter.publishedAt}
            updatedAt={frontmatter.updatedAt}
          />
        ) : null}
      </header>

      <LevelTabs
        beginner={<Markdown source={beginner} idPrefix="beginner" />}
        intermediate={<Markdown source={intermediate} idPrefix="intermediate" />}
      />

      {catalogTopic.simulator || workedExample ? (
        <section id="section-try-it" className="scroll-mt-20 space-y-4">
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Try it</h2>
          {catalogTopic.simulator ? (
            <SimulatorHost id={catalogTopic.simulator} slug={frontmatter.slug} />
          ) : null}
          {workedExample ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <p className="mb-3 text-xs font-bold tracking-wider text-indigo-600 uppercase dark:text-indigo-400">
                WORKED EXAMPLE
              </p>
              <Markdown source={workedExample} idPrefix="example" />
            </div>
          ) : null}
        </section>
      ) : null}

      <div id="section-quiz" className="scroll-mt-20">
        <Quiz
          slug={frontmatter.slug}
          beginner={frontmatter.quiz.beginner}
          intermediate={frontmatter.quiz.intermediate}
        />
      </div>

      <div id="section-scenario" className="scroll-mt-20">
        <Scenario
          promptNode={<Markdown source={frontmatter.scenario.prompt} idPrefix="scenario-prompt" />}
          hints={frontmatter.scenario.hints}
          answerNode={<Markdown source={frontmatter.scenario.answer} idPrefix="scenario-answer" />}
        />
      </div>

      {frontmatter.tradeoff ? (
        <div id="section-tradeoff" className="scroll-mt-20">
          <TradeoffDrill slug={frontmatter.slug} tradeoff={frontmatter.tradeoff} />
        </div>
      ) : null}

      <div id="section-sources" className="scroll-mt-20">
        <TopicSources
          slug={frontmatter.slug}
          title={frontmatter.title}
          sources={frontmatter.sources}
          verifiedAt={frontmatter.verifiedAt}
          updatedAt={frontmatter.updatedAt}
        />
      </div>

      {relatedTopics.length > 0 ? (
        <section id="section-related" className="scroll-mt-20 space-y-2.5">
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-300">
            Related Topics
          </h2>
          <div className="flex flex-wrap gap-2">
            {relatedTopics.map((rel) => (
              <Link
                key={rel.slug}
                href={`/topics/${rel.slug}/`}
                className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:border-violet-300 hover:text-violet-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-violet-700 dark:hover:text-violet-300"
              >
                #{rel.number} {rel.title}
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <nav className="flex items-center justify-between gap-4 border-t border-slate-200 pt-6 dark:border-slate-800">
        {prevTopic ? (
          <Link
            href={`/topics/${prevTopic.slug}/`}
            className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:border-violet-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>
              #{prevTopic.number} {prevTopic.title}
            </span>
          </Link>
        ) : (
          <span />
        )}

        {nextTopic ? (
          <Link
            href={`/topics/${nextTopic.slug}/`}
            className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:border-violet-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            <span>
              #{nextTopic.number} {nextTopic.title}
            </span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        ) : (
          <span />
        )}
      </nav>
    </article>

    <TopicToc
      beginnerHeadings={beginnerHeadings}
      intermediateHeadings={intermediateHeadings}
      sectionLinks={sectionLinks}
    />
    </div>
  );
}
