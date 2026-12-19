"use client";

import React, { useMemo, useRef, useState } from "react";
import { Database, GitBranch, HeartPulse, RefreshCw, ServerCrash } from "lucide-react";
import {
  Callout,
  PlayControls,
  pushCapped,
  Select,
  SimShell,
  Slider,
  Stat,
  StatGrid,
  Toggle,
  useInterval,
} from "./ui";

type TabId = "replication" | "sharding";
type ReplMode = "async" | "sync";
type PartitionMode = "none" | "isolate-c" | "isolate-leader";
type CapMode = "CP" | "AP";
type ShardStrategy = "hash-mod" | "consistent-vnodes" | "range";
type KeyPattern = "user-ids" | "timestamps";
type NodeId = "A" | "B" | "C";

interface Config {
  replMode: ReplMode;
  asyncLagTicks: number;
  partition: PartitionMode;
  capMode: CapMode;
  shardStrategy: ShardStrategy;
  keyPattern: KeyPattern;
  shardCount: number;
  hotKey: boolean;
}

interface Preset extends Partial<Config> {
  title: string;
  intro: string;
  defaultTab?: TabId;
  nodeLabels?: Record<NodeId, string>;
}

const DEFAULTS: Config = {
  replMode: "async",
  asyncLagTicks: 4,
  partition: "none",
  capMode: "CP",
  shardStrategy: "consistent-vnodes",
  keyPattern: "user-ids",
  shardCount: 4,
  hotKey: false,
};

const PRESETS: Record<string, Preset> = {
  default: {
    title: "Replication, Consensus & Sharding",
    intro: "Explore replication lag, leader election, CAP trade-offs, and sharding key distribution.",
  },
  "read-replicas": {
    title: "Read Replicas & Replication Lag",
    intro: "Async replicas scale reads but can serve stale data until replication catches up.",
    replMode: "async",
    asyncLagTicks: 5,
  },
  sharding: {
    title: "Sharding & Key Distribution",
    intro: "Compare hash mod N, consistent hashing with vnodes, and range sharding across 1,000 keys.",
    defaultTab: "sharding",
  },
  replication: {
    title: "Sync vs Async Replication",
    intro: "Compare majority-ack synchronous writes against asynchronous replication with configurable lag.",
    replMode: "async",
    asyncLagTicks: 3,
  },
  "leader-election": {
    title: "Leader Election & Terms",
    intro: "Kill or isolate the leader to watch the reachable majority elect a new leader after 3 ticks.",
    replMode: "sync",
  },
  "cap-theorem": {
    title: "CAP Theorem: CP vs AP",
    intro: "During a partition, choose CP (minority rejects writes) or AP (both sides accept writes, LWW on heal).",
    partition: "isolate-c",
    capMode: "CP",
  },
  "eventual-consistency": {
    title: "Eventual Consistency",
    intro: "Write to the leader and immediately read from followers to observe temporary staleness before convergence.",
    replMode: "async",
    asyncLagTicks: 6,
  },
  "network-partitions": {
    title: "Network Partitions & Split Brain",
    intro: "Isolate a follower or the leader to observe quorum rules, step-downs, and partition healing.",
    partition: "isolate-leader",
    capMode: "CP",
  },
  "multi-region-deployment": {
    title: "Multi-Region Replication",
    intro: "Cross-region links add higher replication lag; sync writes pay WAN RTT while async risks stale reads.",
    replMode: "async",
    asyncLagTicks: 7,
    nodeLabels: { A: "us-east (A)", B: "eu-west (B)", C: "ap-south (C)" },
  },
};

interface PendingRepl {
  target: NodeId;
  value: string;
  version: number;
  term: number;
  deliverTick: number;
}

interface NodeState {
  id: NodeId;
  role: "leader" | "follower";
  alive: boolean;
  term: number;
  value: string;
  version: number;
  lag: number;
  lastHeartbeatTick: number;
}

interface ReplState {
  tick: number;
  nodes: Record<NodeId, NodeState>;
  pending: PendingRepl[];
  latestVersion: number;
  latestValue: string;
  lostWrites: number;
  lastReadNote: string;
  prevPartition: PartitionMode;
  logs: string[];
}

const NODE_IDS: NodeId[] = ["A", "B", "C"];

