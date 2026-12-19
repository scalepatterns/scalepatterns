---
slug: transactions-and-acid
number: 241
title: Transactions and ACID
track: ai-backend
summary: >-
  Atomicity, Consistency, Isolation, and Durability guarantees for
  multi-statement database writes.
prerequisites:
  - sql-fundamentals
related:
  - sqlalchemy-orm
  - idempotency
  - background-jobs
quiz:
  beginner:
    - question: What does the Atomicity guarantee in ACID mean?
      options:
        - Data is compressed into the smallest possible bytes on disk
        - >-
          All statements in a transaction succeed together or roll back
          completely so no partial state is persisted
        - Every query runs on a single CPU core
        - Transactions never lock rows
      answer: 1
      explanation: >-
        Atomicity ensures all-or-nothing execution: if the second statement in a
        transaction fails or the process crashes before COMMIT, the database
        undoes the first statement.
    - question: >-
        Which SQL command permanently saves all changes made since `BEGIN`?
      options:
        - SAVEPOINT
        - ROLLBACK
        - COMMIT
        - EXPLAIN
      answer: 2
      explanation: >-
        `COMMIT` makes the transaction's changes durable and visible to other
        sessions, whereas `ROLLBACK` aborts and undoes them.
    - question: >-
        Why is `SELECT balance ...` in Python followed by `UPDATE accounts ...`
        without a transaction or row lock unsafe under concurrency?
      options:
        - Python cannot parse SQL decimals
        - >-
          Two concurrent requests can read the same stale balance and overwrite
          each other's deductions (lost update)
        - PostgreSQL rejects `UPDATE` statements after `SELECT`
        - The database automatically deletes the row
      answer: 1
      explanation: >-
        Without a transaction and row lock (`SELECT ... FOR UPDATE`) or atomic
        conditional `UPDATE`, two concurrent requests can both pass the balance
        check and overdraw the account.
  intermediate:
    - question: >-
        In PostgreSQL's default `READ COMMITTED` isolation level, what happens if
        two transactions run `SELECT ... FOR UPDATE` on the same row?
      options:
        - Both read and update the row simultaneously without waiting
        - >-
          The second transaction blocks until the first commits or rolls back,
          then re-evaluates the latest committed row
        - PostgreSQL immediately drops the database connection
        - The first transaction is silently rolled back
      answer: 1
      explanation: >-
        `FOR UPDATE` acquires a row-level exclusive lock, serializing concurrent
        writers on that specific row so neither operates on stale data.
    - question: >-
        What is a deadlock in a relational database, and how do you prevent it in
        application code?
      options:
        - >-
          Two transactions wait on each other's locks in opposite order; prevent
          it by acquiring locks in a consistent canonical order (e.g., sorted by
          ID)
        - A query that returns zero rows; prevent it with `LIMIT 1`
        - A full disk; prevent it with `VACUUM`
        - A slow `SELECT`; prevent it by disabling indexes
      answer: 0
      explanation: >-
        If Transaction A locks row 1 then requests row 2, while Transaction B
        locks row 2 then requests row 1, neither can proceed. Locking IDs in
        ascending order eliminates the cycle.
    - question: >-
        Why should you avoid calling an external LLM API while holding an open
        database transaction?
      options:
        - PostgreSQL blocks outbound HTTP requests from the same host
        - >-
          Network calls take seconds and hold DB connections and row locks open,
          exhausting the connection pool and blocking other writers
        - External APIs invalidate SQL syntax
        - Transactions automatically time out after 10 milliseconds
      answer: 1
      explanation: >-
        Keep transactions short and strictly local to database operations. Do
        external HTTP/LLM calls before `BEGIN` or after `COMMIT` (or via a
        background job / outbox).
scenario:
  prompt: |
    Your AI SaaS deducts prepaid credits before running an image generation job.
    Currently the handler does:
    1. `SELECT credits FROM wallets WHERE tenant_id = $1` (sees `10`)
    2. `await call_image_api(...)` (takes 4 seconds)
    3. `UPDATE wallets SET credits = credits - 5 WHERE tenant_id = $1`
    4. `INSERT INTO usage_ledger (...)`

    Under concurrent requests from the same tenant, wallets go negative (`-15`), and sometimes step 3 succeeds while step 4 fails.
    Redesign this flow using proper transactions and locking.
  hints:
    - Separate the fast atomic credit reservation from the slow 4-second external API call.
    - Consider `BEGIN` + `UPDATE ... WHERE credits >= 5` or `SELECT ... FOR UPDATE` + `COMMIT`.
  answer: |
    1. **Do not hold a DB transaction across the 4-second external API call.**
    2. **Reserve credits atomically before calling the API:**
       ```sql
       BEGIN;
       UPDATE wallets
       SET credits = credits - 5
       WHERE tenant_id = $1 AND credits >= 5
       RETURNING credits;
       -- If 0 rows returned: ROLLBACK and return 402/429
       INSERT INTO usage_ledger (tenant_id, delta, status) VALUES ($1, -5, 'reserved');
       COMMIT;
       ```
       Using a single conditional `UPDATE ... WHERE credits >= 5` (or `SELECT ... FOR UPDATE` inside `BEGIN/COMMIT`) prevents negative balances under concurrency, and wrapping both writes in one transaction guarantees `wallets` and `usage_ledger` stay consistent.
    3. **Call `call_image_api(...)` outside the transaction.** If the API call fails permanently, run a separate compensating transaction to refund `+5` credits and mark the ledger entry `'refunded'`.
