---
slug: case-doordash-batch-reasoning
number: 413
title: "DoorDash: Moving Slow Reasoning to Batch"
track: "ai-production-case-studies"
summary: >-
  Cutting grocery reorder latency from 16 seconds to 2 seconds by precomputing
  heavy LLM reasoning offline in daily batch jobs.
prerequisites:
  - batch-inference
  - async-job-pipelines
  - skip-the-llm-when-you-can
related:
  - time-to-first-token
  - caching
  - case-airbnb-fine-tuned-small-models
quiz:
  beginner:
    - question: >-
        How did DoorDash cut grocery reorder recommendation latency from ~16
        seconds down to ~2 seconds?
      options:
        - >-
          By moving slow LLM reasoning out of the live user request into an
          offline daily batch job and serving precomputed results at request
          time
        - By disabling TLS encryption
        - By switching from SQL to CSV files
        - By forcing users to wait without a loading spinner
      answer: 0
      explanation: >-
        Precomputing reasoning over stable historical data removes multi-second
        LLM decoding from the synchronous user path entirely.
    - question: >-
        Besides cutting user latency by 8x, what financial benefit does
        offline batch inference often provide?
      options:
        - Providers charge 10x more for batch APIs
        - >-
          Batch APIs often cost ~50% less per token and run on cheaper off-peak
          or higher-utilization compute
        - Batch jobs eliminate all disk storage
        - Batch jobs require zero evaluation
      answer: 1
      explanation: >-
        Batch inference trades immediate interactivity for major cost savings
        and predictable throughput.
    - question: >-
        When does moving LLM reasoning to a daily batch job NOT work?
      options:
        - When user purchase history changes once every few days
        - When results can be keyed by user ID
        - >-
          When the response depends critically on real-time user input typed
          seconds ago (such as an interactive chat question)
        - When offline compute runs overnight
      answer: 2
      explanation: >-
        Precomputation requires predictable inputs or slow-changing state; live
        unpredictable queries still need fast online inference or hybrid
        precompute + thin online reranking.
  intermediate:
    - question: >-
        In a hybrid precompute + real-time architecture, how do you handle live
        inventory changes (e.g., an item went out of stock an hour ago) when
        recommendations were generated overnight?
      options:
        - >-
          Store precomputed ranked candidates + rationales in a fast key-value
          store, then apply a lightweight real-time filter/rerank against live
          inventory at request time
        - Show out-of-stock items anyway
        - Re-run the 16-second LLM call for every user scroll
        - Clear the entire batch table every 5 minutes
      answer: 0
      explanation: >-
        Separating slow semantic reasoning (offline batch) from fast state
        filtering (online DB/Redis check) delivers both freshness and low
        latency.
    - question: >-
        What operational safeguard is needed when running daily batch LLM jobs
        across millions of users?
      options:
        - Never store previous day's outputs
        - Run all millions of prompts sequentially on 1 thread
        - Disable schema validation on batch outputs
        - >-
          Versioned/atomic table swaps (or fallback to yesterday's snapshot) so
          a partial batch failure never leaves users with empty screens
      answer: 3
      explanation: >-
          Treating batch outputs as immutable versioned snapshots ensures failed
          or delayed overnight runs degrade gracefully.
    - question: >-
        Why can moving heavy LLM reasoning offline also improve output quality?
      options:
        - Batch models ignore system prompts
        - Batch jobs automatically double context limits to 10M tokens
        - >-
          Without a tight 2-second user SLA, the batch pipeline can afford
          richer context, verification passes, or stronger reasoning models
        - Online users prefer stale data
      answer: 2
      explanation: >-
        Relaxing the real-time latency budget lets you invest more compute in
        quality offline while serving users in milliseconds.
scenario:
  prompt: >
    Your SaaS app generates a personalized "Weekly Action Plan" card on the home
    dashboard using a reasoning LLM over each user's last 30 days of activity.
    Home-page p95 load time jumped from 400 ms to 11 seconds, and users bounce
    before the card appears.


    Redesign the pipeline to restore sub-second dashboard loads while keeping
    live task-completion status accurate.
  hints:
    - >-
      Separate heavy multi-step reasoning (nightly/periodic batch) from fast
      live state checks (already completed today?).
    - >-
      Include cache-key versioning, stale fallback, and cost-saving delta
      triggers (skip regenerating inactive users).
  answer: >
    1. **Offline Batch Reasoning:** Move the heavy 30-day activity reasoning
    into an asynchronous batch pipeline (triggered nightly or on meaningful
    activity deltas, skipping inactive accounts to save tokens).

    2. **Fast Serving Store + Live Filter:** Write structured candidate actions
    into Redis/Postgres keyed by `(user_id, snapshot_version)`. On dashboard
    load, fetch in `<15 ms` and filter out any items completed since the
    snapshot via a quick live DB query.

    3. **Graceful Staleness:** Only swap the active `snapshot_version` pointer
    after schema validation passes; if a batch run delays, keep serving the
    previous valid snapshot.
tradeoff:
  constraint: >-
    Running complex LLM reasoning synchronously on user-facing pages created 16s
    tail latencies and poor user conversion.
  decision: >-
    Move slow reasoning offline into scheduled/event-driven batch jobs, store
    structured precomputed outputs, and serve them behind a fast online filter.
  tradeoffAccepted: >-
    Outputs reflect data as of the last batch run (bounded staleness), plus
    wasted compute if generated for inactive users without smart scheduling.
  flipCondition: >-
    When answers depend on unpredictable live user prompts or sub-minute state
    changes, use fast compact models, streaming, or pre-warmed prefixes instead.
---

## Beginner

Every engineer eventually hits the same wall with LLMs: **human attention expires after ~2 seconds**, yet multi-step LLM reasoning routinely takes 10–20 seconds. DoorDash's grocery reorder case study shows one of the highest-leverage system design moves in AI engineering: **don't do slow thinking while the user is staring at a spinner**.

**Analogy:** A busy bakery does not grind wheat and bake bread from scratch when a customer walks up to the counter. They bake overnight based on regular demand, then hand you a warm loaf in seconds—checking only what is still in stock on the shelf.

```mermaid
flowchart LR
  subgraph Offline ["Offline Batch Pipeline (Nightly / Triggered)"]
    Hist["User History & Signals"] --> LLM["Heavy LLM Reasoning (Cheap Batch Compute)"]
    LLM --> Validate["Validate Schema & Store Snapshot"]
  end
  subgraph Online ["Online Request (~2s or Less)"]
    User["User Opens App"] --> Read["Fast KV / DB Lookup"]
    Read --> Filter["Filter Live Stock / State"]
    Filter --> User
  end
  Validate --> Read
```

### Why precomputation is a superpower
1. **Huge latency win:** Cut user wait from ~16 seconds to ~2 seconds (mostly network + lightweight live filtering).
2. **Lower token bills:** Batch inference endpoints frequently cost ~50% less, and you can use stronger models offline without busting interactive SLAs.
3. **Predictable failure isolation:** If the LLM provider has an outage at 2 p.m., users still see valid precomputed recommendations.

## Intermediate

### Deciding Between Online, Hybrid, and Batch Inference

| Workload Pattern | Best Execution Mode | Key Design Rule |
| :--- | :--- | :--- |
| **Interactive Q&A on brand-new prompt** | Online streaming | Optimize TTFT, prompt caching, small router models |
| **Personalized lists / digests / reorder feeds** | **Offline batch + live filter** | Precompute heavy reasoning; filter live stock/permissions at read time |
| **High-volume backfills / enrichment** | Pure async batch | Queue + batch API + idempotent checkpoints |

### Avoiding waste in batch LLM pipelines
- **Skip inactive users:** Only recompute users who opened the app recently or whose underlying history changed (`content_hash` / `last_order_at` delta).
- **Atomic snapshot swaps:** Write new recommendations under `snapshot_v2` and flip the pointer only after validation passes so partial job failures never blank out the UI.

### Operational safeguards for overnight LLM batch runs
- **Rate-limit and checkpoint workers:** Batch jobs hitting millions of users must respect upstream provider quotas, checkpoint progress per user partition, and retry idempotently so a worker crash at 70% completion resumes instead of starting from zero.
- **Monitor freshness SLAs and cost per active user:** Alert if snapshot age exceeds your staleness budget (e.g., `> 36h`), and track cache-hit utilization (`recommendations_served / recommendations_computed`) so you do not burn tokens generating cards nobody opens.
- **Keep thin online fallback safe:** If a brand-new user has no batch snapshot yet, serve fast deterministic heuristics immediately rather than blocking page load on a slow synchronous reasoning call.

## Worked Example

An illustrative batch-scheduling filter and online staleness/inventory reconciliation helper:

```ts
interface UserBatchState {
  userId: string;
  daysSinceLastActive: number;
  lastOrderAtMs: number;
  lastComputedAtMs: number;
}

function shouldRecomputeBatch(u: UserBatchState): boolean {
  if (u.daysSinceLastActive > 30) return false; // Skip dormant users to save tokens
  return u.lastOrderAtMs > u.lastComputedAtMs;    // Only recompute if new activity occurred
}

function filterLiveCandidates(
  precomputedIds: string[],
  inStockSet: Set<string>
): string[] {
  return precomputedIds.filter((id) => inStockSet.has(id));
}

console.log(
  shouldRecomputeBatch({
    userId: "u_10",
    daysSinceLastActive: 3,
    lastOrderAtMs: 1766000000000,
    lastComputedAtMs: 1765900000000,
  }),
  filterLiveCandidates(["milk", "eggs", "avocado"], new Set(["milk", "avocado"]))
);
```
