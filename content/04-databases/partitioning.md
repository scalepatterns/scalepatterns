---
slug: partitioning
number: 31
title: Partitioning
track: databases
summary: >-
  Partitioning splits a table or dataset into logical sections, often by date,
  tenant, or range.
prerequisites:
  - database-indexing
related:
  - sharding
  - query-optimization
  - backups
quiz:
  beginner:
    - question: How does table partitioning differ from sharding?
      options:
        - Partitioning removes the need for primary keys
        - Partitioning requires at least 10 separate servers
        - >-
          Partitioning splits a large table into smaller physical segments
          within a single database instance, whereas sharding distributes data
          across multiple separate database servers
        - Sharding is only for backups
      answer: 2
      explanation: >-
        Partitioning is a single-database storage and maintenance optimization;
        sharding distributes data across independent nodes.
    - question: What is 'partition pruning'?
      options:
        - Automatically deleting all rows older than 7 days
        - Splitting one row across two tables
        - Compressing index pages into a single file
        - >-
          The query planner skipping partitions that cannot match the query's
          WHERE filter
      answer: 3
      explanation: >-
        When a query filters on the partition key (such as created_at >=
        '2026-05-01'), the planner only scans the matching partitions and
        ignores the rest.
    - question: >-
        Why is dropping an old daily or monthly partition much faster than
        running DELETE FROM events WHERE created_at < ...?
      options:
        - >-
          DROP TABLE / DETACH PARTITION removes metadata and unlinks files in
          milliseconds without generating massive row-by-row WAL and vacuum
          overhead
        - DELETE is not supported on large tables
        - DROP TABLE encrypts the rows instead of deleting them
        - DELETE locks the client browser
      answer: 0
      explanation: >-
        Bulk deletes touch every row, bloat indexes, and create heavy vacuum
        work; dropping a partition reclaims disk space almost instantaneously.
  intermediate:
    - question: >-
        In PostgreSQL declarative partitioning, what constraint must a UNIQUE or
        PRIMARY KEY index satisfy?
      options:
        - It must use a hash index
        - It must include all partition key columns
        - 'It cannot have more than 1,000 rows'
        - It must be named pkey_global
      answer: 1
      explanation: >-
        Because each partition has its own local B-tree index, PostgreSQL can
        only enforce global uniqueness if the partition key is part of the
        unique/primary key.
    - question: >-
        What happens if you partition a table by created_at (monthly), but 90%
        of your OLTP queries filter only by user_id without a date range?
      options:
        - The database still prunes 99% of partitions
        - PostgreSQL converts the query into a sequential scan automatically
        - >-
          Queries must probe the index on every single partition, increasing
          planning time and I/O compared to a single unpartitioned table
        - Partitioning automatically creates a sharded cluster
      answer: 2
      explanation: >-
        Without the partition key in the WHERE clause, partition pruning cannot
        happen, so the engine has to inspect every partition's local index.
    - question: >-
        What is a common pitfall of creating too many tiny partitions (e.g.,
        10,000 hourly partitions)?
      options:
        - Replication stops working
        - B-tree indexes stop sorting keys
        - SQL queries can no longer use JOIN
        - >-
          Query planning time and metadata memory overhead spike dramatically as
          the planner evaluates thousands of child tables
      answer: 3
      explanation: >-
        Each partition is a separate physical table with its own file
        descriptors, stats, and lock entries; keeping partition counts in the
        tens to low hundreds avoids planner and lock overhead.
scenario:
  prompt: >
    Your `audit_logs` table has grown to 2.5 TB (4 billion rows) on a single
    PostgreSQL instance.

    Compliance requires retaining 90 days of logs and purging older rows daily.

    Currently, a nightly `DELETE FROM audit_logs WHERE created_at < NOW() -
    INTERVAL '90 days'` job runs for 5 hours, spikes WAL generation, and causes
    index bloat and vacuum lag.

    Meanwhile, 95% of user queries filter by `(org_id, created_at >= ...)`.


    Propose a partitioning design, explain how retention cleanup changes, and
    call out one constraint/pitfall to watch for.
  hints:
    - >-
      Pick a partition interval that balances partition count against 90-day
      retention.
    - >-
      Remember the rule about PRIMARY KEY / UNIQUE constraints on partitioned
      tables.
  answer: >
    1. **Range partition by `created_at` (daily or weekly):**
       - Daily partitions give ~90 active partitions (very manageable for the planner).
       - Pre-create future partitions (e.g., 7 days ahead) via `pg_partman` or a scheduled job, plus a `DEFAULT` partition as a safety net.
    2. **Instant retention cleanup:** Replace the 5-hour `DELETE` job with `DROP
    TABLE audit_logs_2026_01_15;` (or `DETACH PARTITION CONCURRENTLY` then
    `DROP`), reclaiming space in milliseconds with minimal WAL and zero vacuum
    bloat.

    3. **Constraints & query alignment:** Include `created_at` in the `PRIMARY
    KEY (id, created_at)` and ensure queries pass `created_at` bounds so
    **partition pruning** skips the other ~89 partitions. Watch out for
    unpartitioned queries without `created_at`, which will touch all 90
    partitions.
---

## Beginner

**Partitioning** splits one large logical table into smaller physical pieces called **partitions** inside a single database. Queries still target the parent table name, while the database routes inserts and scans to the relevant partitions behind the scenes.

