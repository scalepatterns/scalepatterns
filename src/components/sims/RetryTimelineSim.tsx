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
  Toggle,
  useInterval,
} from "./ui";

type BackoffMode = "fixed" | "exponential" | "jitter";

interface Config {
  requestRate: number;
  capacity: number;
  baseFailPct: number;
  latencyMs: number;
  timeoutMs: number;
  maxRetries: number;
  backoff: BackoffMode;
  breakerEnabled: boolean;
  breakerThresholdPct: number;
}

interface Preset extends Partial<Config> {
  title: string;
  intro: string;
  targetLabel?: string;
}

const DEFAULTS: Config = {
  requestRate: 12,
  capacity: 20,
  baseFailPct: 8,
  latencyMs: 120,
  timeoutMs: 300,
  maxRetries: 2,
  backoff: "jitter",
  breakerEnabled: false,
  breakerThresholdPct: 50,
};

const PRESETS: Record<string, Preset> = {
  default: {
    title: "Retries, Backoff & Circuit Breaker",
    intro: "Watch how retries, timeouts, and circuit breakers interact under dependency overload.",
  },
  timeouts: {
    title: "Timeout & Thread Pile-Up",
    intro: "Compare no timeout (0 ms) against bounded timeouts when downstream latency spikes.",
    maxRetries: 0,
    latencyMs: 400,
    timeoutMs: 0,
    breakerEnabled: false,
  },
  retries: {
    title: "Retry Amplification",
    intro: "Observe how fixed immediate retries multiply load when a dependency is near capacity.",
    maxRetries: 3,
    backoff: "fixed",
    breakerEnabled: false,
  },
  "exponential-backoff": {
    title: "Exponential Backoff & Jitter",
    intro: "Compare fixed retries against exponential backoff with full jitter to avoid thundering herds.",
    maxRetries: 4,
    backoff: "exponential",
    breakerEnabled: false,
  },
  "circuit-breakers": {
    title: "Circuit Breaker Protection",
    intro: "A rolling 20-call window opens the breaker above threshold, failing fast to let the dependency recover.",
    maxRetries: 2,
    backoff: "jitter",
    breakerEnabled: true,
    breakerThresholdPct: 45,
  },
  webhooks: {
    title: "Webhook Delivery Retries",
    intro: "Receiver is your customer's endpoint: slow or failing webhooks need bounded retries, backoff, and isolation.",
    targetLabel: "Customer endpoint capacity",
    maxRetries: 5,
    backoff: "jitter",
    breakerEnabled: true,
    breakerThresholdPct: 60,
  },
};

interface ScheduledRetry {
  dueTick: number;
  attempt: number;
}

interface TickBar {
  first: number;
  retries: number;
  breakerOpen: boolean;
  [key: string]: number | boolean;
}

interface SimState {
  tick: number;
  outageTicksLeft: number;
  pendingRetries: ScheduledRetry[];
  inFlightThreads: number;
  recentOutcomes: boolean[];
  breakerState: "closed" | "open" | "half-open";
  breakerCooldown: number;
  totalUserReqs: number;
  totalDepCalls: number;
  totalSuccess: number;
  totalFailed: number;
  shortCircuited: number;
  history: TickBar[];
}

function initState(): SimState {
  return {
    tick: 0,
    outageTicksLeft: 0,
    pendingRetries: [],
    inFlightThreads: 0,
    recentOutcomes: [],
    breakerState: "closed",
    breakerCooldown: 0,
    totalUserReqs: 0,
    totalDepCalls: 0,
    totalSuccess: 0,
    totalFailed: 0,
    shortCircuited: 0,
    history: [],
  };
}

function backoffDelayTicks(attempt: number, mode: BackoffMode, seed: number): number {
  if (mode === "fixed") return 1;
  const raw = Math.min(32, Math.pow(2, attempt));
  if (mode === "exponential") return raw;
  const frac = Math.abs(Math.sin(seed * 12.9898 + attempt * 78.233)) % 1;
  return Math.max(1, Math.floor(frac * raw) + 1);
}

