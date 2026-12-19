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

type Algorithm = "round-robin" | "least-connections" | "random";
type ServerStatus = "healthy" | "warming" | "down";

interface Config {
  requestRate: number;
  serverCapacity: number;
  initialServers: number;
  algorithm: Algorithm;
  healthChecks: boolean;
  autoscaling: boolean;
}

interface Preset extends Partial<Config> {
  title: string;
  intro: string;
  healthLabel?: string;
}

const DEFAULTS: Config = {
  requestRate: 60,
  serverCapacity: 25,
  initialServers: 3,
  algorithm: "round-robin",
  healthChecks: true,
  autoscaling: false,
};

const PRESETS: Record<string, Preset> = {
  default: {
    title: "Request Flow & Load Balancing",
    intro: "Distribute incoming requests across backend servers and observe utilization, health filtering, and scaling.",
  },
  "load-balancing": {
    title: "Load Balancing",
    intro: "Compare round-robin, least-connections, and random routing as traffic and instance health change.",
    initialServers: 4,
    requestRate: 70,
    serverCapacity: 25,
  },
  "service-discovery": {
    title: "Service Discovery & Health Filtering",
    intro: "A service registry removes unhealthy or warming instances so clients never route into dead endpoints.",
    healthLabel: "Registry health filtering",
    initialServers: 4,
    requestRate: 65,
    healthChecks: true,
  },
  autoscaling: {
    title: "Autoscaling",
    intro: "Autoscaling adds warming instances when average utilization exceeds 75% for 3 ticks and scales in below 30%.",
    initialServers: 2,
    requestRate: 50,
    serverCapacity: 25,
    autoscaling: true,
  },
  "horizontal-scaling": {
    title: "Horizontal Scaling",
    intro: "Add more identical instances behind the load balancer to absorb higher request rates without overloading a single node.",
    initialServers: 2,
    requestRate: 65,
    serverCapacity: 25,
  },
  "vertical-scaling": {
    title: "Vertical Scaling",
    intro: "Increase per-server capacity on a single instance instead of adding nodes, and observe the single-point-of-failure tradeoff.",
    initialServers: 1,
    requestRate: 55,
    serverCapacity: 60,
  },
  "health-checks": {
    title: "Health Checks",
    intro: "Toggle active health checks to see how routing around down instances prevents cascading errors.",
    initialServers: 3,
    requestRate: 50,
    healthChecks: true,
  },
  "liveness-readiness-probes": {
    title: "Liveness & Readiness Probes",
    intro: "Readiness probes keep warming pods out of the load balancer pool until initialization completes.",
    healthLabel: "Readiness probe",
    initialServers: 3,
    requestRate: 55,
    autoscaling: true,
  },
  failover: {
    title: "Failover",
    intro: "Kill one of the two instances to verify the healthy standby absorbs traffic without dropping requests.",
    initialServers: 2,
    requestRate: 40,
    serverCapacity: 45,
    healthChecks: true,
  },
  "chaos-engineering": {
    title: "Chaos Engineering",
    intro: "Inject random instance failures to test whether health checks and autoscaling preserve your error budget.",
    initialServers: 4,
    requestRate: 65,
    serverCapacity: 25,
    healthChecks: true,
    autoscaling: true,
  },
};

interface ServerNode {
  id: number;
  status: ServerStatus;
  warmingLeft: number;
  assigned: number;
  util: number;
}

interface TickBar {
  served: number;
  failed: number;
  [key: string]: number;
}

interface SimState {
  tick: number;
  nextId: number;
  rrCursor: number;
  spikeTicksLeft: number;
  highUtilTicks: number;
  lowUtilTicks: number;
  servers: ServerNode[];
  lastServed: number;
  lastFailed: number;
  lastAvgUtil: number;
  lastErrorPct: number;
  lastLatencyMs: number;
  lastHealthyCap: number;
  history: TickBar[];
}

function makeServers(count: number, startId = 1): ServerNode[] {
  return Array.from({ length: count }, (_, i) => ({
    id: startId + i,
    status: "healthy" as const,
    warmingLeft: 0,
    assigned: 0,
    util: 0,
  }));
}

function initState(initialServers: number): SimState {
  return {
    tick: 0,
    nextId: initialServers + 1,
    rrCursor: 0,
    spikeTicksLeft: 0,
    highUtilTicks: 0,
    lowUtilTicks: 0,
    servers: makeServers(initialServers),
    lastServed: 0,
    lastFailed: 0,
    lastAvgUtil: 0,
    lastErrorPct: 0,
    lastLatencyMs: 20,
    lastHealthyCap: initialServers * 25,
    history: [],
  };
}

