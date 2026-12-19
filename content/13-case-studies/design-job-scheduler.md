---
slug: design-job-scheduler
number: 381
title: Design a Distributed Job Scheduler
track: interview-case-studies
summary: >-
  Durable delayed and cron job execution using partitioned timing wheels,
  fencing tokens, worker heartbeats/leases, and idempotent retries.
prerequisites:
  - cron-jobs
  - distributed-locks
related:
  - leader-election
  - message-queues
  - dead-letter-queues
  - idempotency
verifiedAt: "2026-12-04"
sources:
  - title: "PostgreSQL Explicit Locking"
    org: "PostgreSQL"
    url: "https://www.postgresql.org/docs/current/explicit-locking.html"
    type: "official-doc"
    verifiedAt: "2026-12-04"
  - title: "Martin Fowler: Patterns of Distributed Systems (Fencing)"
    org: "Martin Fowler"
    url: "https://martinfowler.com/articles/patterns-of-distributed-systems/"
    type: "engineering-guide"
    verifiedAt: "2026-12-04"
  - title: "AWS Builders' Library: Challenges with distributed systems"
    org: "AWS"
    url: "https://aws.amazon.com/builders-library/challenges-with-distributed-systems/"
    type: "engineering-guide"
    verifiedAt: "2026-12-04"
quiz:
  beginner:
    - question: >-
        Why do distributed job schedulers aim for at-least-once delivery paired
        with idempotent job handlers instead of promising true exactly-once
        execution?
      options:
        - Because network partitions and worker crashes after external side effects make global exactly-once impossible
        - Because cron jobs can only run once a year
        - Because databases cannot store job IDs
        - Because idempotency disables retries
      answer: 0
      explanation: >-
        If a worker charges a card or sends an email and crashes before
        reporting completion, the scheduler must retry; idempotency keys make
        retries safe.
    - question: >-
        How does a worker heartbeat / short lease help recover faster when a
        worker node crashes mid-job?
      options:
        - It formats the worker's hard drive
        - >-
          When the short lease expires without a heartbeat renewal, another
          worker can safely reclaim and retry the job within seconds instead of
          waiting hours
        - It skips the job permanently
        - It turns cron jobs into HTTP 301 redirects
      answer: 1
      explanation: >-
        Short leases (e.g., 30s) renewed via heartbeats decouple failure
        detection time from how long a healthy job is allowed to run.
    - question: >-
        What is a Dead-Letter Queue (DLQ) used for in a job scheduler?
      options:
        - Storing jobs that have exhausted their maximum retry attempts so engineers can inspect and replay them without blocking active queues
        - Running high-priority jobs faster
        - Replacing the primary database
        - Generating cron expressions
      answer: 0
      explanation: >-
        A DLQ isolates poison-pill jobs that fail deterministically so they do
        not consume worker capacity forever.
  intermediate:
    - question: >-
        What problem do monotonically increasing fencing tokens solve when a
        worker experiences a long stop-the-world GC pause?
      options:
        - They speed up JSON parsing
        - >-
          They prevent a paused zombie worker whose lease already expired from
          waking up and overwriting results from the newly elected worker
        - They eliminate the need for TLS
        - They compress database indexes
      answer: 1
      explanation: >-
          The storage layer rejects any write carrying an older fencing token
          (epoch) than the one already committed for that job.
    - question: >-
        Why do naive SQL polling queries (`SELECT ... WHERE run_at <= NOW()`)
        struggle at high scale?
      options:
        - SQL cannot compare timestamps
        - >-
          Multiple pollers contend on the same rows and scan large indexes
          repeatedly unless partitioned by time bucket and claimed with SKIP
          LOCKED
        - PostgreSQL does not support indexes on timestamps
        - Pollers cannot run in containers
      answer: 1
      explanation: >-
        Partitioning jobs into time-bucketed shards, using `FOR UPDATE SKIP
        LOCKED`, or loading upcoming buckets into an in-memory timing wheel
        eliminates lock contention.
    - question: >-
        At 00:00 UTC, 2 million daily cron jobs fire at the exact same second,
        overwhelming downstream databases. What is the cleanest preventive
        design?
      options:
        - Add jitter to recurring schedules, enforce per-tenant concurrency caps, and buffer execution through rate-limited queues
        - Disable all cron jobs at midnight
        - Increase the lease timeout to 24 hours
        - Run all 2 million jobs on a single thread
      answer: 0
      explanation: >-
        Spreading cron triggers with deterministic or random jitter and
        enforcing tenant concurrency limits prevents self-inflicted midnight
        thundering herds.
