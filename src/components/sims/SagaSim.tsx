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

type Mode = "orchestrated-saga" | "2pc";
type ServiceName = "Inventory" | "Payment" | "Shipping" | "Notification";
type FailStep = "none" | ServiceName;
type ServiceStatus =
  | "idle"
  | "prepared-locked"
  | "committed"
  | "compensated"
  | "aborted"
  | "failed"
  | "blocked-locked";

interface Config {
  mode: Mode;
  failAt: FailStep;
  coordCrashAfterPrepare: boolean;
  networkTimeoutRetry: boolean;
  idempotencyKey: boolean;
}

interface Preset extends Partial<Config> {
  title: string;
  intro: string;
}

const SERVICES: ServiceName[] = ["Inventory", "Payment", "Shipping", "Notification"];

const ACTION_LABELS: Record<ServiceName, { forward: string; compensate: string }> = {
  Inventory: { forward: "Reserve stock", compensate: "Release stock" },
  Payment: { forward: "Charge $49.00", compensate: "Refund $49.00" },
  Shipping: { forward: "Create shipment", compensate: "Cancel shipment" },
  Notification: { forward: "Send confirmation", compensate: "Send cancellation" },
};

const DEFAULTS: Config = {
  mode: "orchestrated-saga",
  failAt: "Shipping",
  coordCrashAfterPrepare: false,
  networkTimeoutRetry: false,
  idempotencyKey: true,
};

const PRESETS: Record<string, Preset> = {
  default: {
    title: "Distributed Transactions & Sagas",
    intro: "Step through an order workflow across 4 services to compare 2PC locking against Saga compensations.",
  },
  "saga-pattern": {
    title: "Orchestrated Saga Pattern",
    intro: "Each service commits locally. On failure, the orchestrator runs compensating actions in reverse order.",
    mode: "orchestrated-saga",
    failAt: "Shipping",
  },
  "distributed-transactions": {
    title: "Two-Phase Commit (2PC) vs Saga",
    intro: "2PC holds locks across all participants during prepare. If the coordinator crashes after prepare, participants stay blocked.",
    mode: "2pc",
    failAt: "none",
    coordCrashAfterPrepare: true,
  },
  idempotency: {
    title: "Idempotency Keys & Safe Retries",
    intro: "When a network timeout triggers a retry, an idempotency key prevents duplicate charges in the payment ledger.",
    mode: "orchestrated-saga",
    failAt: "none",
    networkTimeoutRetry: true,
    idempotencyKey: false,
  },
};

interface StepSnapshot {
  statuses: Record<ServiceName, ServiceStatus>;
  event: string;
  tone: "info" | "good" | "warn" | "bad";
  coordinatorState: string;
  done: boolean;
}

