---
slug: query-optimization
number: 26
title: Query Optimization
track: databases
summary: >-
  Query optimization starts with a slow query's execution plan, row estimates,
  scans, joins, locks, and I/O.
prerequisites:
  - database-indexing
related:
  - n-plus-1-queries
  - partitioning
  - connection-pooling
quiz:
  beginner:
    - question: What is the most reliable first step when diagnosing a slow SQL query?
      options:
        - Inspecting its execution plan with EXPLAIN or EXPLAIN ANALYZE
        - Doubling the database server's CPU cores immediately
        - Rewriting the query in an ORM without checking SQL
        - Restarting the database to clear all caches
      answer: 0
      explanation: >-
        EXPLAIN ANALYZE reveals the exact scan types, join strategies, row-count
        estimates vs. actuals, and buffer I/O where time is actually spent.
    - question: >-
        What does a large gap between 'estimated rows' and 'actual rows' in an
        execution plan usually indicate?
      options:
        - The network cable is unplugged
        - >-
          Stale table statistics or correlated columns causing the planner to
          pick a suboptimal plan
        - The query returned too many columns
        - The database is using too much TLS encryption
      answer: 1
      explanation: >-
        Cost-based planners rely on table histograms; when estimates are off by
        orders of magnitude, the planner may choose a nested loop for millions
        of rows or a sequential scan for ten rows.
    - question: Why is SELECT * often discouraged in performance-sensitive queries?
      options:
        - SQL databases forbid SELECT * in transactions
        - It forces the database to drop existing indexes
        - >-
          It fetches unnecessary columns, increases network/memory overhead, and
          prevents covering index-only scans
        - It disables primary key constraints
      answer: 2
      explanation: >-
        Requesting only the needed columns reduces row width, serialization
        cost, and I/O, and allows the engine to use covering indexes.
  intermediate:
    - question: When does a Hash Join typically outperform a Nested Loop Join?
      options:
        - When work_mem is set to 0
        - When retrieving a single row by primary key
        - When the outer table has 1 row and the inner table has an index
        - >-
          When joining two large tables without an index on the inner join key,
          or when returning a large fraction of rows
      answer: 3
      explanation: >-
        Nested Loop joins excel when the outer input is small and the inner
        table has an index; for larger unindexed sets, Hash Join scans each
        table once in O(M + N) instead of O(M * log N) or O(M * N).
    - question: >-
        In PostgreSQL EXPLAIN ANALYZE output, what does 'Sort Method: external
        merge Disk: 48120kB' tell you?
      options:
        - The sort exceeded work_mem and spilled to temporary disk files
        - The query used an index for sorting and needed zero memory
        - The table was automatically partitioned
        - The database checkpointed the WAL
      answer: 0
      explanation: >-
        Spilling sorts or hash tables to disk dramatically increases latency;
        adding a matching index or tuning work_mem (carefully) eliminates disk
        spills.
    - question: >-
        Why can OFFSET 500000 LIMIT 20 pagination become progressively slower as
        page numbers grow?
      options:
        - LIMIT disables all B-tree indexes
        - >-
          OFFSET forces the database to read and discard the first 500,000 rows
          before returning 20
        - OFFSET locks the entire table in exclusive mode
        - 'SQL engines cannot sort more than 100,000 rows'
      answer: 1
      explanation: >-
        Offset pagination still scans and counts the skipped rows; keyset
        (cursor) pagination using WHERE (created_at, id) < ($1, $2) jumps
        directly to the next page in O(log N).
