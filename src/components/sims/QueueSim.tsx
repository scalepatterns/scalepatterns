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

type CapacityMode = "unbounded" | "bounded-drop" | "bounded-block";

interface Config {
  producerRate: number;
  groupCount: number;
  consumersPerGroup: number[];
  ratePerConsumer: number[];
  capacityMode: CapacityMode;
  maxDepth: number;
  poisonPct: number;
  dlqEnabled: boolean;
}

interface Preset extends Partial<Config> {
  title: string;
  intro: string;
  isPool?: boolean;
  highlightLittlesLaw?: boolean;
}

const DEFAULTS: Config = {
  producerRate: 24,
  groupCount: 1,
  consumersPerGroup: [2, 2, 1],
  ratePerConsumer: [12, 8, 6],
  capacityMode: "bounded-drop",
  maxDepth: 200,
  poisonPct: 0,
  dlqEnabled: true,
};

const PRESETS: Record<string, Preset> = {
  default: {
    title: "Message Queue & Consumer Groups",
    intro: "Observe how queue depth, consumer throughput, backpressure, and poison messages behave over time.",
  },
  "message-queues": {
    title: "Message Queues & Spike Buffering",
    intro: "Queues absorb bursty producer traffic so consumers can process at a steady pace. Trigger a spike to watch buffering.",
    producerRate: 20,
    groupCount: 1,
    consumersPerGroup: [2, 2, 1],
    ratePerConsumer: [11, 10, 10],
    capacityMode: "unbounded",
  },
  "pub-sub": {
    title: "Pub/Sub Fan-Out",
    intro: "Each subscriber group receives its own copy of every published event and processes it at its own pace.",
    producerRate: 18,
    groupCount: 3,
    consumersPerGroup: [2, 2, 1],
    ratePerConsumer: [10, 7, 5],
    capacityMode: "unbounded",
  },
  "event-driven-architecture": {
    title: "Event-Driven Architecture",
    intro: "Decoupled domain consumers (Billing, Analytics, Email) react independently to OrderCreated events.",
    producerRate: 20,
    groupCount: 3,
    consumersPerGroup: [2, 1, 2],
    ratePerConsumer: [12, 9, 10],
    capacityMode: "bounded-drop",
    maxDepth: 250,
  },
  "dead-letter-queues": {
    title: "Dead Letter Queues (DLQ)",
    intro: "Toggle DLQ off with poison messages enabled: toxic events stay at the head of the queue and burn consumer capacity.",
    producerRate: 18,
    groupCount: 1,
    consumersPerGroup: [2, 2, 1],
    ratePerConsumer: [10, 10, 10],
    capacityMode: "bounded-drop",
    maxDepth: 300,
    poisonPct: 5,
    dlqEnabled: false,
  },
  "connection-pooling": {
    title: "Database Connection Pooling",
    intro: "A connection pool bounds concurrent DB queries. Excess queries wait in the pool queue until acquire timeout or backpressure.",
    isPool: true,
    producerRate: 26,
    groupCount: 1,
    consumersPerGroup: [3, 2, 1],
    ratePerConsumer: [8, 8, 8],
    capacityMode: "bounded-drop",
    maxDepth: 60,
    poisonPct: 0,
  },
  backpressure: {
    title: "Backpressure & Bounded Queues",
    intro: "Compare dropping excess messages vs. blocking/throttling the producer when a bounded queue fills up.",
    producerRate: 30,
    groupCount: 2,
    consumersPerGroup: [2, 1, 1],
    ratePerConsumer: [10, 8, 8],
    capacityMode: "bounded-block",
    maxDepth: 80,
  },
  throughput: {
    title: "Throughput & Little's Law (L = λ × W)",
    intro: "Little's Law relates queue depth (L), arrival rate (λ), and average wait time (W). Watch L grow when λ exceeds service rate.",
    highlightLittlesLaw: true,
    producerRate: 22,
    groupCount: 1,
    consumersPerGroup: [2, 2, 1],
    ratePerConsumer: [10, 10, 10],
    capacityMode: "unbounded",
  },
};

