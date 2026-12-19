---
slug: database-migrations
number: 81
title: Database Migrations
track: data-dr
summary: >-
  Production database migrations should be backward compatible with both old and
  new application versions.
prerequisites:
  - rolling-deployments
  - replication
related:
  - schema-versioning
  - rollbacks
  - feature-flags
quiz:
  beginner:
    - question: >-
        Why must a production database migration remain compatible with the
        previous application version during a rolling deployment?
      options:
        - Because databases automatically delete old tables after 60 seconds
        - Because SQL does not support transactions on DDL statements
        - >-
          Because old and new application pods run simultaneously and query the
          same schema
        - Because rolling deployments shut down all instances before migrating
      answer: 2
      explanation: >-
        During a rolling deployment or canary release, old and new application
        versions share the same database concurrently, so any breaking schema
        change will crash the old pods.
    - question: >-
        What is the first phase of an expand/contract (parallel change)
        migration?
      options:
        - Drop the old column immediately to save disk space
        - Rename the existing column in place
        - Pause all production traffic for a maintenance window
        - >-
          Add the new column or table as nullable/optional while keeping the old
          one intact
      answer: 3
      explanation: >-
        In the expand phase, you add the new schema structure alongside the old
        one so existing application code continues working without interruption.
    - question: >-
        Which DDL operation is most likely to block production reads and writes
        on a large PostgreSQL table?
      options:
        - >-
          Creating an index without CONCURRENTLY, or rewriting a column type
          with ALTER TABLE
        - >-
          Adding a nullable column with no default or a constant default in
          modern versions
        - Adding a new separate lookup table
        - Inserting a row into a migrations tracking table
      answer: 0
      explanation: >-
        Non-concurrent index creation or full table rewrites acquire an ACCESS
        EXCLUSIVE or SHARE lock that blocks concurrent writes (and sometimes
        reads) while scanning millions of rows.
  intermediate:
    - question: >-
        During a backfill of 50 million rows in a newly added column, what
        happens if you run a single UPDATE statement across the entire table?
      options:
        - The database automatically throttles it to 100 rows per second
        - >-
          It holds row locks, bloats WAL/replication lag, and can exhaust IOPS
          or trigger timeouts
        - It skips rows that are currently being read by replicas
        - It converts the table into an unlogged table
      answer: 1
      explanation: >-
        A single massive UPDATE locks millions of rows, generates a huge burst
        of write-ahead log (WAL) traffic, spikes replication lag, and can cause
        deadlocks or I/O saturation.
    - question: >-
        In PostgreSQL, why should you set a short lock_timeout before running
        ALTER TABLE in a migration?
      options:
        - To make the migration run faster by skipping constraint checks
        - To automatically drop active connections from read replicas
        - >-
          To prevent a waiting DDL lock from queuing behind a long query and
          blocking all subsequent queries
        - To bypass foreign key validation
      answer: 2
      explanation: >-
        An ALTER TABLE waiting for an ACCESS EXCLUSIVE lock blocks all later
        SELECT/INSERT/UPDATE queries behind it in the lock queue; a short
        lock_timeout fails the migration safely instead of causing an outage.
    - question: >-
        When is it safe to execute the final contract phase (dropping the legacy
        column)?
      options:
        - Immediately after the expand SQL script finishes
        - Simultaneously with the backfill job
        - Before deploying any application code that writes to the new column
        - >-
          Only after all old application instances are retired, backfills are
          complete, and rollback no longer needs the old column
      answer: 3
      explanation: >-
        Dropping the old column is irreversible without a restore; you must wait
        until zero running instances read or write it and the release is stable
        past the rollback window.
scenario:
  prompt: >
    Your team needs to split a `users.full_name` column into `users.first_name`
    and `users.last_name` on a 40-million-row PostgreSQL table serving 5,000
    QPS.

    A junior engineer proposes running:

    ```sql

    ALTER TABLE users RENAME COLUMN full_name TO first_name;

    ALTER TABLE users ADD COLUMN last_name TEXT NOT NULL DEFAULT '';

    ```

    in a single migration right before deploying the new application code.


    Explain why this will cause an outage and outline a zero-downtime
    expand/contract plan.
  hints:
    - >-
      Think about what happens to currently running application pods when
      full_name disappears.
    - >-
      Consider how to backfill 40 million rows without locking the table or
      spiking replication lag.
  answer: >
    - **Why it causes an outage:** Renaming `full_name` immediately breaks all
    running old-version pods that still `SELECT` or `INSERT` `full_name`.
    Running a massive update or lock-acquiring DDL without `lock_timeout` also
    risks queuing all production queries behind the `ALTER TABLE` lock.


    **Zero-downtime expand/contract plan**

    1. **Expand:** Add `first_name TEXT` and `last_name TEXT` as nullable
    columns (with a short `lock_timeout` and retry loop). Keep `full_name`
    untouched.

    2. **Dual-write:** Deploy application code that writes both `full_name` and
    `(first_name, last_name)` on every insert/update, while still reading
    `full_name` (or falling back to it).

    3. **Batched backfill:** Run an idempotent background job updating
    1,000–5,000 rows per batch with a brief sleep between batches, monitoring
    replication lag and DB CPU.

    4. **Switch reads & add constraints:** Deploy code that reads `first_name`
    and `last_name`. Add `NOT NULL` using a `NOT VALID` check constraint
    followed by `VALIDATE CONSTRAINT` (which avoids an `ACCESS EXCLUSIVE` scan
    lock).

    5. **Contract:** After the rollback window passes and zero code references
    `full_name`, stop writing `full_name` and drop the column in a final
    migration.