**Analogy:** Instead of stuffing 10 years of paper receipts into one giant filing cabinet drawer, partitioning puts each month's receipts into its own labeled folder. Looking up May's receipts—or shredding receipts from 5 years ago—only touches that one folder.

```mermaid
flowchart TD
  Q["SELECT * FROM events WHERE created_at >= '2026-05-01'"] --> Planner["Query Planner"]
  Planner -- "Pruned (skipped)" --> P1["events_2026_03"]
  Planner -- "Pruned (skipped)" --> P2["events_2026_04"]
  Planner -- "Scanned" --> P3["events_2026_05"]
```

### When to use partitioning
- **Time-series or append-only tables:** Logs, events, metrics, or audit trails with a clear retention window (e.g., drop partitions older than 90 days).
- **Working-set locality:** When 95% of queries hit recent partitions, keeping hot indexes small enough to fit in RAM.
- **Maintenance limits:** When a single table is so large (hundreds of GBs to TBs) that `VACUUM`, `REINDEX`, or backups take too long.

### When not to partition
- **Small-to-medium tables:** Tables under ~50–100 GB rarely benefit from partitioning; a good B-tree index is simpler and often faster.
- **Queries without the partition key:** If most queries do not filter by the partition key, the database must check every partition.

## Intermediate

Partitioning improves **lifecycle management (bulk drops)** and **cache efficiency (smaller hot indexes)**, but introduces **planning overhead** and **uniqueness constraints**.

### Trade-offs and failure modes
- **Partitioning strategies:**
  - *Range:* Ideal for timestamps (`created_at`) or sequential IDs. Enables fast time-based pruning and instant `DROP` retention.
  - *List:* Useful for discrete categories like `region` (`us`, `eu`) or `tenant_tier`.
  - *Hash:* Spreads rows evenly across $N$ buckets when no natural range exists, though it does not help with bulk time-based deletes.
- **Partition pruning:** Occurs both at plan time (static constants like `created_at >= '2026-05-01'`) and execution time (joins/subqueries). Non-sargable filters like `WHERE DATE_TRUNC('day', created_at) = ...` can disable pruning!
- **Global uniqueness limitation:** Because indexes are local to each partition, `PRIMARY KEY` and `UNIQUE` constraints must include the partition key.
- **Too many partitions:** Thousands of partitions inflate query planning latency, memory per backend, and `ACCESS SHARE` lock acquisition during queries.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Active partition count | `20–200` partitions | Balances retention granularity against planner overhead |
| Pre-created future partitions | `3–14` days/months ahead | Prevents insert failures when a new time window begins |
| `enable_partition_pruning` | `on` (default) | Allows planner/executor to skip non-matching partitions |
| Partition size target | `5 GB–50 GB` each | Keeps each partition's indexes cache-friendly and easy to vacuum |

### Common mistakes
- **Forgetting to pre-create tomorrow's/next month's partition:** Without automation (`pg_partman` or cron) and a `DEFAULT` partition, inserts fail at midnight UTC on the 1st of the month.
- **Filtering with functions on the partition key:** Writing `WHERE EXTRACT(MONTH FROM created_at) = 5` prevents partition pruning; use explicit timestamp ranges (`>=` and `<`).
- **Confusing partitioning with sharding:** Partitioning does not add extra CPU or disk servers; all partitions still share one primary node's IOPS.

## Worked Example

Here is a complete PostgreSQL range-partitioned `events` table with monthly partitions and verified partition pruning:

```sql
-- 1. Create the parent partitioned table (PK must include created_at)
CREATE TABLE events (
  id         BIGINT GENERATED ALWAYS AS IDENTITY,
  tenant_id  BIGINT NOT NULL,
  event_type TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

-- 2. Create monthly child partitions + a safety DEFAULT partition
CREATE TABLE events_2026_04 PARTITION OF events
  FOR VALUES FROM ('2026-04-01 00:00:00Z') TO ('2026-05-01 00:00:00Z');

CREATE TABLE events_2026_05 PARTITION OF events
  FOR VALUES FROM ('2026-05-01 00:00:00Z') TO ('2026-06-01 00:00:00Z');

CREATE TABLE events_default PARTITION OF events DEFAULT;

-- 3. Create an index on the parent; PostgreSQL creates it on every partition
CREATE INDEX idx_events_tenant_created ON events (tenant_id, created_at DESC);
```

Now query May's events using a sargable range predicate:

```sql
EXPLAIN (ANALYZE, COSTS OFF)
SELECT id, event_type
FROM events
WHERE tenant_id = 42
  AND created_at >= '2026-05-10 00:00:00Z'
  AND created_at <  '2026-05-11 00:00:00Z';
```

Plan output shows `events_2026_04` and `events_default` were **pruned** completely:

```text
Index Scan using events_2026_05_tenant_id_created_at_idx on events_2026_05 events
  (actual time=0.025..0.041 rows=12 loops=1)
  Index Cond: ((tenant_id = 42)
    AND (created_at >= '2026-05-10 00:00:00+00'::timestamptz)
    AND (created_at < '2026-05-11 00:00:00+00'::timestamptz))
```

When April's data expires, dropping it takes milliseconds instead of hours of `DELETE` + `VACUUM`:

```sql
DROP TABLE events_2026_04;
```
