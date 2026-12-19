"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  Callout,
  COLORS,
  PlayControls,
  pushCapped,
  Select,
  SimShell,
  Slider,
  StackedBars,
  Stat,
  StatGrid,
  useInterval,
} from "./ui";

type EvictionPolicy = "lru" | "fifo";
type Popularity = "skewed" | "uniform";
type InvalidationMode = "ttl-only" | "delete-on-write" | "write-through";

interface Config {
  cacheSlots: number;
  ttlTicks: number;
  eviction: EvictionPolicy;
  popularity: Popularity;
  readsPerTick: number;
  writesPerTick: number;
  invalidation: InvalidationMode;
}

interface Preset extends Partial<Config> {
  title: string;
  intro: string;
  cacheLabel?: string;
  originLabel?: string;
  cacheLatencyMs?: number;
  originLatencyMs?: number;
}

const DEFAULTS: Config = {
  cacheSlots: 20,
  ttlTicks: 20,
  eviction: "lru",
  popularity: "skewed",
  readsPerTick: 20,
  writesPerTick: 2,
  invalidation: "delete-on-write",
};

const PRESETS: Record<string, Preset> = {
  default: {
    title: "Caching & Invalidation",
    intro: "Explore how cache capacity, eviction policy, TTL, and invalidation strategy affect hit ratio, staleness, and origin load.",
  },
  caching: {
    title: "Caching",
    intro: "Compare LRU vs FIFO eviction and uniform vs Zipf-skewed access patterns across 50 versioned keys.",
    cacheSlots: 15,
    popularity: "skewed",
    writesPerTick: 1,
  },
  "reverse-proxies": {
    title: "Reverse Proxy Caching",
    intro: "Cache upstream responses at the reverse proxy to slash latency and shield origin application servers.",
    cacheSlots: 20,
    ttlTicks: 15,
    invalidation: "ttl-only",
    writesPerTick: 2,
  },
  cdn: {
    title: "CDN Edge Caching",
    intro: "Serve popular assets from an Edge PoP (15 ms) instead of crossing the WAN to Origin (180 ms).",
    cacheLabel: "Edge PoP",
    originLabel: "Origin",
    cacheLatencyMs: 15,
    originLatencyMs: 180,
    cacheSlots: 25,
    popularity: "skewed",
    ttlTicks: 25,
  },
  "edge-caching": {
    title: "Edge Caching",
    intro: "Balance Edge PoP cache freshness against Origin round-trips and stampede risk on expiry.",
    cacheLabel: "Edge PoP",
    originLabel: "Origin",
    cacheLatencyMs: 15,
    originLatencyMs: 180,
    cacheSlots: 20,
    ttlTicks: 20,
    invalidation: "ttl-only",
  },
  "cache-invalidation": {
    title: "Cache Invalidation",
    intro: "Compare TTL-only staleness, delete-on-write invalidation, and write-through updates under active writes.",
    cacheSlots: 25,
    ttlTicks: 30,
    writesPerTick: 5,
    invalidation: "ttl-only",
  },
};

const TOTAL_KEYS = 50;

// Precompute Zipf-like cumulative distribution for 50 keys
const ZIPF_CDF: number[] = (() => {
  const weights: number[] = [];
  let sum = 0;
  for (let i = 1; i <= TOTAL_KEYS; i++) {
    const w = 1 / Math.pow(i, 1.15);
    weights.push(w);
    sum += w;
  }
  const cdf: number[] = [];
  let acc = 0;
  for (let i = 0; i < TOTAL_KEYS; i++) {
    acc += weights[i] / sum;
    cdf.push(acc);
  }
  return cdf;
})();

function pickKey(popularity: Popularity, seed: number): number {
  const u = Math.abs(Math.sin(seed * 12.9898 + 78.233)) % 1;
  if (popularity === "uniform") {
    return Math.floor(u * TOTAL_KEYS);
  }
  for (let i = 0; i < ZIPF_CDF.length; i++) {
    if (u <= ZIPF_CDF[i]) return i;
  }
  return TOTAL_KEYS - 1;
}

interface CacheEntry {
  key: number;
  version: number;
  insertedTick: number;
  lastUsedTick: number;
  ttlLeft: number; // -1 means infinite
}

interface TickBar {
  hits: number;
  stale: number;
  misses: number;
  [key: string]: number;
}

interface SimState {
  tick: number;
  dbVersions: number[];
  entries: CacheEntry[];
  totalHits: number;
  totalStale: number;
  totalMisses: number;
  lastHits: number;
  lastStale: number;
  lastMisses: number;
  lastOriginRps: number;
  lastAvgLatencyMs: number;
  history: TickBar[];
}

