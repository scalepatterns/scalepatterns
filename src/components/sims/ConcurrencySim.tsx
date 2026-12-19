"use client";

import React, { useMemo, useState } from "react";
import {
  Callout,
  PlayControls,
  Select,
  SimShell,
  Stat,
  StatGrid,
  Toggle,
  useInterval,
} from "./ui";

type Scenario = "lost-update" | "deadlock" | "distributed-lock";
type LostUpdateMode = "none" | "pessimistic" | "optimistic" | "atomic";
type DeadlockMode = "no-ordering" | "consistent-ordering" | "timeout-retry";

interface Config {
  scenario: Scenario;
  lostUpdateMode: LostUpdateMode;
  deadlockMode: DeadlockMode;
  fencingEnabled: boolean;
}

interface Preset extends Partial<Config> {
  title: string;
  intro: string;
}

const DEFAULTS: Config = {
  scenario: "lost-update",
  lostUpdateMode: "none",
  deadlockMode: "no-ordering",
  fencingEnabled: false,
};

const PRESETS: Record<string, Preset> = {
  default: {
    title: "Concurrency Control & Locking",
    intro: "Step through interleaved transactions to see race conditions, deadlocks, and fencing tokens.",
  },
  "race-conditions": {
    title: "Race Conditions (Lost Update)",
    intro: "Two concurrent transactions read balance=100 and apply +50 and +30. Without locking, T2 overwrites T1's update.",
    scenario: "lost-update",
    lostUpdateMode: "none",
  },
  "thread-safety": {
    title: "Thread Safety & Atomic Updates",
    intro: "Compare unsynchronized read-modify-write against atomic updates and locking.",
    scenario: "lost-update",
    lostUpdateMode: "none",
  },
  "optimistic-locking": {
    title: "Optimistic Locking (Version Check)",
    intro: "Readers do not lock rows. Instead, UPDATE checks WHERE version = expected and retries on 0 rows affected.",
    scenario: "lost-update",
    lostUpdateMode: "optimistic",
  },
  "pessimistic-locking": {
    title: "Pessimistic Locking (SELECT FOR UPDATE)",
    intro: "T1 acquires an exclusive row lock first; T2 blocks until T1 commits and then reads the fresh balance.",
    scenario: "lost-update",
    lostUpdateMode: "pessimistic",
  },
  deadlocks: {
    title: "Deadlocks & Lock Ordering",
    intro: "Acquiring locks in opposite order creates a cycle. Consistent lock ordering or lock timeouts prevent/recover from deadlocks.",
    scenario: "deadlock",
    deadlockMode: "no-ordering",
  },
  "distributed-locks": {
    title: "Distributed Locks & Fencing Tokens",
    intro: "A long GC pause can outlive a lock lease. Fencing tokens let storage reject stale writes from expired holders.",
    scenario: "distributed-lock",
    fencingEnabled: false,
  },
};

export interface TimelineStep {
  t1?: string;
  t2?: string;
  state: string;
  note?: string;
  kind: "ok" | "bad" | "wait";
}

interface ScenarioOutput {
  steps: TimelineStep[];
  expected: string;
  actual: string;
  passed: boolean;
  verdictTitle: string;
  verdictDetail: string;
}

