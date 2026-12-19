---
slug: deadlocks
number: 40
title: Deadlocks
track: databases
summary: >-
  A deadlock occurs when tasks wait on each other in a cycle and none can
  proceed.
prerequisites:
  - pessimistic-locking
related:
  - race-conditions
  - distributed-locks
  - retries
quiz:
  beginner:
    - question: What is a deadlock?
      options:
        - A query that takes longer than 1 second
        - A database running out of disk space
        - >-
          A circular wait where two or more transactions each hold a lock the
          other needs, so none can proceed
        - A connection pool reaching 50% capacity
      answer: 2
      explanation: >-
        When Tx1 holds Lock A and waits for Lock B while Tx2 holds Lock B and
        waits for Lock A, neither can ever finish without external intervention.
    - question: How do relational databases like PostgreSQL and MySQL handle a deadlock?
      options:
        - They freeze permanently until the server is rebooted
        - They delete the locked rows
        - They automatically merge both transactions into one
        - >-
          A deadlock detector spots the cycle and aborts one victim transaction
          so the other can proceed
      answer: 3
      explanation: >-
        Databases periodically check the lock wait-for graph for cycles and roll
        back one transaction (returning a deadlock error) to break the cycle.
    - question: >-
        What is the most effective way to prevent multi-row deadlocks in
        application code?
      options:
        - >-
          Acquire locks in a consistent, deterministic order (e.g., sorted by
          primary key ID)
        - Disable all indexes
        - Use longer transactions
        - Increase statement_timeout to 1 hour
      answer: 0
      explanation: >-
        If every transaction acquires locks in ascending ID order (A before B),
        a circular wait cycle is mathematically impossible.
  intermediate:
    - question: >-
        What should an application do when a database aborts a transaction with
        a deadlock error (e.g., PostgreSQL 40P01 or MySQL 1213)?
      options:
        - Ignore the error and continue as if it committed
        - >-
          Roll back cleanly and retry the entire transaction from the beginning
          with small randomized backoff
        - >-
          Retry only the single failed UPDATE statement inside the aborted
          transaction
        - Restart the database server
      answer: 1
      explanation: >-
        The database rolled back the victim transaction, so all prior work in
        that transaction is gone; the app must re-execute the whole transaction
        from BEGIN (with bounded retries + jitter).
    - question: >-
        How can foreign key checks and index updates cause unexpected deadlocks
        even when transactions touch different child rows?
      options:
        - Foreign keys disable B-trees
        - Child rows always lock the entire database
        - >-
          Updating or inserting child rows acquires shared locks on the
          referenced parent row, or locks adjacent index gaps (in MySQL InnoDB),
          creating lock conflicts
        - Foreign keys only work in SERIALIZABLE mode
      answer: 2
      explanation: >-
        Batching inserts/updates in inconsistent orders across parent/child
        tables—or InnoDB gap locks on non-unique indexes—can create hidden lock
        cycles.
    - question: >-
        Why can lock upgrades (acquiring a shared lock first, then upgrading to
        an exclusive lock) cause deadlocks on a single row?
      options:
        - PostgreSQL forbids reading before writing
        - Shared locks cannot be used in SQL
        - Exclusive locks are only for DELETE
        - >-
          Tx1 and Tx2 both acquire a shared lock on Row X, then both try to
          upgrade to an exclusive lock on Row X—each waiting for the other to
          release its shared lock
      answer: 3
      explanation: >-
        If two transactions read with `FOR SHARE` and then `UPDATE` the same
        row, neither can upgrade until the other drops its shared lock;
        acquiring `FOR UPDATE` upfront avoids this.
