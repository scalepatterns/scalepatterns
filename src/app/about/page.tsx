import type { Metadata } from "next";
import Link from "next/link";
import {
  BrandOverview,
  ContentAccuracy,
  EditorialPrinciples,
  ExpertiseChips,
  IndependenceDisclaimer,
  MissionStatement,
  PhilosophyGrid,
} from "@/components/CreatorProfile";
import { PLATFORM_FOCUS_AREAS, SITE_CONFIG } from "@/lib/site";

export const metadata: Metadata = {
  title: {
    absolute: "About ScalePatterns | Independent Engineering Platform",
  },
  description: SITE_CONFIG.description,
  alternates: {
    canonical: "/about/",
  },
  openGraph: {
    type: "website",
    title: "About ScalePatterns | Independent Engineering Platform",
    description: SITE_CONFIG.description,
    url: `${SITE_CONFIG.domain}/about/`,
  },
};

export default function AboutPage() {
  const organizationJsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${SITE_CONFIG.domain}/#organization`,
    name: SITE_CONFIG.brand,
    description: SITE_CONFIG.description,
    url: `${SITE_CONFIG.domain}/`,
    knowsAbout: PLATFORM_FOCUS_AREAS,
  };

  return (
    <div className="w-full space-y-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }}
      />

      <div className="text-xs text-slate-500 dark:text-slate-400">
        <Link href="/" className="hover:text-cyan-700 dark:hover:text-cyan-400">
          Home
        </Link>{" "}
        / <span>About</span>
      </div>

      <section className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-center lg:gap-10">
        <div className="max-w-3xl space-y-3">
          <p className="font-mono text-xs font-semibold tracking-wider text-cyan-700 uppercase dark:text-cyan-400">
            {SITE_CONFIG.positioning}
          </p>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl dark:text-slate-100">
            About {SITE_CONFIG.brand}
          </h1>
          <p className="text-base leading-relaxed text-slate-600 dark:text-slate-300">
            {SITE_CONFIG.description}
          </p>
        </div>

        <BrandOverview />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Our Mission</h2>
          <MissionStatement />
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Content Accuracy
          </h2>
          <ContentAccuracy />
        </section>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          Engineering Philosophy
        </h2>
        <PhilosophyGrid />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Editorial Principles
          </h2>
          <EditorialPrinciples />
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Independence and Disclaimer
          </h2>
          <IndependenceDisclaimer />
        </section>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          Core Focus Areas
        </h2>
        <ExpertiseChips />
      </section>
    </div>
  );
}
