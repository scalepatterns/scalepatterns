"use client";

import React, { useMemo, useState } from "react";
import { Pause, Play, RotateCcw, ShieldAlert, SkipForward, Undo2 } from "lucide-react";
import {
  Callout,
  Select,
  SimShell,
  Slider,
  Stat,
  StatGrid,
  Toggle,
  useInterval,
} from "./ui";

type Strategy = "rolling" | "blue-green" | "canary" | "feature-flag";

interface Config {
  strategy: Strategy;
  hasBug: boolean;
  bugErrorPct: number;
  canaryAutoThresholdPct: number;
}

interface Preset extends Partial<Config> {
  title: string;
  intro: string;
}

const DEFAULTS: Config = {
  strategy: "canary",
  hasBug: false,
  bugErrorPct: 15,
  canaryAutoThresholdPct: 3,
};

const PRESETS: Record<string, Preset> = {
  default: {
    title: "Deployment Strategies & Rollbacks",
    intro: "Step through rolling, blue-green, canary, and feature-flag rollouts to compare blast radius and rollback speed.",
  },
  "feature-flags": {
    title: "Feature Flags & Dark Launches",
    intro: "Deploy code dark (0% exposure), ramp users gradually, and flip the kill switch in under a second if errors spike.",
    strategy: "feature-flag",
    hasBug: true,
    bugErrorPct: 20,
  },
  "blue-green-deployment": {
    title: "Blue-Green Deployment",
    intro: "Provision a full parallel Green environment, verify it, switch 100% of traffic, and keep Blue idle for instant rollback.",
    strategy: "blue-green",
  },
  "canary-releases": {
    title: "Canary Releases & Automated Analysis",
    intro: "Route 1% -> 5% -> 25% -> 50% -> 100% to the canary; automated analysis rolls back if error rate exceeds threshold.",
    strategy: "canary",
    hasBug: true,
    bugErrorPct: 12,
  },
  "rolling-deployments": {
    title: "Rolling Deployments",
    intro: "Replace 10 instances 2 at a time. Zero extra capacity, but v1 and v2 serve traffic side-by-side.",
    strategy: "rolling",
  },
  rollbacks: {
    title: "Rollbacks & Blast Radius",
    intro: "Inject a bug and compare how many requests fail before each strategy detects and reverts it.",
    strategy: "rolling",
    hasBug: true,
    bugErrorPct: 25,
  },
};

type InstanceStatus = "v1" | "v2" | "starting" | "idle-v1";

interface StageInfo {
  label: string;
  trafficPct: number;
  extraCapPct: number;
  instances: InstanceStatus[];
}

const REQUESTS_PER_STAGE = 10_000;

const STRATEGY_META: Record<
  Strategy,
  { label: string; rollbackTime: string; rollbackVerb: string; maxStage: number }
> = {
  rolling: {
    label: "Rolling (10 instances, 2/batch)",
    rollbackTime: "~5 min (re-roll)",
    rollbackVerb: "Rollback (re-roll)",
    maxStage: 5,
  },
  "blue-green": {
    label: "Blue-Green (10 + 10 instances)",
    rollbackTime: "~5 sec (LB switch)",
    rollbackVerb: "Switch back to Blue",
    maxStage: 3,
  },
  canary: {
    label: "Canary (1 -> 5 -> 25 -> 50 -> 100%)",
    rollbackTime: "~10 sec (auto-drain)",
    rollbackVerb: "Drain Canary",
    maxStage: 5,
  },
  "feature-flag": {
    label: "Feature Flag (dark deploy + ramp)",
    rollbackTime: "<1 sec (kill switch)",
    rollbackVerb: "Flip Kill Switch",
    maxStage: 5,
  },
};

