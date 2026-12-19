---
slug: database-indexing
number: 25
title: Database Indexing
track: databases
summary: "Indexes speed selective lookups and joins, often using B-trees, at the cost of additional storage and write overhead."
prerequisites: []
related:
  - query-optimization
  - partitioning
  - read-replicas
quiz:
  beginner:
    - question: "What is the primary purpose of a database index?"
      options:
        - "To encrypt table rows on disk automatically"
        - "To locate matching rows quickly without scanning the entire table"
        - "To compress JSON columns to zero bytes"
        - "To eliminate the need for primary keys"
      answer: 1
      explanation: "An index maintains a sorted or hashed lookup structure pointing to table rows, allowing the engine to jump directly to matching entries instead of reading every page."
    - question: "What is the main trade-off of adding more indexes to a write-heavy table?"
      options:
        - "SELECT queries become slower on indexed columns"
        - "Every INSERT, UPDATE, and DELETE must also update each affected index"
        - "The database stops enforcing NOT NULL constraints"
        - "Connections can no longer use connection pooling"
      answer: 1
      explanation: "Indexes accelerate reads but slow down writes and consume extra disk and buffer-pool memory because every index must be kept in sync when rows change."
    - question: "Which data structure is the default index type in most relational databases like PostgreSQL and MySQL?"
      options:
        - "B-tree (or B+tree)"
        - "Linked list"
        - "Ring buffer"
        - "Bloom-only graph"
      answer: 0
      explanation: "B-tree / B+tree indexes keep keys sorted in balanced pages, supporting both equality lookups (=) and range scans (<, >, BETWEEN, ORDER BY) in O(log N) page reads."
  intermediate:
    - question: "Given a composite B-tree index on (tenant_id, status, created_at), which query can use the index most effectively?"
      options:
        - "WHERE created_at > '2026-01-01'"
        - "WHERE status = 'open' AND created_at > '2026-01-01'"
        - "WHERE tenant_id = 42 AND status = 'open' ORDER BY created_at DESC"
        - "WHERE LOWER(status) = 'open'"
      answer: 2
      explanation: "B-tree composite indexes follow the leftmost-prefix rule: equality predicates on leading columns (tenant_id, status) narrow to a contiguous range sorted by created_at."
    - question: "What makes a 'covering index' (Index-Only Scan) significantly faster for certain queries?"
      options:
        - "It bypasses transaction isolation completely"
        - "All requested columns are present in the index, avoiding heap/table page fetches"
        - "It stores the entire database in CPU L1 cache"
        - "It disables WAL logging for SELECT statements"
      answer: 1
      explanation: "When every column in SELECT and WHERE is included in the index (or INCLUDE clause), the database can satisfy the query from the index pages alone without random I/O to the table heap."
    - question: "Why does wrapping an indexed column in a function like WHERE DATE(created_at) = '2026-05-01' often prevent index usage?"
      options:
        - "Dates cannot be stored in B-trees"
        - "The index stores raw created_at values, not the function output, making the predicate non-sargable"
        - "Functions always trigger a table lock"
        - "PostgreSQL and MySQL forbid functions in WHERE clauses"
      answer: 1
      explanation: "Unless an expression index exists on DATE(created_at), the planner cannot map a function output to the sorted raw column; rewriting as a half-open range (>= and <) restores index use."
scenario:
  prompt: |
    Your `orders` table has 80 million rows and an existing index on `(customer_id)`.
    A new dashboard query runs every few seconds and takes 4.2 seconds:
    ```sql
    SELECT id, total_cents, created_at
    FROM orders
    WHERE merchant_id = 9182 AND status = 'paid'
    ORDER BY created_at DESC
    LIMIT 50;
    ```
    Meanwhile, bulk order ingestion runs at 3,000 inserts/sec.
    Propose the right index design, explain why column order matters, and note what to watch after deploying it.
  hints:
    - "Check whether an equality column or the ORDER BY column should come first in a composite B-tree."
    - "Consider how INCLUDE or a covering index affects heap fetches, and how CONCURRENTLY avoids blocking writes."
  answer: |
    1. **Create a composite index** ordered by equality columns first, then the sort column:
       `CREATE INDEX CONCURRENTLY idx_orders_merchant_status_created ON orders (merchant_id, status, created_at DESC) INCLUDE (total_cents);`
    2. **Why this order works:** `merchant_id` and `status` are equality predicates that narrow the B-tree to a single contiguous slice already sorted by `created_at DESC`, letting the engine stop after 50 rows with no sort step. Including `total_cents` (and `id`, if not already in the leaf) enables an index-only scan.
    3. **Operational safety:** Use `CONCURRENTLY` (PostgreSQL) or `ALGORITHM=INPLACE, LOCK=NONE` (MySQL) so 3,000 inserts/sec are not blocked. Monitor index size, write latency, and whether `idx_orders_merchant_id` (if any) becomes redundant and can be dropped.
---

## Beginner

A **database index** is an auxiliary data structure—most commonly a **B-tree**—that lets a database find rows quickly without reading every page of a table. Without an index, a `WHERE` filter forces a **sequential scan** (full table scan), whose cost grows linearly with table size.

**Analogy:** A database index is like the alphabetical index at the back of a 1,000-page textbook. Instead of flipping through every page to find "Deadlocks," you jump straight to "D," read the page numbers, and open only those pages.

