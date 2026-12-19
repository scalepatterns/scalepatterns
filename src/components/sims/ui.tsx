"use client";

import React, { useEffect, useRef } from "react";
import { Pause, Play, RotateCcw, SkipForward } from "lucide-react";

export const COLORS = {
  ok: "#10b981",
  retry: "#f59e0b",
  fail: "#ef4444",
  blue: "#6366f1",
  sky: "#0ea5e9",
  violet: "#8b5cf6",
  slate: "#64748b",
} as const;

export function pushCapped<T>(arr: T[], v: T, cap = 60): T[] {
  const next = [...arr, v];
  return next.length > cap ? next.slice(next.length - cap) : next;
}

export function useInterval(fn: () => void, ms: number, running: boolean): void {
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  }, [fn]);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => fnRef.current(), ms);
    return () => clearInterval(id);
  }, [ms, running]);
}

export function SimShell({
  title,
  description,
  controls,
  actions,
  children,
}: {
  title: string;
  description: string;
  controls: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-start sm:justify-between dark:border-slate-800">
        <div>
          <p className="text-xs font-bold tracking-wider text-violet-600 uppercase dark:text-violet-400">
            SIMULATOR
          </p>
          <h3 className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-100">
            {title}
          </h3>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{description}</p>
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>

      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-[280px_1fr]">
        <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50">
          {controls}
        </div>
        <div className="min-w-0 space-y-4">{children}</div>
      </div>
    </section>
  );
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  unit = "",
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block space-y-1.5">
      <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
        <span>{label}</span>
        <span className="font-mono text-slate-900 dark:text-slate-100">
          {value}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-violet-600 dark:bg-slate-700 dark:accent-violet-400"
      />
    </label>
  );
}

export function Select<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
  hint,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  hint?: string;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-3">
      <div>
        <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">{label}</span>
        {hint ? <span className="block text-xs text-slate-500 dark:text-slate-400">{hint}</span> : null}
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-violet-600 focus:ring-violet-500 dark:border-slate-600 dark:bg-slate-800"
      />
    </label>
  );
}

export function Stat({
  label,
  value,
  tone = "default",
  sub,
}: {
  label: string;
  value: string | number;
  tone?: "default" | "good" | "bad" | "warn";
  sub?: string;
}) {
  const toneClass = {
    default: "text-slate-900 dark:text-slate-100",
    good: "text-emerald-600 dark:text-emerald-400",
    bad: "text-rose-600 dark:text-rose-400",
    warn: "text-amber-600 dark:text-amber-400",
  }[tone];

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950/60">
      <div className="text-[11px] font-medium text-slate-500 uppercase dark:text-slate-400">
        {label}
      </div>
      <div className={`mt-0.5 font-mono text-lg font-semibold ${toneClass}`}>{value}</div>
      {sub ? <div className="text-[11px] text-slate-500 dark:text-slate-400">{sub}</div> : null}
    </div>
  );
}

export function StatGrid({
  children,
  cols = 4,
}: {
  children: React.ReactNode;
  cols?: 2 | 3 | 4;
}) {
  const colsClass =
    cols === 2
      ? "grid-cols-2"
      : cols === 3
        ? "grid-cols-2 sm:grid-cols-3"
        : "grid-cols-2 sm:grid-cols-4";
  return <div className={`grid gap-2.5 ${colsClass}`}>{children}</div>;
}

export function PlayControls({
  running,
  onToggle,
  onStep,
  onReset,
  extra,
}: {
  running: boolean;
  onToggle: () => void;
  onStep: () => void;
  onReset: () => void;
  extra?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={onToggle}
        className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-700 dark:bg-violet-500 dark:hover:bg-violet-600"
      >
        {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
        {running ? "Pause" : "Play"}
      </button>
      <button
        type="button"
        onClick={onStep}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
      >
        <SkipForward className="h-3.5 w-3.5" />
        Step
      </button>
      <button
        type="button"
        onClick={onReset}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
      >
        <RotateCcw className="h-3.5 w-3.5" />
        Reset
      </button>
      {extra}
    </div>
  );
}

export interface BarSeries {
  key: string;
  label: string;
  color: string;
}

export function StackedBars<T extends Record<string, number>>({
  data,
  series,
  maxY,
  refLine,
  refLabel,
  bands,
  height = 170,
}: {
  data: T[];
  series: BarSeries[];
  maxY?: number;
  refLine?: number;
  refLabel?: string;
  bands?: Array<{ index: number; color?: string }>;
  height?: number;
}) {
  const width = 600;
  const padTop = 10;
  const padBottom = 18;
  const plotH = height - padTop - padBottom;
  const totals = data.map((d) => series.reduce((sum, s) => sum + (d[s.key] ?? 0), 0));
  const computedMax = Math.max(maxY ?? 0, refLine ?? 0, ...totals, 1);
  const count = Math.max(data.length, 1);
  const barW = width / count;

  return (
    <div className="space-y-2">
      <div className="w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-50/50 p-2 dark:border-slate-800 dark:bg-slate-950/50">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-44 w-full"
          role="img"
          aria-label="Simulation timeline chart"
        >
          {bands?.map((b) => (
            <rect
              key={`band-${b.index}`}
              x={b.index * barW}
              y={padTop}
              width={Math.max(barW, 1)}
              height={plotH}
              fill={b.color ?? "rgba(239, 68, 68, 0.14)"}
            />
          ))}

          {data.map((d, idx) => {
            let yCursor = padTop + plotH;
            return (
              <g key={idx}>
                {series.map((s) => {
                  const val = Math.max(0, d[s.key] ?? 0);
                  const h = (val / computedMax) * plotH;
                  yCursor -= h;
                  return (
                    <rect
                      key={s.key}
                      x={idx * barW + 1}
                      y={yCursor}
                      width={Math.max(barW - 2, 1)}
                      height={h}
                      fill={s.color}
                      rx={1}
                    />
                  );
                })}
              </g>
            );
          })}

          {refLine !== undefined ? (
            <g>
              <line
                x1={0}
                x2={width}
                y1={padTop + plotH - (refLine / computedMax) * plotH}
                y2={padTop + plotH - (refLine / computedMax) * plotH}
                stroke={COLORS.fail}
                strokeWidth={1.5}
                strokeDasharray="5 4"
              />
              {refLabel ? (
                <text
                  x={6}
                  y={Math.max(padTop + 10, padTop + plotH - (refLine / computedMax) * plotH - 4)}
                  fill={COLORS.fail}
                  fontSize="10"
                  fontWeight="600"
                >
                  {refLabel}
                </text>
              ) : null}
            </g>
          ) : null}
        </svg>
      </div>

      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
        {series.map((s) => (
          <div key={s.key} className="flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-sm"
              style={{ backgroundColor: s.color }}
            />
            <span>{s.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Callout({
  tone = "info",
  title,
  children,
}: {
  tone?: "info" | "bad" | "good" | "warn";
  title?: string;
  children: React.ReactNode;
}) {
  const styles = {
    info: "border-sky-200 bg-sky-50/80 text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-200",
    good: "border-emerald-200 bg-emerald-50/80 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200",
    warn: "border-amber-200 bg-amber-50/80 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200",
    bad: "border-rose-200 bg-rose-50/80 text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200",
  }[tone];

  return (
    <div className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${styles}`}>
      {title ? <div className="mb-0.5 font-semibold">{title}</div> : null}
      <div>{children}</div>
    </div>
  );
}