scenario:
  prompt: >
    Your distributed job scheduler runs 500,000 daily billing and report jobs.
    Every day at `00:00 UTC`, all 500k jobs become due at once, causing Postgres
    lock contention on the poller table and starving interactive API traffic.
    Additionally, last week a worker paused for 45 seconds during GC, lost its
    30-second lease, and woke up to double-charge a customer after another
    worker had already picked up the job.


    Propose architectural fixes for both the midnight spike and the zombie
    worker race condition.
  hints:
    - Look at `FOR UPDATE SKIP LOCKED`, time-bucket partitioning, and schedule jitter.
    - Look at fencing tokens + idempotency keys for the zombie worker.
  answer: >
    1. **Eliminate midnight thundering herd:** Add deterministic/random jitter
    (e.g., `0–300s`) to non-strict cron schedules, partition the jobs table by
    `shard_id` / time bucket, and use `FOR UPDATE SKIP LOCKED` (or an in-memory
    timing wheel pre-fetching the next 60s) to eliminate poller contention.
    Isolate scheduler DB/workers from interactive API pools.

    2. **Prevent zombie double-execution:** Issue a monotonically increasing
    **fencing token** (`attempt_epoch`) on each lease claim. Downstream state
    updates and payment calls must pass `idempotency_key = job_id` (and
    `attempt_epoch` check in DB) so stale zombie workers are rejected.
---

## Beginner

A **distributed job scheduler** reliably executes delayed one-off tasks, recurring cron jobs, and asynchronous background workflows at scale—even when individual scheduler or worker nodes crash.

**Analogy:** Think of an automated airport departure board paired with ground crews. Flights (jobs) are written into an official logbook (durable DB) with their scheduled departure time. As departure approaches, dispatchers move flights onto active gate queues (Kafka/Redis), and ground crews (workers) check in periodically (heartbeats) until the flight is marked complete.

```mermaid
flowchart LR
  Client["Client / Cron API"] --> API["Scheduler API"]
  API --> DB["Durable Job DB (Sharded Postgres + Time Buckets)"]
  DB -- "Poll upcoming window (SKIP LOCKED)" --> Coord["Partitioned Timing-Wheel Coordinators"]
  Coord -- "run_at <= now" --> Queue["Execution Queue (Kafka / SQS)"]
  Queue --> Workers["Worker Pool (Heartbeats + Leases)"]
  Workers -- "commit with fencing_token" --> DB
  Workers -- "max retries exceeded" --> DLQ["Dead-Letter Queue"]
```

### Tech stack and information flow
- **Submission:** Client submits `{job_id, run_at, cron_expr, payload, idempotency_key}` to the Scheduler API, which persists it to a **durable DB** (`Postgres` partitioned by `(shard_id, time_bucket)`).
- **Dispatching:** Partitioned **Coordinators** (using leader election or `FOR UPDATE SKIP LOCKED`) load jobs due in the next 30–60s into an in-memory **Hierarchical Timing Wheel**. When `run_at <= now`, the coordinator transitions `PENDING -> QUEUED` and pushes to **Kafka/SQS**.
- **Execution:** Workers pull jobs, acquire a **short lease** (e.g., 30s) with a monotonic **fencing token** (`attempt_epoch`), renew via heartbeats while running, and commit `COMPLETED` (or `RETRY`/`DLQ` on failure).

### When to use a scheduler vs. simple message queues
- **Simple queue (SQS/Kafka):** Best for immediate fire-and-forget async tasks.
- **Distributed scheduler:** Needed for arbitrary future delays (hours/days/months), recurring cron expressions, cancellation, and per-job status tracking.

## Intermediate

Distributed schedulers must solve **time-indexed database contention**, **split-brain dispatch**, and **zombie workers** after GC pauses or network partitions.

### Key architecture trade-offs

| Decision | Option A | Option B | Trade-off & Recommendation |
| :--- | :--- | :--- | :--- |
| **Delivery semantics** | Exactly-once claim | At-least-once + idempotent handlers | True distributed exactly-once across external APIs is impossible; use **at-least-once** paired with **idempotency keys** and **fencing tokens**. |
| **Dispatching** | Direct SQL polling every second | Time-bucketed pre-fetch + Timing Wheel | Naive SQL polling locks tables; **time-bucketed pre-fetching** into an in-memory timing wheel scales to millions of delayed jobs. |
| **Failure detection** | Static long visibility timeout | Short lease (`30 s`) + heartbeats | Long timeouts delay crash recovery; **short leases + heartbeats** detect dead workers fast without killing legitimate long-running jobs. |

