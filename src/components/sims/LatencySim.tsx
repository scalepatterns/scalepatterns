"use client";

import React, { useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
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

type SloTarget = "99" | "99.5" | "99.9";
type MonthlyVolume = "1000000" | "10000000" | "100000000";

interface Config {
  medianMs: number;
  outlierPct: number;
  outlierMult: number;
  fanOut: number;
  hedged: boolean;
  sloThresholdMs: number;
  sloTarget: SloTarget;
  monthlyVolume: MonthlyVolume;
}

interface Preset extends Partial<Config> {
  title: string;
  intro: string;
  outlierFractionLabel?: string;
  outlierMultLabel?: string;
}

const DEFAULTS: Config = {
  medianMs: 45,
  outlierPct: 1,
  outlierMult: 12,
  fanOut: 1,
  hedged: false,
  sloThresholdMs: 250,
  sloTarget: "99",
  monthlyVolume: "10000000",
};

const PRESETS: Record<string, Preset> = {
  default: {
    title: "Latency Distributions, Tail Amplification & SLOs",
    intro: "Explore why averages hide tail latency, how fan-out magnifies p99, and how SLO error budgets burn.",
  },
  metrics: {
    title: "Latency Metrics & Histograms",
    intro: "Compare mean, median (p50), p90, p99, and p99.9 on a skewed distribution.",
    medianMs: 50,
    outlierPct: 2,
    outlierMult: 10,
  },
  slos: {
    title: "Service Level Objectives (SLOs)",
    intro: "Set a latency threshold and reliability target to see whether your distribution meets its SLO.",
    sloThresholdMs: 200,
    sloTarget: "99.5",
  },
  slis: {
    title: "Service Level Indicators (SLIs)",
    intro: "An SLI measures good requests (below threshold) divided by total eligible requests.",
    sloThresholdMs: 180,
    sloTarget: "99",
  },
  "error-budgets": {
    title: "Error Budgets & Burn Rate",
    intro: "Error budget is (1 - target) * volume. A burn rate above 1.0x exhausts the monthly budget early.",
    outlierPct: 2,
    outlierMult: 15,
    sloThresholdMs: 250,
    sloTarget: "99.5",
  },
  "cold-starts": {
    title: "Cold Starts & Tail Spikes",
    intro: "Even a small fraction of cold starts drastically inflates p99 and p99.9 while barely moving the mean.",
    outlierFractionLabel: "Cold start fraction",
    outlierMultLabel: "Cold start multiplier",
    medianMs: 35,
    outlierPct: 2,
    outlierMult: 25,
    sloThresholdMs: 300,
  },
  latency: {
    title: "End-to-End Latency",
    intro: "See how base median latency and occasional slow outliers shape the response-time curve.",
    medianMs: 60,
    outlierPct: 1,
    outlierMult: 10,
  },
  "p99-latency": {
    title: "P99 Latency",
    intro: "99% of requests finish at or below p99; the slowest 1% determine whether high-scale users suffer.",
    medianMs: 40,
    outlierPct: 1.5,
    outlierMult: 18,
  },
  "tail-latency": {
    title: "Tail Latency & Fan-Out",
    intro: "Waiting for N parallel backend calls turns a 1% slow backend response into 1 - 0.99^N at the caller.",
    medianMs: 40,
    outlierPct: 1,
    outlierMult: 15,
    fanOut: 15,
    sloThresholdMs: 350,
  },
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalFromRng(rng: () => number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((p / 100) * (sorted.length - 1))));
  return sorted[idx];
}

