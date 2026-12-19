---
slug: pessimistic-locking
number: 37
title: Pessimistic Locking
track: databases
summary: >-
  Pessimistic locking reserves a row or resource before modification to prevent
  conflicting work.
prerequisites:
  - race-conditions
related:
  - optimistic-locking
  - deadlocks
  - distributed-locks
quiz:
  beginner:
    - question: >-
        How does pessimistic locking prevent two transactions from modifying the
        same row concurrently?
      options:
        - >-
          It acquires an exclusive lock on the row upfront (e.g., SELECT ... FOR
          UPDATE) so other writers wait until COMMIT or ROLLBACK
        - It checks a version number only at the very end of the transaction
        - It duplicates the row for each transaction
        - It sends the query to a read replica
      answer: 0
      explanation: >-
        Pessimistic locking assumes conflicts are likely, so it locks the target
        row(s) as soon as they are read inside a transaction, forcing competing
        transactions to wait.
    - question: >-
        What happens if a transaction runs SELECT ... FOR UPDATE, acquires a row
        lock, and then makes a slow 5-second external HTTP call before
        committing?
      options:
        - The database automatically commits the transaction after 100 ms
        - >-
          Other transactions waiting on that row are blocked for all 5 seconds,
          tying up database connections and threads
        - The HTTP call runs inside the database engine
        - The row lock is shared with all other writers
      answer: 1
      explanation: >-
        Holding locks across slow network I/O or human think-time serializes
        traffic and can quickly exhaust the database connection pool.
    - question: >-
        Which SQL clause lets a worker skip rows that are already locked by
        another worker (ideal for DB-backed job queues)?
      options:
        - NOLOCK
        - ORDER BY RANDOM()
        - FOR UPDATE SKIP LOCKED
        - GROUP BY ALL
      answer: 2
      explanation: >-
        SKIP LOCKED skips rows currently locked by other transactions, allowing
        multiple queue workers to claim distinct jobs concurrently without
        blocking.
  intermediate:
    - question: What is the purpose of SELECT ... FOR UPDATE NOWAIT?
      options:
        - It disables all transaction isolation
        - It converts a write lock into a read-only snapshot
        - It locks every table in the database
        - >-
          It immediately throws an error if the target row is already locked
          instead of blocking the caller indefinitely
      answer: 3
      explanation: >-
        NOWAIT lets latency-sensitive endpoints fail fast (or return a clean
        busy error) when a row is contested rather than piling up waiting
        connections.
    - question: >-
        Why can pessimistic locking on multiple rows in arbitrary order cause
        deadlocks?
      options:
        - >-
          Transaction A locks Row 1 then waits for Row 2, while Transaction B
          locks Row 2 then waits for Row 1
        - Row locks are never released on COMMIT
        - B-tree indexes cannot lock more than one row
        - PostgreSQL forbids locking two rows in one transaction
      answer: 0
      explanation: >-
        Acquiring locks in inconsistent order creates a circular wait; sorting
        target IDs (e.g., always lock the lower account_id first) prevents cycle
        deadlocks.
    - question: >-
        In PostgreSQL, when is SELECT ... FOR SHARE (or FOR KEY SHARE) preferred
        over FOR UPDATE?
      options:
        - When you want to delete the row
        - >-
          When you only need to prevent other transactions from
          modifying/deleting the row while you read it, while still allowing
          concurrent readers to acquire FOR SHARE
        - When you want to bypass foreign key checks
        - When you want to lock the entire table
      answer: 1
      explanation: >-
        Shared row locks allow multiple concurrent readers to verify a parent
        row won't disappear (e.g., foreign key checks) while still blocking
        concurrent UPDATE/DELETE.
scenario:
  prompt: >
    Your wallet service transfers funds between accounts inside a transaction:

    1. `SELECT balance FROM accounts WHERE id = $from FOR UPDATE;`

    2. Call an external Fraud Scoring HTTP API (takes 300 ms–2,000 ms).

    3. `UPDATE accounts SET balance = balance - $amt WHERE id = $from;`

    4. `UPDATE accounts SET balance = balance + $amt WHERE id = $to;`

    5. `COMMIT;`


    During peak traffic, the connection pool saturates, transfers fail with lock
    timeouts, and occasional deadlocks appear in the logs.

    Identify every flaw in this transaction and show how to fix it.
  hints:
    - Never hold a DB row lock across a 2-second external HTTP call.
    - >-
      Look at the order of locking `$from` and `$to`, and check whether
      `lock_timeout` is set.
  answer: >
    1. **External HTTP call inside the lock:** Move the Fraud Scoring API call
    *before* opening the DB transaction so the `FOR UPDATE` lock is held for ~2
    ms instead of 2,000 ms.

    2. **Deadlock risk on `$from` / `$to`:** If User A transfers to User B while
    User B transfers to User A, locking in `$from` then `$to` order can
    deadlock. **Sort the two account IDs** (`min(from, to)` then `max(from,
    to)`) and lock both upfront with `WHERE id IN ($1, $2) ORDER BY id FOR
    UPDATE`.

    3. **Bound wait time:** Set a short `SET LOCAL lock_timeout = '500ms'` (or
    `NOWAIT`) inside the transaction and verify `balance >= $amt` in SQL before
    debiting.
