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

type ContextLimit = "8192" | "32768" | "131072";

interface Config {
  contextLimit: ContextLimit;
  systemTokens: number;
  ragTokens: number;
  turns: number;
  maxOutputTokens: number;
  cachingEnabled: boolean;
  cacheFriendlyOrder: boolean;
  compactionEnabled: boolean;
}

interface Preset extends Partial<Config> {
  title: string;
  intro: string;
}

const DEFAULTS: Config = {
  contextLimit: "32768",
  systemTokens: 2400,
  ragTokens: 3200,
  turns: 10,
  maxOutputTokens: 1024,
  cachingEnabled: true,
  cacheFriendlyOrder: true,
  compactionEnabled: false,
};

const PRESETS: Record<string, Preset> = {
  default: {
    title: "Token Budget & Context Calculator",
    intro:
      "Balance system prompts, RAG context, conversation history, and output reserves inside a fixed context window.",
  },
  tokenization: {
    title: "Tokenization & Budget Allocation",
    intro:
      "See how subword token counts across instructions, retrieved chunks, and chat turns consume your model's budget.",
    contextLimit: "8192",
    systemTokens: 1500,
    ragTokens: 2000,
    turns: 8,
    cachingEnabled: false,
  },
  "context-windows": {
    title: "Context Window Capacity",
    intro:
      "Compare 8k, 32k, and 128k windows as RAG chunks and multi-turn history grow—and watch TTFT climb.",
    contextLimit: "8192",
    systemTokens: 2000,
    ragTokens: 3600,
    turns: 10,
    maxOutputTokens: 1024,
  },
  "prompt-caching": {
    title: "Prompt Caching Impact",
    intro:
      "Reuse KV states for static system + tool prefixes to cut TTFT and input token costs by up to 75%.",
    contextLimit: "32768",
    systemTokens: 4800,
    ragTokens: 2400,
    turns: 6,
    cachingEnabled: true,
    cacheFriendlyOrder: true,
  },
  "cache-friendly-prompt-order": {
    title: "Cache-Friendly Prompt Ordering",
    intro:
      "Toggle prompt ordering to see why placing dynamic RAG or user text before static tools breaks prefix caching.",
    contextLimit: "32768",
    systemTokens: 5200,
    ragTokens: 3200,
    turns: 8,
    cachingEnabled: true,
    cacheFriendlyOrder: false,
  },
  "token-pricing": {
    title: "Token Pricing & Cost per 1k Requests",
    intro:
      "Explore how cached vs uncached input tokens and output token reserves drive unit economics.",
    contextLimit: "32768",
    systemTokens: 3200,
    ragTokens: 4800,
    turns: 12,
    maxOutputTokens: 2048,
    cachingEnabled: true,
    cacheFriendlyOrder: true,
  },
  "token-estimation": {
    title: "Pre-Call Token Estimation",
    intro:
      "Estimate total input + output reserve before calling the provider API to avoid sudden context-overflow 400s.",
    contextLimit: "8192",
    systemTokens: 2200,
    ragTokens: 2800,
    turns: 9,
    maxOutputTokens: 1536,
  },
  "kv-cache": {
    title: "KV Cache & Prefill Cost",
    intro:
      "Long uncached contexts force the GPU to recompute attention keys/values on every request, spiking TTFT.",
    contextLimit: "131072",
    systemTokens: 4000,
    ragTokens: 12000,
    turns: 20,
    cachingEnabled: false,
  },
  "time-to-first-token": {
    title: "Time to First Token (TTFT)",
    intro:
      "Watch how uncached prefill tokens increase TTFT—and how prefix caching and compaction bring it back down.",
    contextLimit: "131072",
    systemTokens: 3500,
    ragTokens: 10000,
    turns: 18,
    cachingEnabled: true,
    cacheFriendlyOrder: true,
  },
  "token-budgets": {
    title: "Strict Token Budgets",
    intro:
      "Enforce explicit caps per prompt section so retrieved chunks or long chats never crowd out the output reserve.",
    contextLimit: "32768",
    systemTokens: 2500,
    ragTokens: 6000,
    turns: 16,
    maxOutputTokens: 2048,
  },
  "context-window-management": {
    title: "Context Window Management",
    intro:
      "Use compaction when utilization passes 60% to keep multi-turn conversations bounded without dropping recent turns.",
    contextLimit: "8192",
    systemTokens: 1800,
    ragTokens: 2000,
    turns: 12,
    compactionEnabled: true,
  },
  "prefix-caching": {
    title: "Prefix Caching",
    intro:
      "Share KV blocks across requests that begin with identical system instructions and tool definitions.",
    contextLimit: "32768",
    systemTokens: 6000,
    ragTokens: 2000,
    turns: 5,
    cachingEnabled: true,
    cacheFriendlyOrder: true,
  },
  "context-compaction": {
    title: "Context Compaction",
    intro:
      "Summarize older turns into a compact 600-token digest once the window crosses 60% capacity.",
    contextLimit: "8192",
    systemTokens: 1600,
    ragTokens: 1800,
    turns: 14,
    compactionEnabled: true,
  },
  "cost-per-request": {
    title: "Cost per Request Breakdown",
    intro:
      "Measure how prompt size, caching, compaction, and output length combine into cost per 1,000 requests.",
    contextLimit: "32768",
    systemTokens: 3000,
    ragTokens: 4000,
    turns: 10,
    maxOutputTokens: 1024,
    cachingEnabled: true,
    cacheFriendlyOrder: true,
  },
};

