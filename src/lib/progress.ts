"use client";

import { useSyncExternalStore } from "react";
import { TOPIC_BY_SLUG } from "./catalog";
import { MAX_PROGRESS_IMPORT_BYTES, ProgressData, ProgressDataSchema } from "./schema";

const STORAGE_KEY = "sdt-progress";

const EMPTY_PROGRESS: ProgressData = {
  version: 1,
  completed: [],
  bookmarked: [],
  visited: [],
  quizzes: {},
};

let cachedRaw: string | null = null;
let cachedParsed: ProgressData = EMPTY_PROGRESS;
const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function readSnapshot(): ProgressData {
  if (typeof window === "undefined") return EMPTY_PROGRESS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) return cachedParsed;
    cachedRaw = raw;
    if (!raw) {
      cachedParsed = EMPTY_PROGRESS;
      return cachedParsed;
    }
    const parsed = ProgressDataSchema.safeParse(JSON.parse(raw));
    cachedParsed = parsed.success ? parsed.data : EMPTY_PROGRESS;
    return cachedParsed;
  } catch {
    return EMPTY_PROGRESS;
  }
}

function writeSnapshot(next: ProgressData): void {
  if (typeof window === "undefined") return;
  try {
    const raw = JSON.stringify(next);
    window.localStorage.setItem(STORAGE_KEY, raw);
    cachedRaw = raw;
    cachedParsed = next;
    emitChange();
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) {
      cachedRaw = null;
      listener();
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
    }
  };
}

export function useProgress(): ProgressData {
  return useSyncExternalStore(subscribe, readSnapshot, () => EMPTY_PROGRESS);
}

export function markVisited(slug: string): void {
  const cur = readSnapshot();
  const filtered = cur.visited.filter((v) => v.slug !== slug);
  const nextVisited = [{ slug, at: Date.now() }, ...filtered].slice(0, 500);
  writeSnapshot({ ...cur, visited: nextVisited });
}

export function toggleComplete(slug: string): void {
  const cur = readSnapshot();
  const exists = cur.completed.includes(slug);
  const completed = exists
    ? cur.completed.filter((s) => s !== slug)
    : [...cur.completed, slug];
  writeSnapshot({ ...cur, completed });
}

export function toggleBookmark(slug: string): void {
  const cur = readSnapshot();
  const exists = cur.bookmarked.includes(slug);
  const bookmarked = exists
    ? cur.bookmarked.filter((s) => s !== slug)
    : [...cur.bookmarked, slug];
  writeSnapshot({ ...cur, bookmarked });
}

export function recordQuiz(
  slug: string,
  level: "beginner" | "intermediate",
  scorePct: number
): void {
  const cur = readSnapshot();
  const prevEntry = cur.quizzes[slug] ?? {};
  const prevScore = prevEntry[level] ?? 0;
  const best = Math.max(prevScore, Math.round(scorePct));
  writeSnapshot({
    ...cur,
    quizzes: {
      ...cur.quizzes,
      [slug]: {
        ...prevEntry,
        [level]: best,
      },
    },
  });
}

export function setPreferredLevel(preferredLevel: "beginner" | "intermediate"): void {
  const cur = readSnapshot();
  if (cur.preferredLevel === preferredLevel) return;
  writeSnapshot({ ...cur, preferredLevel });
}

export function exportProgressJson(): string {
  return JSON.stringify(readSnapshot(), null, 2);
}

export function importProgressJson(rawText: string): { ok: true } | { ok: false; error: string } {
  if (new Blob([rawText]).size > MAX_PROGRESS_IMPORT_BYTES) {
    return { ok: false, error: "Import file exceeds 256 KB size limit." };
  }
  let json: unknown;
  try {
    json = JSON.parse(rawText);
  } catch {
    return { ok: false, error: "Invalid JSON file." };
  }
  const parsed = ProgressDataSchema.safeParse(json);
  if (!parsed.success) {
    return {
      ok: false,
      error: `Invalid progress format: ${parsed.error.issues[0]?.message ?? "schema mismatch"}`,
    };
  }

  const forbidden = new Set(["__proto__", "constructor", "prototype"]);
  const safeQuizzes: ProgressData["quizzes"] = Object.create(null);
  for (const [slug, scores] of Object.entries(parsed.data.quizzes)) {
    if (!forbidden.has(slug) && TOPIC_BY_SLUG.has(slug)) {
      safeQuizzes[slug] = scores;
    }
  }

  const sanitized: ProgressData = {
    version: 1,
    ...(parsed.data.preferredLevel ? { preferredLevel: parsed.data.preferredLevel } : {}),
    completed: Array.from(new Set(parsed.data.completed)).filter((s) => TOPIC_BY_SLUG.has(s)),
    bookmarked: Array.from(new Set(parsed.data.bookmarked)).filter((s) => TOPIC_BY_SLUG.has(s)),
    visited: parsed.data.visited.filter((v) => TOPIC_BY_SLUG.has(v.slug)),
    quizzes: { ...safeQuizzes },
  };

  writeSnapshot(sanitized);
  return { ok: true };
}

export function resetProgress(): void {
  writeSnapshot(EMPTY_PROGRESS);
}