---

## Beginner

**Pessimistic locking** acquires an exclusive lock on a database row *before* reading or modifying it, forcing any other transaction that wants to change the same row to wait until the first transaction commits or rolls back.

**Analogy:** Pessimistic locking is like taking the physical key to a single-person restroom. While you are inside, anyone else who needs it waits in line outside until you come out and return the key.

```mermaid
sequenceDiagram
  participant T1 as "Tx 1"
  participant T2 as "Tx 2"
  participant DB as "Database Row"
  T1->>DB: BEGIN + SELECT FOR UPDATE
  DB-->>T1: Lock granted + row data
  T2->>DB: BEGIN + SELECT FOR UPDATE
  Note over T2,DB: Tx 2 blocks waiting for Tx 1
  T1->>DB: UPDATE + COMMIT
  DB-->>T2: Lock granted + updated row data
```

### When to use pessimistic locking
- **High-contention hot rows:** Inventory counts, bank balances, or seat reservations where optimistic retries would constantly collide.
- **Short, self-contained DB transactions:** Operations that read, validate, update, and commit within a few milliseconds without external network calls.
- **Worker queues in SQL:** Using `FOR UPDATE SKIP LOCKED` so multiple workers claim distinct rows without blocking each other.

### When not to use pessimistic locking
- **Across human think-time or external APIs:** Never hold a database lock while waiting for a user to click "Save" or an external payment gateway to respond.
- **Read-heavy workloads with rare conflicts:** Optimistic locking avoids lock acquisition and blocking altogether.

## Intermediate

Pessimistic locking trades **reduced concurrency (blocking)** for **guaranteed serialization without retry storms** on contested rows.

### Trade-offs and failure modes
- **Lock contention & pool exhaustion:** If 50 requests try to lock the same hot row, 49 sit idle holding open database connections while waiting. Without a `lock_timeout` or `NOWAIT`, the entire connection pool can stall.
- **Deadlocks:** Locking multiple rows in inconsistent order (Tx1 locks Row A then Row B; Tx2 locks Row B then Row A) causes a circular wait. Always acquire multi-row locks in a deterministic canonical order (e.g., `ORDER BY id`).
- **Missing index = table-wide lock escalation:** In InnoDB (MySQL), `SELECT ... FOR UPDATE` locks every index record it scans. If the `WHERE` column is unindexed, InnoDB scans and locks *every row in the table*, stalling unrelated traffic.
- **Lock modes (`FOR UPDATE` vs. `FOR SHARE` vs. `SKIP LOCKED`):**
  - `FOR UPDATE`: Exclusive lock; blocks other `FOR UPDATE`, `FOR SHARE`, `UPDATE`, and `DELETE`.
  - `FOR SHARE`: Shared lock; blocks writes while allowing other `FOR SHARE` readers.
  - `FOR UPDATE SKIP LOCKED`: Non-blocking queue claim pattern; skips already-locked rows.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| `lock_timeout` | `200 ms–2 s` | Fails fast if a lock cannot be acquired, protecting connection pools |
| `idle_in_transaction_session_timeout` | `5 s–30 s` | Kills abandoned transactions that forgot to commit and still hold locks |
| `NOWAIT` / `SKIP LOCKED` | Per-query clause | Chooses fail-fast (`NOWAIT`) or non-blocking queue dequeue (`SKIP LOCKED`) |

### Common mistakes
- **Forgetting an index on the `FOR UPDATE` predicate:** Turns a single-row lock into a full-table scan lock.
- **Calling external HTTP/gRPC services inside a transaction:** Turns a 2 ms lock into a 2-second bottleneck.
- **Using `READ COMMITTED` without `FOR UPDATE`:** Reading `balance` in a plain `SELECT` and then running `UPDATE` allows two transactions to read the same stale balance simultaneously.
