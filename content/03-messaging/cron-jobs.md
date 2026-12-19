---
slug: cron-jobs
number: 21
title: Cron Jobs
track: messaging
summary: >-
  Cron jobs run scheduled tasks such as cleanup, batch reporting, or
  reconciliation.
prerequisites:
  - idempotency
related:
  - distributed-locks
  - leader-election
  - message-queues
quiz:
  beginner:
    - question: >-
        What is a common risk of running a traditional OS cron job on multiple
        application servers?
      options:
        - >-
          Every server triggers the job simultaneously, causing duplicate emails
          or double billing
        - None of the servers will ever run the job
        - Cron jobs automatically disable HTTPS
        - The operating system deletes the database
      answer: 0
      explanation: >-
        If 5 identical servers each have the same crontab entry, all 5 fire at
        midnight unless coordinated by a scheduler, leader election, or
        distributed lock.
    - question: Why should scheduled jobs be idempotent?
      options:
        - So they can run without a CPU
        - >-
          So that if a job is retried after a partial crash or triggered twice,
          it does not corrupt data or repeat side effects
        - So cron expressions can use seconds
        - Because databases reject non-idempotent SQL
      answer: 1
      explanation: >-
        Scheduled jobs can fail partway through or be re-triggered by a
        scheduler; idempotent checkpoints or unique keys prevent
        double-processing.
    - question: >-
        What happens if a cron job scheduled every 5 minutes takes 7 minutes to
        run without a concurrency policy?
      options:
        - The scheduler automatically doubles the server RAM
        - The job converts into a WebSocket
        - >-
          The next run overlaps with the still-running previous instance,
          risking race conditions and resource exhaustion
        - The database pauses all reads
      answer: 2
      explanation: >-
        Overlapping runs compete for the same rows and memory; schedulers should
        enforce `Forbid` (skip) or `Replace` concurrency policies.
  intermediate:
    - question: >-
        Why can a simple Redis `SETNX` lock with a 60-second TTL still allow two
        cron workers to write conflicting data if a job pauses for 70 seconds
        (e.g., GC pause)?
      options:
        - Redis deletes all keys on read
        - Redis locks only work on UDP
        - Cron expressions do not support TTLs
        - >-
          The lock TTL expires while Worker A is still paused, Worker B acquires
          the lock, and Worker A wakes up and writes anyway without fencing
      answer: 3
      explanation: >-
        Leases alone cannot stop a paused process from writing after its lease
        expired; pairing the lock with a monotonic fencing token checked by the
        database prevents stale writes.
    - question: 'In Kubernetes CronJobs, what does `concurrencyPolicy: Forbid` do?'
      options:
        - >-
          Skips starting a new Job if the previous scheduled Job is still
          running
        - Prevents the CronJob from ever running
        - Kills the running Job immediately and starts a new one
        - Runs two Jobs in parallel on every node
      answer: 0
      explanation: >-
        `Forbid` ensures at most one instance of the job runs at a time,
        preventing overlapping runs from piling up.
    - question: >-
        How do you safely scale a heavy nightly batch cron job that processes 10
        million records?
      options:
        - Run a single-threaded loop on one pod with no timeouts
        - >-
          Have a lightweight coordinator cron job enqueue partitioned work
          chunks onto a message queue for a worker pool
        - Decrease the cron interval to every 1 second
        - Store all 10 million records in browser localStorage
      answer: 1
      explanation: >-
        Fanning out work items (e.g., by tenant or ID range) from a single
        scheduled trigger into a queue lets workers process chunks in parallel
        with retries and DLQs.
scenario:
  prompt: >
    Your SaaS platform runs a nightly billing reconciliation job at `02:00 UTC`
    via a crontab on 4 API instances.

    Last week, two instances ran the job simultaneously, double-charging 300
    customers. When you moved it to a single Kubernetes CronJob, a slow database
    query caused the `02:00` run to take 90 minutes—overlapping with an hourly
    `03:00` cleanup job and exhausting DB connections.


    Design a safe, production-grade scheduled job setup that prevents duplicate
    runs, handles overlaps, and survives pod restarts.
  hints:
    - >-
      Separate scheduling coordination (single trigger) from execution
      (idempotent worker or queue).
    - >-
      Think about concurrency policies, distributed locks/unique run keys, and
      bounding DB impact.
  answer: >
    1. **Single coordinator, not per-instance crontabs:** Use a Kubernetes
    `CronJob` (or a dedicated scheduler service) with `concurrencyPolicy:
    Forbid` and `startingDeadlineSeconds` so only one instance triggers per
    schedule and overlapping runs are skipped.

    2. **Idempotency + unique run ledger:** Record each scheduled execution in a
    `job_runs(job_name, window_start)` table with a `UNIQUE` constraint (or
    acquire a lease with fencing). Even if two triggers fire, only one claims
    the `(billing_reconcile, 2026-12-01)` window, and individual invoice charges
    use idempotency keys.

    3. **Queue-based fan-out & resource bounds:** Have the CronJob enqueue small
    batches (e.g., 500 accounts per message) onto a message queue processed by
    rate-limited workers, with `activeDeadlineSeconds` on the pod and statement
    timeouts on the DB.
---

## Beginner

A **cron job** is a task configured to run automatically on a recurring time schedule—such as every 5 minutes, hourly, or at midnight UTC. Teams use scheduled jobs for batch reporting, billing reconciliation, database cleanup, certificate renewal, and cache warming.