const TOKENS_PER_TURN = 400;
const COMPACTED_HISTORY_TOKENS = 600;

export default function TokenBudgetSim({ slug }: { slug: string }) {
  const preset = PRESETS[slug] ?? PRESETS.default;

  const initialCfg: Config = useMemo(
    () => ({
      contextLimit: preset.contextLimit ?? DEFAULTS.contextLimit,
      systemTokens: preset.systemTokens ?? DEFAULTS.systemTokens,
      ragTokens: preset.ragTokens ?? DEFAULTS.ragTokens,
      turns: preset.turns ?? DEFAULTS.turns,
      maxOutputTokens: preset.maxOutputTokens ?? DEFAULTS.maxOutputTokens,
      cachingEnabled: preset.cachingEnabled ?? DEFAULTS.cachingEnabled,
      cacheFriendlyOrder: preset.cacheFriendlyOrder ?? DEFAULTS.cacheFriendlyOrder,
      compactionEnabled: preset.compactionEnabled ?? DEFAULTS.compactionEnabled,
    }),
    [preset]
  );

  const [cfg, setCfg] = useState<Config>(initialCfg);

  const calc = useMemo(() => {
    const limit = Number(cfg.contextLimit);
    const rawHistoryTokens = cfg.turns * TOKENS_PER_TURN;
    const rawAllocated = cfg.systemTokens + cfg.ragTokens + rawHistoryTokens + cfg.maxOutputTokens;
    const compactionTriggered =
      cfg.compactionEnabled && rawAllocated > limit * 0.6 && rawHistoryTokens > COMPACTED_HISTORY_TOKENS;
    const historyTokens = compactionTriggered ? COMPACTED_HISTORY_TOKENS : rawHistoryTokens;
    const compactedSaved = compactionTriggered ? rawHistoryTokens - COMPACTED_HISTORY_TOKENS : 0;

    const totalInput = cfg.systemTokens + cfg.ragTokens + historyTokens;
    const totalAllocated = totalInput + cfg.maxOutputTokens;
    const overflowTokens = Math.max(0, totalAllocated - limit);
    const freeTokens = Math.max(0, limit - totalAllocated);
    const utilizationPct = Math.round((totalAllocated / limit) * 100);

    const cacheActive = cfg.cachingEnabled && cfg.cacheFriendlyOrder;
    const cachedTokens = cacheActive ? cfg.systemTokens : 0;
    const uncachedInput = totalInput - cachedTokens;
    const cacheHitPct = totalInput > 0 ? Math.round((cachedTokens / totalInput) * 100) : 0;

    // Realistic prefill TTFT model: uncached prefill + quadratic long-context attention overhead
    const baseMs = 135;
    const prefillMs = (uncachedInput / 1000) * 26 + Math.pow(totalInput / 16000, 1.55) * 170;
    const cachedLookupMs = (cachedTokens / 1000) * 3;
    const ttftMs = Math.round(baseMs + prefillMs + cachedLookupMs);

    // Pricing: $3.00/1M uncached input, $0.75/1M cached input (75% discount), $15.00/1M output (~60% of maxOutput)
    const avgOutputTokens = Math.round(cfg.maxOutputTokens * 0.6);
    const inputCostPerReq = (uncachedInput * 3.0 + cachedTokens * 0.75) / 1_000_000;
    const outputCostPerReq = (avgOutputTokens * 15.0) / 1_000_000;
    const costPer1k = (inputCostPerReq + outputCostPerReq) * 1000;

    const barDenom = Math.max(limit, totalAllocated);
    const segments = [
      {
        key: "system",
        label: "System & Tools",
        tokens: cfg.systemTokens,
        pct: (cfg.systemTokens / barDenom) * 100,
        color: COLORS.blue,
      },
      {
        key: "rag",
        label: "RAG Context",
        tokens: cfg.ragTokens,
        pct: (cfg.ragTokens / barDenom) * 100,
        color: COLORS.sky,
      },
      {
        key: "history",
        label: compactionTriggered ? "History (Compacted)" : "Chat History",
        tokens: historyTokens,
        pct: (historyTokens / barDenom) * 100,
        color: COLORS.violet,
      },
      {
        key: "output",
        label: "Output Reserve",
        tokens: cfg.maxOutputTokens,
        pct: (cfg.maxOutputTokens / barDenom) * 100,
        color: COLORS.retry,
      },
      ...(overflowTokens > 0
        ? [
            {
              key: "overflow",
              label: "Overflow",
              tokens: overflowTokens,
              pct: (overflowTokens / barDenom) * 100,
              color: COLORS.fail,
            },
          ]
        : [
            {
              key: "free",
              label: "Free Headroom",
              tokens: freeTokens,
              pct: (freeTokens / barDenom) * 100,
              color: "#cbd5e1",
            },
          ]),
    ];

    return {
      limit,
      historyTokens,
      compactionTriggered,
      compactedSaved,
      totalInput,
      totalAllocated,
      overflowTokens,
      freeTokens,
      utilizationPct,
      cacheHitPct,
      ttftMs,
      costPer1k,
      segments,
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
          <Select<ContextLimit>
            label="Context window limit"
            value={cfg.contextLimit}
            options={[
              { value: "8192", label: "8k (8,192 tokens)" },
              { value: "32768", label: "32k (32,768 tokens)" },
              { value: "131072", label: "128k (131,072 tokens)" },
            ]}
            onChange={(contextLimit) => setCfg((c) => ({ ...c, contextLimit }))}
          />
          <Slider
            label="System prompt + tools"
            value={cfg.systemTokens}
            min={500}
            max={8000}
            step={100}
            unit=" tok"
            onChange={(systemTokens) => setCfg((c) => ({ ...c, systemTokens }))}
          />
          <Slider
            label="RAG retrieved context"
            value={cfg.ragTokens}
            min={0}
            max={16000}
            step={200}
            unit=" tok"
            onChange={(ragTokens) => setCfg((c) => ({ ...c, ragTokens }))}
          />
          <Slider
            label="Conversation turns"
            value={cfg.turns}
            min={1}
            max={30}
            unit=" turns"
            onChange={(turns) => setCfg((c) => ({ ...c, turns }))}
          />
          <Slider
            label="Max output reserve"
            value={cfg.maxOutputTokens}
            min={256}
            max={4096}
            step={128}
            unit=" tok"
            onChange={(maxOutputTokens) => setCfg((c) => ({ ...c, maxOutputTokens }))}
          />
          <Toggle
            label="Prefix / prompt caching"
            checked={cfg.cachingEnabled}
            hint="75% discount on cached prefix"
            onChange={(cachingEnabled) => setCfg((c) => ({ ...c, cachingEnabled }))}
          />
          <Toggle
            label="Cache-friendly prompt order"
            checked={cfg.cacheFriendlyOrder}
            hint="Static prefix before dynamic RAG"
            onChange={(cacheFriendlyOrder) => setCfg((c) => ({ ...c, cacheFriendlyOrder }))}
          />
          <Toggle
            label="Context compaction (>60%)"
            checked={cfg.compactionEnabled}
            hint="Summarizes history to 600 tok"
            onChange={(compactionEnabled) => setCfg((c) => ({ ...c, compactionEnabled }))}
          />
        </>
      }
    >
      <StatGrid>
        <Stat
          label="Total Input"
          value={calc.totalInput.toLocaleString()}
          tone={calc.overflowTokens > 0 ? "bad" : calc.utilizationPct > 85 ? "warn" : "default"}
          sub={`${calc.utilizationPct}% of ${(calc.limit / 1024).toFixed(0)}k w/ output`}
        />
        <Stat
          label="Cache Hit %"
          value={`${calc.cacheHitPct}%`}
          tone={calc.cacheHitPct >= 25 ? "good" : cfg.cachingEnabled ? "warn" : "default"}
          sub={cfg.cachingEnabled ? (cfg.cacheFriendlyOrder ? "Prefix reused" : "Order broken") : "Disabled"}
        />
        <Stat
          label="Est. TTFT"
          value={`${calc.ttftMs} ms`}
          tone={calc.ttftMs > 900 ? "bad" : calc.ttftMs > 450 ? "warn" : "good"}
          sub="Prefill + queue"
        />
        <Stat
          label="Cost / 1k reqs"
          value={`$${calc.costPer1k.toFixed(2)}`}
          tone="default"
          sub={`~$${(calc.costPer1k / 1000).toFixed(4)} / req`}
        />
      </StatGrid>

      <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/50">
        <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
          <span>Context Window Allocation</span>
          <span className="font-mono">
            {calc.totalAllocated.toLocaleString()} / {calc.limit.toLocaleString()} tokens
          </span>
        </div>

        <div className="flex h-7 w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-200/70 dark:border-slate-700 dark:bg-slate-800">
          {calc.segments.map((seg) =>
            seg.tokens > 0 ? (
              <div
                key={seg.key}
                title={`${seg.label}: ${seg.tokens.toLocaleString()} tokens`}
                style={{
                  width: `${Math.max(seg.pct, 0.5)}%`,
                  backgroundColor: seg.color,
                }}
                className="h-full transition-all duration-200"
              />
            ) : null
          )}
        </div>

        <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-600 dark:text-slate-400">
          {calc.segments.map((seg) => (
            <div key={seg.key} className="flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 rounded-sm"
                style={{ backgroundColor: seg.color }}
              />
              <span>
                {seg.label}: <strong className="font-mono">{seg.tokens.toLocaleString()}</strong>
              </span>
            </div>
          ))}
        </div>
      </div>

      {calc.overflowTokens > 0 ? (
        <Callout tone="bad" title={`Context window overflow (+${calc.overflowTokens.toLocaleString()} tokens)`}>
          Allocated input plus output reserve exceeds the {(calc.limit / 1024).toFixed(0)}k limit.
          Enable context compaction, trim RAG top-k tokens, or move to a larger context window to
          prevent provider 400 errors.
        </Callout>
      ) : cfg.cachingEnabled && !cfg.cacheFriendlyOrder ? (
        <Callout tone="warn" title="Cache-unfriendly prompt order: 0% cache hit">
          Dynamic RAG chunks or user messages appear before your {cfg.systemTokens.toLocaleString()}{" "}
          static system/tool tokens. Because KV prefix caching requires an exact leading token match,
          every request misses the cache. Move static instructions to the front.
        </Callout>
      ) : calc.ttftMs > 900 ? (
        <Callout tone="warn" title={`High TTFT (${calc.ttftMs} ms) from long uncached prefill`}>
          Processing {calc.totalInput.toLocaleString()} tokens spikes prefill compute before the
          first token streams. Turn on prefix caching, enable compaction, or reduce RAG chunk count.
        </Callout>
      ) : calc.compactionTriggered ? (
        <Callout tone="good" title={`Compaction active: saved ${calc.compactedSaved.toLocaleString()} tokens`}>
          Window utilization crossed 60%, so older conversation turns were summarized to{" "}
          {COMPACTED_HISTORY_TOKENS} tokens—keeping latency and cost bounded.
        </Callout>
      ) : (
        <Callout tone="info" title="Healthy token budget">
          {calc.freeTokens.toLocaleString()} tokens of headroom remain. Try turning off
          cache-friendly ordering or increasing RAG tokens to see how TTFT and cost react.
        </Callout>
      )}

      <p className="text-xs text-slate-500 dark:text-slate-400">
        Assumes ~{TOKENS_PER_TURN} tokens per turn, 75% discount on cached prefix tokens, and
        average generation of 60% of max output reserve.
      </p>
    </SimShell>
  );
}