function advance(prev: SimState, cfg: Config): SimState {
  const tick = prev.tick + 1;
  const spikeTicksLeft = Math.max(0, prev.spikeTicksLeft - 1);
  const incoming = prev.spikeTicksLeft > 0 ? cfg.requestRate * 2 : cfg.requestRate;

  // Advance warming timers
  let servers: ServerNode[] = prev.servers.map((srv) => {
    if (srv.status === "warming") {
      const left = srv.warmingLeft - 1;
      return {
        ...srv,
        warmingLeft: Math.max(0, left),
        status: left <= 0 ? "healthy" : "warming",
        assigned: 0,
        util: 0,
      };
    }
    return { ...srv, assigned: 0, util: 0 };
  });

  const eligibleIndices = servers
    .map((s, idx) => ({ s, idx }))
    .filter(({ s }) => (cfg.healthChecks ? s.status === "healthy" : true))
    .map(({ idx }) => idx);

  let rrCursor = prev.rrCursor;
  const loads = new Array<number>(servers.length).fill(0);

  if (eligibleIndices.length > 0) {
    if (cfg.algorithm === "round-robin") {
      for (let r = 0; r < incoming; r++) {
        const targetIdx = eligibleIndices[rrCursor % eligibleIndices.length];
        loads[targetIdx]++;
        rrCursor++;
      }
    } else if (cfg.algorithm === "least-connections") {
      for (let r = 0; r < incoming; r++) {
        let bestIdx = eligibleIndices[0];
        let bestLoad = loads[bestIdx];
        for (let j = 1; j < eligibleIndices.length; j++) {
          const idx = eligibleIndices[j];
          if (loads[idx] < bestLoad) {
            bestLoad = loads[idx];
            bestIdx = idx;
          }
        }
        loads[bestIdx]++;
      }
    } else {
      for (let r = 0; r < incoming; r++) {
        const pseudo = Math.abs(Math.sin((tick * 97 + r * 31) * 0.618)) % 1;
        const pick = Math.floor(pseudo * eligibleIndices.length);
        loads[eligibleIndices[pick]]++;
      }
    }
  }

  let served = 0;
  let failed = eligibleIndices.length === 0 ? incoming : 0;

  servers = servers.map((srv, idx) => {
    const assigned = loads[idx];
    if (srv.status !== "healthy") {
      failed += assigned;
      return { ...srv, assigned, util: 0 };
    }
    const ok = Math.min(assigned, cfg.serverCapacity);
    const drop = Math.max(0, assigned - cfg.serverCapacity);
    served += ok;
    failed += drop;
    const util = cfg.serverCapacity > 0 ? assigned / cfg.serverCapacity : 1;
    return { ...srv, assigned, util };
  });

  const healthyServers = servers.filter((s) => s.status === "healthy");
  const healthyCap = healthyServers.length * cfg.serverCapacity;
  const avgUtil =
    healthyServers.length > 0
      ? healthyServers.reduce((acc, s) => acc + s.util, 0) / healthyServers.length
      : 1;
  const errorPct = incoming > 0 ? (failed / incoming) * 100 : 0;
  const latencyMs = Math.round(20 / (1 - Math.min(avgUtil, 0.95)));

  // Autoscaling: scale out > 75% for 3 ticks, scale in < 30% for 3 ticks
  let nextId = prev.nextId;
  let highUtilTicks = prev.highUtilTicks;
  let lowUtilTicks = prev.lowUtilTicks;

  if (cfg.autoscaling) {
    if (avgUtil > 0.75) {
      highUtilTicks++;
      lowUtilTicks = 0;
      if (highUtilTicks >= 3 && servers.length < 10) {
        servers = [
          ...servers,
          { id: nextId++, status: "warming", warmingLeft: 4, assigned: 0, util: 0 },
        ];
        highUtilTicks = 0;
      }
    } else if (avgUtil < 0.3 && servers.length > 1) {
      lowUtilTicks++;
      highUtilTicks = 0;
      if (lowUtilTicks >= 3) {
        servers = servers.slice(0, servers.length - 1);
        lowUtilTicks = 0;
      }
    } else {
      highUtilTicks = 0;
      lowUtilTicks = 0;
    }
  } else {
    highUtilTicks = 0;
    lowUtilTicks = 0;
  }

  return {
    tick,
    nextId,
    rrCursor,
    spikeTicksLeft,
    highUtilTicks,
    lowUtilTicks,
    servers,
    lastServed: served,
    lastFailed: failed,
    lastAvgUtil: avgUtil,
    lastErrorPct: errorPct,
    lastLatencyMs: latencyMs,
    lastHealthyCap: healthyCap,
    history: pushCapped(prev.history, { served, failed }, 60),
  };
}

