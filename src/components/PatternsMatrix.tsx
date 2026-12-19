"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Search } from "lucide-react";
import {
  PATTERN_MATRIX_ENTRIES,
  type PatternCategory,
} from "@/lib/patterns-matrix";

const CATEGORIES: Array<"All" | PatternCategory> = [
  "All",
  "Traffic & APIs",
  "Databases & Caching",
  "Resilience & Ops",
  "Messaging & Async",
  "Security & AI",
];

export function PatternsMatrix() {
  const [category, setCategory] = useState<"All" | PatternCategory>("All");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PATTERN_MATRIX_ENTRIES.filter((entry) => {
      if (category !== "All" && entry.category !== category) return false;
      if (!q) return true;
      return (
        entry.problem.toLowerCase().includes(q) ||
        entry.pattern.toLowerCase().includes(q) ||
        entry.tradeoff.toLowerCase().includes(q)
      );
    });
  }, [category, query]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                category === cat
                  ? "border-cyan-500 bg-cyan-50 text-cyan-900 dark:border-cyan-400 dark:bg-cyan-950/60 dark:text-cyan-100"
                  : "border-slate-200 bg-white text-slate-600 hover:border-cyan-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by problem, pattern, or trade-off..."
            aria-label="Filter pattern matrix"
            className="h-9 w-full rounded-xl border border-slate-200 bg-white pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cyan-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                <th className="px-4 py-3">When You Hit This Problem</th>
                <th className="px-4 py-3">Pattern to Apply</th>
                <th className="px-4 py-3">Trade-Off You Accept</th>
                <th className="px-4 py-3 text-right">Deep Dive</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400"
                  >
                    No matching patterns. Try clearing your filter.
                  </td>
                </tr>
              ) : (
                filtered.map((entry) => (
                  <tr
                    key={entry.id}
                    className="transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-3 text-xs font-medium text-slate-800 dark:text-slate-200">
                      {entry.problem}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-cyan-700 dark:text-cyan-400">
                      {entry.pattern}
                    </td>
                    <td className="px-4 py-3 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {entry.tradeoff}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/topics/${entry.topicSlug}/`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-cyan-400 hover:text-cyan-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:border-cyan-500 dark:hover:text-cyan-300"
                      >
                        Read
                        <ArrowUpRight className="h-3 w-3" />
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400">
        Showing {filtered.length} of {PATTERN_MATRIX_ENTRIES.length} core architecture triggers.
      </p>
    </div>
  );
}