---

## Beginner

A **database transaction** groups one or more SQL statements into a single unit of work that follows **ACID** properties:
- **Atomicity:** All statements succeed together (`COMMIT`) or all are undone (`ROLLBACK`).
- **Consistency:** Every committed transaction leaves constraints, foreign keys, and invariants valid.
- **Isolation:** Concurrent transactions do not corrupt each other's intermediate state.
- **Durability:** Once `COMMIT` returns, changes survive crashes (via write-ahead logging).

**Analogy:** Transferring money between two bank accounts is like moving cash from one envelope to another inside a locked room. Either both envelopes are updated and the door opens (`COMMIT`), or everything is put back as it was (`ROLLBACK`)—nobody ever sees money vanished from one envelope without appearing in the other.

```mermaid
flowchart TD
  Begin["BEGIN Transaction"] --> Lock["UPDATE / SELECT FOR UPDATE"]
  Lock --> Check{"Valid state?"}
  Check -- "Yes" --> Write["INSERT usage_ledger"]
  Write --> Commit["COMMIT - Durable"]
  Check -- "No" --> Rollback["ROLLBACK - Undo all"]
```

### When transactions are essential
- **Multi-table invariants:** Deducting credits and inserting an audit ledger row together.
- **Read-modify-write under concurrency:** Preventing two simultaneous requests from overspending the same quota or claiming the same queued job.

### When a single statement is enough
- Simple single-row reads (`SELECT`) or independent inserts do not need explicit multi-statement `BEGIN`/`COMMIT` blocks (each statement runs in its own implicit transaction).

## Intermediate

Transactions trade **concurrency throughput** for **correctness**. Stronger isolation and wider locks prevent subtle race conditions, but holding locks too long creates contention, pool exhaustion, and deadlocks.

### Trade-offs and failure modes
- **Lost updates at `READ COMMITTED`:** PostgreSQL's default isolation level (`READ COMMITTED`) prevents dirty reads, but two transactions doing `SELECT` then `UPDATE` can still overwrite each other unless you use `SELECT ... FOR UPDATE` or an atomic `UPDATE ... WHERE ...`.
- **Serialization failures:** At `REPEATABLE READ` or `SERIALIZABLE`, concurrent conflicting writes raise SQLSTATE `40001` (`serialization_failure`). Application code must catch and retry the entire transaction.
- **Long transactions holding locks/connections:** Calling an LLM API (`2–30s`) inside `BEGIN ... COMMIT` holds a DB connection from the pool and blocks concurrent writers on locked rows.
- **Deadlocks:** Locking rows in inconsistent orders across transactions causes Postgres to abort one transaction (`40P01`).

### PostgreSQL isolation levels and locking tools

| Mechanism | Guarantee | Trade-off |
| --- | --- | --- |
| `READ COMMITTED` (default) | Each statement sees latest committed data | Vulnerable to read-then-write races without `FOR UPDATE` |
| `REPEATABLE READ` | Snapshot fixed at transaction start | Concurrent write conflicts fail with `40001` (must retry) |
| `SERIALIZABLE` | Equivalent to serial execution | Highest retry rate under write contention |
| `SELECT ... FOR UPDATE SKIP LOCKED` | Claims next unlocked row | Ideal for Postgres-backed job queues without blocking |

### Common mistakes
- **Checking balance in Python before `UPDATE`:** Always enforce invariants in SQL (`WHERE credits >= $cost`) or lock the row with `FOR UPDATE`.
- **Forgetting to retry `40001` / `40P01`:** Higher isolation levels require an application-level retry loop around the transaction.
- **Swallowing exceptions before `ROLLBACK`:** Always use context managers (`async with session.begin():`) so exceptions roll back automatically.

## Worked Example

Here is an atomic credit reservation in PostgreSQL that prevents negative balances under concurrent requests and keeps the slow LLM call outside the transaction.

```sql
-- Step 1: Fast atomic reservation (< 5 ms)
BEGIN;

UPDATE tenant_wallets
SET balance_cents = balance_cents - 25
WHERE tenant_id = 'ten_42'
  AND balance_cents >= 25
RETURNING balance_cents;

-- Application checks: if 0 rows returned, execute ROLLBACK and return HTTP 402/429.
-- Otherwise, record the reservation in the same transaction:
INSERT INTO credit_ledger (tenant_id, delta_cents, reason, status)
VALUES ('ten_42', -25, 'inference_request', 'reserved');

COMMIT;

-- Step 2: Call external LLM API OUTSIDE the transaction.
-- Step 3: On permanent failure, run a separate compensating transaction:
BEGIN;
UPDATE tenant_wallets
SET balance_cents = balance_cents + 25
WHERE tenant_id = 'ten_42';

INSERT INTO credit_ledger (tenant_id, delta_cents, reason, status)
VALUES ('ten_42', 25, 'inference_refund', 'refunded');
COMMIT;
```

By using `WHERE balance_cents >= 25` on the `UPDATE`, PostgreSQL acquires a row lock on `ten_42`, evaluates the condition against the latest committed row, and guarantees `balance_cents` never goes negative even under hundreds of concurrent requests.