function initReplState(): ReplState {
  return {
    tick: 0,
    nodes: {
      A: { id: "A", role: "leader", alive: true, term: 1, value: "v0", version: 0, lag: 0, lastHeartbeatTick: 0 },
      B: { id: "B", role: "follower", alive: true, term: 1, value: "v0", version: 0, lag: 0, lastHeartbeatTick: 0 },
      C: { id: "C", role: "follower", alive: true, term: 1, value: "v0", version: 0, lag: 0, lastHeartbeatTick: 0 },
    },
    pending: [],
    latestVersion: 0,
    latestValue: "v0",
    lostWrites: 0,
    lastReadNote: "Click Read A / B / C to test freshness.",
    prevPartition: "none",
    logs: ["Cluster initialized: A is Leader (term 1)."],
  };
}

function canCommunicate(a: NodeId, b: NodeId, partition: PartitionMode, leaderId: NodeId | null): boolean {
  if (a === b) return true;
  if (partition === "none") return true;
  if (partition === "isolate-c") return a !== "C" && b !== "C";
  // isolate-leader
  const iso = leaderId ?? "A";
  return a !== iso && b !== iso;
}

function findLeader(nodes: Record<NodeId, NodeState>): NodeId | null {
  for (const id of NODE_IDS) {
    if (nodes[id].alive && nodes[id].role === "leader") return id;
  }
  return null;
}

function advanceRepl(prev: ReplState, cfg: Config): ReplState {
  const tick = prev.tick + 1;
  const nodes: Record<NodeId, NodeState> = {
    A: { ...prev.nodes.A },
    B: { ...prev.nodes.B },
    C: { ...prev.nodes.C },
  };
  let logs = [...prev.logs];
  let lostWrites = prev.lostWrites;

  // Detect partition heal -> reconcile LWW if AP had divergent writes
  if (prev.prevPartition !== "none" && cfg.partition === "none") {
    logs = pushCapped(logs, `[t=${tick}] Partition healed.`, 12);
    const aliveNodes = NODE_IDS.map((id) => nodes[id]).filter((n) => n.alive);
    const maxVer = Math.max(...aliveNodes.map((n) => n.version), 0);
    const winner = aliveNodes.find((n) => n.version === maxVer);
    if (winner) {
      for (const n of aliveNodes) {
        if (n.version > 0 && n.value !== winner.value && n.version <= winner.version) {
          lostWrites++;
          logs = pushCapped(
            logs,
            `[t=${tick}] LWW conflict: ${n.id}'s "${n.value}" overwritten by "${winner.value}" (lost write).`,
            12
          );
        }
        n.value = winner.value;
        n.version = winner.version;
        n.lag = 0;
      }
    }
    // Step down any stale lower-term leader
    const maxTerm = Math.max(...aliveNodes.map((n) => n.term));
    for (const n of aliveNodes) {
      if (n.role === "leader" && n.term < maxTerm) {
        n.role = "follower";
        n.term = maxTerm;
        logs = pushCapped(logs, `[t=${tick}] Old leader ${n.id} stepped down (saw term ${maxTerm}).`, 12);
      }
    }
  }

  const leaderId = findLeader(nodes);

  // Heartbeats from leader to reachable alive followers
  if (leaderId) {
    const leader = nodes[leaderId];
    for (const id of NODE_IDS) {
      if (id === leaderId || !nodes[id].alive) continue;
      if (canCommunicate(leaderId, id, cfg.partition, leaderId)) {
        nodes[id].lastHeartbeatTick = tick;
        if (nodes[id].term < leader.term) {
          nodes[id].term = leader.term;
        }
      }
    }
  }

  // Deliver due pending replications
  const stillPending: PendingRepl[] = [];
  for (const item of prev.pending) {
    const target = nodes[item.target];
    if (!target.alive) continue;
    const sender = leaderId ?? "A";
    if (!canCommunicate(sender, item.target, cfg.partition, leaderId)) {
      stillPending.push(item);
      continue;
    }
    if (tick >= item.deliverTick) {
      if (item.version > target.version) {
        target.value = item.value;
        target.version = item.version;
      }
      target.term = Math.max(target.term, item.term);
    } else {
      stillPending.push(item);
    }
  }

  // Check election timeout (3 ticks) for reachable majority without leader heartbeat
  const reachableGroups: NodeId[][] =
    cfg.partition === "none"
      ? [["A", "B", "C"]]
      : cfg.partition === "isolate-c"
        ? [["A", "B"], ["C"]]
        : (() => {
            const iso = leaderId ?? "A";
            return [[iso], NODE_IDS.filter((id) => id !== iso)];
          })();

  for (const group of reachableGroups) {
    const aliveInGroup = group.filter((id) => nodes[id].alive);
    if (aliveInGroup.length < 2) continue; // no quorum
    const hasReachableLeader = aliveInGroup.some((id) => nodes[id].role === "leader");
    if (hasReachableLeader) continue;

    const timedOut = aliveInGroup.some((id) => tick - nodes[id].lastHeartbeatTick >= 3);
    if (timedOut) {
      const winnerId = aliveInGroup[0];
      const maxTerm = Math.max(...NODE_IDS.map((id) => nodes[id].term));
      const newTerm = maxTerm + 1;
      for (const id of aliveInGroup) {
        nodes[id].role = id === winnerId ? "leader" : "follower";
        nodes[id].term = newTerm;
        nodes[id].lastHeartbeatTick = tick;
      }
      logs = pushCapped(logs, `[t=${tick}] ${winnerId} elected Leader (term ${newTerm}) by majority.`, 12);
    }
  }

  // Update lag display
  const activeLeaderId = findLeader(nodes);
  const refVer = activeLeaderId ? nodes[activeLeaderId].version : prev.latestVersion;
  for (const id of NODE_IDS) {
    nodes[id].lag = nodes[id].alive ? Math.max(0, refVer - nodes[id].version) : 0;
  }

  return {
    ...prev,
    tick,
    nodes,
    pending: stillPending,
    lostWrites,
    prevPartition: cfg.partition,
    logs,
  };
}

