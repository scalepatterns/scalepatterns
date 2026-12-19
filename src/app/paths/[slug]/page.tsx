import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TOPIC_BY_SLUG, type CatalogTopic } from "@/lib/catalog";
import { LEARNING_PATHS, getPathBySlug } from "@/lib/paths";
import { ProgressBar, TopicList } from "@/components/LessonInteractive";

export const dynamicParams = false;

export function generateStaticParams() {
  return LEARNING_PATHS.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const pathDef = getPathBySlug(slug);
  if (!pathDef) return {};
  return {
    title: pathDef.title,
    description: pathDef.description,
    alternates: { canonical: `/paths/${pathDef.slug}/` },
  };
}

export default async function PathPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const pathDef = getPathBySlug(slug);
  if (!pathDef) notFound();

  const topics = pathDef.topics
    .map((s) => TOPIC_BY_SLUG.get(s))
    .filter((t): t is CatalogTopic => Boolean(t));

  return (
    <div className="space-y-6">
      <div className="text-xs text-slate-500 dark:text-slate-400">
        <Link href="/" className="hover:text-violet-600 dark:hover:text-violet-400">
          Home
        </Link>{" "}
        / <span>Paths</span> / <span>{pathDef.title}</span>
      </div>

      <div className="space-y-2">
        <span
          className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
            pathDef.level === "Beginner"
              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
              : "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300"
          }`}
        >
          {pathDef.level} Path
        </span>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-slate-100">
          {pathDef.title}
        </h1>
        <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-400">
          {pathDef.description}
        </p>
        <div className="max-w-md pt-2">
          <ProgressBar slugs={pathDef.topics} />
        </div>
      </div>

      <TopicList topics={topics} />
    </div>
  );
}