function buildSteps(cfg: Config): StepSnapshot[] {
  const initialStatuses: Record<ServiceName, ServiceStatus> = {
    Inventory: "idle",
    Payment: "idle",
    Shipping: "idle",
    Notification: "idle",
  };

  const steps: StepSnapshot[] = [
    {
      statuses: { ...initialStatuses },
      event: `Order #1042 started in ${cfg.mode === "2pc" ? "Two-Phase Commit (2PC)" : "Orchestrated Saga"} mode.`,
      tone: "info",
      coordinatorState: "Ready",
      done: false,
    },
  ];

  let cur = { ...initialStatuses };

  if (cfg.mode === "2pc") {
    let abortedAt: ServiceName | null = null;
    for (const svc of SERVICES) {
      if (cfg.failAt === svc) {
        cur = { ...cur, [svc]: "failed" };
        abortedAt = svc;
        steps.push({
          statuses: { ...cur },
          event: `Phase 1 (Prepare): ${svc} votes ABORT!`,
          tone: "bad",
          coordinatorState: "Phase 1: Prepare failed",
          done: false,
        });
        break;
      }
      cur = { ...cur, [svc]: "prepared-locked" };
      steps.push({
        statuses: { ...cur },
        event: `Phase 1 (Prepare): ${svc} votes YES and holds row locks.`,
        tone: "warn",
        coordinatorState: "Phase 1: Preparing",
        done: false,
      });
    }

    if (abortedAt) {
      for (const svc of SERVICES) {
        if (cur[svc] === "prepared-locked" || cur[svc] === "failed") {
          cur = { ...cur, [svc]: "aborted" };
        }
      }
      steps.push({
        statuses: { ...cur },
        event: `Phase 2 (Rollback): Coordinator sends ABORT to all participants; locks released.`,
        tone: "warn",
        coordinatorState: "Aborted cleanly",
        done: true,
      });
      return steps;
    }

    if (cfg.coordCrashAfterPrepare) {
      for (const svc of SERVICES) {
        cur = { ...cur, [svc]: "blocked-locked" };
      }
      steps.push({
        statuses: { ...cur },
        event: `Coordinator CRASHED after Phase 1! All 4 participants remain BLOCKED holding locks until manual recovery.`,
        tone: "bad",
        coordinatorState: "CRASHED (indeterminate)",
        done: true,
      });
      return steps;
    }

    for (const svc of SERVICES) {
      cur = { ...cur, [svc]: "committed" };
      steps.push({
        statuses: { ...cur },
        event: `Phase 2 (Commit): ${svc} commits (${ACTION_LABELS[svc].forward}) and releases locks.`,
        tone: "good",
        coordinatorState: "Phase 2: Committing",
        done: false,
      });
    }

    steps.push({
      statuses: { ...cur },
      event: `2PC transaction committed atomically across all services.`,
      tone: "good",
      coordinatorState: "Committed",
      done: true,
    });
    return steps;
  }

  // Orchestrated Saga
  const completed: ServiceName[] = [];
  let failedSvc: ServiceName | null = null;

  for (const svc of SERVICES) {
    if (cfg.failAt === svc) {
      cur = { ...cur, [svc]: "failed" };
      failedSvc = svc;
      steps.push({
        statuses: { ...cur },
        event: `${svc} failed during "${ACTION_LABELS[svc].forward}"! Starting reverse compensation.`,
        tone: "bad",
        coordinatorState: "Compensating",
        done: false,
      });
      break;
    }

    cur = { ...cur, [svc]: "committed" };
    completed.push(svc);
    steps.push({
      statuses: { ...cur },
      event: `${svc} committed local tx: ${ACTION_LABELS[svc].forward}.`,
      tone: "good",
      coordinatorState: "Forward execution",
      done: false,
    });
  }

  if (failedSvc) {
    for (let i = completed.length - 1; i >= 0; i--) {
      const svc = completed[i];
      cur = { ...cur, [svc]: "compensated" };
      steps.push({
        statuses: { ...cur },
        event: `Compensating ${svc}: ${ACTION_LABELS[svc].compensate}.`,
        tone: "warn",
        coordinatorState: "Compensating",
        done: false,
      });
    }
    steps.push({
      statuses: { ...cur },
      event: `Saga rolled back via compensating transactions. No cross-service locks were held.`,
      tone: "warn",
      coordinatorState: "Compensated",
      done: true,
    });
    return steps;
  }

  steps.push({
    statuses: { ...cur },
    event: `Saga completed successfully across all 4 services.`,
    tone: "good",
    coordinatorState: "Completed",
    done: true,
  });
  return steps;
}

const BADGE_STYLE: Record<ServiceStatus, string> = {
  idle: "border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
  "prepared-locked":
    "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  committed:
    "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  compensated:
    "border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300",
  aborted:
    "border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
  failed:
    "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300",
  "blocked-locked":
    "border-rose-400 bg-rose-100 text-rose-900 dark:border-rose-700 dark:bg-rose-950 dark:text-rose-200",
};

