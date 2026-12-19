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

type Algorithm = "token-bucket" | "fixed-window" | "sliding-window";
type Scope = "global" | "per-client";

interface Config {
  normalRate: number;
  abusiveRate: number;
  limitRate: number;
  burstSize: number;
  backendCapacity: number;
  algorithm: Algorithm;
  scope: Scope;
}

interface Preset extends Partial<Config> {
  title: string;
  intro: string;
}

const DEFAULTS: Config = {
  normalRate: 20,
  abusiveRate: 35,
  limitRate: 30,
  burstSize: 50,
  backendCapacity: 40,
  algorithm: "token-bucket",
  scope: "global",
};

const PRESETS: Record<string, Preset> = {
  default: {
    title: "Rate Limiter",
    intro: "Compare token-bucket, fixed-window, and sliding-window algorithms under normal and abusive traffic.",
  },
  "rate-limiting": {
    title: "Rate Limiting",
    intro: "See how global limits let one noisy neighbor starve normal users, while per-client limits isolate abuse.",
    scope: "global",
    algorithm: "token-bucket",
    normalRate: 20,
    abusiveRate: 40,
    limitRate: 30,
    burstSize: 50,
  },
  "api-gateways": {
    title: "API Gateway Quotas",
    intro: "Enforce per-client quotas at the gateway so backend services stay within capacity.",
    scope: "per-client",
    algorithm: "sliding-window",
    normalRate: 20,
    abusiveRate: 45,
    limitRate: 25,
    backendCapacity: 35,
  },
  "ddos-protection": {
    title: "DDoS & L7 Flood Protection",
    intro: "Trigger an abusive traffic burst and test whether rate limiting protects backend capacity.",
    scope: "per-client",
    algorithm: "token-bucket",
    normalRate: 20,
    abusiveRate: 60,
    limitRate: 25,
    burstSize: 40,
    backendCapacity: 35,
  },
};

interface LimiterBucket {
  tokens: number;
  windowStart: number;
  windowCount: number;
  log: number[];
}

interface TickBar {
  allowedNormal: number;
  allowedAbusive: number;
  rejected: number;
  [key: string]: number;
}

interface SimState {
  tick: number;
  burstTicksLeft: number;
  globalBucket: LimiterBucket;
  normalBuckets: LimiterBucket[];
  abuserBucket: LimiterBucket;
  lastAllowedNormal: number;
  lastAllowedAbusive: number;
  lastRejected: number;
  lastNormalDropped: number;
  totalAllowed: number;
  totalRejected: number;
  history: TickBar[];
}

function makeBucket(burst: number): LimiterBucket {
  return {
    tokens: burst,
    windowStart: 0,
    windowCount: 0,
    log: [],
  };
}

function perClientRate(limitRate: number): number {
  return Math.max(1, Math.round(limitRate / 5));
}

function perClientBurst(burstSize: number): number {
  return Math.max(2, Math.round(burstSize / 4));
}

function initState(cfg: Config): SimState {
  const clientBurst = perClientBurst(cfg.burstSize);
  return {
    tick: 0,
    burstTicksLeft: 0,
    globalBucket: makeBucket(cfg.burstSize),
    normalBuckets: Array.from({ length: 10 }, () => makeBucket(clientBurst)),
    abuserBucket: makeBucket(clientBurst),
    lastAllowedNormal: 0,
    lastAllowedAbusive: 0,
    lastRejected: 0,
    lastNormalDropped: 0,
    totalAllowed: 0,
    totalRejected: 0,
    history: [],
  };
}

function prepareBucket(b: LimiterBucket, tick: number, rate: number, burst: number, algo: Algorithm): LimiterBucket {
  if (algo === "token-bucket") {
    return {
      ...b,
      tokens: Math.min(burst, b.tokens + rate),
    };
  }
  if (algo === "fixed-window") {
    if (tick - b.windowStart >= 5) {
      return { ...b, windowStart: tick, windowCount: 0 };
    }
    return b;
  }
  return {
    ...b,
    log: b.log.filter((t) => t > tick - 5),
  };
}

function tryConsume(
  b: LimiterBucket,
  tick: number,
  rate: number,
  algo: Algorithm
): { allowed: boolean; next: LimiterBucket } {
  const windowQuota = rate * 5;
  if (algo === "token-bucket") {
    if (b.tokens >= 1) {
      return { allowed: true, next: { ...b, tokens: b.tokens - 1 } };
    }
    return { allowed: false, next: b };
  }
  if (algo === "fixed-window") {
    if (b.windowCount < windowQuota) {
      return { allowed: true, next: { ...b, windowCount: b.windowCount + 1 } };
    }
    return { allowed: false, next: b };
  }
  if (b.log.length < windowQuota) {
    return { allowed: true, next: { ...b, log: [...b.log, tick] } };
  }
  return { allowed: false, next: b };
}