scenario:
  prompt: >
    A reporting endpoint runs `SELECT * FROM invoices WHERE org_id = $1 AND
    status = 'overdue' ORDER BY due_date LIMIT 50 OFFSET 10000`.

    P99 latency is 3.8 seconds. `EXPLAIN (ANALYZE, BUFFERS)` shows:

    - Estimated rows: 120, Actual rows: 85,000

    - `Nested Loop` joining `invoices` to `customers`

    - `Sort Method: external merge Disk: 34200kB`

    - `Buffers: shared read=98400`


    Identify the root causes visible in this plan and outline your step-by-step
    optimization plan.
  hints:
    - >-
      Look at the cardinality misestimate (120 vs 85,000) and why that causes a
      bad join and disk sort.
    - Consider how OFFSET 10000 interacts with sorting and I/O.
  answer: >
    1. **Stale/correlated statistics:** The planner estimated 120 rows but got
    85,000, causing it to pick a `Nested Loop` instead of a `Hash Join` and
    under-allocate sort memory. Run `ANALYZE invoices;` and consider extended
    statistics (`CREATE STATISTICS`) on `(org_id, status)` if skewed.

    2. **Disk-spilling sort + OFFSET:** Sorting 85,000 wide `SELECT *` rows
    spilled 34 MB to disk, and `OFFSET 10000` forced reading/discarding 10,000
    rows.

    3. **Fixes:**
       - Select only needed columns instead of `SELECT *`.
       - Add a composite index on `(org_id, status, due_date, id)` so rows are already ordered.
       - Replace `OFFSET` with **keyset pagination** (`WHERE (due_date, id) > ($last_due_date, $last_id) LIMIT 50`) so each page reads only 50 rows.
---

## Beginner

**Query optimization** is the process of making database queries faster and less resource-intensive by examining how the database actually executes them. Modern relational databases use a **cost-based query optimizer** that chooses between sequential scans, index scans, and different join algorithms based on table statistics.

**Analogy:** A query optimizer is like a GPS navigation app. It picks a route (execution plan) using traffic estimates (table statistics). If its map is outdated or a road is missing (no index), it may send you through city traffic instead of the highway.

```mermaid
flowchart TD
  SQL["SQL Query"] --> Parse["Parse & Rewrite"]
  Parse --> Plan["Cost-Based Planner (uses table stats)"]
  Plan --> Exec["Execute Plan (Scans, Joins, Sorts)"]
  Exec --> Slow{"Slow in EXPLAIN ANALYZE?"}
  Slow -- "Bad stats" --> Analyze["Run ANALYZE / Extended Stats"]
  Slow -- "Full scan / disk sort" --> Index["Add Index or Rewrite Query"]
```

### When to optimize a query
- **High total database time:** Queries that dominate CPU, I/O, or buffer reads in `pg_stat_statements` or slow-query logs.
- **Tail-latency spikes:** Endpoints whose p95/p99 latency grows as tables grow from thousands to millions of rows.
- **Lock contention:** Long-running queries that hold locks or block vacuuming and migrations.

### When not to micro-optimize
- **Rare admin queries:** A once-a-day internal report taking 2 seconds is rarely worth complex denormalization.
- **Guessing without `EXPLAIN ANALYZE`:** Adding random indexes or rewriting SQL blindly often makes performance worse.

## Intermediate

Query optimization relies on reading execution plans (`EXPLAIN (ANALYZE, BUFFERS)` in PostgreSQL or `EXPLAIN ANALYZE` in MySQL 8+) to spot **row-estimate mismatches**, **excessive buffer reads**, **disk spills**, and **inefficient join strategies**.

### Trade-offs and failure modes
- **Join strategy selection:**
  - *Nested Loop Join:* Fast when the outer set is small (tens of rows) and the inner table has an index. Catastrophic if the outer set unexpectedly has 100,000 rows.
  - *Hash Join:* Builds an in-memory hash table of the smaller input and probes it once. Great for medium-to-large unindexed joins, but spills to disk if it exceeds `work_mem`.
  - *Merge Join:* Scans two already-sorted inputs in parallel. Ideal when both sides are pre-sorted by indexes.
