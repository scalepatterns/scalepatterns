"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Bookmark,
  Check,
  CheckCircle2,
  Download,
  Lightbulb,
  RotateCcw,
  Trash2,
  Upload,
} from "lucide-react";
import {
  TOPICS,
  TOPIC_BY_SLUG,
  TRACKS,
  getTopicsByTrack,
  type CatalogTopic,
} from "@/lib/catalog";
import {
  exportProgressJson,
  importProgressJson,
  markVisited,
  recordQuiz,
  resetProgress,
  setPreferredLevel,
  toggleBookmark,
  toggleComplete,
  useProgress,
} from "@/lib/progress";
import type { QuizQuestion, Tradeoff } from "@/lib/schema";

export function CompletionDot({ slug }: { slug: string }) {
  const progress = useProgress();
  const isDone = progress.completed.includes(slug);
  const isStarted =
    !isDone &&
    (progress.visited.some((v) => v.slug === slug) || Boolean(progress.quizzes[slug]));

  if (isDone) {
    return (
      <span
        title="Completed"
        className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500"
      />
    );
  }
  if (isStarted) {
    return (
      <span
        title="Started"
        className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-amber-400"
      />
    );
  }
  return (
    <span
      title="Not started"
      className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border-2 border-slate-300 dark:border-slate-600"
    />
  );
}

export function TopicActions({ slug }: { slug: string }) {
  const progress = useProgress();

  useEffect(() => {
    markVisited(slug);
  }, [slug]);

  const completed = progress.completed.includes(slug);
  const bookmarked = progress.bookmarked.includes(slug);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => toggleComplete(slug)}
        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
          completed
            ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
            : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        }`}
      >
        <CheckCircle2 className="h-3.5 w-3.5" />
        {completed ? "Completed" : "Mark as complete"}
      </button>

      <button
        type="button"
        onClick={() => toggleBookmark(slug)}
        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
          bookmarked
            ? "border-violet-300 bg-violet-50 text-violet-800 dark:border-violet-800 dark:bg-violet-950/60 dark:text-violet-200"
            : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        }`}
      >
        <Bookmark className={`h-3.5 w-3.5 ${bookmarked ? "fill-current" : ""}`} />
        {bookmarked ? "Bookmarked" : "Bookmark"}
      </button>
    </div>
  );
}

export function PrereqHint({ prerequisites }: { prerequisites: string[] }) {
  const progress = useProgress();
  const incomplete = prerequisites
    .filter((slug) => !progress.completed.includes(slug))
    .map((slug) => TOPIC_BY_SLUG.get(slug))
    .filter((t): t is CatalogTopic => Boolean(t));

  if (incomplete.length === 0) return null;

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
      <span className="font-semibold">Suggested first: </span>
      {incomplete.map((t, i) => (
        <React.Fragment key={t.slug}>
          {i > 0 ? ", " : ""}
          <Link href={`/topics/${t.slug}/`} className="underline hover:text-amber-700 dark:hover:text-amber-100">
            #{t.number} {t.title}
          </Link>
        </React.Fragment>
      ))}
    </div>
  );
}

export function LevelTabs({
  beginner,
  intermediate,
}: {
  beginner: React.ReactNode;
  intermediate: React.ReactNode;
}) {
  const progress = useProgress();
  const tab = progress.preferredLevel ?? "beginner";

  return (
    <div className="space-y-4">
      <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900">
        <button
          type="button"
          onClick={() => setPreferredLevel("beginner")}
          className={`rounded-lg px-4 py-1.5 text-sm font-medium transition ${
            tab === "beginner"
              ? "bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100"
              : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
          }`}
        >
          Beginner
        </button>
        <button
          type="button"
          onClick={() => setPreferredLevel("intermediate")}
          className={`rounded-lg px-4 py-1.5 text-sm font-medium transition ${
            tab === "intermediate"
              ? "bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100"
              : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
          }`}
        >
          Intermediate
        </button>
      </div>

      <div className={tab === "beginner" ? "block" : "hidden"}>{beginner}</div>
      <div className={tab === "intermediate" ? "block" : "hidden"}>{intermediate}</div>
    </div>
  );
}

