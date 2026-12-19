"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type Fuse from "fuse.js";
import { Search as SearchIcon } from "lucide-react";

interface SearchItem {
  number: number;
  slug: string;
  title: string;
  summary: string;
  streamBadge?: string;
  trackTitle: string;
}

export function Search() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const fuseRef = useRef<Fuse<SearchItem> | null>(null);
  const loadingRef = useRef<Promise<void> | null>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [ready, setReady] = useState(false);

  const ensureIndex = useCallback(async () => {
    if (fuseRef.current) return;
    if (loadingRef.current) {
      await loadingRef.current;
      return;
    }

    loadingRef.current = (async () => {
      try {
        const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
        const [{ default: FuseLib }, res] = await Promise.all([
          import("fuse.js"),
          fetch(`${basePath}/search-index.json`),
        ]);
        if (!res.ok) return;
        const items = (await res.json()) as SearchItem[];
        fuseRef.current = new FuseLib(items, {
          keys: [
            { name: "title", weight: 3 },
            { name: "summary", weight: 1 },
            { name: "slug", weight: 1 },
          ],
          threshold: 0.35,
          ignoreLocation: true,
        });
        setReady(true);
      } catch {
        // Ignore transient fetch errors
      } finally {
        loadingRef.current = null;
      }
    })();

    await loadingRef.current;
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        void ensureIndex();
        inputRef.current?.focus();
        setOpen(true);
      } else if (e.key === "/" && !inInput) {
        e.preventDefault();
        void ensureIndex();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [ensureIndex]);

  const results: SearchItem[] =
    ready && query.trim() && fuseRef.current
      ? fuseRef.current
          .search(query.trim())
          .slice(0, 8)
          .map((r) => r.item)
      : [];

  const goTo = (slug: string) => {
    setOpen(false);
    setQuery("");
    router.push(`/topics/${slug}/`);
  };

  return (
    <div className="relative w-44 sm:w-64">
      <div className="relative flex items-center">
        <SearchIcon className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
        <input
          ref={inputRef}
          type="search"
          value={query}
          placeholder="Search (Ctrl+K)"
          aria-label="Search topics"
          onFocus={() => {
            void ensureIndex();
            setOpen(true);
          }}
          onBlur={() => {
            setTimeout(() => setOpen(false), 150);
          }}
          onChange={(e) => {
            void ensureIndex();
            setQuery(e.target.value);
            setActiveIndex(0);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setOpen(false);
              inputRef.current?.blur();
            } else if (e.key === "ArrowDown" && results.length > 0) {
              e.preventDefault();
              setActiveIndex((i) => (i + 1) % results.length);
            } else if (e.key === "ArrowUp" && results.length > 0) {
              e.preventDefault();
              setActiveIndex((i) => (i - 1 + results.length) % results.length);
            } else if (e.key === "Enter" && results[activeIndex]) {
              e.preventDefault();
              goTo(results[activeIndex].slug);
            }
          }}
          className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pr-2 pl-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cyan-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:bg-slate-950"
        />
      </div>

      {open && query.trim().length > 0 ? (
        <div className="absolute right-0 z-50 mt-1.5 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900">
          {!ready ? (
            <div className="px-3.5 py-3 text-xs text-slate-500 dark:text-slate-400">
              Loading search index...
            </div>
          ) : results.length === 0 ? (
            <div className="px-3.5 py-3 text-xs text-slate-500 dark:text-slate-400">
              No matching topics.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {results.map((item, idx) => {
                const active = idx === activeIndex;
                return (
                  <li key={item.slug}>
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        goTo(item.slug);
                      }}
                      className={`flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-sm ${
                        active
                          ? "bg-cyan-50 text-cyan-950 dark:bg-cyan-950/60 dark:text-cyan-100"
                          : "hover:bg-slate-50 dark:hover:bg-slate-800/70"
                      }`}
                    >
                      <span className="font-medium">
                        <span className="mr-1.5 font-mono text-xs text-slate-400">
                          #{item.number}
                        </span>
                        {item.title}
                      </span>
                      <span className="shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
                        {item.streamBadge ? `[${item.streamBadge}] ` : ""}
                        {item.trackTitle}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
