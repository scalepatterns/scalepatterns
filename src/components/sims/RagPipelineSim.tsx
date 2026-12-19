"use client";

import React, { useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import {
  Callout,
  COLORS,
  Select,
  SimShell,
  Slider,
  Stat,
  StatGrid,
  Toggle,
} from "./ui";

type RetrievalMode = "dense" | "bm25" | "hybrid";

interface Config {
  mode: RetrievalMode;
  chunkSize: number;
  topK: number;
  reranker: boolean;
  metadataFilter: boolean;
  parentChild: boolean;
}

interface Preset extends Partial<Config> {
  title: string;
  intro: string;
}

const DEFAULTS: Config = {
  mode: "hybrid",
  chunkSize: 384,
  topK: 10,
  reranker: true,
  metadataFilter: true,
  parentChild: false,
};

const PRESETS: Record<string, Preset> = {
  default: {
    title: "RAG Retrieval & Reranking Pipeline",
    intro:
      "Benchmark dense, BM25, and hybrid RRF retrieval across 10 semantic queries and 10 exact-ID/error-code queries.",
  },
  "chunking-strategies": {
    title: "Chunking Strategies",
    intro:
      "Adjust chunk size from 128 to 1024 tokens to see how oversized chunks dilute embeddings and hurt context precision.",
    mode: "dense",
    chunkSize: 896,
    topK: 8,
    reranker: false,
    parentChild: false,
  },
  "metadata-filtering": {
    title: "Metadata Pre-Filtering",
    intro:
      "Toggle metadata pre-filtering to exclude out-of-scope tenants or stale docs before vector scoring.",
    mode: "hybrid",
    chunkSize: 384,
    topK: 10,
    reranker: false,
    metadataFilter: false,
  },
  "bm25-keyword-search": {
    title: "BM25 Keyword Search",
    intro:
      "Observe BM25 excelling on exact error codes and invoice IDs while struggling with conceptual paraphrases.",
    mode: "bm25",
    chunkSize: 384,
    topK: 10,
    reranker: false,
  },
  "hybrid-search": {
    title: "Hybrid Search (BM25 + Dense RRF)",
    intro:
      "Combine lexical BM25 and dense embeddings with Reciprocal Rank Fusion to cover both paraphrases and exact IDs.",
    mode: "dense",
    chunkSize: 384,
    topK: 10,
    reranker: false,
  },
  reranking: {
    title: "Two-Stage Cross-Encoder Reranking",
    intro:
      "Enable cross-encoder reranking on top-k candidates to boost MRR and context precision at the cost of ~100 ms latency.",
    mode: "hybrid",
    chunkSize: 384,
    topK: 15,
    reranker: false,
  },
  "recall-at-k": {
    title: "Recall@k Trade-offs",
    intro:
      "Increase top-k to capture more relevant chunks, and watch context precision drop unless a reranker filters noise.",
    mode: "hybrid",
    chunkSize: 384,
    topK: 5,
    reranker: false,
  },
  "parent-child-chunking": {
    title: "Parent-Child Chunking",
    intro:
      "Index small child chunks for sharp vector matching while expanding to larger parent windows for LLM synthesis.",
    mode: "dense",
    chunkSize: 768,
    topK: 8,
    reranker: true,
    parentChild: true,
  },
  "mrr-and-ndcg": {
    title: "MRR & Ranking Quality",
    intro:
      "See how cross-encoder reranking pushes the first relevant chunk to rank #1–#2, sharply lifting MRR.",
    mode: "hybrid",
    chunkSize: 384,
    topK: 12,
    reranker: true,
  },
  "context-precision": {
    title: "Context Precision",
    intro:
      "Measure how much retrieved context is actually useful versus distracting noise from large chunks or high top-k.",
    mode: "dense",
    chunkSize: 832,
    topK: 16,
    reranker: false,
  },
};

interface QuerySpec {
  id: number;
  kind: "semantic" | "exact";
  difficulty: number;
}

const BENCHMARK_QUERIES: QuerySpec[] = Array.from({ length: 20 }, (_, i) => {
  const kind: "semantic" | "exact" = i < 10 ? "semantic" : "exact";
  const hash = Math.abs(Math.sin((i + 1) * 41.7 + (kind === "exact" ? 9.3 : 2.1))) % 1;
  return {
    id: i + 1,
    kind,
    difficulty: 0.15 + hash * 0.7,
  };
});

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function MetricBar({
  label,
  pct,
  color,
  rightText,
}: {
  label: string;
  pct: number;
  color: string;
  rightText: string;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-slate-700 dark:text-slate-300">{label}</span>
        <span className="font-mono text-slate-900 dark:text-slate-100">{rightText}</span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
        <div
          className="h-full rounded-full transition-all duration-200"
          style={{ width: `${Math.max(2, Math.min(100, pct))}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}

export default function RagPipelineSim({ slug }: { slug: string }) {
  const preset = PRESETS[slug] ?? PRESETS.default;

  const initialCfg: Config = useMemo(
    () => ({
      mode: preset.mode ?? DEFAULTS.mode,
      chunkSize: preset.chunkSize ?? DEFAULTS.chunkSize,
      topK: preset.topK ?? DEFAULTS.topK,
      reranker: preset.reranker ?? DEFAULTS.reranker,
      metadataFilter: preset.metadataFilter ?? DEFAULTS.metadataFilter,
      parentChild: preset.parentChild ?? DEFAULTS.parentChild,
    }),
    [preset]
  );

  const [cfg, setCfg] = useState<Config>(initialCfg);

  const evalResult = useMemo(() => {
    const kBoost = Math.log2(cfg.topK / 3) * 0.065;
    const chunkTooSmallPenalty = cfg.chunkSize < 256 ? ((256 - cfg.chunkSize) / 128) * 0.05 : 0;
    const largeChunkRatio = Math.max(0, (cfg.chunkSize - 512) / 512);
    const chunkDilutionPenalty = cfg.parentChild ? largeChunkRatio * 0.02 : largeChunkRatio * 0.14;
    const filterRecallBoost = cfg.metadataFilter ? 0.06 : 0;
    const parentRecallBoost = cfg.parentChild ? 0.04 : 0;
    const rerankRecallBoost = cfg.reranker ? 0.03 : 0;

    const results = BENCHMARK_QUERIES.map((q) => {
      let baseRecall = 0.85;
      let baseMrr = 0.72;

      if (cfg.mode === "dense") {
        if (q.kind === "semantic") {
          baseRecall = 0.89;
          baseMrr = 0.76;
        } else {
          baseRecall = 0.38;
          baseMrr = 0.28;
        }
      } else if (cfg.mode === "bm25") {
        if (q.kind === "semantic") {
          baseRecall = 0.44;
          baseMrr = 0.31;
        } else {
          baseRecall = 0.91;
          baseMrr = 0.81;
        }
      } else {
        baseRecall = q.kind === "semantic" ? 0.92 : 0.93;
        baseMrr = q.kind === "semantic" ? 0.79 : 0.82;
      }

      const recallScore = clamp01(
        baseRecall +
          kBoost +
          filterRecallBoost +
          parentRecallBoost +
          rerankRecallBoost -
          chunkTooSmallPenalty -
          chunkDilutionPenalty -
          q.difficulty * 0.16
      );
      const hit = recallScore >= 0.52;

      const rerankMrrBoost = cfg.reranker ? 0.16 : 0;
      const filterMrrBoost = cfg.metadataFilter ? 0.05 : 0;
      const mrrScore = hit
        ? clamp01(
            baseMrr +
              rerankMrrBoost +
              filterMrrBoost -
              chunkDilutionPenalty * 0.8 -
              q.difficulty * 0.14
          )
        : 0;

      return { ...q, hit, mrrScore };
    });

    const semantic = results.filter((r) => r.kind === "semantic");
    const exact = results.filter((r) => r.kind === "exact");

    const avgRecall = (arr: typeof results) =>
      arr.reduce((sum, r) => sum + (r.hit ? 1 : 0), 0) / arr.length;
    const avgMrr = (arr: typeof results) =>
      arr.reduce((sum, r) => sum + r.mrrScore, 0) / arr.length;

    const recallAtK = avgRecall(results);
    const mrr = avgMrr(results);
    const semanticRecall = avgRecall(semantic);
    const exactRecall = avgRecall(exact);
    const semanticMrr = avgMrr(semantic);
    const exactMrr = avgMrr(exact);

    // Context precision drops with large topK and large chunks unless reranker/parent-child rescue it
    const kNoisePenalty = Math.max(0, cfg.topK - 5) * (cfg.reranker ? 0.004 : 0.015);
    const chunkPrecisionPenalty = cfg.parentChild ? largeChunkRatio * 0.05 : largeChunkRatio * 0.25;
    const contextPrecision = clamp01(
      0.66 +
        (cfg.reranker ? 0.21 : 0) +
        (cfg.metadataFilter ? 0.08 : 0) +
        (cfg.mode === "hybrid" ? 0.04 : 0) -
        kNoisePenalty -
        chunkPrecisionPenalty
    );

    const embedMs = cfg.mode === "bm25" ? 0 : 22;
    const searchMs =
      (cfg.mode === "hybrid" ? 38 : cfg.mode === "dense" ? 26 : 14) -
      (cfg.metadataFilter ? 8 : 0) +
      Math.round(cfg.topK * 0.5);
    const rerankMs = cfg.reranker ? Math.round(80 + cfg.topK * 2.5) : 0;
    const parentMs = cfg.parentChild ? 10 : 0;
    const latencyMs = embedMs + searchMs + rerankMs + parentMs;

    return {
      results,
      recallPct: Math.round(recallAtK * 100),
      mrr,
      precisionPct: Math.round(contextPrecision * 100),
      latencyMs,
      rerankMs,
      semanticRecallPct: Math.round(semanticRecall * 100),
      exactRecallPct: Math.round(exactRecall * 100),
      semanticMrr,
      exactMrr,
    };
  }, [cfg]);

  return (
    <SimShell
      title={preset.title}
      description={preset.intro}
      actions={
        <button
          type="button"
          onClick={() => setCfg(initialCfg)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset preset
        </button>
      }
      controls={
        <>
          <Select<RetrievalMode>
            label="Retrieval mode"
            value={cfg.mode}
            options={[
              { value: "dense", label: "Dense vectors only" },
              { value: "bm25", label: "BM25 keyword only" },
              { value: "hybrid", label: "Hybrid (BM25 + Dense RRF)" },
            ]}
            onChange={(mode) => setCfg((c) => ({ ...c, mode }))}
          />
          <Slider
            label="Chunk size"
            value={cfg.chunkSize}
            min={128}
            max={1024}
            step={64}
            unit=" tok"
            onChange={(chunkSize) => setCfg((c) => ({ ...c, chunkSize }))}
          />
          <Slider
            label="Top-k candidates"
            value={cfg.topK}
            min={3}
            max={30}
            unit=" chunks"
            onChange={(topK) => setCfg((c) => ({ ...c, topK }))}
          />
          <Toggle
            label="Cross-encoder reranker"
            checked={cfg.reranker}
            hint="Rescores top-k (~80–155 ms)"
            onChange={(reranker) => setCfg((c) => ({ ...c, reranker }))}
          />
          <Toggle
            label="Metadata pre-filter"
            checked={cfg.metadataFilter}
            hint="Tenant, date & ACL scoping"
            onChange={(metadataFilter) => setCfg((c) => ({ ...c, metadataFilter }))}
          />
          <Toggle
            label="Parent-child expansion"
            checked={cfg.parentChild}
            hint="Match small child, return parent"
            onChange={(parentChild) => setCfg((c) => ({ ...c, parentChild }))}
          />
        </>
      }
    >
      <StatGrid>
        <Stat
          label={`Recall@${cfg.topK}`}
          value={`${evalResult.recallPct}%`}
          tone={evalResult.recallPct >= 85 ? "good" : evalResult.recallPct >= 65 ? "warn" : "bad"}
          sub="20-query benchmark"
        />
        <Stat
          label="MRR"
          value={evalResult.mrr.toFixed(2)}
          tone={evalResult.mrr >= 0.75 ? "good" : evalResult.mrr >= 0.55 ? "warn" : "bad"}
          sub="Mean reciprocal rank"
        />
        <Stat
          label="Context Precision"
          value={`${evalResult.precisionPct}%`}
          tone={evalResult.precisionPct >= 75 ? "good" : evalResult.precisionPct >= 55 ? "warn" : "bad"}
          sub="Useful vs noisy tokens"
        />
        <Stat
          label="Pipeline Latency"
          value={`${evalResult.latencyMs} ms`}
          tone={evalResult.latencyMs > 160 ? "warn" : "default"}
          sub={cfg.reranker ? `Includes ${evalResult.rerankMs} ms rerank` : "No rerank"}
        />
      </StatGrid>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/50">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Overall Pipeline Metrics
          </div>
          <MetricBar
            label={`Recall@${cfg.topK}`}
            pct={evalResult.recallPct}
            color={COLORS.ok}
            rightText={`${evalResult.recallPct}%`}
          />
          <MetricBar
            label="MRR (Ranking)"
            pct={evalResult.mrr * 100}
            color={COLORS.blue}
            rightText={evalResult.mrr.toFixed(2)}
          />
          <MetricBar
            label="Context Precision"
            pct={evalResult.precisionPct}
            color={COLORS.violet}
            rightText={`${evalResult.precisionPct}%`}
          />
          <MetricBar
            label="Latency Budget (250 ms cap)"
            pct={(evalResult.latencyMs / 250) * 100}
            color={evalResult.latencyMs > 160 ? COLORS.retry : COLORS.sky}
            rightText={`${evalResult.latencyMs} ms`}
          />
        </div>

        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/50">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Query Type Breakdown (10 Semantic vs 10 Exact-ID)
          </div>
          <MetricBar
            label="Semantic / Paraphrase Recall"
            pct={evalResult.semanticRecallPct}
            color={COLORS.sky}
            rightText={`${evalResult.semanticRecallPct}% (MRR ${evalResult.semanticMrr.toFixed(2)})`}
          />
          <MetricBar
            label="Exact-ID / Error-Code Recall"
            pct={evalResult.exactRecallPct}
            color={COLORS.retry}
            rightText={`${evalResult.exactRecallPct}% (MRR ${evalResult.exactMrr.toFixed(2)})`}
          />

          <div className="pt-1">
            <div className="mb-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              20 Benchmark Queries (S1–S10 Semantic · E11–E20 Exact-ID)
            </div>
            <div className="grid grid-cols-10 gap-1">
              {evalResult.results.map((q) => (
                <div
                  key={q.id}
                  title={`${q.kind === "semantic" ? "Semantic" : "Exact-ID"} #${q.id}: ${
                    q.hit ? `Hit (MRR ${q.mrrScore.toFixed(2)})` : "Miss"
                  }`}
                  className={`flex h-6 items-center justify-center rounded text-[10px] font-mono font-semibold ${
                    q.hit
                      ? "bg-emerald-500/20 text-emerald-700 dark:bg-emerald-500/25 dark:text-emerald-300"
                      : "bg-rose-500/20 text-rose-700 dark:bg-rose-500/25 dark:text-rose-300"
                  }`}
                >
                  {q.kind === "semantic" ? `S${q.id}` : `E${q.id - 10}`}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {cfg.mode === "dense" ? (
        <Callout tone="warn" title="Dense-only retrieval misses exact IDs & error codes">
          Dense embeddings capture paraphrases ({evalResult.semanticRecallPct}% semantic recall) but
          struggle on opaque identifiers like <code className="font-mono">ERR_429_QUOTA</code> (
          {evalResult.exactRecallPct}% exact-ID recall). Switch to Hybrid RRF to combine vector
          semantics with BM25 lexical matching.
        </Callout>
      ) : cfg.mode === "bm25" ? (
        <Callout tone="warn" title="BM25-only retrieval misses conceptual paraphrases">
          BM25 nails exact identifiers ({evalResult.exactRecallPct}% exact-ID recall) but drops to{" "}
          {evalResult.semanticRecallPct}% on conceptual queries that use synonyms. Combine with
          dense vectors via Hybrid RRF.
        </Callout>
      ) : cfg.chunkSize >= 640 && !cfg.parentChild ? (
        <Callout tone="warn" title={`Oversized chunks (${cfg.chunkSize} tok) hurt context precision`}>
          Large chunks pack unrelated paragraphs into each match, dropping context precision to{" "}
          {evalResult.precisionPct}%. Lower chunk size to 256–512 tokens or enable Parent-Child
          expansion.
        </Callout>
      ) : cfg.mode === "hybrid" && cfg.reranker ? (
        <Callout tone="good" title="Hybrid RRF + cross-encoder reranking">
          Hybrid search achieves {evalResult.recallPct}% Recall@{cfg.topK} across both query types,
          and the cross-encoder lifts MRR to {evalResult.mrr.toFixed(2)} and precision to{" "}
          {evalResult.precisionPct}% at a cost of +{evalResult.rerankMs} ms latency.
        </Callout>
      ) : (
        <Callout tone="info" title="Two-stage retrieval opportunity">
          Hybrid RRF retrieves strong candidates ({evalResult.recallPct}% recall), but without a
          cross-encoder reranker top-k noise keeps MRR at {evalResult.mrr.toFixed(2)}. Toggle the
          reranker on to see precision and MRR jump.
        </Callout>
      )}

      <p className="text-xs text-slate-500 dark:text-slate-400">
        Deterministic 20-query benchmark (10 semantic, 10 exact-ID). RRF merges dense and BM25 rank
        lists before optional cross-encoder rescoring.
      </p>
    </SimShell>
  );
}