function initState(): SimState {
  return {
    tick: 0,
    dbVersions: new Array<number>(TOTAL_KEYS).fill(1),
    entries: [],
    totalHits: 0,
    totalStale: 0,
    totalMisses: 0,
    lastHits: 0,
    lastStale: 0,
    lastMisses: 0,
    lastOriginRps: 0,
    lastAvgLatencyMs: 0,
    history: [],
  };
}

function evictOne(entries: CacheEntry[], policy: EvictionPolicy): CacheEntry[] {
  if (entries.length === 0) return entries;
  let victimIdx = 0;
  for (let i = 1; i < entries.length; i++) {
    if (policy === "lru") {
      if (entries[i].lastUsedTick < entries[victimIdx].lastUsedTick) {
        victimIdx = i;
      }
    } else {
      if (entries[i].insertedTick < entries[victimIdx].insertedTick) {
        victimIdx = i;
      }
    }
  }
  return [...entries.slice(0, victimIdx), ...entries.slice(victimIdx + 1)];
}

function advance(
  prev: SimState,
  cfg: Config,
  cacheLatencyMs: number,
  originLatencyMs: number
): SimState {
  const tick = prev.tick + 1;
  const dbVersions = [...prev.dbVersions];

  // Decrement TTL and expire entries
  let entries: CacheEntry[] = prev.entries
    .map((e) => ({
      ...e,
      ttlLeft: cfg.ttlTicks === 0 ? -1 : e.ttlLeft === -1 ? cfg.ttlTicks : e.ttlLeft - 1,
    }))
    .filter((e) => e.ttlLeft === -1 || e.ttlLeft > 0);

  // Trim if user lowered cacheSlots
  while (entries.length > cfg.cacheSlots) {
    entries = evictOne(entries, cfg.eviction);
  }

  // Process writes
  let originWrites = 0;
  for (let w = 0; w < cfg.writesPerTick; w++) {
    const key = pickKey(cfg.popularity, tick * 101 + w * 17);
    dbVersions[key]++;
    originWrites++;

    const idx = entries.findIndex((e) => e.key === key);
    if (cfg.invalidation === "delete-on-write") {
      if (idx !== -1) {
        entries = [...entries.slice(0, idx), ...entries.slice(idx + 1)];
      }
    } else if (cfg.invalidation === "write-through") {
      const ttl = cfg.ttlTicks === 0 ? -1 : cfg.ttlTicks;
      if (idx !== -1) {
        entries = entries.map((e, i) =>
          i === idx
            ? { ...e, version: dbVersions[key], lastUsedTick: tick, ttlLeft: ttl }
            : e
        );
      } else {
        if (entries.length >= cfg.cacheSlots) {
          entries = evictOne(entries, cfg.eviction);
        }
        entries = [
          ...entries,
          {
            key,
            version: dbVersions[key],
            insertedTick: tick,
            lastUsedTick: tick,
            ttlLeft: ttl,
          },
        ];
      }
    }
  }

  // Process reads
  let hits = 0;
  let stale = 0;
  let misses = 0;

  for (let r = 0; r < cfg.readsPerTick; r++) {
    const key = pickKey(cfg.popularity, tick * 211 + r * 43 + 7);
    const idx = entries.findIndex((e) => e.key === key);
    if (idx !== -1) {
      const entry = entries[idx];
      if (entry.version === dbVersions[key]) {
        hits++;
      } else {
        stale++;
      }
      if (cfg.eviction === "lru") {
        entries = entries.map((e, i) => (i === idx ? { ...e, lastUsedTick: tick } : e));
      }
    } else {
      misses++;
      if (entries.length >= cfg.cacheSlots) {
        entries = evictOne(entries, cfg.eviction);
      }
      entries = [
        ...entries,
        {
          key,
          version: dbVersions[key],
          insertedTick: tick,
          lastUsedTick: tick,
          ttlLeft: cfg.ttlTicks === 0 ? -1 : cfg.ttlTicks,
        },
      ];
    }
  }

  const totalReadsThisTick = hits + stale + misses;
  const originCallsThisTick = misses + (cfg.invalidation === "write-through" ? originWrites : 0);
  const originRps = Math.round(originCallsThisTick / 0.4);
  const avgLatencyMs =
    totalReadsThisTick > 0
      ? Math.round(
          ((hits + stale) * cacheLatencyMs + misses * originLatencyMs) / totalReadsThisTick
        )
      : cacheLatencyMs;

  return {
    tick,
    dbVersions,
    entries,
    totalHits: prev.totalHits + hits,
    totalStale: prev.totalStale + stale,
    totalMisses: prev.totalMisses + misses,
    lastHits: hits,
    lastStale: stale,
    lastMisses: misses,
    lastOriginRps: originRps,
    lastAvgLatencyMs: avgLatencyMs,
    history: pushCapped(prev.history, { hits, stale, misses }, 60),
  };
}