const OPTION_LETTERS = ["A", "B", "C", "D", "E"];

export function Quiz({
  slug,
  beginner,
  intermediate,
}: {
  slug: string;
  beginner: QuizQuestion[];
  intermediate: QuizQuestion[];
}) {
  const progress = useProgress();
  const level = progress.preferredLevel ?? "beginner";
  const [answers, setAnswers] = useState<Record<string, Record<number, number>>>({
    beginner: {},
    intermediate: {},
  });

  const questions = level === "beginner" ? beginner : intermediate;
  const picked = answers[level] ?? {};
  const allAnswered = questions.every((_, idx) => picked[idx] !== undefined);
  const correctCount = questions.filter((q, idx) => picked[idx] === q.answer).length;
  const currentScorePct = Math.round((correctCount / questions.length) * 100);

  const storedBest = progress.quizzes[slug]?.[level];

  const choose = (qIdx: number, optIdx: number) => {
    if (picked[qIdx] !== undefined) return;
    const nextLevelAnswers = { ...picked, [qIdx]: optIdx };
    setAnswers((prev) => ({ ...prev, [level]: nextLevelAnswers }));

    if (questions.every((_, idx) => nextLevelAnswers[idx] !== undefined)) {
      const right = questions.filter((q, idx) => nextLevelAnswers[idx] === q.answer).length;
      recordQuiz(slug, level, Math.round((right / questions.length) * 100));
    }
  };

  const retry = () => {
    setAnswers((prev) => ({ ...prev, [level]: {} }));
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Quiz</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Test your understanding at each level.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-950">
          {(["beginner", "intermediate"] as const).map((lvl) => {
            const best = progress.quizzes[slug]?.[lvl];
            return (
              <button
                key={lvl}
                type="button"
                onClick={() => setPreferredLevel(lvl)}
                className={`rounded-lg px-3 py-1 text-xs font-medium capitalize transition ${
                  level === lvl
                    ? "bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                {lvl}
                {best !== undefined ? ` (${best}%)` : ""}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-5 space-y-6">
        {questions.map((q, qIdx) => {
          const userPick = picked[qIdx];
          const answered = userPick !== undefined;
          const isRight = userPick === q.answer;

          return (
            <div key={`${level}-${qIdx}`} className="space-y-2.5">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {qIdx + 1}. {q.question}
              </p>

              <div className="space-y-2">
                {q.options.map((opt, optIdx) => {
                  let cls =
                    "border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800/70";
                  if (answered) {
                    if (optIdx === q.answer) {
                      cls =
                        "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-100";
                    } else if (optIdx === userPick) {
                      cls =
                        "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-100";
                    } else {
                      cls =
                        "border-slate-200 bg-slate-50/50 text-slate-400 opacity-60 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-500";
                    }
                  }

                  return (
                    <button
                      key={optIdx}
                      type="button"
                      disabled={answered}
                      onClick={() => choose(qIdx, optIdx)}
                      className={`flex w-full items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-sm transition ${cls}`}
                    >
                      <span className="mt-0.5 font-mono text-xs font-semibold">
                        {OPTION_LETTERS[optIdx]}.
                      </span>
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>

              {answered ? (
                <div
                  className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
                    isRight
                      ? "border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200"
                      : "border-rose-200 bg-rose-50/70 text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200"
                  }`}
                >
                  <span className="font-semibold">{isRight ? "Correct. " : "Not quite. "}</span>
                  {q.explanation}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {allAnswered ? (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950">
          <div className="text-sm">
            Score:{" "}
            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
              {correctCount}/{questions.length} ({currentScorePct}%)
            </span>
            {storedBest !== undefined ? (
              <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
                Best: {storedBest}%
              </span>
            ) : null}
          </div>
          <button
            type="button"
            onClick={retry}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      ) : null}
    </section>
  );
}

export function Scenario({
  promptNode,
  hints,
  answerNode,
}: {
  promptNode: React.ReactNode;
  hints: string[];
  answerNode: React.ReactNode;
}) {
  const [revealedHints, setRevealedHints] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
        Production Scenario
      </h2>
      <div className="mt-3">{promptNode}</div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {revealedHints < hints.length ? (
          <button
            type="button"
            onClick={() => setRevealedHints((h) => Math.min(hints.length, h + 1))}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
          >
            <Lightbulb className="h-3.5 w-3.5" />
            Show hint ({revealedHints}/{hints.length})
          </button>
        ) : null}

        <button
          type="button"
          onClick={() => setShowAnswer((s) => !s)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
        >
          <Check className="h-3.5 w-3.5" />
          {showAnswer ? "Hide model answer" : "Show model answer"}
        </button>
      </div>

      {revealedHints > 0 ? (
        <ul className="mt-4 space-y-2">
          {hints.slice(0, revealedHints).map((hint, idx) => (
            <li
              key={idx}
              className="rounded-xl border border-amber-200 bg-amber-50/60 px-3.5 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"
            >
              <span className="font-semibold">Hint {idx + 1}: </span>
              {hint}
            </li>
          ))}
        </ul>
      ) : null}

      {showAnswer ? (
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/20">
          <div className="mb-2 text-xs font-bold tracking-wider text-emerald-700 uppercase dark:text-emerald-400">
            Model Answer
          </div>
          {answerNode}
        </div>
      ) : null}
    </section>
  );
}

const TRADEOFF_FIELDS: Array<{
  key: keyof Tradeoff;
  label: string;
  placeholder: string;
}> = [
  {
    key: "constraint",
    label: "1. The Constraint",
    placeholder: "What bottleneck, failure mode, or organizational limit forced action?",
  },
  {
    key: "decision",
    label: "2. The Decision",
    placeholder: "What concrete mechanism or architectural boundary did they choose?",
  },
  {
    key: "tradeoffAccepted",
    label: "3. The Trade-Off Accepted",
    placeholder: "What got worse (complexity, latency, cost, consistency, or ops overhead)?",
  },
  {
    key: "flipCondition",
    label: "4. What You'd Do Differently",
    placeholder: "Under what shifted constraint (traffic, team size, budget) does this decision flip?",
  },
];

export function TradeoffDrill({
  slug,
  tradeoff,
}: {
  slug: string;
  tradeoff: Tradeoff;
}) {
  const [notes, setNotes] = useState<Tradeoff>({
    constraint: "",
    decision: "",
    tradeoffAccepted: "",
    flipCondition: "",
  });
  const [showReference, setShowReference] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(`sdt-tradeoff:${slug}`);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Tradeoff>;
        setNotes({
          constraint: parsed.constraint ?? "",
          decision: parsed.decision ?? "",
          tradeoffAccepted: parsed.tradeoffAccepted ?? "",
          flipCondition: parsed.flipCondition ?? "",
        });
      }
    } catch {
      // Ignore storage errors
    }
  }, [slug]);

  const updateField = (key: keyof Tradeoff, value: string) => {
    setNotes((prev) => {
      const next = { ...prev, [key]: value };
      try {
        window.localStorage.setItem(`sdt-tradeoff:${slug}`, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            4-Line Trade-Off Drill
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Write the four lines in your own words before revealing the reference breakdown.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowReference((s) => !s)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-cyan-700 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400"
        >
          <Check className="h-3.5 w-3.5" />
          {showReference ? "Hide reference 4 lines" : "Reveal reference 4 lines"}
        </button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {TRADEOFF_FIELDS.map((field) => (
          <div key={field.key} className="space-y-1.5">
            <label
              htmlFor={`tradeoff-${slug}-${field.key}`}
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              {field.label}
            </label>
            <textarea
              id={`tradeoff-${slug}-${field.key}`}
              rows={2}
              value={notes[field.key]}
              onChange={(e) => updateField(field.key, e.target.value)}
              placeholder={field.placeholder}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cyan-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
            />
          </div>
        ))}
      </div>

      {showReference ? (
        <div className="mt-4 space-y-2.5 rounded-xl border border-cyan-200 bg-cyan-50/40 p-4 dark:border-cyan-900/60 dark:bg-cyan-950/20">
          <div className="text-xs font-bold tracking-wider text-cyan-800 uppercase dark:text-cyan-300">
            Reference 4-Line Breakdown
          </div>
          <dl className="space-y-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
            {TRADEOFF_FIELDS.map((field) => (
              <div key={field.key}>
                <dt className="font-semibold text-slate-900 dark:text-slate-100">{field.label}</dt>
                <dd>{tradeoff[field.key]}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
    </section>
  );
}

export function TopicList({ topics }: { topics: CatalogTopic[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {topics.map((topic) => (
        <Link
          key={topic.slug}
          href={`/topics/${topic.slug}/`}
          className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 transition hover:border-violet-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-violet-700"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs text-slate-400">Topic {topic.number}</span>
              <div className="flex items-center gap-2">
                {topic.simulator ? (
                  <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700 dark:bg-violet-950 dark:text-violet-300">
                    SIM
                  </span>
                ) : null}
                <CompletionDot slug={topic.slug} />
              </div>
            </div>
            <h3 className="mt-1 font-semibold text-slate-900 group-hover:text-violet-600 dark:text-slate-100 dark:group-hover:text-violet-400">
              {topic.title}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {topic.summary}
            </p>
          </div>
        </Link>
      ))}
    </div>
  );
}

export function ContinueLearning() {
  const progress = useProgress();
  const visitedIncomplete = progress.visited
    .filter((v) => !progress.completed.includes(v.slug))
    .slice(0, 3)
    .map((v) => TOPIC_BY_SLUG.get(v.slug))
    .filter((t): t is CatalogTopic => Boolean(t));

  const bookmarked = progress.bookmarked
    .filter((slug) => !visitedIncomplete.some((v) => v.slug === slug))
    .map((slug) => TOPIC_BY_SLUG.get(slug))
    .filter((t): t is CatalogTopic => Boolean(t));

  const items = [...visitedIncomplete, ...bookmarked].slice(0, 4);

  if (items.length === 0) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href="/paths/beginner-foundations/"
          className="rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-violet-700 dark:bg-violet-500 dark:hover:bg-violet-600"
        >
          Start with Beginner Foundations
        </Link>
        <Link
          href="/#tracks"
          className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          Browse tracks
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
        Continue Learning
      </h2>
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((t) => (
          <Link
            key={t.slug}
            href={`/topics/${t.slug}/`}
            className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm hover:border-violet-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-violet-700"
          >
            <div className="min-w-0">
              <div className="font-mono text-[11px] text-slate-400">#{t.number}</div>
              <div className="truncate font-medium text-slate-900 dark:text-slate-100">
                {t.title}
              </div>
            </div>
            <CompletionDot slug={t.slug} />
          </Link>
        ))}
      </div>
    </div>
  );
}

export function ProgressBar({ slugs }: { slugs: string[] }) {
  const progress = useProgress();
  const done = slugs.filter((s) => progress.completed.includes(s)).length;
  const pct = slugs.length > 0 ? Math.round((done / slugs.length) * 100) : 0;

  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
        <span>
          {done}/{slugs.length} completed
        </span>
        <span className="font-mono">{pct}%</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
        <div
          className="h-full rounded-full bg-emerald-500 transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function ProgressDashboard() {
  const progress = useProgress();
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState(false);

  const allSlugs = TOPICS.map((t) => t.slug);
  const completedCount = progress.completed.length;
  const overallPct = Math.round((completedCount / TOPICS.length) * 100);

  const revisitList = Object.entries(progress.quizzes)
    .filter(([, scores]) => {
      const vals = [scores.beginner, scores.intermediate].filter(
        (v): v is number => v !== undefined
      );
      return vals.some((v) => v < 67);
    })
    .map(([slug, scores]) => ({ topic: TOPIC_BY_SLUG.get(slug), scores }))
    .filter((item): item is { topic: CatalogTopic; scores: { beginner?: number; intermediate?: number } } =>
      Boolean(item.topic)
    );

  const bookmarks = progress.bookmarked
    .map((slug) => TOPIC_BY_SLUG.get(slug))
    .filter((t): t is CatalogTopic => Boolean(t));

  const handleExport = () => {
    const json = exportProgressJson();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "scalepatterns-progress.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    setImportSuccess(false);
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = importProgressJson(text);
    if (!res.ok) {
      setImportError(res.error);
    } else {
      setImportSuccess(true);
    }
    e.target.value = "";
  };

  const handleReset = () => {
    if (window.confirm("Reset all local progress, bookmarks, and quiz scores?")) {
      resetProgress();
      setImportError(null);
      setImportSuccess(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Overall Progress
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {completedCount} of {TOPICS.length} topics completed ({overallPct}%)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" />
              Export JSON
            </button>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <Upload className="h-3.5 w-3.5" />
              Import JSON
              <input type="file" accept="application/json,.json" onChange={handleImport} className="hidden" />
            </label>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>
        </div>

        <div className="mt-4">
          <ProgressBar slugs={allSlugs} />
        </div>

        {importError ? (
          <p className="mt-3 text-xs font-medium text-rose-600 dark:text-rose-400">{importError}</p>
        ) : null}
        {importSuccess ? (
          <p className="mt-3 text-xs font-medium text-emerald-600 dark:text-emerald-400">
            Progress imported successfully.
          </p>
        ) : null}
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">By Track</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
          {TRACKS.map((track) => {
            const topics = getTopicsByTrack(track.slug);
            const quizScores = topics
              .flatMap((t) => {
                const q = progress.quizzes[t.slug];
                return q ? [q.beginner, q.intermediate] : [];
              })
              .filter((v): v is number => v !== undefined);
            const avgQuiz =
              quizScores.length > 0
                ? `${Math.round(quizScores.reduce((a, b) => a + b, 0) / quizScores.length)}%`
                : "—";

            return (
              <Link
                key={track.slug}
                href={`/tracks/${track.slug}/`}
                className="rounded-xl border border-slate-200 bg-white p-4 hover:border-violet-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-violet-700"
              >
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono">Track {String(track.number).padStart(2, "0")}</span>
                  <span>Quiz avg: {avgQuiz}</span>
                </div>
                <h3 className="mt-1 font-semibold text-slate-900 dark:text-slate-100">
                  {track.title}
                </h3>
                <div className="mt-3">
                  <ProgressBar slugs={topics.map((t) => t.slug)} />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Worth Revisiting (Quiz &lt; 67%)
          </h2>
          {revisitList.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              No low quiz scores recorded yet.
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {revisitList.map(({ topic, scores }) => (
                <li key={topic.slug}>
                  <Link
                    href={`/topics/${topic.slug}/`}
                    className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 text-sm hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
                  >
                    <span>
                      #{topic.number} {topic.title}
                    </span>
                    <span className="font-mono text-xs text-amber-600 dark:text-amber-400">
                      B: {scores.beginner ?? "—"}% / I: {scores.intermediate ?? "—"}%
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Bookmarks</h2>
          {bookmarks.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              Bookmark any topic to save it here for quick review.
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {bookmarks.map((topic) => (
                <li key={topic.slug}>
                  <Link
                    href={`/topics/${topic.slug}/`}
                    className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 text-sm hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
                  >
                    <span>
                      #{topic.number} {topic.title}
                    </span>
                    <CompletionDot slug={topic.slug} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