function advance(prev: SimState, cfg: Config): SimState {
  const tick = prev.tick + 1;
  const burstTicksLeft = Math.max(0, prev.burstTicksLeft - 1);
  const normalReqs = cfg.normalRate;
  const abusiveReqs = prev.burstTicksLeft > 0 ? Math.max(cfg.abusiveRate * 2, 70) : cfg.abusiveRate;

  let allowedNormal = 0;
  let allowedAbusive = 0;
  let rejected = 0;
  let normalDropped = 0;

  let globalBucket = prev.globalBucket;
  let normalBuckets = prev.normalBuckets;
  let abuserBucket = prev.abuserBucket;

  if (cfg.scope === "global") {
    globalBucket = prepareBucket(globalBucket, tick, cfg.limitRate, cfg.burstSize, cfg.algorithm);
    const total = normalReqs + abusiveReqs;
    let nLeft = normalReqs;
    let aLeft = abusiveReqs;

    for (let i = 0; i < total; i++) {
      // Interleave proportionally so abusive flood competes directly with normal clients
      const takeAbusive =
        aLeft > 0 && (nLeft === 0 || (i * abusiveReqs) % Math.max(1, total) < abusiveReqs);
      const res = tryConsume(globalBucket, tick, cfg.limitRate, cfg.algorithm);
      globalBucket = res.next;

      if (takeAbusive) {
        aLeft--;
        if (res.allowed) allowedAbusive++;
        else rejected++;
      } else {
        nLeft--;
        if (res.allowed) allowedNormal++;
        else {
          rejected++;
          normalDropped++;
        }
      }
    }
  } else {
    const cRate = perClientRate(cfg.limitRate);
    const cBurst = perClientBurst(cfg.burstSize);

    normalBuckets = normalBuckets.map((b) => prepareBucket(b, tick, cRate, cBurst, cfg.algorithm));
    abuserBucket = prepareBucket(abuserBucket, tick, cRate, cBurst, cfg.algorithm);

    for (let i = 0; i < normalReqs; i++) {
      const idx = i % normalBuckets.length;
      const res = tryConsume(normalBuckets[idx], tick, cRate, cfg.algorithm);
      normalBuckets[idx] = res.next;
      if (res.allowed) allowedNormal++;
      else {
        rejected++;
        normalDropped++;
      }
    }

    for (let i = 0; i < abusiveReqs; i++) {
      const res = tryConsume(abuserBucket, tick, cRate, cfg.algorithm);
      abuserBucket = res.next;
      if (res.allowed) allowedAbusive++;
      else rejected++;
    }
  }

  return {
    tick,
    burstTicksLeft,
    globalBucket,
    normalBuckets,
    abuserBucket,
    lastAllowedNormal: allowedNormal,
    lastAllowedAbusive: allowedAbusive,
    lastRejected: rejected,
    lastNormalDropped: normalDropped,
    totalAllowed: prev.totalAllowed + allowedNormal + allowedAbusive,
    totalRejected: prev.totalRejected + rejected,
    history: pushCapped(prev.history, { allowedNormal, allowedAbusive, rejected }, 60),
  };
}