function generateScenario(cfg: Config): ScenarioOutput {
  if (cfg.scenario === "lost-update") {
    if (cfg.lostUpdateMode === "none") {
      return {
        expected: "180",
        actual: "130",
        passed: false,
        verdictTitle: "Lost Update! Expected 180, got 130",
        verdictDetail:
          "T2 read stale balance (100) before T1 committed and overwrote T1's +50 deposit.",
        steps: [
          { t1: "BEGIN;", state: "balance = 100", kind: "ok" },
          { t1: "SELECT balance FROM acct WHERE id=1; -- 100", state: "balance = 100", kind: "ok" },
          {
            t2: "BEGIN; SELECT balance FROM acct WHERE id=1; -- 100",
            state: "balance = 100",
            note: "T2 reads stale 100",
            kind: "wait",
          },
          {
            t1: "UPDATE acct SET balance = 100 + 50 WHERE id=1; COMMIT;",
            state: "balance = 150",
            kind: "ok",
          },
          {
            t2: "UPDATE acct SET balance = 100 + 30 WHERE id=1; COMMIT;",
            state: "balance = 130 (T1 +50 LOST!)",
            note: "T2 overwrites 150 with 130",
            kind: "bad",
          },
        ],
      };
    }

    if (cfg.lostUpdateMode === "pessimistic") {
      return {
        expected: "180",
        actual: "180",
        passed: true,
        verdictTitle: "Correct: 180 (Pessimistic FOR UPDATE)",
        verdictDetail:
          "T2 blocked on the row lock until T1 committed, so T2 read 150 and wrote 180.",
        steps: [
          {
            t1: "BEGIN; SELECT balance FROM acct WHERE id=1 FOR UPDATE;",
            state: "balance = 100 | Lock: T1",
            note: "T1 holds exclusive row lock",
            kind: "ok",
          },
          {
            t2: "BEGIN; SELECT balance FROM acct WHERE id=1 FOR UPDATE;",
            state: "balance = 100 | Lock: T1 (T2 waiting)",
            note: "T2 blocks waiting for T1's lock",
            kind: "wait",
          },
          {
            t1: "UPDATE acct SET balance = 150 WHERE id=1; COMMIT;",
            state: "balance = 150 | Lock: free",
            note: "T1 commits & releases lock",
            kind: "ok",
          },
          {
            t2: "-- Lock acquired! Reads balance = 150",
            state: "balance = 150 | Lock: T2",
            kind: "ok",
          },
          {
            t2: "UPDATE acct SET balance = 180 WHERE id=1; COMMIT;",
            state: "balance = 180",
            kind: "ok",
          },
        ],
      };
    }

    if (cfg.lostUpdateMode === "optimistic") {
      return {
        expected: "180",
        actual: "180",
        passed: true,
        verdictTitle: "Correct: 180 (Optimistic CAS + Retry)",
        verdictDetail:
          "T2's first update matched 0 rows because version changed from 1 to 2. T2 retried with fresh state.",
        steps: [
          {
            t1: "SELECT balance, version FROM acct WHERE id=1; -- (100, v1)",
            state: "balance = 100, v = 1",
            kind: "ok",
          },
          {
            t2: "SELECT balance, version FROM acct WHERE id=1; -- (100, v1)",
            state: "balance = 100, v = 1",
            kind: "ok",
          },
          {
            t1: "UPDATE acct SET balance=150, version=2 WHERE id=1 AND version=1; -- 1 row",
            state: "balance = 150, v = 2",
            note: "T1 wins CAS",
            kind: "ok",
          },
          {
            t2: "UPDATE acct SET balance=130, version=2 WHERE id=1 AND version=1; -- 0 rows!",
            state: "balance = 150, v = 2",
            note: "Conflict detected; T2 retries",
            kind: "wait",
          },
          {
            t2: "RETRY: SELECT -> (150, v2); UPDATE SET balance=180, version=3 WHERE version=2; -- 1 row",
            state: "balance = 180, v = 3",
            kind: "ok",
          },
        ],
      };
    }

    return {
      expected: "180",
      actual: "180",
      passed: true,
      verdictTitle: "Correct: 180 (Atomic Increment)",
      verdictDetail:
        "Relative updates (balance = balance + delta) execute atomically inside the database engine without stale reads.",
      steps: [
        { t1: "BEGIN;", t2: "BEGIN;", state: "balance = 100", kind: "ok" },
        {
          t1: "UPDATE acct SET balance = balance + 50 WHERE id=1; COMMIT;",
          state: "balance = 150",
          kind: "ok",
        },
        {
          t2: "UPDATE acct SET balance = balance + 30 WHERE id=1; COMMIT;",
          state: "balance = 180",
          note: "DB serializes row writes",
          kind: "ok",
        },
      ],
    };
  }

  if (cfg.scenario === "deadlock") {
    if (cfg.deadlockMode === "no-ordering") {
      return {
        expected: "Both commit",
        actual: "T2 aborted (deadlock)",
        passed: false,
        verdictTitle: "Deadlock Detected! T2 Aborted",
        verdictDetail:
          "T1 held Row A waiting for Row B while T2 held Row B waiting for Row A. The DB killed T2 to break the cycle.",
        steps: [
          { t1: "LOCK Row A (FOR UPDATE)", state: "A: T1 | B: free", kind: "ok" },
          { t2: "LOCK Row B (FOR UPDATE)", state: "A: T1 | B: T2", kind: "ok" },
          {
            t1: "WAIT Row B ...",
            state: "A: T1 | B: T2 | T1->B",
            note: "T1 blocks on B",
            kind: "wait",
          },
          {
            t2: "WAIT Row A ... -> CYCLE!",
            state: "DEADLOCK: T1->B->T2->A",
            note: "Wait-for graph has a cycle",
            kind: "bad",
          },
          {
            t1: "Acquires B, COMMIT;",
            t2: "ERROR: deadlock detected (ROLLBACK)",
            state: "A: free | B: free (T2 aborted)",
            kind: "bad",
          },
        ],
      };
    }

    if (cfg.deadlockMode === "consistent-ordering") {
      return {
        expected: "Both commit",
        actual: "Both commit",
        passed: true,
        verdictTitle: "Deadlock Prevented (Consistent Lock Order)",
        verdictDetail:
          "Both transactions lock Row A before Row B, making a cycle in the wait-for graph impossible.",
        steps: [
          { t1: "LOCK Row A (FOR UPDATE)", state: "A: T1 | B: free", kind: "ok" },
          {
            t2: "WAIT Row A ...",
            state: "A: T1 | B: free | T2->A",
            note: "T2 also requests A first",
            kind: "wait",
          },
          { t1: "LOCK Row B; UPDATE A, B; COMMIT;", state: "A: free | B: free", kind: "ok" },
          { t2: "LOCK Row A; LOCK Row B; COMMIT;", state: "Both committed", kind: "ok" },
        ],
      };
    }

    return {
      expected: "Both commit",
      actual: "Both commit (after retry)",
      passed: true,
      verdictTitle: "Recovered via Lock Timeout + Retry",
      verdictDetail:
        "T2 hit lock_timeout, rolled back to release Row B, let T1 finish, and succeeded on retry.",
      steps: [
        { t1: "LOCK Row A", t2: "LOCK Row B", state: "A: T1 | B: T2", kind: "ok" },
        { t1: "WAIT Row B", t2: "WAIT Row A (timeout=200ms)", state: "Mutual wait", kind: "wait" },
        {
          t2: "lock_timeout! ROLLBACK (releases B)",
          state: "A: T1 | B: free",
          note: "Cycle broken by timeout",
          kind: "wait",
        },
        { t1: "LOCK Row B; COMMIT;", state: "A: free | B: free", kind: "ok" },
        { t2: "RETRY: LOCK Row A, Row B; COMMIT;", state: "Both committed", kind: "ok" },
      ],
    };
  }

  // distributed-lock with GC pause
  if (!cfg.fencingEnabled) {
    return {
      expected: "Latest holder (T2) wins",
      actual: "Stale T1 overwrote T2",
      passed: false,
      verdictTitle: "Split-Brain Stale Write! (No Fencing)",
      verdictDetail:
        "T1's lease expired during an 8s GC pause. T2 acquired the lock and wrote, then T1 woke up and corrupted storage.",
      steps: [
        {
          t1: "acquireLock('doc') -> OK (lease=5s, token=33)",
          state: "Lock: T1 | Storage: empty",
          kind: "ok",
        },
        {
          t1: "-- 8s GC PAUSE (lease expires at 5s!) --",
          state: "Lock: EXPIRED | Storage: empty",
          note: "T1 is frozen",
          kind: "wait",
        },
        {
          t2: "acquireLock('doc') -> OK (lease=5s, token=34)",
          state: "Lock: T2 (34) | Storage: empty",
          kind: "ok",
        },
        {
          t2: "PUT /storage val='T2' (no token check)",
          state: "Storage: val='T2'",
          kind: "ok",
        },
        {
          t1: "Wakes up! PUT /storage val='T1' (stale!)",
          state: "Storage: val='T1' (CORRUPTED)",
          note: "Stale write by expired token 33!",
          kind: "bad",
        },
      ],
    };
  }

  return {
    expected: "Latest holder (T2) wins",
    actual: "Storage kept T2, rejected T1",
    passed: true,
    verdictTitle: "Protected by Fencing Tokens (33 < 34)",
    verdictDetail:
      "Storage tracks maxSeenToken=34 from T2 and rejects T1's stale write carrying fencing token 33.",
    steps: [
      {
        t1: "acquireLock('doc') -> OK (token=33)",
        state: "Lock: T1 (33) | maxToken: 0",
        kind: "ok",
      },
      {
        t1: "-- 8s GC PAUSE (lease expires!) --",
        state: "Lock: EXPIRED | maxToken: 0",
        kind: "wait",
      },
      {
        t2: "acquireLock('doc') -> OK (token=34)",
        state: "Lock: T2 (34) | maxToken: 0",
        kind: "ok",
      },
      {
        t2: "PUT /storage val='T2', token=34 -> 200 OK",
        state: "Storage: val='T2' | maxToken: 34",
        kind: "ok",
      },
      {
        t1: "Wakes up! PUT /storage val='T1', token=33 -> 409 REJECTED",
        state: "Storage: val='T2' | maxToken: 34",
        note: "33 < 34: stale write rejected!",
        kind: "ok",
      },
    ],
  };
}