// Deterministic hash for sharding
function fnv1a(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function assignShard(
  keyIdx: number,
  keyStr: string,
  strategy: ShardStrategy,
  shardCount: number,
  vnodes: Array<{ pos: number; shard: number }>
): number {
  if (strategy === "hash-mod") {
    return fnv1a(keyStr) % shardCount;
  }
  if (strategy === "range") {
    return Math.min(shardCount - 1, Math.floor((keyIdx / 1000) * shardCount));
  }
  // consistent-vnodes
  const pos = fnv1a(keyStr) % 36000;
  for (const v of vnodes) {
    if (pos <= v.pos) return v.shard;
  }
  return vnodes[0]?.shard ?? 0;
}

function buildVnodes(shardCount: number): Array<{ pos: number; shard: number }> {
  const list: Array<{ pos: number; shard: number }> = [];
  for (let s = 0; s < shardCount; s++) {
    for (let v = 0; v < 40; v++) {
      list.push({ pos: fnv1a(`shard-${s}-vn-${v}`) % 36000, shard: s });
    }
  }
  return list.sort((a, b) => a.pos - b.pos);
}

export default function ReplicationSim({ slug }: { slug: string }) {
  const preset = PRESETS[slug] ?? PRESETS.default;
  const initialCfg: Config = useMemo(
    () => ({
      replMode: preset.replMode ?? DEFAULTS.replMode,
      asyncLagTicks: preset.asyncLagTicks ?? DEFAULTS.asyncLagTicks,
      partition: preset.partition ?? DEFAULTS.partition,
      capMode: preset.capMode ?? DEFAULTS.capMode,
      shardStrategy: preset.shardStrategy ?? DEFAULTS.shardStrategy,
      keyPattern: preset.keyPattern ?? DEFAULTS.keyPattern,
      shardCount: preset.shardCount ?? DEFAULTS.shardCount,
      hotKey: preset.hotKey ?? DEFAULTS.hotKey,
    }),
    [preset]
  );

  const [tab, setTab] = useState<TabId>(preset.defaultTab ?? "replication");
  const [cfg, setCfg] = useState<Config>(initialCfg);
  const [running, setRunning] = useState(true);
  const stateRef = useRef<ReplState>(initReplState());
  const [, setTickRender] = useState(0);

  const nodeLabels: Record<NodeId, string> = preset.nodeLabels ?? {
    A: "Node A",
    B: "Node B",
    C: "Node C",
  };

  useInterval(
    () => {
      stateRef.current = advanceRepl(stateRef.current, cfg);
      setTickRender((n) => n + 1);
    },
    500,
    running && tab === "replication"
  );

  const s = stateRef.current;
  const leaderId = findLeader(s.nodes);

  const handleWrite = (targetSide: "primary" | "minority") => {
    const prev = stateRef.current;
    const nodes: Record<NodeId, NodeState> = {
      A: { ...prev.nodes.A },
      B: { ...prev.nodes.B },
      C: { ...prev.nodes.C },
    };
    const nextVer = prev.latestVersion + 1;
    const nextVal = `v${nextVer}`;

    if (targetSide === "minority") {
      const isoId: NodeId = cfg.partition === "isolate-c" ? "C" : leaderId ?? "A";
      if (!nodes[isoId].alive) return;
      if (cfg.capMode === "CP") {
        stateRef.current = {
          ...prev,
          logs: pushCapped(prev.logs, `[t=${prev.tick}] Write rejected on ${isoId}: CP mode (no quorum).`, 12),
        };
        setTickRender((n) => n + 1);
        return;
      }
      nodes[isoId].value = nextVal;
      nodes[isoId].version = nextVer;
      stateRef.current = {
        ...prev,
        nodes,
        latestVersion: nextVer,
        latestValue: nextVal,
        logs: pushCapped(prev.logs, `[t=${prev.tick}] AP minority write "${nextVal}" accepted on ${isoId}.`, 12),
      };
      setTickRender((n) => n + 1);
      return;
    }

    if (!leaderId) {
      stateRef.current = {
        ...prev,
        logs: pushCapped(prev.logs, `[t=${prev.tick}] Write failed: no reachable leader (election pending).`, 12),
      };
      setTickRender((n) => n + 1);
      return;
    }

    const reachableCount = NODE_IDS.filter(
      (id) => nodes[id].alive && canCommunicate(leaderId, id, cfg.partition, leaderId)
    ).length;

    if (cfg.capMode === "CP" && reachableCount < 2) {
      stateRef.current = {
        ...prev,
        logs: pushCapped(
          prev.logs,
          `[t=${prev.tick}] Write rejected on ${leaderId}: CP mode requires majority quorum.`,
          12
        ),
      };
      setTickRender((n) => n + 1);
      return;
    }

    nodes[leaderId].value = nextVal;
    nodes[leaderId].version = nextVer;
    const newPending = [...prev.pending];

    for (const id of NODE_IDS) {
      if (id === leaderId || !nodes[id].alive) continue;
      if (cfg.replMode === "sync" && canCommunicate(leaderId, id, cfg.partition, leaderId)) {
        nodes[id].value = nextVal;
        nodes[id].version = nextVer;
      } else {
        newPending.push({
          target: id,
          value: nextVal,
          version: nextVer,
          term: nodes[leaderId].term,
          deliverTick: prev.tick + cfg.asyncLagTicks,
        });
      }
    }

    stateRef.current = {
      ...prev,
      nodes,
      pending: newPending,
      latestVersion: nextVer,
      latestValue: nextVal,
      logs: pushCapped(
        prev.logs,
        `[t=${prev.tick}] Write "${nextVal}" committed on ${leaderId} (${cfg.replMode}).`,
        12
      ),
    };
    setTickRender((n) => n + 1);
  };

  const handleRead = (id: NodeId) => {
    const prev = stateRef.current;
    const node = prev.nodes[id];
    if (!node.alive) {
      stateRef.current = { ...prev, lastReadNote: `Read ${id}: node is DOWN.` };
      setTickRender((n) => n + 1);
      return;
    }
    const isStale = node.version < prev.latestVersion;
    const note = isStale
      ? `Read ${id}: STALE ("${node.value}", behind latest "${prev.latestValue}" by ${prev.latestVersion - node.version})`
      : `Read ${id}: LATEST ("${node.value}")`;
    stateRef.current = {
      ...prev,
      lastReadNote: note,
      logs: pushCapped(prev.logs, `[t=${prev.tick}] ${note}`, 12),
    };
    setTickRender((n) => n + 1);
  };

  const toggleLeaderLife = () => {
    const prev = stateRef.current;
    const nodes: Record<NodeId, NodeState> = {
      A: { ...prev.nodes.A },
      B: { ...prev.nodes.B },
      C: { ...prev.nodes.C },
    };
    const deadNode = NODE_IDS.find((id) => !nodes[id].alive);
    if (deadNode) {
      nodes[deadNode].alive = true;
      nodes[deadNode].role = "follower";
      nodes[deadNode].lastHeartbeatTick = prev.tick;
      stateRef.current = {
        ...prev,
        nodes,
        logs: pushCapped(prev.logs, `[t=${prev.tick}] ${deadNode} revived as follower.`, 12),
      };
    } else if (leaderId) {
      nodes[leaderId].alive = false;
      nodes[leaderId].role = "follower";
      stateRef.current = {
        ...prev,
        nodes,
        logs: pushCapped(prev.logs, `[t=${prev.tick}] Leader ${leaderId} killed!`, 12),
      };
    }
    setTickRender((n) => n + 1);
  };

  // Sharding static computation
  const shardData = useMemo(() => {
    const N = cfg.shardCount;
    const vnodesN = buildVnodes(N);
    const vnodesNext = buildVnodes(N + 1);
    const counts = new Array<number>(N).fill(0);
    const loads = new Array<number>(N).fill(0);
    let moved = 0;

    for (let i = 0; i < 1000; i++) {
      const keyStr = cfg.keyPattern === "user-ids" ? `user_${fnv1a(String(i)) % 999999}` : `ts_${1700000000 + i}`;
      const sNow = assignShard(i, keyStr, cfg.shardStrategy, N, vnodesN);
      const sNext = assignShard(i, keyStr, cfg.shardStrategy, N + 1, vnodesNext);
      counts[sNow]++;
      if (sNow !== sNext) moved++;

      // Base traffic: if timestamps + range, last 100 keys get 50% of recent writes; else uniform
      let weight = 1;
      if (cfg.keyPattern === "timestamps" && cfg.shardStrategy === "range") {
        weight = i >= 900 ? 9 : 0.1;
      }
      loads[sNow] += weight;
    }

    if (cfg.hotKey) {
      const hotShard = N - 1;
      const totalBase = loads.reduce((a, b) => a + b, 0);
      loads[hotShard] += totalBase * 0.43; // ~30% of total traffic on hot shard
    }

    const totalLoad = loads.reduce((a, b) => a + b, 0) || 1;
    const loadPcts = loads.map((l) => (l / totalLoad) * 100);
    const movedPct = (moved / 1000) * 100;
    const maxLoadPct = Math.max(...loadPcts);
    return { counts, loadPcts, movedPct, maxLoadPct };
  }, [cfg.shardCount, cfg.shardStrategy, cfg.keyPattern, cfg.hotKey]);

  return (
    <SimShell
      title={preset.title}
      description={preset.intro}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-950">
            {(["replication", "sharding"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors ${
                  tab === t
                    ? "bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          {tab === "replication" ? (
            <PlayControls
              running={running}
              onToggle={() => setRunning((r) => !r)}
              onStep={() => {
                stateRef.current = advanceRepl(stateRef.current, cfg);
                setTickRender((n) => n + 1);
              }}
              onReset={() => {
                setCfg(initialCfg);
                stateRef.current = initReplState();
                setTickRender((n) => n + 1);
              }}
            />
          ) : null}
        </div>
      }
      controls={
        tab === "replication" ? (
          <>
            <Select<ReplMode>
              label="Replication mode"
              value={cfg.replMode}
              options={[
                { value: "async", label: "Asynchronous (laggy)" },
                { value: "sync", label: "Synchronous (majority ack)" },
              ]}
              onChange={(replMode) => setCfg((c) => ({ ...c, replMode }))}
            />
            {cfg.replMode === "async" ? (
              <Slider
                label="Async replication lag"
                value={cfg.asyncLagTicks}
                min={0}
                max={10}
                unit=" ticks"
                onChange={(asyncLagTicks) => setCfg((c) => ({ ...c, asyncLagTicks }))}
              />
            ) : null}
            <Select<PartitionMode>
              label="Network partition"
              value={cfg.partition}
              options={[
                { value: "none", label: "None (all connected)" },
                { value: "isolate-c", label: "Isolate C (minority)" },
                { value: "isolate-leader", label: "Isolate current leader" },
              ]}
              onChange={(partition) => setCfg((c) => ({ ...c, partition }))}
            />
            <Select<CapMode>
              label="CAP mode under partition"
              value={cfg.capMode}
              options={[
                { value: "CP", label: "CP (minority rejects writes)" },
                { value: "AP", label: "AP (all accept, LWW on heal)" },
              ]}
              onChange={(capMode) => setCfg((c) => ({ ...c, capMode }))}
            />
            <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
              <button
                type="button"
                onClick={() => handleWrite("primary")}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-700 dark:bg-violet-500 dark:hover:bg-violet-600"
              >
                <Database className="h-3.5 w-3.5" />
                Write to Leader
              </button>
              {cfg.partition !== "none" ? (
                <button
                  type="button"
                  onClick={() => handleWrite("minority")}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                >
                  <GitBranch className="h-3.5 w-3.5" />
                  Write to Isolated Minority
                </button>
              ) : null}
              <button
                type="button"
                onClick={toggleLeaderLife}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
              >
                {NODE_IDS.some((id) => !s.nodes[id].alive) ? (
                  <>
                    <HeartPulse className="h-3.5 w-3.5" /> Revive Dead Node
                  </>
                ) : (
                  <>
                    <ServerCrash className="h-3.5 w-3.5" /> Kill Leader
                  </>
                )}
              </button>
            </div>
          </>
        ) : (
          <>
            <Select<ShardStrategy>
              label="Sharding strategy"
              value={cfg.shardStrategy}
              options={[
                { value: "hash-mod", label: "Hash mod N" },
                { value: "consistent-vnodes", label: "Consistent Hashing (vnodes)" },
                { value: "range", label: "Range Sharding" },
              ]}
              onChange={(shardStrategy) => setCfg((c) => ({ ...c, shardStrategy }))}
            />
            <Select<KeyPattern>
              label="Key pattern (1,000 keys)"
              value={cfg.keyPattern}
              options={[
                { value: "user-ids", label: "Random User IDs" },
                { value: "timestamps", label: "Sequential Timestamps" },
              ]}
              onChange={(keyPattern) => setCfg((c) => ({ ...c, keyPattern }))}
            />
            <Slider
              label="Number of shards (N)"
              value={cfg.shardCount}
              min={2}
              max={10}
              onChange={(shardCount) => setCfg((c) => ({ ...c, shardCount }))}
            />
            <Toggle
              label="Hot-key skew (30% traffic)"
              checked={cfg.hotKey}
              hint="Simulates a celebrity / viral key"
              onChange={(hotKey) => setCfg((c) => ({ ...c, hotKey }))}
            />
          </>
        )
      }
    >
      {tab === "replication" ? (
        <>
          <StatGrid>
            <Stat label="Tick" value={s.tick} />
            <Stat label="Leader" value={leaderId ?? "None"} tone={leaderId ? "good" : "warn"} />
            <Stat label="Latest value" value={s.latestValue} sub={`v${s.latestVersion}`} />
            <Stat label="Lost writes" value={s.lostWrites} tone={s.lostWrites > 0 ? "bad" : "default"} />
          </StatGrid>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {NODE_IDS.map((id) => {
              const n = s.nodes[id];
              const isIsolated =
                cfg.partition === "isolate-c"
                  ? id === "C"
                  : cfg.partition === "isolate-leader"
                    ? id === (leaderId ?? "A")
                    : false;
              const noQuorum =
                cfg.capMode === "CP" &&
                (isIsolated ||
                  NODE_IDS.filter((x) => s.nodes[x].alive && canCommunicate(id, x, cfg.partition, leaderId)).length < 2);

              return (
                <div
                  key={id}
                  className={`rounded-xl border p-3 ${
                    !n.alive
                      ? "border-rose-300 bg-rose-50/50 opacity-70 dark:border-rose-900 dark:bg-rose-950/30"
                      : n.role === "leader"
                        ? "border-violet-300 bg-violet-50/60 dark:border-violet-800 dark:bg-violet-950/30"
                        : "border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/60"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {nodeLabels[id]}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        !n.alive
                          ? "bg-rose-200 text-rose-900 dark:bg-rose-900 dark:text-rose-200"
                          : n.role === "leader"
                            ? "bg-violet-200 text-violet-900 dark:bg-violet-900 dark:text-violet-200"
                            : "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      }`}
                    >
                      {!n.alive ? "DOWN" : n.role}
                    </span>
                  </div>

                  <div className="mt-2 space-y-1 font-mono text-xs text-slate-700 dark:text-slate-300">
                    <div>
                      val: <strong>{n.value}</strong> · term: {n.term}
                    </div>
                    <div>
                      lag: {n.lag} {isIsolated ? "· PARTITIONED" : ""}
                    </div>
                    {noQuorum && n.alive ? (
                      <div className="font-sans text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                        no quorum (CP rejects writes)
                      </div>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRead(id)}
                    className="mt-2.5 w-full rounded-lg border border-slate-300 bg-white py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    Read from {id}
                  </button>
                </div>
              );
            })}
          </div>

          <Callout tone={s.lastReadNote.includes("STALE") ? "warn" : "info"} title="Read & Event Log">
            <div className="mb-1.5 font-medium">{s.lastReadNote}</div>
            <div className="max-h-24 space-y-0.5 overflow-y-auto font-mono text-[11px] opacity-85">
              {[...s.logs].reverse().map((line, i) => (
                <div key={i}>{line}</div>
              ))}
            </div>
          </Callout>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            500 ms per tick. Elections trigger after 3 ticks without a leader heartbeat when a
            majority quorum (2+ nodes) is reachable.
          </p>
        </>
      ) : (
        <>
          <StatGrid>
            <Stat label="Total keys" value="1,000" />
            <Stat label="Shards" value={cfg.shardCount} />
            <Stat
              label="Add a shard (+1)"
              value={`${shardData.movedPct.toFixed(1)}% moved`}
              tone={shardData.movedPct > 50 ? "bad" : "good"}
              sub={
                cfg.shardStrategy === "hash-mod"
                  ? "Hash mod reshuffles most"
                  : cfg.shardStrategy === "consistent-vnodes"
                    ? `~1/(N+1) = ${(100 / (cfg.shardCount + 1)).toFixed(1)}%`
                    : "Range boundary shift"
              }
            />
            <Stat
              label="Hottest shard load"
              value={`${shardData.maxLoadPct.toFixed(1)}%`}
              tone={shardData.maxLoadPct > 45 ? "bad" : "good"}
              sub={`Ideal: ${(100 / cfg.shardCount).toFixed(1)}%`}
            />
          </StatGrid>

          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span>Keys &amp; Traffic Load per Shard</span>
              <span className="inline-flex items-center gap-1 font-normal text-slate-500 dark:text-slate-400">
                <RefreshCw className="h-3 w-3" /> Previewing N={cfg.shardCount} -&gt; {cfg.shardCount + 1}
              </span>
            </div>
            <div className="space-y-2">
              {shardData.counts.map((cnt, idx) => {
                const load = shardData.loadPcts[idx];
                const isHot = load > (100 / cfg.shardCount) * 1.6;
                return (
                  <div key={idx} className="space-y-1">
                    <div className="flex justify-between font-mono text-xs text-slate-700 dark:text-slate-300">
                      <span>Shard {idx}</span>
                      <span>
                        {cnt} keys · {load.toFixed(1)}% load
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isHot ? "bg-rose-500" : "bg-indigo-500"
                        }`}
                        style={{ width: `${Math.min(100, load)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {cfg.keyPattern === "timestamps" && cfg.shardStrategy === "range" ? (
            <Callout tone="bad" title="Sequential timestamp + range sharding hotspot!">
              Sequential timestamps grow monotonically, so 100% of new writes land on the last
              shard while earlier shards sit idle. Hash the key or prefix it with a tenant/bucket
              ID to spread writes.
            </Callout>
          ) : cfg.shardStrategy === "hash-mod" ? (
            <Callout tone="warn" title="Hash mod N resharding cost">
              Adding 1 shard ({cfg.shardCount} -&gt; {cfg.shardCount + 1}) moves{" "}
              {shardData.movedPct.toFixed(1)}% of all keys because `hash % N` changes for nearly
              every key. Switch to Consistent Hashing (vnodes) to keep movement near 1/(N+1).
            </Callout>
          ) : (
            <Callout tone="good" title="Consistent hashing with vnodes">
              Virtual nodes smooth out key counts and limit key movement to ~
              {(100 / (cfg.shardCount + 1)).toFixed(1)}% when adding a shard.{" "}
              {cfg.hotKey ? "However, a single hot key still overloads one shard." : ""}
            </Callout>
          )}

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Static distribution over 1,000 keys. &quot;Add a shard&quot; computes exact key
            relocation from N to N+1.
          </p>
        </>
      )}
    </SimShell>
  );
}