export default function RateLimiterSim({ slug }: { slug: string }) {
  const preset = PRESETS[slug] ?? PRESETS.default;
  const initialCfg: Config = useMemo(
    () => ({
      normalRate: preset.normalRate ?? DEFAULTS.normalRate,
      abusiveRate: preset.abusiveRate ?? DEFAULTS.abusiveRate,
      limitRate: preset.limitRate ?? DEFAULTS.limitRate,
      burstSize: preset.burstSize ?? DEFAULTS.burstSize,
      backendCapacity: preset.backendCapacity ?? DEFAULTS.backendCapacity,
      algorithm: preset.algorithm ?? DEFAULTS.algorithm,
      scope: preset.scope ?? DEFAULTS.scope,
    }),
    [preset]
  );

  const [cfg, setCfg] = useState<Config>(initialCfg);
  const [running, setRunning] = useState(true);
  const stateRef = useRef<SimState>(initState(initialCfg));
  const [, setTickRender] = useState(0);

  useInterval(
    () => {
      stateRef.current = advance(stateRef.current, cfg);
      setTickRender((n) => n + 1);
    },
    1000,
    running
  );

  const s = stateRef.current;

  const reset = () => {
    setCfg(initialCfg);
    stateRef.current = initState(initialCfg);
    setTickRender((n) => n + 1);
  };

  const triggerBurst = () => {
    stateRef.current = { ...stateRef.current, burstTicksLeft: 4 };
    setTickRender((n) => n + 1);
  };

  const totalAllowedNow = s.lastAllowedNormal + s.lastAllowedAbusive;
  const normalSuccessPct =
    cfg.normalRate > 0 ? Math.round((s.lastAllowedNormal / cfg.normalRate) * 100) : 100;
  const backendOverloaded = totalAllowedNow > cfg.backendCapacity;

  // Gauge calculation
  const cRate = perClientRate(cfg.limitRate);
  const cBurst = perClientBurst(cfg.burstSize);
  const gaugeMax =
    cfg.algorithm === "token-bucket"
      ? cfg.scope === "global"
        ? cfg.burstSize
        : cBurst
      : (cfg.scope === "global" ? cfg.limitRate : cRate) * 5;

  const gaugeVal =
    cfg.algorithm === "token-bucket"
      ? cfg.scope === "global"
        ? s.globalBucket.tokens
        : Math.round(
            s.normalBuckets.reduce((acc, b) => acc + b.tokens, 0) / s.normalBuckets.length
          )
      : cfg.algorithm === "fixed-window"
        ? cfg.scope === "global"
          ? Math.max(0, gaugeMax - s.globalBucket.windowCount)
          : Math.max(0, gaugeMax - s.abuserBucket.windowCount)
        : cfg.scope === "global"
          ? Math.max(0, gaugeMax - s.globalBucket.log.length)
          : Math.max(0, gaugeMax - s.abuserBucket.log.length);

  const gaugePct = gaugeMax > 0 ? Math.min(100, Math.round((gaugeVal / gaugeMax) * 100)) : 0;

  return (
    <SimShell
      title={preset.title}
      description={preset.intro}
      actions={
        <PlayControls
          running={running}
          onToggle={() => setRunning((r) => !r)}
          onStep={() => {
            stateRef.current = advance(stateRef.current, cfg);
            setTickRender((n) => n + 1);
          }}
          onReset={reset}
          extra={
            <button
              type="button"
              onClick={triggerBurst}
              className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
            >
              {s.burstTicksLeft > 0 ? `Bursting (${s.burstTicksLeft}s)` : "Burst"}
            </button>
          }
        />
      }
      controls={
        <>
          <Select<Algorithm>
            label="Algorithm"
            value={cfg.algorithm}
            options={[
              { value: "token-bucket", label: "Token bucket" },
              { value: "fixed-window", label: "Fixed window (5 s)" },
              { value: "sliding-window", label: "Sliding window (5 s log)" },
            ]}
            onChange={(algorithm) => setCfg((c) => ({ ...c, algorithm }))}
          />
          <Select<Scope>
            label="Limit scope"
            value={cfg.scope}
            options={[
              { value: "global", label: "Global (shared)" },
              { value: "per-client", label: "Per-client (10 normal + 1 abuser)" },
            ]}
            onChange={(scope) => setCfg((c) => ({ ...c, scope }))}
          />
          <Slider
            label="Normal clients (10x)"
            value={cfg.normalRate}
            min={5}
            max={60}
            step={5}
            unit=" req/s"
            onChange={(normalRate) => setCfg((c) => ({ ...c, normalRate }))}
          />
          <Slider
            label="Abusive client"
            value={cfg.abusiveRate}
            min={0}
            max={100}
            step={5}
            unit=" req/s"
            onChange={(abusiveRate) => setCfg((c) => ({ ...c, abusiveRate }))}
          />
          <Slider
            label={cfg.scope === "global" ? "Global rate limit" : `Rate limit (${cRate}/s per client)`}
            value={cfg.limitRate}
            min={5}
            max={80}
            step={5}
            unit=" req/s"
            onChange={(limitRate) => setCfg((c) => ({ ...c, limitRate }))}
          />
          {cfg.algorithm === "token-bucket" ? (
            <Slider
              label={cfg.scope === "global" ? "Burst bucket size" : `Burst (${cBurst} per client)`}
              value={cfg.burstSize}
              min={10}
              max={120}
              step={5}
              unit=" req"
              onChange={(burstSize) => setCfg((c) => ({ ...c, burstSize }))}
            />
          ) : null}
          <Slider
            label="Backend capacity"
            value={cfg.backendCapacity}
            min={10}
            max={100}
            step={5}
            unit=" req/s"
            onChange={(backendCapacity) => setCfg((c) => ({ ...c, backendCapacity }))}
          />
        </>
      }
    >
      <StatGrid>
        <Stat label="Normal allowed" value={`${s.lastAllowedNormal}/s`} tone="good" />
        <Stat
          label="Abusive allowed"
          value={`${s.lastAllowedAbusive}/s`}
          tone={s.lastAllowedAbusive > 10 ? "warn" : "default"}
        />
        <Stat
          label="Rejected (429)"
          value={`${s.lastRejected}/s`}
          tone={s.lastRejected > 0 ? "bad" : "default"}
          sub={`${s.totalRejected} total`}
        />
        <Stat
          label="Normal pass rate"
          value={`${normalSuccessPct}%`}
          tone={normalSuccessPct < 80 ? "bad" : normalSuccessPct < 100 ? "warn" : "good"}
          sub={backendOverloaded ? "Backend overloaded" : "Within capacity"}
        />
      </StatGrid>

      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
        <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
          <span>
            {cfg.algorithm === "token-bucket"
              ? cfg.scope === "global"
                ? "Global token bucket remaining"
                : "Avg normal client tokens remaining"
              : cfg.scope === "global"
                ? "Global 5s window quota remaining"
                : "Abusive client 5s quota remaining"}
          </span>
          <span className="font-mono text-slate-900 dark:text-slate-100">
            {gaugeVal} / {gaugeMax}
          </span>
        </div>
        <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <div
            className={`h-full transition-all ${
              gaugePct < 20 ? "bg-rose-500" : gaugePct < 50 ? "bg-amber-500" : "bg-emerald-500"
            }`}
            style={{ width: `${gaugePct}%` }}
          />
        </div>
      </div>

      <StackedBars
        data={s.history}
        series={[
          { key: "allowedNormal", label: "Allowed (normal)", color: COLORS.ok },
          { key: "allowedAbusive", label: "Allowed (abusive)", color: COLORS.retry },
          { key: "rejected", label: "Rejected (429)", color: COLORS.fail },
        ]}
        refLine={cfg.backendCapacity}
        refLabel={`Backend capacity (${cfg.backendCapacity}/s)`}
      />

      {cfg.scope === "global" && s.lastNormalDropped > 0 && cfg.abusiveRate > 0 ? (
        <Callout tone="bad" title="Global limit lets abuser starve normal users">
          Because all clients share one global quota, the abusive client consumes most of the budget
          and forces {s.lastNormalDropped} normal req/s into HTTP 429 rejections. Switch to{" "}
          <strong>Per-client</strong> scope to isolate the abuser.
        </Callout>
      ) : backendOverloaded ? (
        <Callout tone="warn" title="Allowed traffic exceeds backend capacity">
          {totalAllowedNow} req/s passed the rate limiter, exceeding backend capacity (
          {cfg.backendCapacity} req/s). Lower the rate limit or burst size to protect the backend.
        </Callout>
      ) : cfg.algorithm === "fixed-window" ? (
        <Callout tone="info" title="Fixed windows allow 2x bursts at boundaries">
          A fixed 5-second counter resets cleanly every 5 ticks, so a client can send a full
          5-second quota just before a boundary and another full quota immediately after—allowing up
          to 2x the intended rate across the seam.
        </Callout>
      ) : cfg.algorithm === "token-bucket" ? (
        <Callout tone="good" title="Token bucket absorbs bursts up to bucket size">
          Tokens refill steadily at {cfg.scope === "global" ? cfg.limitRate : cRate} req/s and
          accumulate up to the bucket capacity ({cfg.scope === "global" ? cfg.burstSize : cBurst}),
          permitting short bursts while enforcing the long-term average rate.
        </Callout>
      ) : (
        <Callout tone="good" title="Sliding window prevents boundary spikes">
          The 5-second rolling log tracks exact request timestamps, smoothing out boundary bursts
          and keeping normal traffic at {normalSuccessPct}% pass rate.
        </Callout>
      )}

      <p className="text-xs text-slate-500 dark:text-slate-400">
        1 tick = 1 s. 10 normal clients share the normal rate evenly; 1 abusive client sends its own flood.
      </p>
    </SimShell>
  );
}