interface GroupBar {
  normal: number;
  poison: number;
  [key: string]: number;
}

interface GroupState {
  normalDepth: number;
  poisonReceives: number[]; // receive count for each poison message in queue
  processedTotal: number;
  processedLastTick: number;
  droppedTotal: number;
  dlqTotal: number;
  utilizationPct: number;
  history: GroupBar[];
}

interface SimState {
  tick: number;
  spikeTicksLeft: number;
  throttledTotal: number;
  producedLastTick: number;
  poisonFracAcc: number;
  groups: GroupState[];
}

function initGroup(): GroupState {
  return {
    normalDepth: 0,
    poisonReceives: [],
    processedTotal: 0,
    processedLastTick: 0,
    droppedTotal: 0,
    dlqTotal: 0,
    utilizationPct: 0,
    history: [],
  };
}

function initState(): SimState {
  return {
    tick: 0,
    spikeTicksLeft: 0,
    throttledTotal: 0,
    producedLastTick: 0,
    poisonFracAcc: 0,
    groups: [initGroup(), initGroup(), initGroup()],
  };
}

function advance(prev: SimState, cfg: Config): SimState {
  const tick = prev.tick + 1;
  const spikeActive = prev.spikeTicksLeft > 0;
  const spikeTicksLeft = Math.max(0, prev.spikeTicksLeft - 1);

  // 500 ms tick => 0.5 seconds per tick
  const intended = Math.round(cfg.producerRate * (spikeActive ? 3 : 1) * 0.5);

  let actualProduced = intended;
  let throttledDelta = 0;

  if (cfg.capacityMode === "bounded-block") {
    let minRoom = intended;
    for (let g = 0; g < cfg.groupCount; g++) {
      const grp = prev.groups[g];
      const depth = grp.normalDepth + grp.poisonReceives.length;
      const room = Math.max(0, cfg.maxDepth - depth);
      if (room < minRoom) minRoom = room;
    }
    actualProduced = minRoom;
    throttledDelta = Math.max(0, intended - actualProduced);
  }

  // Deterministic fractional poison accumulator so low poison % still triggers
  const rawPoison = prev.poisonFracAcc + actualProduced * (cfg.poisonPct / 100);
  const newPoisonCount = Math.floor(rawPoison);
  const poisonFracAcc = rawPoison - newPoisonCount;
  const newNormalCount = Math.max(0, actualProduced - newPoisonCount);

  const nextGroups = prev.groups.map((grp, idx) => {
    if (idx >= cfg.groupCount) return grp;

    const totalDepthBefore = grp.normalDepth + grp.poisonReceives.length;
    let acceptedNormal = newNormalCount;
    let acceptedPoison = newPoisonCount;
    let droppedDelta = 0;

    if (cfg.capacityMode === "bounded-drop") {
      const room = Math.max(0, cfg.maxDepth - totalDepthBefore);
      const incoming = acceptedNormal + acceptedPoison;
      if (incoming > room) {
        droppedDelta = incoming - room;
        // Keep proportional split in room
        const ratio = incoming > 0 ? room / incoming : 0;
        acceptedPoison = Math.min(acceptedPoison, Math.floor(acceptedPoison * ratio));
        acceptedNormal = Math.max(0, room - acceptedPoison);
      }
    }

    let normalDepth = grp.normalDepth + acceptedNormal;
    const poisonQueue = [...grp.poisonReceives];
    for (let p = 0; p < acceptedPoison; p++) {
      if (poisonQueue.length < 4000) poisonQueue.push(0);
    }

    const consumers = cfg.consumersPerGroup[idx] ?? 1;
    const rate = cfg.ratePerConsumer[idx] ?? 10;
    const capPerTick = Math.max(1, Math.round(consumers * rate * 0.5));

    let capLeft = capPerTick;
    let dlqDelta = 0;

    // Poison messages sit at head and consume capacity first
    const survivingPoison: number[] = [];
    for (let i = 0; i < poisonQueue.length; i++) {
      if (capLeft > 0) {
        capLeft--;
        const nextReceives = poisonQueue[i] + 1;
        if (cfg.dlqEnabled && nextReceives >= 3) {
          dlqDelta++;
        } else {
          survivingPoison.push(nextReceives);
        }
      } else {
        survivingPoison.push(poisonQueue[i]);
      }
    }

    const processedNormal = Math.min(normalDepth, capLeft);
    normalDepth -= processedNormal;
    capLeft -= processedNormal;

    const usedSlots = capPerTick - capLeft;
    const utilizationPct = Math.min(100, Math.round((usedSlots / capPerTick) * 100));

    const history = pushCapped(
      grp.history,
      { normal: normalDepth, poison: survivingPoison.length },
      60
    );

    return {
      normalDepth,
      poisonReceives: survivingPoison,
      processedTotal: grp.processedTotal + processedNormal,
      processedLastTick: processedNormal,
      droppedTotal: grp.droppedTotal + droppedDelta,
      dlqTotal: grp.dlqTotal + dlqDelta,
      utilizationPct,
      history,
    };
  });

  return {
    tick,
    spikeTicksLeft,
    throttledTotal: prev.throttledTotal + throttledDelta,
    producedLastTick: actualProduced,
    poisonFracAcc,
    groups: nextGroups,
  };
}

