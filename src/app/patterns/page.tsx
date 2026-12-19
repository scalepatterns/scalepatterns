import type { Metadata } from "next";
import Link from "next/link";
import { PatternsMatrix } from "@/components/PatternsMatrix";

export const metadata: Metadata = {
  title: "Quick-Reference Pattern Matrix",
  description:
    "Map production bottlenecks and system design triggers directly to architectural patterns, accepted trade-offs, and ScalePatterns deep dives.",
  alternates: {
    canonical: "/patterns/",
  },
};

export default function PatternsPage() {
  return (
    <div className="space-y-8">
      <div className="text-xs text-slate-500 dark:text-slate-400">
        <Link href="/" className="hover:text-cyan-600 dark:hover:text-cyan-400">
          Home
        </Link>{" "}
        / <span>Pattern Matrix</span>
      </div>

      <section className="space-y-2">
        <p className="font-mono text-xs font-semibold tracking-wider text-cyan-600 uppercase dark:text-cyan-400">
          Quick Reference · Problem → Pattern → Trade-Off
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Architecture Pattern Matrix
        </h1>
        <p className="max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">
          Every pattern solves one bottleneck and creates a new trade-off. Filter by domain or
          symptom to jump straight to the matching ScalePatterns lesson.
        </p>
      </section>

      <PatternsMatrix />
    </div>
  );
}
