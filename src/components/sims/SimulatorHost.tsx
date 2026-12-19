"use client";

import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import type { SimulatorId } from "@/lib/catalog";

function SimSkeleton() {
  return (
    <div className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900" />
  );
}

const SIMULATORS: Record<SimulatorId, ComponentType<{ slug: string }>> = {
  "retry-timeline": dynamic(() => import("./RetryTimelineSim"), {
    ssr: false,
    loading: SimSkeleton,
  }),
  "request-flow": dynamic(() => import("./RequestFlowSim"), {
    ssr: false,
    loading: SimSkeleton,
  }),
  "rate-limiter": dynamic(() => import("./RateLimiterSim"), {
    ssr: false,
    loading: SimSkeleton,
  }),
  cache: dynamic(() => import("./CacheSim"), {
    ssr: false,
    loading: SimSkeleton,
  }),
  queue: dynamic(() => import("./QueueSim"), {
    ssr: false,
    loading: SimSkeleton,
  }),
  saga: dynamic(() => import("./SagaSim"), {
    ssr: false,
    loading: SimSkeleton,
  }),
  concurrency: dynamic(() => import("./ConcurrencySim"), {
    ssr: false,
    loading: SimSkeleton,
  }),
  latency: dynamic(() => import("./LatencySim"), {
    ssr: false,
    loading: SimSkeleton,
  }),
  deployment: dynamic(() => import("./DeploymentSim"), {
    ssr: false,
    loading: SimSkeleton,
  }),
  replication: dynamic(() => import("./ReplicationSim"), {
    ssr: false,
    loading: SimSkeleton,
  }),
  "token-budget": dynamic(() => import("./TokenBudgetSim"), {
    ssr: false,
    loading: SimSkeleton,
  }),
  "rag-pipeline": dynamic(() => import("./RagPipelineSim"), {
    ssr: false,
    loading: SimSkeleton,
  }),
  "eval-gate": dynamic(() => import("./EvalGateSim"), {
    ssr: false,
    loading: SimSkeleton,
  }),
};

export function SimulatorHost({ id, slug }: { id: SimulatorId; slug: string }) {
  const Sim = SIMULATORS[id];
  return <Sim slug={slug} />;
}