function formatMs(ms: number): string {
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${Math.round(ms)} ms`;
}

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}

export default function LatencySim({ slug }: { slug: string }) {
  const preset = PRESETS[slug] ?? PRESETS.default;
  const initialCfg: Config = useMemo(
    () => ({
      medianMs: preset.medianMs ?? DEFAULTS.medianMs,
      outlierPct: preset.outlierPct ?? DEFAULTS.outlierPct,
      outlierMult: preset.outlierMult ?? DEFAULTS.outlierMult,
      fanOut: preset.fanOut ?? DEFAULTS.fanOut,
      hedged: preset.hedged ?? DEFAULTS.hedged,
      sloThresholdMs: preset.sloThresholdMs ?? DEFAULTS.sloThresholdMs,
      sloTarget: preset.sloTarget ?? DEFAULTS.sloTarget,
      monthlyVolume: preset.monthlyVolume ?? DEFAULTS.monthlyVolume,
    }),
    [preset]
  );

  const [cfg, setCfg] = useState<Config>(initialCfg);
  const [seed, setSeed] = useState(1);

  const stats = useMemo(() => {
    const N_SAMPLES = 5000;
    const rng = mulberry32(seed * 9973 + 17);
    const sigma = 0.45;
    const mu = Math.log(cfg.medianMs);

    const drawBackend = () => {
      const base = Math.exp(mu + sigma * normalFromRng(rng));
      const isOutlier = rng() < cfg.outlierPct / 100;
      return isOutlier ? base * cfg.outlierMult : base;
    };

    const backendSamples: number[] = new Array(N_SAMPLES);
    for (let i = 0; i < N_SAMPLES; i++) {
      backendSamples[i] = drawBackend();
    }
    const sortedBackend = [...backendSamples].sort((a, b) => a - b);
    const backendP95 = percentile(sortedBackend, 95);

    const reqSamples: number[] = new Array(N_SAMPLES);
    for (let i = 0; i < N_SAMPLES; i++) {
      let slowest = 0;
      for (let j = 0; j < cfg.fanOut; j++) {
        let sub = j === 0 && cfg.fanOut === 1 ? backendSamples[i] : drawBackend();
        if (cfg.hedged && sub > backendP95) {
          const hedge = backendP95 + drawBackend();
          sub = Math.min(sub, hedge);
        }
        if (sub > slowest) slowest = sub;
      }
      reqSamples[i] = slowest;
    }

    const sorted = [...reqSamples].sort((a, b) => a - b);
    const sum = sorted.reduce((acc, v) => acc + v, 0);
    const mean = sum / sorted.length;
    const p50 = percentile(sorted, 50);
    const p90 = percentile(sorted, 90);
    const p99 = percentile(sorted, 99);
    const p999 = percentile(sorted, 99.9);

    const goodCount = sorted.filter((v) => v <= cfg.sloThresholdMs).length;
    const sli = (goodCount / sorted.length) * 100;

    // Histogram bins up to max(p999 * 1.1, sloThresholdMs * 1.15)
    const chartMax = Math.max(p999 * 1.1, cfg.sloThresholdMs * 1.15, cfg.medianMs * 3);
    const binCount = 44;
    const binSize = chartMax / binCount;
    const bins = new Array<number>(binCount).fill(0);
    for (const v of sorted) {
      const idx = Math.min(binCount - 1, Math.floor(v / binSize));
      bins[idx]++;
    }
    const maxBin = Math.max(...bins, 1);

    return {
      mean,
      p50,
      p90,
      p99,
      p999,
      backendP95,
      sli,
      bins,
      maxBin,
      chartMax,
      binSize,
    };
  }, [cfg.medianMs, cfg.outlierPct, cfg.outlierMult, cfg.fanOut, cfg.hedged, cfg.sloThresholdMs, seed]);

  const targetNum = Number(cfg.sloTarget);
  const volumeNum = Number(cfg.monthlyVolume);
  const allowedBadFrac = (100 - targetNum) / 100;
  const actualBadFrac = (100 - stats.sli) / 100;
  const errorBudget = allowedBadFrac * volumeNum;
  const burnRate = allowedBadFrac > 0 ? actualBadFrac / allowedBadFrac : 0;
  const consumedPct = burnRate * 100;
  const sloMet = stats.sli >= targetNum;
  const fanOutTailProb = (1 - Math.pow(0.99, cfg.fanOut)) * 100;

  const svgW = 600;
  const svgH = 210;
  const padL = 12;
  const padR = 12;
  const padT = 26;
  const padB = 26;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const barW = plotW / stats.bins.length;

  const markers: Array<{ label: string; value: number; color: string; row: number }> = [
    { label: `p50 ${formatMs(stats.p50)}`, value: stats.p50, color: COLORS.ok, row: 0 },
    { label: `mean ${formatMs(stats.mean)}`, value: stats.mean, color: COLORS.sky, row: 1 },
    { label: `p90 ${formatMs(stats.p90)}`, value: stats.p90, color: COLORS.blue, row: 0 },
    { label: `p99 ${formatMs(stats.p99)}`, value: stats.p99, color: COLORS.retry, row: 1 },
    { label: `p99.9 ${formatMs(stats.p999)}`, value: stats.p999, color: COLORS.fail, row: 0 },
  ];

  return (
    <SimShell
      title={preset.title}
      description={preset.intro}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSeed((s) => s + 1)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-700 dark:bg-violet-500 dark:hover:bg-violet-600"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Resample (seed #{seed})
          </button>
          <button
            type="button"
            onClick={() => {
              setCfg(initialCfg);
              setSeed(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Reset
          </button>
        </div>
      }
      controls={
        <>
          <Slider
            label="Median latency"
            value={cfg.medianMs}
            min={20}
            max={300}
            step={5}
            unit=" ms"
            onChange={(medianMs) => setCfg((c) => ({ ...c, medianMs }))}
          />
          <Slider
            label={preset.outlierFractionLabel ?? "Outlier fraction"}
            value={cfg.outlierPct}
            min={0}
            max={10}
            step={0.5}
            unit="%"
            onChange={(outlierPct) => setCfg((c) => ({ ...c, outlierPct }))}
          />
          <Slider
            label={preset.outlierMultLabel ?? "Outlier multiplier"}
            value={cfg.outlierMult}
            min={2}
            max={50}
            step={1}
            unit="x"
            onChange={(outlierMult) => setCfg((c) => ({ ...c, outlierMult }))}
          />
          <Slider
            label="Parallel fan-out (N)"
            value={cfg.fanOut}
            min={1}
            max={50}
            step={1}
            onChange={(fanOut) => setCfg((c) => ({ ...c, fanOut }))}
          />
          <Toggle
            label="Hedged requests"
            checked={cfg.hedged}
            hint={`Re-send after backend p95 (${formatMs(stats.backendP95)})`}
            onChange={(hedged) => setCfg((c) => ({ ...c, hedged }))}
          />
          <div className="border-t border-slate-200 pt-3 dark:border-slate-800" />
          <Slider
            label="SLO latency threshold"
            value={cfg.sloThresholdMs}
            min={50}
            max={2000}
            step={25}
            unit=" ms"
            onChange={(sloThresholdMs) => setCfg((c) => ({ ...c, sloThresholdMs }))}
          />
          <Select<SloTarget>
            label="SLO target"
            value={cfg.sloTarget}
            options={[
              { value: "99", label: "99.0% (1.0% budget)" },
              { value: "99.5", label: "99.5% (0.5% budget)" },
              { value: "99.9", label: "99.9% (0.1% budget)" },
            ]}
            onChange={(sloTarget) => setCfg((c) => ({ ...c, sloTarget }))}
          />
          <Select<MonthlyVolume>
            label="Monthly request volume"
            value={cfg.monthlyVolume}
            options={[
              { value: "1000000", label: "1M requests / mo" },
              { value: "10000000", label: "10M requests / mo" },
              { value: "100000000", label: "100M requests / mo" },
            ]}
            onChange={(monthlyVolume) => setCfg((c) => ({ ...c, monthlyVolume }))}
          />
        </>
      }
    >
      <StatGrid>
        <Stat label="Mean" value={formatMs(stats.mean)} sub="Pulled by tail" />
        <Stat label="p50 (Median)" value={formatMs(stats.p50)} tone="good" />
        <Stat
          label="p99"
          value={formatMs(stats.p99)}
          tone={stats.p99 > cfg.sloThresholdMs ? "bad" : "warn"}
        />
        <Stat
          label="p99.9"
          value={formatMs(stats.p999)}
          tone={stats.p999 > cfg.sloThresholdMs * 2 ? "bad" : "default"}
        />
      </StatGrid>

      <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-950/50">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
          <span className="font-medium text-slate-800 dark:text-slate-200">
            5,000-sample latency histogram (p90: {formatMs(stats.p90)})
          </span>
          <span>
            SLO threshold: <strong className="font-mono">{formatMs(cfg.sloThresholdMs)}</strong>
          </span>
        </div>
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="h-52 w-full"
          role="img"
          aria-label="Latency histogram with percentile markers"
        >
          {stats.bins.map((count, i) => {
            const h = (count / stats.maxBin) * plotH;
            const x = padL + i * barW;
            const binEndMs = (i + 1) * stats.binSize;
            const overSlo = binEndMs > cfg.sloThresholdMs;
            return (
              <rect
                key={i}
                x={x + 0.5}
                y={padT + plotH - h}
                width={Math.max(barW - 1, 1)}
                height={h}
                fill={overSlo ? "rgba(239, 68, 68, 0.55)" : "rgba(99, 102, 241, 0.72)"}
                rx={1}
              />
            );
          })}

          {(() => {
            const sloX = padL + Math.min(1, cfg.sloThresholdMs / stats.chartMax) * plotW;
            return (
              <line
                x1={sloX}
                x2={sloX}
                y1={padT}
                y2={padT + plotH}
                stroke={COLORS.slate}
                strokeWidth={1.5}
                strokeDasharray="3 3"
              />
            );
          })()}

          {markers.map((m) => {
            const x = padL + Math.min(1, m.value / stats.chartMax) * plotW;
            const labelX = Math.min(svgW - 68, Math.max(padL + 2, x + 3));
            const labelY = m.row === 0 ? 11 : 22;
            return (
              <g key={m.label}>
                <line
                  x1={x}
                  x2={x}
                  y1={padT}
                  y2={padT + plotH}
                  stroke={m.color}
                  strokeWidth={1.75}
                />
                <text x={labelX} y={labelY} fill={m.color} fontSize="9.5" fontWeight="600">
                  {m.label}
                </text>
              </g>
            );
          })}

          <line
            x1={padL}
            x2={svgW - padR}
            y1={padT + plotH}
            y2={padT + plotH}
            stroke="currentColor"
            className="text-slate-300 dark:text-slate-700"
          />
          <text x={padL} y={svgH - 7} fontSize="10" className="fill-slate-500 dark:fill-slate-400">
            0 ms
          </text>
          <text
            x={svgW / 2 - 20}
            y={svgH - 7}
            fontSize="10"
            className="fill-slate-500 dark:fill-slate-400"
          >
            {formatMs(stats.chartMax / 2)}
          </text>
          <text
            x={svgW - padR - 48}
            y={svgH - 7}
            fontSize="10"
            className="fill-slate-500 dark:fill-slate-400"
          >
            {formatMs(stats.chartMax)}+
          </text>
        </svg>
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="text-xs font-semibold tracking-wide text-slate-700 uppercase dark:text-slate-300">
            SLO &amp; Error Budget Panel
          </span>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              sloMet
                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
                : "bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300"
            }`}
          >
            {sloMet ? "SLO MET" : "SLO BREACHED"}
          </span>
        </div>
        <StatGrid>
          <Stat
            label="Measured SLI"
            value={`${stats.sli.toFixed(2)}%`}
            tone={sloMet ? "good" : "bad"}
            sub={`Target: ${cfg.sloTarget}%`}
          />
          <Stat
            label="Error budget"
            value={formatCompact(errorBudget)}
            sub={`bad reqs / ${formatCompact(volumeNum)}`}
          />
          <Stat
            label="Budget consumed"
            value={`${consumedPct.toFixed(0)}%`}
            tone={consumedPct > 100 ? "bad" : consumedPct > 75 ? "warn" : "good"}
          />
          <Stat
            label="Burn rate"
            value={`${burnRate.toFixed(2)}x`}
            tone={burnRate > 1 ? "bad" : "good"}
            sub={burnRate > 1 ? "Exhausts early" : "Sustainable"}
          />
        </StatGrid>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <Callout tone="info" title="Mean hides the tail">
          Mean ({formatMs(stats.mean)}) looks close to p50 ({formatMs(stats.p50)}), but the slowest
          1% experience {formatMs(stats.p99)}+ and 0.1% hit {formatMs(stats.p999)}+. Never average
          percentiles across hosts or time windows—aggregate raw histograms instead.
        </Callout>

        {cfg.fanOut > 1 ? (
          <Callout tone={fanOutTailProb > 10 ? "warn" : "info"} title="Fan-out tail amplification">
            With N = {cfg.fanOut} parallel calls, the chance at least one hits backend p99+ is{" "}
            <strong className="font-mono">
              1 - 0.99^{cfg.fanOut} = {fanOutTailProb.toFixed(1)}%
            </strong>
            . {cfg.hedged ? "Hedged requests cut this tail by racing a backup call after p95." : "Toggle hedged requests to tame the tail."}
          </Callout>
        ) : burnRate > 1 ? (
          <Callout tone="bad" title="Error budget burn rate > 1.0x">
            At {burnRate.toFixed(2)}x burn rate, your monthly error budget of{" "}
            {formatCompact(errorBudget)} slow requests will be exhausted in{" "}
            {(30 / burnRate).toFixed(1)} days instead of 30.
          </Callout>
        ) : (
          <Callout tone="good" title="Error budget within target">
            At {burnRate.toFixed(2)}x burn rate, you stay within your {cfg.sloTarget}% SLO. Try
            increasing fan-out or outlier multiplier to see how quickly the budget burns.
          </Callout>
        )}
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400">
        5,000 lognormal samples (mulberry32 PRNG) with optional tail outliers. Red bars exceed the
        SLO latency threshold.
      </p>
    </SimShell>
  );
}