function advance(prev: SimState, cfg: Config): SimState {
  const tick = prev.tick + 1;
  const outage = prev.outageTicksLeft > 0;
  const outageTicksLeft = Math.max(0, prev.outageTicksLeft - 1);

  const dueRetries = prev.pendingRetries.filter((r) => r.dueTick <= tick);
  const futureRetries = prev.pendingRetries.filter((r) => r.dueTick > tick);

  let breakerState = prev.breakerState;
  let breakerCooldown = Math.max(0, prev.breakerCooldown - 1);
  if (cfg.breakerEnabled && breakerState === "open" && breakerCooldown === 0) {
    breakerState = "half-open";
  } else if (!cfg.breakerEnabled) {
    breakerState = "closed";
  }

  const firstCount = cfg.requestRate;
  const retryCount = dueRetries.length;
  let totalUserReqs = prev.totalUserReqs + firstCount;
  let totalDepCalls = prev.totalDepCalls;
  let totalSuccess = prev.totalSuccess;
  let totalFailed = prev.totalFailed;
  let shortCircuited = prev.shortCircuited;
  let recentOutcomes = [...prev.recentOutcomes];
  const nextPending = [...futureRetries];

  const effectiveLatency = outage ? cfg.latencyMs * 2.5 : cfg.latencyMs;
  const timedOut = cfg.timeoutMs > 0 && effectiveLatency > cfg.timeoutMs;
  const noTimeoutPileup = cfg.timeoutMs === 0 ? Math.round((effectiveLatency / 100) * firstCount * 0.25) : 0;
  const inFlightThreads =
    cfg.timeoutMs === 0
      ? Math.min(400, Math.round(prev.inFlightThreads * 0.7 + noTimeoutPileup))
      : Math.min(200, firstCount + retryCount);

  let depCallsThisTick = 0;
  let retriesThisTick = 0;

  const allAttempts: Array<{ attempt: number; isRetry: boolean }> = [
    ...Array.from({ length: firstCount }, () => ({ attempt: 0, isRetry: false })),
    ...dueRetries.map((r) => ({ attempt: r.attempt, isRetry: true })),
  ];

  for (let i = 0; i < allAttempts.length; i++) {
    const item = allAttempts[i];

    if (cfg.breakerEnabled && breakerState === "open") {
      shortCircuited++;
      totalFailed++;
      continue;
    }

    if (cfg.breakerEnabled && breakerState === "half-open" && i > 0) {
      shortCircuited++;
      totalFailed++;
      continue;
    }

    depCallsThisTick++;
    if (item.isRetry) retriesThisTick++;
    totalDepCalls++;

    const overloadRatio = Math.max(0, (depCallsThisTick - cfg.capacity) / Math.max(1, cfg.capacity));
    const failProb = outage
      ? 0.92
      : Math.min(0.95, cfg.baseFailPct / 100 + overloadRatio * 0.55 + (timedOut ? 0.5 : 0));

    const pseudoRand = Math.abs(Math.sin((tick * 131 + i * 37) * 0.713)) % 1;
    const ok = pseudoRand >= failProb;

    recentOutcomes.push(ok);
    if (recentOutcomes.length > 20) recentOutcomes.shift();

    if (breakerState === "half-open") {
      breakerState = ok ? "closed" : "open";
      breakerCooldown = ok ? 0 : 12;
    }

    if (ok) {
      totalSuccess++;
    } else if (item.attempt < cfg.maxRetries) {
      const delay = backoffDelayTicks(item.attempt, cfg.backoff, tick + i);
      nextPending.push({ dueTick: tick + delay, attempt: item.attempt + 1 });
    } else {
      totalFailed++;
    }
  }

  if (cfg.breakerEnabled && breakerState === "closed" && recentOutcomes.length >= 20) {
    const failures = recentOutcomes.filter((x) => !x).length;
    const failPct = (failures / recentOutcomes.length) * 100;
    if (failPct > cfg.breakerThresholdPct) {
      breakerState = "open";
      breakerCooldown = 12;
    }
  }

  const history = pushCapped(
    prev.history,
    {
      first: cfg.breakerEnabled && prev.breakerState === "open" ? 0 : firstCount,
      retries: retriesThisTick,
      breakerOpen: breakerState === "open",
    },
    60
  );

  return {
    tick,
    outageTicksLeft,
    pendingRetries: nextPending.slice(0, 300),
    inFlightThreads,
    recentOutcomes,
    breakerState,
    breakerCooldown,
    totalUserReqs,
    totalDepCalls,
    totalSuccess,
    totalFailed,
    shortCircuited,
    history,
  };
}