### SRE failure modes and mitigations
- **Midnight (`00:00 UTC`) cron storm:** Millions of daily jobs fire simultaneously. **Mitigation:** Inject schedule jitter (`+ random(0, N)`) for non-exact crons, enforce per-tenant concurrency limits, and autoscale workers ahead of top-of-hour boundaries.
- **Zombie worker overwrite:** A worker freezes in GC, loses its lease, and later wakes up to write stale results. **Mitigation:** Increment a **fencing token** (`epoch`) on every lease grant and reject writes where `db.epoch != worker.epoch`.
- **Poison-pill job:** Deterministic bug crashes workers repeatedly. **Mitigation:** Track `attempt_count`, apply exponential backoff with jitter, and move exhausted jobs to a **DLQ**.

### Tunable knobs and SLOs

| Knob / Target | Typical range | Purpose |
| :--- | :--- | :--- |
| Schedule-to-start delay (p99) | `< 2–5 s` | Measures scheduling accuracy |
| Worker lease duration | `30–60 s` | Bounds recovery time after a worker crash |
| Heartbeat interval | `10–15 s` (`1/3` of lease) | Leaves margin for transient network blips |
| Timing wheel lookahead | `30–60 s` | Keeps upcoming jobs in RAM without overloading memory |

### Capacity estimation, timezones, fairness & DAGs
- **Illustrative sizing:** Managing 10M scheduled jobs/day (~115 avg/sec, spiking to 50k+/sec at `00:00 UTC`) at ~1 KB/row consumes ~10 GB/day of active storage; partitioning by `(shard_id, day_bucket)` lets old partitions drop or archive cleanly to object storage without vacuum bloat. Pre-fetching a 60s lookahead window into a timing wheel holds at most a few hundred thousand pointers (~50–100 MB RAM).
- **Cron timezones, DST & catch-up policies:** Store `next_run_at` in **UTC**, but evaluate recurring cron expressions against the job's **IANA timezone** (`America/New_York`) so **Daylight Saving Time** spring-forward (skipped `02:30`) and fall-back (ambiguous `01:30`) follow explicit rules. Expose per-job misfire policies (`SKIP`, `RUN_ONCE`, `BACKFILL_ALL`) for downtime recovery.
- **Multi-tenant fairness & DAG dependencies:** Prevent noisy-neighbor starvation via **weighted fair queuing** or per-tenant execution concurrency caps (`max_in_flight` semaphores in Redis). For multi-step workflows (`Job A -> [Job B, Job C]`), model parent-child edges in a `job_dependencies` table (`remaining_parents` counter decremented atomically on parent completion) or delegate to a workflow engine like Temporal.
- **Multi-region & observability:** Run active-passive or region-pinned scheduler shards with synchronous DB replication within the region and async DR cross-region; alert on schedule-to-start lag `p99`, lease-reclaim spikes (indicating GC/network stalls), and DLQ growth.

### Common mistakes
- **Polling the entire `jobs` table without `SKIP LOCKED` or partitioning:** Causes severe row-lock contention across scheduler replicas.
- **Assuming a lease alone guarantees mutual exclusion:** Without fencing tokens, delayed/paused workers can still corrupt state.
- **Unbounded retries without a DLQ:** Lets broken jobs consume 100% of worker capacity.

## Worked Example

Suppose an illustrative Postgres-backed scheduler claims due jobs without lock contention using `FOR UPDATE SKIP LOCKED` and protects completion writes with a monotonic `fencing_token`:

```sql
-- 1. Coordinator claims a batch of due jobs without blocking peers
WITH due AS (
  SELECT job_id
  FROM scheduled_jobs
  WHERE status = 'PENDING'
    AND run_at <= NOW()
  ORDER BY run_at ASC
  LIMIT 100
  FOR UPDATE SKIP LOCKED
)
UPDATE scheduled_jobs j
SET status = 'QUEUED',
    fencing_token = j.fencing_token + 1,
    lease_expires_at = NOW() + INTERVAL '30 seconds'
FROM due
WHERE j.job_id = due.job_id
RETURNING j.job_id, j.payload, j.fencing_token;

-- 2. Worker renews its lease via heartbeat ONLY if its fencing_token is still current
UPDATE scheduled_jobs
SET status = 'RUNNING',
    lease_expires_at = NOW() + INTERVAL '30 seconds'
WHERE job_id = $1
  AND fencing_token = $2
  AND status IN ('QUEUED', 'RUNNING');

-- 3. Sweeper reclaims expired leases (crashed or GC-paused workers) with a new fencing_token
UPDATE scheduled_jobs
SET status = 'PENDING',
    attempt_count = attempt_count + 1,
    lease_expires_at = NULL
WHERE status IN ('QUEUED', 'RUNNING')
  AND lease_expires_at < NOW()
  AND attempt_count < max_attempts;

-- 4. Worker commits completion ONLY if its fencing_token is still current
UPDATE scheduled_jobs
SET status = 'COMPLETED',
    completed_at = NOW()
WHERE job_id = $1
  AND fencing_token = $2
  AND status IN ('QUEUED', 'RUNNING');
```