export default function RequestFlowSim({ slug }: { slug: string }) {
  const preset = PRESETS[slug] ?? PRESETS.default;
  const initialCfg: Config = useMemo(
    () => ({
      requestRate: preset.requestRate ?? DEFAULTS.requestRate,
      serverCapacity: preset.serverCapacity ?? DEFAULTS.serverCapacity,
      initialServers: preset.initialServers ?? DEFAULTS.initialServers,
      algorithm: preset.algorithm ?? DEFAULTS.algorithm,
      healthChecks: preset.healthChecks ?? DEFAULTS.healthChecks,
      autoscaling: preset.autoscaling ?? DEFAULTS.autoscaling,
    }),
    [preset]
  );

  const [cfg, setCfg] = useState<Config>(initialCfg);
  const [running, setRunning] = useState(true);
  const stateRef = useRef<SimState>(initState(initialCfg.initialServers));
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
    stateRef.current = initState(initialCfg.initialServers);
    setTickRender((n) => n + 1);
  };

  const triggerSpike = () => {
    stateRef.current = { ...stateRef.current, spikeTicksLeft: 10 };
    setTickRender((n) => n + 1);
  };

  const killRandomServer = () => {
    const alive = s.servers.filter((srv) => srv.status !== "down");
    if (alive.length === 0) return;
    const pick = alive[(s.tick + alive.length) % alive.length];
    stateRef.current = {
      ...s,
      servers: s.servers.map((srv) =>
        srv.id === pick.id ? { ...srv, status: "down", warmingLeft: 0 } : srv
      ),
    };
    setTickRender((n) => n + 1);
  };

  const toggleServer = (id: number) => {
    stateRef.current = {
      ...s,
      servers: s.servers.map((srv) => {
        if (srv.id !== id) return srv;
        if (srv.status === "down") {
          return { ...srv, status: "warming", warmingLeft: 4 };
        }
        return { ...srv, status: "down", warmingLeft: 0 };
      }),
    };
    setTickRender((n) => n + 1);
  };

  const setServerCount = (count: number) => {
    const clamped = Math.max(1, Math.min(10, count));
    const current = s.servers;
    let nextServers = current;
    let nextId = s.nextId;
    if (clamped > current.length) {
      const added: ServerNode[] = [];
      for (let i = current.length; i < clamped; i++) {
        added.push({ id: nextId++, status: "healthy", warmingLeft: 0, assigned: 0, util: 0 });
      }
      nextServers = [...current, ...added];
    } else if (clamped < current.length) {
      nextServers = current.slice(0, clamped);
    }
    stateRef.current = { ...s, servers: nextServers, nextId };
    setCfg((c) => ({ ...c, initialServers: clamped }));
    setTickRender((n) => n + 1);
  };

  const downCount = s.servers.filter((srv) => srv.status === "down").length;
  const warmingCount = s.servers.filter((srv) => srv.status === "warming").length;
  const utilPct = Math.round(s.lastAvgUtil * 100);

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
            <>
              <button
                type="button"
                onClick={triggerSpike}
                className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
              >
                {s.spikeTicksLeft > 0 ? `Spike (${s.spikeTicksLeft})` : "Traffic spike (2x)"}
              </button>
              <button
                type="button"
                onClick={killRandomServer}
                className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
              >
                Chaos: kill random server
              </button>
            </>
          }
        />
      }
      controls={
        <>
          <Slider
            label="Incoming traffic"
            value={cfg.requestRate}
            min={10}
            max={200}
            step={5}
            unit=" req/s"
            onChange={(requestRate) => setCfg((c) => ({ ...c, requestRate }))}
          />
          <Slider
            label="Capacity / server"
            value={cfg.serverCapacity}
            min={10}
            max={100}
            step={5}
            unit=" req/s"
            onChange={(serverCapacity) => setCfg((c) => ({ ...c, serverCapacity }))}
          />
          {!cfg.autoscaling ? (
            <Slider
              label="Server count"
              value={s.servers.length}
              min={1}
              max={10}
              onChange={setServerCount}
            />
          ) : null}
          <Select<Algorithm>
            label="Load-balancing algorithm"
            value={cfg.algorithm}
            options={[
              { value: "round-robin", label: "Round-robin" },
              { value: "least-connections", label: "Least-connections" },
              { value: "random", label: "Random" },
            ]}
            onChange={(algorithm) => setCfg((c) => ({ ...c, algorithm }))}
          />
          <Toggle
            label={preset.healthLabel ?? "Health checks"}
            checked={cfg.healthChecks}
            hint="Skip down & warming servers"
            onChange={(healthChecks) => setCfg((c) => ({ ...c, healthChecks }))}
          />
          <Toggle
            label="Autoscaling"
            checked={cfg.autoscaling}
            hint="Out >75% (3t), in <30% (3t)"
            onChange={(autoscaling) => setCfg((c) => ({ ...c, autoscaling }))}
          />
        </>
      }
    >
      <StatGrid>
        <Stat label="Served / s" value={s.lastServed} tone="good" />
        <Stat
          label="Error rate"
          value={`${s.lastErrorPct.toFixed(1)}%`}
          tone={s.lastErrorPct > 5 ? "bad" : s.lastErrorPct > 0 ? "warn" : "good"}
        />
        <Stat
          label="Avg util"
          value={`${utilPct}%`}
          tone={utilPct > 85 ? "bad" : utilPct > 75 ? "warn" : "default"}
          sub={`${s.servers.length} total (${downCount} down)`}
        />
        <Stat
          label="Est. latency"
          value={`${s.lastLatencyMs} ms`}
          tone={s.lastLatencyMs > 120 ? "bad" : s.lastLatencyMs > 60 ? "warn" : "default"}
          sub="Queuing model"
        />
      </StatGrid>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-5">
        {s.servers.map((srv) => {
          const pct = Math.min(100, Math.round(srv.util * 100));
          const badgeStyles = {
            healthy: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
            warming: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
            down: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300",
          }[srv.status];
          const barColor =
            srv.status !== "healthy"
              ? "bg-slate-400 dark:bg-slate-600"
              : pct > 85
                ? "bg-rose-500"
                : pct > 70
                  ? "bg-amber-500"
                  : "bg-emerald-500";

          return (
            <div
              key={srv.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-950/60"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">
                  srv-{srv.id}
                </span>
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${badgeStyles}`}>
                  {srv.status === "warming" ? `warm ${srv.warmingLeft}` : srv.status}
                </span>
              </div>

              <div className="my-2">
                <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>{srv.assigned} req/s</span>
                  <span>{srv.status === "healthy" ? `${pct}%` : "—"}</span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className={`h-full transition-all ${barColor}`}
                    style={{ width: `${srv.status === "healthy" ? pct : 0}%` }}
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => toggleServer(srv.id)}
                className="w-full rounded-md border border-slate-300 bg-white py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {srv.status === "down" ? "Revive" : "Kill"}
              </button>
            </div>
          );
        })}
      </div>

      <StackedBars
        data={s.history}
        series={[
          { key: "served", label: "Served", color: COLORS.ok },
          { key: "failed", label: "Failed", color: COLORS.fail },
        ]}
        refLine={s.lastHealthyCap}
        refLabel={`Healthy capacity (${s.lastHealthyCap}/s)`}
      />

      {!cfg.healthChecks && (downCount > 0 || warmingCount > 0) ? (
        <Callout tone="bad" title="Routing to unhealthy instances">
          Health checks are disabled, so the load balancer is still sending traffic to {downCount + warmingCount} unavailable
          server(s), causing avoidable request failures.
        </Callout>
      ) : s.lastErrorPct > 0 ? (
        <Callout tone="warn" title="Pool capacity exceeded">
          Incoming demand exceeds healthy pool capacity ({s.lastHealthyCap} req/s).{" "}
          {cfg.autoscaling
            ? "Autoscaling will add warming instances after 3 consecutive ticks above 75% utilization."
            : "Enable autoscaling, add servers, or increase per-server capacity."}
        </Callout>
      ) : warmingCount > 0 ? (
        <Callout tone="info" title="New instance warming up">
          A newly launched instance is initializing ({warmingCount} warming). Health checks keep it
          out of rotation for 4 ticks until it passes readiness.
        </Callout>
      ) : (
        <Callout tone="good" title="Healthy pool">
          All incoming traffic ({s.lastServed} req/s) is served within capacity with{" "}
          {s.lastLatencyMs} ms estimated latency. Try killing a server or triggering a 2x spike.
        </Callout>
      )}

      <p className="text-xs text-slate-500 dark:text-slate-400">
        500 ms per tick. Estimated latency uses a simple M/M/1 queuing curve: 20 ms / (1 - min(util, 0.95)).
      </p>
    </SimShell>
  );
}