scenario:
  prompt: >
    Your order-fulfillment service updates inventory for multi-item carts inside
    a transaction:

    ```python

    with db.transaction():
        for item in cart.items:  # in whatever order the user added them!
            db.execute(
                "UPDATE inventory SET qty = qty - %s WHERE sku = %s AND qty >= %s",
                [item.qty, item.sku, item.qty]
            )
    ```

    When two users check out at the same time with overlapping items (User 1 has
    `[SKU-B, SKU-A]`; User 2 has `[SKU-A, SKU-B]`), one fails with
    `DeadlockDetected (40P01)`.


    Explain why the deadlock occurs and list two complementary changes to
    eliminate and handle it.
  hints:
    - Look at the order of `cart.items` across the two transactions.
    - >-
      Also consider what happens if a rare deadlock still occurs (e.g., from
      another code path).
  answer: >
    1. **Why it deadlocks:** User 1 locks `SKU-B` then waits for `SKU-A`, while
    User 2 locks `SKU-A` then waits for `SKU-B`—forming a classic circular wait.

    2. **Prevent the cycle (canonical lock ordering):** Sort `cart.items`
    deterministically by `sku` (and deduplicate/aggregate quantities per `sku`)
    *before* executing the `UPDATE` loop. Now both transactions always lock
    `SKU-A` before `SKU-B`.

    3. **Resilience fallback:** Keep transactions short and wrap the transaction
    block in a **bounded retry loop** (e.g., up to 3 retries with 10–50 ms
    jittered backoff) specifically for transient deadlock/serialization
    SQLSTATEs (`40P01` / `40001`).
---

## Beginner

A **deadlock** occurs when two or more transactions are permanently stuck waiting for each other in a cycle: Transaction A holds a lock that Transaction B needs, while Transaction B holds a lock that Transaction A needs.

**Analogy:** Two polite drivers meet on a narrow one-lane bridge from opposite ends. Neither can back up because cars behind them are blocking the way, and neither can move forward until the other moves first.

```mermaid
flowchart LR
  T1["Tx 1 (holds Row A)"] -- "waits for Row B" --> T2["Tx 2 (holds Row B)"]
  T2 -- "waits for Row A" --> T1
```

### When deadlocks happen
- **Inconsistent lock ordering:** Updating `[Account 1, Account 2]` in one request and `[Account 2, Account 1]` in another.
- **Lock upgrades:** Two transactions both take a shared lock (`FOR SHARE`) on the same row and then both try to `UPDATE` it.
- **Batch updates in arbitrary order:** Bulk-updating lists of IDs in whatever order a user or JSON payload supplied them.

### When deadlocks cannot happen
- **Single-lock transactions:** A transaction that acquires at most one lock cannot form a wait cycle.
- **Canonical lock ordering:** If every transaction acquires locks in the exact same sorted order (e.g., ascending `id`), no cycle can ever form.

## Intermediate

Relational databases detect deadlocks automatically using a **wait-for graph** and abort one victim transaction after a brief detection delay (`deadlock_timeout`). While the database recovers automatically, frequent deadlocks hurt **tail latency** (due to `deadlock_timeout` waits) and **wasted work** (rolled-back transactions).

### Trade-offs and failure modes
- **Deadlock detection cost:** Checking the global wait-for graph on every lock wait is expensive, so databases wait `deadlock_timeout` (e.g., 1 second in PostgreSQL) before running the detector. Every deadlock therefore adds ~1 second of wasted latency before aborting!
- **InnoDB gap-lock deadlocks (MySQL):** Under `REPEATABLE READ`, InnoDB locks index gaps around `WHERE` ranges to prevent phantom rows. Two concurrent `INSERT`s or `UPDATE`s on non-overlapping keys in the same gap can deadlock unexpectedly.
- **Application-level vs. DB-level deadlocks:** A database only sees *its own* locks. If Tx1 holds a DB lock and waits on an in-process mutex/HTTP call while Tx2 holds that mutex and waits on the DB lock, the DB's deadlock detector cannot see the cycle—both hang until `lock_timeout` or request timeout fires.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| `deadlock_timeout` (PostgreSQL) | `200 ms–1 s` | Wait time before running deadlock cycle detection |
| `lock_timeout` | `500 ms–2 s` | Caps maximum wait even if no deadlock cycle exists |
| App deadlock retry count | `2–3` attempts + jitter | Recovers transparently when a rare deadlock victim is aborted |

### Common mistakes
- **Retrying only the failed SQL statement instead of the whole transaction:** Once a deadlock error occurs, the entire transaction is aborted—you must `ROLLBACK` and restart from `BEGIN`.
- **Sorting only in one endpoint:** All code paths that lock multiple rows in the same table must agree on the same canonical order (e.g., ascending primary key).
- **Holding DB locks while acquiring application mutexes or external locks:** Mixing lock domains hides cycles from the database's deadlock detector.