export default function RetryTimelineSim({ slug }: { slug: string }) {
  const preset = PRESETS[slug] ?? PRESETS.default;
  const initialCfg: Config = useMemo(
    () => ({
      requestRate: preset.requestRate ?? DEFAULTS.requestRate,
      capacity: preset.capacity ?? DEFAULTS.capacity,
      baseFailPct: preset.baseFailPct ?? DEFAULTS.baseFailPct,
      latencyMs: preset.latencyMs ?? DEFAULTS.latencyMs,
      timeoutMs: preset.timeoutMs ?? DEFAULTS.timeoutMs,
      maxRetries: preset.maxRetries ?? DEFAULTS.maxRetries,
      backoff: preset.backoff ?? DEFAULTS.backoff,
      breakerEnabled: preset.breakerEnabled ?? DEFAULTS.breakerEnabled,
      breakerThresholdPct: preset.breakerThresholdPct ?? DEFAULTS.breakerThresholdPct,
    }),
    [preset]
  );

  const [cfg, setCfg] = useState<Config>(initialCfg);
  const [running, setRunning] = useState(true);
  const stateRef = useRef<SimState>(initState());
  const [, setTickRender] = useState(0);

  useInterval(
    () => {
      stateRef.current = advance(stateRef.current, cfg);
      setTickRender((n) => n + 1);
    },
    100,
    running
  );

  const s = stateRef.current;
  const amplification = s.totalUserReqs > 0 ? (s.totalDepCalls / s.totalUserReqs).toFixed(2) : "1.00";
  const ampNum = Number(amplification);

  const reset = () => {
    setCfg(initialCfg);
    stateRef.current = initState();
    setTickRender((n) => n + 1);
  };

  const triggerOutage = () => {
    stateRef.current = { ...stateRef.current, outageTicksLeft: 30 };
    setTickRender((n) => n + 1);
  };

  const chartData = s.history.map((h) => ({
    first: h.first,
    retries: h.retries,
  }));

  const openBands = s.history
    .map((h, index) => (h.breakerOpen ? { index, color: "rgba(239, 68, 68, 0.16)" } : null))
    .filter((b): b is { index: number; color: string } => b !== null);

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
              onClick={triggerOutage}
              className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
            >
              Trigger outage (30 steps)
            </button>
          }
        />
      }
      controls={
        <>
          <Slider
            label="Request rate"
            value={cfg.requestRate}
            min={2}
            max={35}
            unit="/step"
            onChange={(requestRate) => setCfg((c) => ({ ...c, requestRate }))}
          />
          <Slider
            label={preset.targetLabel ?? "Dependency capacity"}
            value={cfg.capacity}
            min={5}
            max={50}
            unit="/step"
            onChange={(capacity) => setCfg((c) => ({ ...c, capacity }))}
          />
          <Slider
            label="Base failure %"
            value={cfg.baseFailPct}
            min={0}
            max={50}
            unit="%"
            onChange={(baseFailPct) => setCfg((c) => ({ ...c, baseFailPct }))}
          />
          <Slider
            label="Latency"
            value={cfg.latencyMs}
            min={20}
            max={600}
            step={20}
            unit=" ms"
            onChange={(latencyMs) => setCfg((c) => ({ ...c, latencyMs }))}
          />
          <Slider
            label="Client timeout (0 = none)"
            value={cfg.timeoutMs}
            min={0}
            max={600}
            step={50}
            unit=" ms"
            onChange={(timeoutMs) => setCfg((c) => ({ ...c, timeoutMs }))}
          />
          <Slider
            label="Max retries"
            value={cfg.maxRetries}
            min={0}
            max={5}
            onChange={(maxRetries) => setCfg((c) => ({ ...c, maxRetries }))}
          />
          <Select<BackoffMode>
            label="Backoff strategy"
            value={cfg.backoff}
            options={[
              { value: "fixed", label: "Fixed (immediate)" },
              { value: "exponential", label: "Exponential (capped 32 steps)" },
              { value: "jitter", label: "Exponential + Full Jitter" },
            ]}
            onChange={(backoff) => setCfg((c) => ({ ...c, backoff }))}
          />
          <Toggle
            label="Circuit breaker"
            checked={cfg.breakerEnabled}
            hint={`State: ${s.breakerState.toUpperCase()}`}
            onChange={(breakerEnabled) => setCfg((c) => ({ ...c, breakerEnabled }))}
          />
          {cfg.breakerEnabled ? (
            <Slider
              label="Breaker threshold"
              value={cfg.breakerThresholdPct}
              min={20}
              max={80}
              step={5}
              unit="%"
              onChange={(breakerThresholdPct) => setCfg((c) => ({ ...c, breakerThresholdPct }))}
            />
          ) : null}
        </>
      }
    >
      <StatGrid>
        <Stat label="Succeeded" value={s.totalSuccess} tone="good" />
        <Stat label="Failed" value={s.totalFailed} tone={s.totalFailed > 0 ? "bad" : "default"} />
        <Stat
          label="Amplification"
          value={`${amplification}x`}
          tone={ampNum > 1.8 ? "bad" : ampNum > 1.25 ? "warn" : "good"}
          sub="Dep calls / user req"
        />
        <Stat
          label="Short-circuited"
          value={s.shortCircuited}
          tone={s.shortCircuited > 0 ? "warn" : "default"}
          sub={cfg.timeoutMs === 0 ? `Busy threads: ${s.inFlightThreads}` : `Breaker: ${s.breakerState}`}
        />
      </StatGrid>

      <StackedBars
        data={chartData}
        series={[
          { key: "first", label: "First attempts", color: COLORS.blue },
          { key: "retries", label: "Retries", color: COLORS.retry },
        ]}
        refLine={cfg.capacity}
        refLabel={`Capacity (${cfg.capacity})`}
        bands={openBands}
      />

      {cfg.timeoutMs === 0 && cfg.latencyMs >= 300 ? (
        <Callout tone="bad" title="No client timeout: threads are piling up">
          With timeout set to 0 ms and latency at {cfg.latencyMs} ms, callers wait indefinitely and
          busy threads accumulate ({s.inFlightThreads} active). Add a bounded timeout to shed stuck
          work early.
        </Callout>
      ) : s.breakerState === "open" ? (
        <Callout tone="warn" title="Circuit breaker OPEN: failing fast">
          Error rate in the 20-call window exceeded {cfg.breakerThresholdPct}%. Calls are
          short-circuited without adding load to the dependency until the half-open probe runs.
        </Callout>
      ) : ampNum > 1.8 ? (
        <Callout tone="bad" title="Retry storm amplifying load">
          Each user request is generating {amplification}x dependency calls, pushing total load above
          capacity ({cfg.capacity}/step). Enable exponential backoff with jitter or a circuit
          breaker.
        </Callout>
      ) : (
        <Callout tone="info" title="Steady state">
          Retries are bounded and total dependency load stays manageable. Try triggering an outage or
          increasing max retries with fixed backoff to observe amplification.
        </Callout>
      )}

      <p className="text-xs text-slate-500 dark:text-slate-400">
        100 ms per step. Shaded red bands indicate ticks when the circuit breaker is open.
      </p>
    </SimShell>
  );
}