**Analogy:** Think of a building's automated sprinkler and cleaning schedule. Instead of someone remembering to turn on the sprinklers every morning at 6:00 AM, a timer triggers the task reliably. However, if you accidentally install three separate timers on the same valve, you flood the lawn.

```mermaid
flowchart TD
  Sched["Scheduler / K8s CronJob"] --> Check{"Previous run active?"}
  Check -- "Yes (Forbid)" --> Skip["Skip & log overlap"]
  Check -- "No" --> Claim["Claim unique window_id in DB"]
  Claim -- "Already claimed" --> Exit["Exit cleanly"]
  Claim -- "Claimed" --> Run["Execute idempotent batch / enqueue work"]
```

### When to use cron jobs
- **Time-based maintenance:** Purging expired sessions, archiving old logs, or rotating temporary tokens.
- **Periodic reconciliation:** Comparing internal ledger totals against payment-provider settlement reports overnight.
- **Digest notifications:** Sending daily or weekly summary emails at a predictable local or UTC time.

### When not to use cron jobs
- **Real-time event reactions:** Polling a database every minute with cron to detect new orders wastes DB resources and adds latency; emit an event or queue message when the order is created instead.

## Intermediate

Cron jobs trade **real-time responsiveness** for **simplicity and predictable batching**. In distributed environments, running cron reliably requires solving **duplicate triggers**, **overlapping executions**, **clock skew/DST**, and **silent failures**.

### Trade-offs and failure modes
- **Duplicate execution:** Putting a crontab inside an autoscaled fleet runs the job $N$ times. Even centralized schedulers (like Kubernetes `CronJob`) explicitly document that under rare controller restarts, two jobs may be created for one schedule—making **idempotency** mandatory.
- **Overlapping runs:** If a job scheduled every 10 minutes takes 15 minutes under load, overlapping runs pile up, exhaust connection pools, and race on the same rows. Enforce `Forbid` concurrency and set an `activeDeadlineSeconds` cap.
- **Timezone & Daylight Saving Time (DST) traps:** Local timezones skip an hour in spring and repeat an hour in fall. Always schedule production infrastructure jobs in **UTC**.
- **Silent failures ("dead man's switch"):** Unlike an API that returns 500s to users, a cron job that stops firing or fails silently at 3:00 AM can go unnoticed for weeks. Emit a heartbeat metric on every successful completion and alert if `time_since_last_success` exceeds the expected interval.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Concurrency policy | `Forbid` (most batch jobs) | Prevents overlapping runs from exhausting DB/CPU |
| `startingDeadlineSeconds` | `60s–300s` | Drops missed runs after prolonged outage instead of bursting |
| `activeDeadlineSeconds` | `2x` normal runtime | Kills hung jobs so they do not hold locks forever |
| Lock / lease TTL | `> expected step` + heartbeat | Prevents another worker from stealing an active job |

### Common mistakes
- **Monitoring only job failures, not missing runs:** If the scheduler itself breaks, zero failures are logged—always alert on *absence* of a success heartbeat.
- **Doing millions of rows in one giant SQL transaction:** Long transactions bloat undo logs and block vacuuming; process in small, checkpointed batches or fan out via a message queue.

## Worked Example

Below is a production-safe setup combining a **Kubernetes CronJob** (`concurrencyPolicy: Forbid`, UTC schedule) with a **PostgreSQL unique run-window claim** so even duplicate triggers or retries remain idempotent.

```yaml
# k8s-nightly-reconcile.yaml
apiVersion: batch/v1
kind: CronJob
metadata:
  name: nightly-billing-reconcile
spec:
  schedule: "0 2 * * *"            # 02:00 UTC daily (avoid DST ambiguity)
  timeZone: "UTC"
  concurrencyPolicy: Forbid        # Never overlap with a still-running job
  startingDeadlineSeconds: 300     # Skip if missed by > 5 minutes
  successfulJobsHistoryLimit: 3
  failedJobsHistoryLimit: 5
  jobTemplate:
    spec:
      activeDeadlineSeconds: 1800  # Hard 30-minute timeout
      backoffLimit: 2              # Retry transient pod crashes up to 2 times
      template:
        spec:
          restartPolicy: OnFailure
          containers:
            - name: reconcile
              image: registry.example.com/billing-worker:1.4.2
              args: ["--job=nightly-reconcile"]
```

```sql
-- Idempotent run-window claim table in PostgreSQL
CREATE TABLE scheduled_job_runs (
  job_name     TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  status       TEXT NOT NULL CHECK (status IN ('RUNNING', 'SUCCEEDED', 'FAILED')),
  claimed_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at  TIMESTAMPTZ,
  PRIMARY KEY (job_name, window_start)
);

-- Worker claims the current UTC day's window atomically:
INSERT INTO scheduled_job_runs (job_name, window_start, status)
VALUES ('nightly-reconcile', date_trunc('day', now() AT TIME ZONE 'UTC'), 'RUNNING')
ON CONFLICT (job_name, window_start) DO NOTHING
RETURNING job_name;
```

**Why this works:**
1. `concurrencyPolicy: Forbid` stops Kubernetes from launching overlapping runs.
2. `INSERT ... ON CONFLICT DO NOTHING` guarantees that even if two pods start for the same `02:00 UTC` window, only the pod that receives a row from `RETURNING` executes the reconciliation; the second pod exits cleanly.
3. `activeDeadlineSeconds: 1800` bounds runaway queries, and updating `status = 'SUCCEEDED'` on completion powers a dead-man's-switch alert if no row succeeds within 25 hours.