export default function SagaSim({ slug }: { slug: string }) {
  const preset = PRESETS[slug] ?? PRESETS.default;

  const initialCfg: Config = useMemo(
    () => ({
      mode: preset.mode ?? DEFAULTS.mode,
      failAt: preset.failAt ?? DEFAULTS.failAt,
      coordCrashAfterPrepare: preset.coordCrashAfterPrepare ?? DEFAULTS.coordCrashAfterPrepare,
      networkTimeoutRetry: preset.networkTimeoutRetry ?? DEFAULTS.networkTimeoutRetry,
      idempotencyKey: preset.idempotencyKey ?? DEFAULTS.idempotencyKey,
    }),
    [preset]
  );

  const [cfg, setCfg] = useState<Config>(initialCfg);
  const [stepIdx, setStepIdx] = useState(0);
  const [autoPlay, setAutoPlay] = useState(false);

  const steps = useMemo(() => buildSteps(cfg), [cfg]);
  const clampedIdx = Math.min(stepIdx, steps.length - 1);
  const current = steps[clampedIdx];
  const logSlice = steps.slice(0, clampedIdx + 1);

  useInterval(
    () => {
      setStepIdx((idx) => {
        if (idx >= steps.length - 1) {
          setAutoPlay(false);
          return idx;
        }
        return idx + 1;
      });
    },
    900,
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

  const paymentAttempted =
    current.statuses.Payment === "committed" ||
    current.statuses.Payment === "compensated" ||
    current.statuses.Payment === "prepared-locked" ||
    current.statuses.Payment === "blocked-locked";

  const doubleCharged =
    paymentAttempted && cfg.networkTimeoutRetry && !cfg.idempotencyKey;
  const totalCharged = !paymentAttempted
    ? "$0.00"
    : current.statuses.Payment === "compensated"
      ? "$0.00 (refunded)"
      : doubleCharged
        ? "$98.00 (2x!)"
        : "$49.00";

  return (
    <SimShell
      title={preset.title}
      description={preset.intro}
      actions={
        <PlayControls
          running={autoPlay}
          onToggle={() => {
            if (clampedIdx >= steps.length - 1) setStepIdx(0);
            setAutoPlay((r) => !r);
          }}
          onStep={() => {
            setAutoPlay(false);
            setStepIdx((i) => Math.min(steps.length - 1, i + 1));
          }}
          onReset={reset}
        />
      }
      controls={
        <>
          <Select<Mode>
            label="Coordination protocol"
            value={cfg.mode}
            options={[
              { value: "orchestrated-saga", label: "Orchestrated Saga" },
              { value: "2pc", label: "Two-Phase Commit (2PC)" },
            ]}
            onChange={(mode) => updateCfg({ mode })}
          />
          <Select<FailStep>
            label="Inject failure at step"
            value={cfg.failAt}
            options={[
              { value: "none", label: "None (happy path)" },
              { value: "Inventory", label: "Inventory" },
              { value: "Payment", label: "Payment" },
              { value: "Shipping", label: "Shipping" },
              { value: "Notification", label: "Notification" },
            ]}
            onChange={(failAt) => updateCfg({ failAt })}
          />
          {cfg.mode === "2pc" ? (
            <Toggle
              label="Coordinator crashes after prepare"
              checked={cfg.coordCrashAfterPrepare}
              hint="Simulates coordinator outage between Phase 1 & 2"
              onChange={(coordCrashAfterPrepare) => updateCfg({ coordCrashAfterPrepare })}
            />
          ) : null}

          <div className="space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800">
            <div className="text-[11px] font-semibold text-slate-600 uppercase dark:text-slate-400">
              Idempotency Controls
            </div>
            <Toggle
              label="Network timeout causes retry"
              checked={cfg.networkTimeoutRetry}
              hint="Client retries Payment call after response timeout"
              onChange={(networkTimeoutRetry) => setCfg((c) => ({ ...c, networkTimeoutRetry }))}
            />
            <Toggle
              label="Idempotency key"
              checked={cfg.idempotencyKey}
              hint="Sends Idempotency-Key: idem_order_1042"
              onChange={(idempotencyKey) => setCfg((c) => ({ ...c, idempotencyKey }))}
            />
          </div>
        </>
      }
    >
      <StatGrid cols={3}>
        <Stat
          label="Step"
          value={`${clampedIdx + 1} / ${steps.length}`}
          sub={current.coordinatorState}
        />
        <Stat
          label="Protocol"
          value={cfg.mode === "2pc" ? "2PC" : "Saga"}
          sub={cfg.mode === "2pc" ? "Blocking locks" : "Eventual / Compensating"}
        />
        <Stat
          label="Payment Ledger"
          value={totalCharged}
          tone={doubleCharged ? "bad" : paymentAttempted ? "good" : "default"}
          sub={cfg.idempotencyKey ? "Key: idem_order_1042" : "No idempotency key"}
        />
      </StatGrid>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {SERVICES.map((svc, i) => {
          const st = current.statuses[svc];
          return (
            <div
              key={svc}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50"
            >
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {i + 1}. {svc}
              </div>
              <div className="mt-1 text-xs font-semibold text-slate-800 dark:text-slate-200">
                {ACTION_LABELS[svc].forward}
              </div>
              <span
                className={`mt-2 inline-block rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium ${BADGE_STYLE[st]}`}
              >
                {st}
              </span>
            </div>
          );
        })}
      </div>

      <Callout tone={current.tone} title={current.coordinatorState}>
        {current.event}
      </Callout>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-950/50">
          <div className="mb-2 text-xs font-semibold text-slate-700 uppercase dark:text-slate-300">
            Execution Event Log
          </div>
          <ol className="max-h-44 space-y-1.5 overflow-y-auto text-xs">
            {logSlice.map((entry, idx) => (
              <li
                key={idx}
                className="flex gap-2 rounded-md px-2 py-1 text-slate-700 odd:bg-white/70 dark:text-slate-300 dark:odd:bg-slate-900/50"
              >
                <span className="font-mono text-slate-400">{idx + 1}.</span>
                <span>{entry.event}</span>
              </li>
            ))}
          </ol>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-950/50">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700 uppercase dark:text-slate-300">
              Payment Service Ledger
            </span>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {cfg.idempotencyKey ? "Deduplication ON" : "Deduplication OFF"}
            </span>
          </div>
          {!paymentAttempted ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Advance to the Payment step to observe charge and retry behavior.
            </p>
          ) : (
            <div className="space-y-1.5 font-mono text-xs">
              <div className="flex items-center justify-between rounded-md bg-white px-2.5 py-1.5 dark:bg-slate-900">
                <span>POST /charges ($49.00)</span>
                <span className="text-emerald-600 dark:text-emerald-400">201 Created</span>
              </div>
              {cfg.networkTimeoutRetry ? (
                <div className="flex items-center justify-between rounded-md bg-white px-2.5 py-1.5 dark:bg-slate-900">
                  <span>RETRY /charges ($49.00)</span>
                  {cfg.idempotencyKey ? (
                    <span className="text-sky-600 dark:text-sky-400">200 Cached (no-op)</span>
                  ) : (
                    <span className="text-rose-600 dark:text-rose-400">201 DOUBLE CHARGE!</span>
                  )}
                </div>
              ) : null}
              {current.statuses.Payment === "compensated" ? (
                <div className="flex items-center justify-between rounded-md bg-white px-2.5 py-1.5 dark:bg-slate-900">
                  <span>POST /refunds ($49.00)</span>
                  <span className="text-amber-600 dark:text-amber-400">Compensated</span>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400">
        Step through or auto-play. Compare how 2PC holds locks across services while Sagas release
        resources immediately and compensate in reverse on failure.
      </p>
    </SimShell>
  );
}