```mermaid
flowchart TD
  Query["SELECT * FROM users WHERE email = 'a@b.com'"] --> HasIdx{"Index on email?"}
  HasIdx -- "Yes" --> BTree["Traverse B-tree (O log N)"]
  BTree --> RowPtr["Read matching row pointer"]
  RowPtr --> Heap["Fetch 1 table page"]
  HasIdx -- "No" --> Seq["Sequential scan of all table pages"]
```

### When to add an index
- **High-selectivity filters:** Columns used in `WHERE` clauses that match a small fraction of rows (e.g., `user_id`, `email`, `order_number`).
- **Foreign keys and join columns:** Speeds up `JOIN` lookups and parent-delete checks.
- **Sorting and pagination:** Columns in `ORDER BY` or `GROUP BY` to avoid expensive in-memory or on-disk sorts.

### When not to add an index
- **Very small tables:** A sequential scan of a few pages is faster than traversing an index.
- **Low-cardinality columns alone:** Indexing a boolean column (`is_active`) rarely helps unless paired with another column or used in a partial index for the rare value.
- **Write-heavy tables with unused indexes:** Every extra index slows down `INSERT`, `UPDATE`, and `DELETE` operations.

## Intermediate

Indexes trade **storage space and write amplification** for **faster selective reads**. Understanding how the B-tree stores keys—and how the query planner chooses between scans—prevents both slow queries and bloated tables.

### Trade-offs and failure modes
- **Leftmost-prefix rule:** A composite B-tree index on `(a, b, c)` accelerates queries filtering on `(a)`, `(a, b)`, or `(a, b, c)`. A query filtering only on `(b)` or `(c)` generally cannot use the tree efficiently.
- **Equality before range:** Place equality columns (`=`) before range or sort columns (`>`, `<`, `BETWEEN`, `ORDER BY`). Once a range column appears, subsequent columns in the index cannot narrow the search further.
- **Write amplification and HOT updates:** Updating an indexed column forces index maintenance and can prevent heap-only tuple (HOT) optimizations in PostgreSQL, increasing vacuum and I/O load.
- **Index bloat:** Frequent updates and deletes leave half-empty B-tree pages, degrading cache hit rates until rebuilt (`REINDEX CONCURRENTLY`).

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Fillfactor | `70%–90%` (default `90%`) | Leaves free space in index pages to reduce page splits on random inserts |
| Partial index predicate | `WHERE status = 'pending'` | Indexes only the active/hot subset of rows, shrinking index size |
| Covering columns (`INCLUDE`) | `1–3` small columns | Enables index-only scans without bloating the B-tree key |
| Autovacuum / stats target | `100–1000` buckets | Keeps planner cardinality estimates accurate for skewed columns |

### Common mistakes
- **Non-sargable predicates:** Writing `WHERE LOWER(email) = '...'` or `WHERE id + 1 = 10` prevents the planner from using a plain index on `email` or `id`.
- **Duplicate or redundant indexes:** Keeping both `(tenant_id)` and `(tenant_id, created_at)` wastes RAM and write I/O because the composite index already covers `tenant_id` lookups.
- **Blocking production writes during creation:** Running `CREATE INDEX` without `CONCURRENTLY` (in PostgreSQL) acquires a write lock for the entire build duration.

## Worked Example

Suppose an `events` table has 20 million rows and queries filter by `tenant_id` and recent timestamps:

```sql
-- Slow query: scans all rows for tenant 42, then sorts in memory/disk
SELECT id, event_type, created_at
FROM events
WHERE tenant_id = 42
  AND created_at >= NOW() - INTERVAL '7 days'
ORDER BY created_at DESC
LIMIT 20;
```

Before indexing, `EXPLAIN (ANALYZE, BUFFERS)` shows a sequential scan:

```text
Limit  (actual time=812.4..812.5 rows=20 loops=1)
  ->  Sort  (actual time=812.4..812.4 rows=20 loops=1)
        Sort Key: created_at DESC
        Sort Method: top-N heapsort  Memory: 27kB
        ->  Seq Scan on events  (actual time=0.4..795.1 rows=18420 loops=1)
              Filter: ((tenant_id = 42) AND (created_at >= (now() - '7 days'::interval)))
              Rows Removed by Filter: 19981580
              Buffers: shared hit=12040 read=142310
```

Notice `Rows Removed by Filter: 19981580` and `142,310` disk page reads. Now add a composite covering index without blocking writes:

```sql
CREATE INDEX CONCURRENTLY idx_events_tenant_created
ON events (tenant_id, created_at DESC)
INCLUDE (event_type);
```

Re-running `EXPLAIN (ANALYZE, BUFFERS)` shows an `Index Only Scan` reading just a few pages in under 1 ms:

```text
Limit  (actual time=0.042..0.058 rows=20 loops=1)
  ->  Index Only Scan using idx_events_tenant_created on events
        Index Cond: ((tenant_id = 42) AND (created_at >= (now() - '7 days'::interval)))
        Heap Fetches: 0
        Buffers: shared hit=5
```

Putting `tenant_id` (equality) before `created_at DESC` (range + sort) lets the engine jump straight to tenant 42's newest 20 entries and stop immediately.