const KIND_BORDER: Record<TimelineStep["kind"], string> = {
  ok: "border-emerald-200 bg-emerald-50/50 dark:border-emerald-900/50 dark:bg-emerald-950/30",
  wait: "border-amber-200 bg-amber-50/50 dark:border-amber-900/50 dark:bg-amber-950/30",
  bad: "border-rose-200 bg-rose-50/60 dark:border-rose-900/60 dark:bg-rose-950/40",
};

export default function ConcurrencySim({ slug }: { slug: string }) {
  const preset = PRESETS[slug] ?? PRESETS.default;

  const initialCfg: Config = useMemo(
    () => ({
      scenario: preset.scenario ?? DEFAULTS.scenario,
      lostUpdateMode: preset.lostUpdateMode ?? DEFAULTS.lostUpdateMode,
      deadlockMode: preset.deadlockMode ?? DEFAULTS.deadlockMode,
      fencingEnabled: preset.fencingEnabled ?? DEFAULTS.fencingEnabled,
    }),
    [preset]
  );

  const [cfg, setCfg] = useState<Config>(initialCfg);
  const [stepIdx, setStepIdx] = useState(0);
  const [autoPlay, setAutoPlay] = useState(false);

  const output = useMemo(() => generateScenario(cfg), [cfg]);
  const clampedIdx = Math.min(stepIdx, output.steps.length - 1);
  const visibleSteps = output.steps.slice(0, clampedIdx + 1);
  const currentStep = output.steps[clampedIdx];
  const atEnd = clampedIdx >= output.steps.length - 1;

  useInterval(
    () => {
      setStepIdx((i) => {
        if (i >= output.steps.length - 1) {
          setAutoPlay(false);
          return i;
        }
        return i + 1;
      });
    },
    1000,
    autoPlay
  );

  const updateCfg = (patch: Partial<Config>) => {
    setCfg((c) => ({ ...c, ...patch }));
    setStepIdx(0);
    setAutoPlay(false);
  };

  const reset = () => {
    setCfg(initialCfg);
    setStepIdx(0);
    setAutoPlay(false);
  };

  return (
    <SimShell
      title={preset.title}
      description={preset.intro}
      actions={
        <PlayControls
          running={autoPlay}
          onToggle={() => {
            if (atEnd) setStepIdx(0);
            setAutoPlay((r) => !r);
          }}
          onStep={() => {
            setAutoPlay(false);
            setStepIdx((i) => Math.min(output.steps.length - 1, i + 1));
          }}
          onReset={reset}
        />
      }
      controls={
        <>
          <Select<Scenario>
            label="Scenario"
            value={cfg.scenario}
            options={[
              { value: "lost-update", label: "Lost update (balance 100, +50 & +30)" },
              { value: "deadlock", label: "Deadlock (Row A & Row B)" },
              { value: "distributed-lock", label: "Distributed lock + GC pause" },
            ]}
            onChange={(scenario) => updateCfg({ scenario })}
          />

          {cfg.scenario === "lost-update" ? (
            <Select<LostUpdateMode>
              label="Concurrency control"
              value={cfg.lostUpdateMode}
              options={[
                { value: "none", label: "None (unsynchronized)" },
                { value: "pessimistic", label: "Pessimistic (SELECT FOR UPDATE)" },
                { value: "optimistic", label: "Optimistic (version check)" },
                { value: "atomic", label: "Atomic update (balance + delta)" },
              ]}
              onChange={(lostUpdateMode) => updateCfg({ lostUpdateMode })}
            />
          ) : null}

          {cfg.scenario === "deadlock" ? (
            <Select<DeadlockMode>
              label="Lock strategy"
              value={cfg.deadlockMode}
              options={[
                { value: "no-ordering", label: "No ordering (A->B vs B->A)" },
                { value: "consistent-ordering", label: "Consistent ordering (always A->B)" },
                { value: "timeout-retry", label: "Lock timeout + retry" },
              ]}
              onChange={(deadlockMode) => updateCfg({ deadlockMode })}
            />
          ) : null}

          {cfg.scenario === "distributed-lock" ? (
            <Toggle
              label="Fencing tokens"
              checked={cfg.fencingEnabled}
              hint="Storage rejects writes with stale monotonic token"
              onChange={(fencingEnabled) => updateCfg({ fencingEnabled })}
            />
          ) : null}
        </>
      }
    >
      <StatGrid cols={3}>
        <Stat label="Timeline step" value={`${clampedIdx + 1} / ${output.steps.length}`} />
        <Stat label="Expected outcome" value={output.expected} />
        <Stat
          label={atEnd ? "Actual outcome" : "Current state"}
          value={atEnd ? output.actual : currentStep.state}
          tone={atEnd ? (output.passed ? "good" : "bad") : "default"}
        />
      </StatGrid>

      <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
        <div className="grid grid-cols-[1fr_1fr_180px] border-b border-slate-200 bg-slate-100/80 px-3 py-2 text-[11px] font-semibold text-slate-600 uppercase dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
          <div>Worker / Tx 1 (T1)</div>
          <div>Worker / Tx 2 (T2)</div>
          <div>Shared State</div>
        </div>
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {visibleSteps.map((st, idx) => (
            <div
              key={idx}
              className={`grid grid-cols-1 gap-2 px-3 py-2.5 text-xs sm:grid-cols-[1fr_1fr_180px] ${KIND_BORDER[st.kind]}`}
            >
              <div className="font-mono text-slate-800 dark:text-slate-200">
                {st.t1 ? (
                  <span>
                    <span className="mr-1.5 text-slate-400">{idx + 1}.</span>
                    {st.t1}
                  </span>
                ) : (
                  <span className="text-slate-400">—</span>
                )}
              </div>
              <div className="font-mono text-slate-800 dark:text-slate-200">
                {st.t2 ? (
                  <span>
                    <span className="mr-1.5 text-slate-400">{idx + 1}.</span>
                    {st.t2}
                  </span>
                ) : (
                  <span className="text-slate-400">—</span>
                )}
              </div>
              <div>
                <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {st.state}
                </div>
                {st.note ? (
                  <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                    {st.note}
                  </div>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </div>

      {atEnd ? (
        <Callout tone={output.passed ? "good" : "bad"} title={output.verdictTitle}>
          {output.verdictDetail}
        </Callout>
      ) : (
        <Callout tone="info" title="Step through the interleaving">
          Click Step or Play to advance through the concurrent execution and observe the final
          consistency verdict.
        </Callout>
      )}

      <p className="text-xs text-slate-500 dark:text-slate-400">
        Each row represents a discrete point in logical time across T1, T2, and shared storage.
      </p>
    </SimShell>
  );
}