- **Cardinality misestimates:** Skewed data or correlated predicates (e.g., `country = 'JP' AND currency = 'JPY'`) fool single-column histograms, leading to wrong join orders.
- **Memory vs. concurrency (`work_mem`):** Raising `work_mem` avoids disk-spilling sorts and hashes, but each concurrent query node can allocate `work_mem` independently, risking OOM under high concurrency.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| `work_mem` | `4 MB–64 MB` per operation | Prevents sorts and hash joins from spilling to temporary disk |
| `default_statistics_target` | `100–500` | Increases histogram resolution for skewed columns |
| `random_page_cost` | `1.1–1.5` (SSD) vs `4.0` (HDD) | Encourages planner to prefer index scans on fast NVMe/SSD storage |
| `statement_timeout` | `2 s–30 s` (OLTP) | Prevents runaway queries from exhausting DB CPU and connections |

### Common mistakes
- **Using `OFFSET` for deep pagination:** `OFFSET 100000` still scans and discards 100,000 rows; use keyset (cursor) pagination instead.
- **Optimizing without `BUFFERS`:** Timing alone fluctuates with OS cache; `shared hit` vs `shared read` shows true I/O work.
- **Forcing planner hints prematurely:** Hints lock you into a plan that breaks when data distribution changes; fix statistics and indexes first.

## Worked Example

Consider a slow query fetching recent paid orders with customer names:

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT o.id, o.total_cents, c.name
FROM orders o
JOIN customers c ON c.id = o.customer_id
WHERE o.status = 'paid'
  AND o.created_at >= NOW() - INTERVAL '1 day'
ORDER BY o.created_at DESC
LIMIT 100;
```

Initial plan (slow — 1,450 ms):

```text
Limit  (cost=45120.1..45120.4 rows=100 width=48) (actual time=1448.2..1448.5 rows=100 loops=1)
  ->  Sort  (actual time=1448.2..1448.3 rows=100 loops=1)
        Sort Key: o.created_at DESC
        Sort Method: external merge  Disk: 18432kB
        ->  Hash Join  (actual time=112.4..1390.1 rows=62000 loops=1)
              Hash Cond: (o.customer_id = c.id)
              ->  Seq Scan on orders o  (actual time=0.5..980.4 rows=62000 loops=1)
                    Filter: ((status = 'paid') AND (created_at >= (now() - '1 day'::interval)))
                    Rows Removed by Filter: 9938000
                    Buffers: shared hit=8200 read=114000
              ->  Hash  (actual time=110.2..110.2 rows=250000 loops=1)
                    Buckets: 262144  Batches: 1  Memory Usage: 14800kB
                    ->  Seq Scan on customers c  (actual time=0.02..45.1 rows=250000 loops=1)
```

Why is it slow?
1. `Seq Scan on orders` reads 114,000 pages from disk and discards 9.9M rows.
2. It hashes all 250,000 `customers` and sorts 62,000 joined rows on disk just to take `LIMIT 100`.

Fix: create a composite index `(status, created_at DESC)` on `orders` so the engine grabs the top 100 `orders` first, then does 100 fast primary-key lookups into `customers`:

```sql
CREATE INDEX CONCURRENTLY idx_orders_status_created
ON orders (status, created_at DESC);
```

New plan (fast — 1.8 ms):

```text
Limit  (actual time=0.08..1.75 rows=100 loops=1)
  ->  Nested Loop  (actual time=0.08..1.72 rows=100 loops=1)
        ->  Index Scan using idx_orders_status_created on orders o  (actual time=0.04..0.51 rows=100 loops=1)
              Index Cond: ((status = 'paid') AND (created_at >= (now() - '1 day'::interval)))
              Buffers: shared hit=5
        ->  Index Scan using customers_pkey on customers c  (actual time=0.01..0.01 rows=1 loops=100)
              Index Cond: (id = o.customer_id)
              Buffers: shared hit=300
```

Latency drops from **1,450 ms** to **1.8 ms** because the `LIMIT 100` stops the scan after 100 rows, turning a 250,000-row hash join into 100 primary-key lookups.