function getStageInfo(strategy: Strategy, stage: number): StageInfo {
  if (strategy === "rolling") {
    const v2Count = Math.min(10, stage * 2);
    const startingCount = stage > 0 && stage < 5 ? 2 : 0;
    const v1Count = Math.max(0, 10 - v2Count - startingCount);
    const instances: InstanceStatus[] = [
      ...Array<InstanceStatus>(v2Count).fill("v2"),
      ...Array<InstanceStatus>(startingCount).fill("starting"),
      ...Array<InstanceStatus>(v1Count).fill("v1"),
    ];
    return {
      label: stage === 0 ? "All v1" : stage === 5 ? "All v2" : `Batch ${stage}/5 (${v2Count} v2, ${startingCount} starting)`,
      trafficPct: v2Count * 10,
      extraCapPct: 0,
      instances,
    };
  }

  if (strategy === "blue-green") {
    if (stage === 0) {
      return {
        label: "Blue active (v1)",
        trafficPct: 0,
        extraCapPct: 0,
        instances: Array<InstanceStatus>(10).fill("v1"),
      };
    }
    if (stage === 1) {
      return {
        label: "Spinning up Green (v2)",
        trafficPct: 0,
        extraCapPct: 100,
        instances: [
          ...Array<InstanceStatus>(10).fill("v1"),
          ...Array<InstanceStatus>(10).fill("starting"),
        ],
      };
    }
    if (stage === 2) {
      return {
        label: "Verifying Green (0% user traffic)",
        trafficPct: 0,
        extraCapPct: 100,
        instances: [
          ...Array<InstanceStatus>(10).fill("v1"),
          ...Array<InstanceStatus>(10).fill("v2"),
        ],
      };
    }
    return {
      label: "Switched 100% to Green (Blue idle)",
      trafficPct: 100,
      extraCapPct: 100,
      instances: [
        ...Array<InstanceStatus>(10).fill("idle-v1"),
        ...Array<InstanceStatus>(10).fill("v2"),
      ],
    };
  }

  if (strategy === "canary") {
    const pcts = [0, 1, 5, 25, 50, 100];
    const trafficPct = pcts[stage] ?? 0;
    const v2Count = stage === 0 ? 0 : stage <= 2 ? 1 : stage === 3 ? 3 : stage === 4 ? 5 : 10;
    const v1Count = Math.max(0, 10 - v2Count);
    return {
      label: stage === 0 ? "Baseline (0% canary)" : `Canary ${trafficPct}% traffic`,
      trafficPct,
      extraCapPct: stage > 0 && stage < 5 ? 10 : 0,
      instances: [
        ...Array<InstanceStatus>(v1Count).fill("v1"),
        ...Array<InstanceStatus>(v2Count).fill("v2"),
      ],
    };
  }

  // feature-flag
  const flagPcts = [0, 0, 1, 10, 50, 100];
  const trafficPct = flagPcts[stage] ?? 0;
  return {
    label:
      stage === 0
        ? "Code v1 (flag N/A)"
        : stage === 1
          ? "Dark deploy v2 (flag 0%)"
          : `Flag enabled for ${trafficPct}%`,
    trafficPct,
    extraCapPct: 0,
    instances:
      stage === 0 ? Array<InstanceStatus>(10).fill("v1") : Array<InstanceStatus>(10).fill("v2"),
  };
}