---

## Beginner

**Database migrations** are version-controlled, repeatable scripts that evolve a database schema (tables, columns, indexes, constraints) alongside application code. In production, migrations must be **backward compatible** so both the currently running application version and the newly deploying version can operate safely at the same time.

**Analogy:** Imagine replacing the engine of a train while it is still moving. You cannot simply remove the old engine and leave the cars unpowered for ten minutes. Instead, you couple a second engine alongside the first, shift the load over gradually, and only uncouple the old engine once the new one is carrying the entire train.

```mermaid
flowchart TD
  Expand["1. Expand: Add nullable new column"] --> DualWrite["2. Dual-write: App writes old and new"]
  DualWrite --> Backfill["3. Backfill: Copy old rows in small batches"]
  Backfill --> SwitchRead["4. Switch reads to new column"]
  SwitchRead --> Contract["5. Contract: Drop old column after rollback window"]
```

### Avoiding production table locks
- **Lock-safe DDL:** Standard `ALTER TABLE` or `CREATE INDEX` statements can block all reads and writes on a busy table. Use online variants like `CREATE INDEX CONCURRENTLY` (PostgreSQL) and set a short `lock_timeout` so migrations never stall live traffic.

### When to use expand/contract
- **Renaming or splitting columns:** Keep the old column until all readers and writers have moved.
- **Changing column types or constraints:** Add a new column, backfill, validate constraints online, then swap.
- **Zero-downtime rolling deployments:** Whenever old and new pods share the same database concurrently.

### When a simple migration is fine
- **Purely additive changes:** Adding a brand-new table or an optional nullable column that existing code ignores.
- **Non-production environments:** Local development or ephemeral test databases where downtime is irrelevant.

## Intermediate

Schema changes in high-throughput databases are constrained by **lock acquisition**, **table rewrites**, and **replication lag**. Even a fast metadata-only `ALTER TABLE` can cause an outage if it gets stuck in a lock queue.

### Trade-offs and failure modes
- **Lock-queue pileups:** In PostgreSQL, `ALTER TABLE` requests an `ACCESS EXCLUSIVE` lock. If a long-running analytics query holds a `SHARE` lock on the table, the `ALTER TABLE` waits—and every new `SELECT` or `UPDATE` queues behind the `ALTER TABLE`, stalling the entire service.
- **Table rewrites and I/O storms:** Operations that rewrite every row (such as changing `INT` to `TEXT` or creating a standard index without `CONCURRENTLY`) saturate disk IOPS and block writes for minutes or hours.
- **Unbounded backfills:** Updating millions of rows in one transaction bloats MVCC dead tuples, spikes WAL generation, and causes read replicas to fall far behind.
- **Irreversible drops:** Dropping a column or table before the rollback window closes turns a routine code rollback into a full point-in-time database restore.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| `lock_timeout` | `1s–5s` | Fails DDL fast instead of blocking the query queue |
| `statement_timeout` | `5s–30s` | Prevents runaway migration statements from holding locks |
| Backfill batch size | `1,000–5,000 rows` | Bounds transaction size, lock duration, and WAL spikes |
| Inter-batch sleep | `50ms–500ms` | Gives replicas and vacuum time to catch up |

### Common mistakes
- **Running migrations inside app startup:** If 20 pods boot at once and race to run DDL, they can deadlock or apply conflicting states; run migrations as a dedicated pre-deploy job.
- **Forgetting `CREATE INDEX CONCURRENTLY`:** Standard `CREATE INDEX` blocks all writes on the table until the index build finishes.
- **Adding `NOT NULL` directly on large tables:** Use `ADD CONSTRAINT ... CHECK (col IS NOT NULL) NOT VALID` followed by `VALIDATE CONSTRAINT`, which takes a lighter lock and allows concurrent reads/writes.

## Worked Example

Below is an expand/contract SQL sequence in PostgreSQL to split `users.full_name` into `first_name` and `last_name` without downtime.

```sql
-- Phase 1: EXPAND (safe while old app v1 is running)
SET lock_timeout = '2s';

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS first_name TEXT,
  ADD COLUMN IF NOT EXISTS last_name TEXT;

-- Phase 2: Deploy app v2 (dual-writes full_name, first_name, last_name; reads full_name)

-- Phase 3: BACKFILL in small, idempotent batches (run via worker/script)
WITH batch AS (
  SELECT id, full_name
  FROM users
  WHERE first_name IS NULL
    AND full_name IS NOT NULL
  LIMIT 2000
  FOR UPDATE SKIP LOCKED
)
UPDATE users u
SET
  first_name = split_part(b.full_name, ' ', 1),
  last_name  = NULLIF(substr(b.full_name, length(split_part(b.full_name, ' ', 1)) + 2), '')
FROM batch b
WHERE u.id = b.id;
-- Repeat until 0 rows updated, sleeping 100ms between batches.

-- Phase 4: Deploy app v3 (reads first_name/last_name, still dual-writes full_name)
-- Validate non-null online without blocking writes:
SET lock_timeout = '2s';
ALTER TABLE users
  ADD CONSTRAINT users_first_name_not_null CHECK (first_name IS NOT NULL) NOT VALID;
ALTER TABLE users
  VALIDATE CONSTRAINT users_first_name_not_null;

-- Phase 5: CONTRACT (after rollback window closes and v3 is stable)
-- Deploy app v4 that no longer references full_name, then drop column:
SET lock_timeout = '2s';
ALTER TABLE users DROP COLUMN IF EXISTS full_name;
```