export default function QueueSim({ slug }: { slug: string }) {
  const preset = PRESETS[slug] ?? PRESETS.default;
  const isPool = Boolean(preset.isPool);

  const initialCfg: Config = useMemo(
    () => ({
      producerRate: preset.producerRate ?? DEFAULTS.producerRate,
      groupCount: preset.groupCount ?? DEFAULTS.groupCount,
      consumersPerGroup: preset.consumersPerGroup ?? [...DEFAULTS.consumersPerGroup],
      ratePerConsumer: preset.ratePerConsumer ?? [...DEFAULTS.ratePerConsumer],
      capacityMode: preset.capacityMode ?? DEFAULTS.capacityMode,
      maxDepth: preset.maxDepth ?? DEFAULTS.maxDepth,
      poisonPct: preset.poisonPct ?? DEFAULTS.poisonPct,
      dlqEnabled: preset.dlqEnabled ?? DEFAULTS.dlqEnabled,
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
    500,
    running
  );

  const s = stateRef.current;

  const reset = () => {
    setCfg(initialCfg);
    stateRef.current = initState();
    setTickRender((n) => n + 1);
  };

  const triggerSpike = () => {
    stateRef.current = { ...stateRef.current, spikeTicksLeft: 10 };
    setTickRender((n) => n + 1);
  };

  const activeGroups = s.groups.slice(0, cfg.groupCount);
  const maxQueueDepth = Math.max(
    0,
    ...activeGroups.map((g) => g.normalDepth + g.poisonReceives.length)
  );
  const anyPoisonStuck =
    !cfg.dlqEnabled && activeGroups.some((g) => g.poisonReceives.length > 0);

  const groupNames = isPool
    ? ["DB Connection Pool"]
    : cfg.groupCount === 1
      ? ["Consumer Group A"]
      : ["Billing Group", "Analytics Group", "Notification Group"];

  const primaryGroup = activeGroups[0];
  const primaryDepth = primaryGroup.normalDepth + primaryGroup.poisonReceives.length;
  const lambdaPerSec = s.producedLastTick * 2;
  const primaryThroughput = primaryGroup.processedLastTick * 2;
  const primaryLagSec =
    primaryDepth /
    Math.max(1, (cfg.consumersPerGroup[0] ?? 1) * (cfg.ratePerConsumer[0] ?? 10));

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
              onClick={triggerSpike}
              className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
            >
              {s.spikeTicksLeft > 0
                ? `Spike active (${s.spikeTicksLeft})`
                : "Spike (x3 for 10 ticks)"}
            </button>
          }
        />
      }
      controls={
        <>
          <Slider
            label={isPool ? "Incoming queries/s" : "Producer rate"}
            value={cfg.producerRate}
            min={2}
            max={60}
            unit="/s"
            onChange={(producerRate) => setCfg((c) => ({ ...c, producerRate }))}
          />
          {!isPool ? (
            <Slider
              label="Subscriber groups (fan-out)"
              value={cfg.groupCount}
              min={1}
              max={3}
              onChange={(groupCount) => setCfg((c) => ({ ...c, groupCount }))}
            />
          ) : null}

          {Array.from({ length: cfg.groupCount }).map((_, idx) => (
            <div
              key={idx}
              className="space-y-2.5 rounded-lg border border-slate-200 bg-white/70 p-2.5 dark:border-slate-800 dark:bg-slate-900/60"
            >
              <div className="text-[11px] font-semibold text-slate-600 uppercase dark:text-slate-400">
                {groupNames[idx]}
              </div>
              <Slider
                label={isPool ? "Pool connections" : "Consumers"}
                value={cfg.consumersPerGroup[idx]}
                min={1}
                max={8}
                onChange={(val) =>
                  setCfg((c) => {
                    const next = [...c.consumersPerGroup];
                    next[idx] = val;
                    return { ...c, consumersPerGroup: next };
                  })
                }
              />
              <Slider
                label={isPool ? "Queries/s per conn" : "Rate per consumer"}
                value={cfg.ratePerConsumer[idx]}
                min={2}
                max={25}
                unit="/s"
                onChange={(val) =>
                  setCfg((c) => {
                    const next = [...c.ratePerConsumer];
                    next[idx] = val;
                    return { ...c, ratePerConsumer: next };
                  })
                }
              />
            </div>
          ))}

          <Select<CapacityMode>
            label={isPool ? "Wait queue policy" : "Queue capacity mode"}
            value={cfg.capacityMode}
            options={
              isPool
                ? [
                    { value: "unbounded", label: "Unbounded wait queue" },
                    { value: "bounded-drop", label: "Acquire timeout (drop excess)" },
                    { value: "bounded-block", label: "Backpressure (throttle callers)" },
                  ]
                : [
                    { value: "unbounded", label: "Unbounded" },
                    { value: "bounded-drop", label: "Bounded (drop newest)" },
                    { value: "bounded-block", label: "Bounded (block/throttle producer)" },
                  ]
            }
            onChange={(capacityMode) => setCfg((c) => ({ ...c, capacityMode }))}
          />

          {cfg.capacityMode !== "unbounded" ? (
            <Slider
              label={isPool ? "Max waiting for a connection" : "Max queue depth"}
              value={cfg.maxDepth}
              min={20}
              max={1000}
              step={20}
              onChange={(maxDepth) => setCfg((c) => ({ ...c, maxDepth }))}
            />
          ) : null}

          {!isPool ? (
            <>
              <Slider
                label="Poison message rate"
                value={cfg.poisonPct}
                min={0}
                max={10}
                unit="%"
                onChange={(poisonPct) => setCfg((c) => ({ ...c, poisonPct }))}
              />
              <Toggle
                label="Dead Letter Queue (DLQ)"
                checked={cfg.dlqEnabled}
                hint="Moves poison events after 3 receives"
                onChange={(dlqEnabled) => setCfg((c) => ({ ...c, dlqEnabled }))}
              />
            </>
          ) : null}
        </>
      }
    >
      {preset.highlightLittlesLaw ? (
        <Callout tone="info" title="Little's Law: L = λ × W">
          Arrival rate <strong>λ = {lambdaPerSec}/s</strong>, current wait{" "}
          <strong>W ≈ {primaryLagSec.toFixed(1)}s</strong>, queue depth{" "}
          <strong>L = {primaryDepth}</strong> (predicted λ × W ={" "}
          <strong>{Math.round(lambdaPerSec * primaryLagSec)}</strong>). Throughput:{" "}
          <strong>{primaryThroughput}/s</strong>.
        </Callout>
      ) : null}

      {maxQueueDepth > 5000 ? (
        <Callout tone="bad" title="Memory exhaustion warning: queue depth > 5,000">
          Unbounded buffering has grown past 5,000 messages ({maxQueueDepth} queued). In production
          this risks OOM crashes; enable bounded capacity or scale consumers.
        </Callout>
      ) : anyPoisonStuck ? (
        <Callout tone="bad" title="Poison pill blocking consumer capacity">
          Without a DLQ, poison messages stay at the head of the queue and are retried endlessly,
          starving valid messages. Enable the DLQ to quarantine them after 3 receives.
        </Callout>
      ) : cfg.capacityMode === "bounded-block" && s.throttledTotal > 0 ? (
        <Callout tone="warn" title="Backpressure active: producer throttled">
          A bounded queue reached capacity ({cfg.maxDepth}), so the broker throttled{" "}
          {s.throttledTotal} {isPool ? "queries" : "messages"} instead of dropping data or exhausting
          memory.
        </Callout>
      ) : (
        <Callout tone="info" title={isPool ? "Pool steady state" : "Queue steady state"}>
          {isPool
            ? "Pool connections are keeping up with incoming queries. Trigger a spike or lower pool connections to observe connection wait buildup."
            : "Consumers are keeping pace with producers. Try triggering a 3x spike, adding poison messages, or switching capacity modes."}
        </Callout>
      )}

      <div className="space-y-4">
        {activeGroups.map((grp, idx) => {
          const depth = grp.normalDepth + grp.poisonReceives.length;
          const capPerSec = (cfg.consumersPerGroup[idx] ?? 1) * (cfg.ratePerConsumer[idx] ?? 10);
          const lagSec = (depth / Math.max(1, capPerSec)).toFixed(1);
          const processedPerSec = grp.processedLastTick * 2;

          return (
            <div
              key={idx}
              className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/40 p-3.5 dark:border-slate-800 dark:bg-slate-950/40"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold tracking-wide text-slate-700 uppercase dark:text-slate-300">
                  {groupNames[idx]}
                </h4>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                  Capacity: {capPerSec}/s
                </span>
              </div>

              <StatGrid cols={4}>
                <Stat
                  label={isPool ? "Waiting for conn" : "Queue depth"}
                  value={depth}
                  tone={depth > 5000 ? "bad" : depth > 100 ? "warn" : "default"}
                  sub={`Lag: ${lagSec}s`}
                />
                <Stat
                  label={isPool ? "Pool utilization" : "Utilization"}
                  value={`${grp.utilizationPct}%`}
                  tone={grp.utilizationPct >= 95 ? "warn" : "good"}
                  sub={`${processedPerSec}/s done`}
                />
                <Stat
                  label={isPool ? "Acquire timeouts" : "Dropped"}
                  value={grp.droppedTotal}
                  tone={grp.droppedTotal > 0 ? "bad" : "default"}
                  sub={`Throttled: ${s.throttledTotal}`}
                />
                <Stat
                  label={isPool ? "Completed" : "DLQ count"}
                  value={isPool ? grp.processedTotal : grp.dlqTotal}
                  tone={!isPool && grp.dlqTotal > 0 ? "warn" : "default"}
                  sub={isPool ? "Total queries" : `${grp.poisonReceives.length} poison in queue`}
                />
              </StatGrid>

              <StackedBars
                data={grp.history}
                series={[
                  {
                    key: "normal",
                    label: isPool ? "Waiting queries" : "Normal messages",
                    color: COLORS.blue,
                  },
                  { key: "poison", label: "Poison messages", color: COLORS.fail },
                ]}
                refLine={cfg.capacityMode !== "unbounded" ? cfg.maxDepth : undefined}
                refLabel={
                  cfg.capacityMode !== "unbounded"
                    ? `${isPool ? "Max wait" : "Max depth"} (${cfg.maxDepth})`
                    : undefined
                }
                height={130}
              />
            </div>
          );
        })}
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400">
        500 ms per tick. Without a DLQ, poison messages stay at the head of the queue and burn
        consumer capacity on every tick.
      </p>
    </SimShell>
  );
}