export default function DeploymentSim({ slug }: { slug: string }) {
  const preset = PRESETS[slug] ?? PRESETS.default;
  const initialCfg: Config = useMemo(
    () => ({
      strategy: preset.strategy ?? DEFAULTS.strategy,
      hasBug: preset.hasBug ?? DEFAULTS.hasBug,
      bugErrorPct: preset.bugErrorPct ?? DEFAULTS.bugErrorPct,
      canaryAutoThresholdPct: preset.canaryAutoThresholdPct ?? DEFAULTS.canaryAutoThresholdPct,
    }),
    [preset]
  );

  const [cfg, setCfg] = useState<Config>(initialCfg);
  const [stage, setStage] = useState(0);
  const [autoPlay, setAutoPlay] = useState(false);
  const [cumFailed, setCumFailed] = useState(0);
  const [rolledBackReason, setRolledBackReason] = useState<string | null>(null);

  const meta = STRATEGY_META[cfg.strategy];
  const info = getStageInfo(cfg.strategy, stage);
  const userErrorPct = cfg.hasBug ? (info.trafficPct / 100) * cfg.bugErrorPct : 0;

  const triggerRollback = (reason: string) => {
    setStage(0);
    setAutoPlay(false);
    setRolledBackReason(reason);
  };

  const nextStage = () => {
    if (stage >= meta.maxStage) {
      setAutoPlay(false);
      return;
    }
    const next = stage + 1;
    const nextInfo = getStageInfo(cfg.strategy, next);
    const nextErrPct = cfg.hasBug ? (nextInfo.trafficPct / 100) * cfg.bugErrorPct : 0;
    const stageFailed = Math.round(REQUESTS_PER_STAGE * (nextErrPct / 100));
    setCumFailed((f) => f + stageFailed);

    if (
      cfg.strategy === "canary" &&
      cfg.hasBug &&
      nextInfo.trafficPct > 0 &&
      cfg.bugErrorPct > cfg.canaryAutoThresholdPct
    ) {
      setStage(0);
      setAutoPlay(false);
      setRolledBackReason(
        `Canary analysis detected ${cfg.bugErrorPct}% error rate on v2 (threshold ${cfg.canaryAutoThresholdPct}%) at ${nextInfo.trafficPct}% traffic and auto-rolled back!`
      );
      return;
    }

    setRolledBackReason(null);
    setStage(next);
    if (next >= meta.maxStage) {
      setAutoPlay(false);
    }
  };

  useInterval(nextStage, 900, autoPlay);

  const reset = () => {
    setStage(0);
    setAutoPlay(false);
    setCumFailed(0);
    setRolledBackReason(null);
  };

  const handleStrategyChange = (strategy: Strategy) => {
    setCfg((c) => ({ ...c, strategy }));
    setStage(0);
    setAutoPlay(false);
    setCumFailed(0);
    setRolledBackReason(null);
  };

  return (
    <SimShell
      title={preset.title}
      description={preset.intro}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={nextStage}
            disabled={stage >= meta.maxStage}
            className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-violet-500 dark:hover:bg-violet-600"
          >
            <SkipForward className="h-3.5 w-3.5" />
            Next Stage
          </button>
          <button
            type="button"
            onClick={() => setAutoPlay((a) => !a)}
            disabled={stage >= meta.maxStage && !autoPlay}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {autoPlay ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {autoPlay ? "Pause" : "Auto-play"}
          </button>
          <button
            type="button"
            onClick={() =>
              triggerRollback(
                `Manual rollback executed (${meta.rollbackVerb}) in ${meta.rollbackTime}.`
              )
            }
            disabled={stage === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-40 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
          >
            <Undo2 className="h-3.5 w-3.5" />
            {meta.rollbackVerb}
          </button>
          <button
            type="button"
            onClick={() => {
              setCfg(initialCfg);
              reset();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>
      }
      controls={
        <>
          <Select<Strategy>
            label="Deployment strategy"
            value={cfg.strategy}
            options={[
              { value: "rolling", label: "Rolling Deployment" },
              { value: "blue-green", label: "Blue-Green Deployment" },
              { value: "canary", label: "Canary Release" },
              { value: "feature-flag", label: "Feature Flag" },
            ]}
            onChange={handleStrategyChange}
          />
          <Toggle
            label="New version has a bug"
            checked={cfg.hasBug}
            hint="Injects errors into v2 / flagged traffic"
            onChange={(hasBug) => setCfg((c) => ({ ...c, hasBug }))}
          />
          {cfg.hasBug ? (
            <Slider
              label="Bug error rate (on v2)"
              value={cfg.bugErrorPct}
              min={5}
              max={50}
              step={5}
              unit="%"
              onChange={(bugErrorPct) => setCfg((c) => ({ ...c, bugErrorPct }))}
            />
          ) : null}
          {cfg.strategy === "canary" ? (
            <Slider
              label="Canary auto-rollback threshold"
              value={cfg.canaryAutoThresholdPct}
              min={1}
              max={20}
              step={1}
              unit="%"
              onChange={(canaryAutoThresholdPct) =>
                setCfg((c) => ({ ...c, canaryAutoThresholdPct }))
              }
            />
          ) : null}
          <div className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            <div className="font-semibold text-slate-800 dark:text-slate-200">{meta.label}</div>
            <div className="mt-1">
              Stage {stage} of {meta.maxStage}: {info.label}
            </div>
          </div>
        </>
      }
    >
      <StatGrid cols={3}>
        <Stat
          label="% on new version"
          value={`${info.trafficPct}%`}
          tone={info.trafficPct === 100 ? "good" : "default"}
        />
        <Stat
          label="User error rate"
          value={`${userErrorPct.toFixed(2)}%`}
          tone={userErrorPct > 1 ? "bad" : userErrorPct > 0 ? "warn" : "good"}
        />
        <Stat
          label="Cumulative failed reqs"
          value={cumFailed.toLocaleString()}
          tone={cumFailed > 0 ? "bad" : "default"}
          sub="10,000 reqs / stage"
        />
        <Stat
          label="Extra capacity"
          value={`+${info.extraCapPct}%`}
          tone={info.extraCapPct >= 100 ? "warn" : "default"}
        />
        <Stat label="Time to rollback" value={meta.rollbackTime} />
        <Stat label="Stage" value={`${stage} / ${meta.maxStage}`} sub={info.label} />
      </StatGrid>

      {/* Traffic split bar */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
        <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
          <span>Production Traffic Split</span>
          <span className="font-mono">
            v1: {100 - info.trafficPct}% · v2: {info.trafficPct}%
          </span>
        </div>
        <div className="flex h-4 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <div
            className="bg-sky-500 transition-all duration-300"
            style={{ width: `${100 - info.trafficPct}%` }}
          />
          <div
            className={`${cfg.hasBug ? "bg-rose-500" : "bg-emerald-500"} transition-all duration-300`}
            style={{ width: `${info.trafficPct}%` }}
          />
        </div>
      </div>

      {/* Instance grid */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold tracking-wide text-slate-700 uppercase dark:text-slate-300">
            Instance Fleet ({info.instances.length} instances)
          </span>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-sky-500" /> Blue / v1
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Green / v2
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-slate-400" /> Starting
            </span>
          </div>
        </div>

        <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
          {info.instances.map((status, idx) => {
            const styles =
              status === "v1"
                ? "border-sky-300 bg-sky-100 text-sky-900 dark:border-sky-800 dark:bg-sky-950/70 dark:text-sky-200"
                : status === "idle-v1"
                  ? "border-sky-300/60 bg-sky-50/60 text-sky-700 opacity-65 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-400"
                  : status === "v2"
                    ? "border-emerald-300 bg-emerald-100 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200"
                    : "border-slate-300 bg-slate-200 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300";

            const label =
              status === "v1"
                ? "v1"
                : status === "idle-v1"
                  ? "v1 idle"
                  : status === "v2"
                    ? "v2"
                    : "boot";
            return (
              <div
                key={idx}
                className={`flex flex-col items-center justify-center rounded-lg border py-2 text-[11px] font-semibold transition-colors ${styles}`}
              >
                <span className="font-mono text-[10px] opacity-75">#{idx + 1}</span>
                <span>{label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {rolledBackReason ? (
        <Callout tone="warn" title="Rollback Triggered">
          <span className="inline-flex items-center gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
            {rolledBackReason}
          </span>
        </Callout>
      ) : cfg.strategy === "rolling" ? (
        <Callout tone="info" title="Mixed versions & blast radius">
          Rolling deployments need zero extra capacity, but v1 and v2 run concurrently during
          rollout—requiring backward-compatible APIs and schemas. Rolling back requires re-rolling
          batches (~5 min).
        </Callout>
      ) : cfg.strategy === "blue-green" ? (
        <Callout tone="info" title="Double capacity & schema compatibility">
          Blue-green requires +100% extra capacity while both environments run, and the shared
          database must remain compatible with both v1 and v2 so switching back to idle Blue takes
          seconds.
        </Callout>
      ) : cfg.strategy === "canary" ? (
        <Callout tone="good" title="Bounded blast radius with automated canary analysis">
          Exposing 1% to 5% of users limits failed requests if a bug slips through. Automated
          analysis aborts the rollout as soon as v2 error rate exceeds {cfg.canaryAutoThresholdPct}%.
        </Callout>
      ) : (
        <Callout tone="good" title="Decoupled deploy & instant kill switch">
          All 10 instances run v2 code dark at stage 1 (0% blast radius). Ramping the flag exposes
          users gradually, and flipping the kill switch reverts exposure in &lt;1 second.
        </Callout>
      )}

      <p className="text-xs text-slate-500 dark:text-slate-400">
        Each stage simulates 10,000 production requests. Toggle &quot;New version has a bug&quot; to
        compare cumulative failed requests across strategies.
      </p>
    </SimShell>
  );
}