export default function CacheSim({ slug }: { slug: string }) {
  const preset = PRESETS[slug] ?? PRESETS.default;
  const cacheLabel = preset.cacheLabel ?? "Cache";
  const originLabel = preset.originLabel ?? "Origin";
  const cacheLatencyMs = preset.cacheLatencyMs ?? 2;
  const originLatencyMs = preset.originLatencyMs ?? 60;

  const initialCfg: Config = useMemo(
    () => ({
      cacheSlots: preset.cacheSlots ?? DEFAULTS.cacheSlots,
      ttlTicks: preset.ttlTicks ?? DEFAULTS.ttlTicks,
      eviction: preset.eviction ?? DEFAULTS.eviction,
      popularity: preset.popularity ?? DEFAULTS.popularity,
      readsPerTick: preset.readsPerTick ?? DEFAULTS.readsPerTick,
      writesPerTick: preset.writesPerTick ?? DEFAULTS.writesPerTick,
      invalidation: preset.invalidation ?? DEFAULTS.invalidation,
    }),
    [preset]
  );

  const [cfg, setCfg] = useState<Config>(initialCfg);
  const [running, setRunning] = useState(true);
  const stateRef = useRef<SimState>(initState());
  const [, setTickRender] = useState(0);

  useInterval(
    () => {
      stateRef.current = advance(stateRef.current, cfg, cacheLatencyMs, originLatencyMs);
      setTickRender((n) => n + 1);
    },
    400,
    running
  );

  const s = stateRef.current;

  const reset = () => {
    setCfg(initialCfg);
    stateRef.current = initState();
    setTickRender((n) => n + 1);
  };

  const triggerStampede = () => {
    stateRef.current = { ...stateRef.current, entries: [] };
    setTickRender((n) => n + 1);
  };

  const totalReads = s.totalHits + s.totalStale + s.totalMisses;
  const hitRatioPct = totalReads > 0 ? Math.round(((s.totalHits + s.totalStale) / totalReads) * 100) : 0;
  const stalePct = totalReads > 0 ? Math.round((s.totalStale / totalReads) * 100) : 0;

  const slots = Array.from({ length: cfg.cacheSlots }, (_, i) => s.entries[i] ?? null);

  return (
    <SimShell
      title={preset.title}
      description={preset.intro}
      actions={
        <PlayControls
          running={running}
          onToggle={() => setRunning((r) => !r)}
          onStep={() => {
            stateRef.current = advance(stateRef.current, cfg, cacheLatencyMs, originLatencyMs);
            setTickRender((n) => n + 1);
          }}
          onReset={reset}
          extra={
            <button
              type="button"
              onClick={triggerStampede}
              className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
            >
              Cache stampede
            </button>
          }
        />
      }
      controls={
        <>
          <Slider
            label={`${cacheLabel} slots`}
            value={cfg.cacheSlots}
            min={5}
            max={50}
            step={1}
            onChange={(cacheSlots) => setCfg((c) => ({ ...c, cacheSlots }))}
          />
          <Slider
            label="TTL (0 = infinite)"
            value={cfg.ttlTicks}
            min={0}
            max={60}
            step={5}
            unit=" ticks"
            onChange={(ttlTicks) => setCfg((c) => ({ ...c, ttlTicks }))}
          />
          <Select<EvictionPolicy>
            label="Eviction policy"
            value={cfg.eviction}
            options={[
              { value: "lru", label: "LRU (Least Recently Used)" },
              { value: "fifo", label: "FIFO (First In First Out)" },
            ]}
            onChange={(eviction) => setCfg((c) => ({ ...c, eviction }))}
          />
          <Select<Popularity>
            label="Key popularity"
            value={cfg.popularity}
            options={[
              { value: "skewed", label: "Skewed (Zipf-like hot keys)" },
              { value: "uniform", label: "Uniform (flat)" },
            ]}
            onChange={(popularity) => setCfg((c) => ({ ...c, popularity }))}
          />
          <Select<InvalidationMode>
            label="Invalidation mode"
            value={cfg.invalidation}
            options={[
              { value: "ttl-only", label: "TTL-only" },
              { value: "delete-on-write", label: "Delete on write" },
              { value: "write-through", label: "Write-through" },
            ]}
            onChange={(invalidation) => setCfg((c) => ({ ...c, invalidation }))}
          />
          <Slider
            label="Reads / tick"
            value={cfg.readsPerTick}
            min={5}
            max={40}
            step={5}
            onChange={(readsPerTick) => setCfg((c) => ({ ...c, readsPerTick }))}
          />
          <Slider
            label="Writes / tick"
            value={cfg.writesPerTick}
            min={0}
            max={10}
            step={1}
            onChange={(writesPerTick) => setCfg((c) => ({ ...c, writesPerTick }))}
          />
        </>
      }
    >
      <StatGrid>
        <Stat
          label="Hit ratio"
          value={`${hitRatioPct}%`}
          tone={hitRatioPct >= 75 ? "good" : hitRatioPct >= 45 ? "warn" : "bad"}
          sub={`${cacheLabel}: ${cacheLatencyMs} ms`}
        />
        <Stat
          label="Stale reads"
          value={`${stalePct}%`}
          tone={stalePct > 5 ? "bad" : stalePct > 0 ? "warn" : "good"}
        />
        <Stat
          label={`${originLabel} req/s`}
          value={s.lastOriginRps}
          tone={s.lastOriginRps > 40 ? "warn" : "default"}
          sub={`${originLabel}: ${originLatencyMs} ms`}
        />
        <Stat
          label="Avg latency"
          value={`${s.lastAvgLatencyMs} ms`}
          tone={s.lastAvgLatencyMs > originLatencyMs * 0.6 ? "bad" : "good"}
        />
      </StatGrid>

      <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
          <span className="font-medium text-slate-700 dark:text-slate-300">
            {cacheLabel} slots ({s.entries.length}/{cfg.cacheSlots} used, 50 DB keys)
          </span>
          <div className="flex items-center gap-3 text-[11px]">
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Fresh
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" /> Expiring
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" /> Stale
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-slate-300 dark:bg-slate-700" /> Empty
            </span>
          </div>
        </div>
        <div className="grid grid-cols-10 gap-1.5">
          {slots.map((entry, i) => {
            if (!entry) {
              return (
                <div
                  key={i}
                  className="flex h-7 items-center justify-center rounded border border-dashed border-slate-300 bg-slate-100/60 font-mono text-[10px] text-slate-400 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-600"
                >
                  —
                </div>
              );
            }
            const isStale = entry.version < s.dbVersions[entry.key];
            const isExpiring = !isStale && entry.ttlLeft > 0 && entry.ttlLeft <= 3;
            const cls = isStale
              ? "border-rose-400 bg-rose-500/20 text-rose-800 dark:border-rose-700 dark:text-rose-200"
              : isExpiring
                ? "border-amber-400 bg-amber-500/20 text-amber-800 dark:border-amber-700 dark:text-amber-200"
                : "border-emerald-400 bg-emerald-500/20 text-emerald-800 dark:border-emerald-700 dark:text-emerald-200";
            return (
              <div
                key={i}
                title={`Key k${entry.key + 1} v${entry.version} (DB v${s.dbVersions[entry.key]})`}
                className={`flex h-7 items-center justify-center rounded border font-mono text-[10px] font-semibold ${cls}`}
              >
                k{entry.key + 1}
              </div>
            );
          })}
        </div>
      </div>

      <StackedBars
        data={s.history}
        series={[
          { key: "hits", label: "Fresh hits", color: COLORS.ok },
          { key: "stale", label: "Stale hits", color: COLORS.retry },
          { key: "misses", label: "Misses (Origin)", color: COLORS.fail },
        ]}
      />

      {s.lastHits === 0 && s.lastMisses > 0 ? (
        <Callout tone="bad" title="Cache stampede / cold cache">
          All {s.lastMisses} reads missed the {cacheLabel} and hit {originLabel} simultaneously,
          spiking latency to {s.lastAvgLatencyMs} ms. Request coalescing or staggered TTLs prevent
          stampedes.
        </Callout>
      ) : cfg.invalidation === "ttl-only" && stalePct > 3 ? (
        <Callout tone="warn" title="TTL-only invalidation is serving stale data">
          {stalePct}% of reads returned outdated versions because writes incremented DB versions
          without invalidating {cacheLabel}. Switch to <strong>Delete on write</strong> or{" "}
          <strong>Write-through</strong> to eliminate staleness.
        </Callout>
      ) : cfg.popularity === "uniform" && cfg.cacheSlots < 30 ? (
        <Callout tone="info" title="Uniform access limits hit ratio">
          With flat popularity across 50 keys and {cfg.cacheSlots} slots, hit ratio plateaus near{" "}
          {Math.round((cfg.cacheSlots / TOTAL_KEYS) * 100)}%. Real-world traffic is usually Zipf-skewed,
          where caching the hottest keys yields much higher hit ratios.
        </Callout>
      ) : (
        <Callout tone="good" title="Working set fits comfortably">
          {cacheLabel} is absorbing {hitRatioPct}% of reads at {cacheLatencyMs} ms, keeping{" "}
          {originLabel} load at {s.lastOriginRps} req/s. Try shrinking slots, switching to Uniform
          popularity, or clicking Cache stampede.
        </Callout>
      )}

      <p className="text-xs text-slate-500 dark:text-slate-400">
        400 ms per tick across 50 versioned keys. {cacheLabel} latency: {cacheLatencyMs} ms;{" "}
        {originLabel} latency: {originLatencyMs} ms.
      </p>
    </SimShell>
  );
}
