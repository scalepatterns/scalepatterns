---
slug: race-conditions
number: 39
title: Race Conditions
track: databases
summary: >-
  A race condition occurs when correctness depends on unpredictable interleaving
  of concurrent operations.
prerequisites: []
related:
  - optimistic-locking
  - pessimistic-locking
  - idempotency
quiz:
  beginner:
    - question: What is a race condition?
      options:
        - >-
          A bug where the correctness of a system depends on the unpredictable
          timing or interleaving of concurrent operations
        - A query that runs faster than 1 millisecond
        - Two databases competing to see which has more CPU
        - An index that is larger than the table
      answer: 0
      explanation: >-
        When multiple requests, threads, or processes read and write shared
        state concurrently without proper synchronization, different execution
        timings produce corrupted or inconsistent results.
    - question: What is a 'check-then-act' (TOCTOU) race condition?
      options:
        - Checking a SQL syntax error before running a query
        - >-
          Checking a condition (like balance >= 50) in one step, then acting on
          it (deducting 50) in a separate non-atomic step while another request
          changes the value in between
        - Testing a backup restore once a month
        - Validating JSON schema in the browser
      answer: 1
      explanation: >-
        Time-of-Check to Time-of-Use (TOCTOU) bugs happen because the state can
        change between the check and the update.
    - question: >-
        Why do race conditions often pass unit tests and only appear in
        production?
      options:
        - Unit tests disable database indexes
        - Production servers use different SQL keywords
        - >-
          Unit tests run sequentially or with low concurrency, whereas
          production handles many overlapping requests simultaneously
        - Production networks always drop 50% of packets
      answer: 2
      explanation: >-
        Race conditions require specific timing windows (two requests
        overlapping in the same millisecond), which rarely occur in
        single-threaded local tests.
  intermediate:
    - question: >-
        Two concurrent requests both execute `SELECT count FROM coupons WHERE
        code = 'SAVE20'` (both read 1), and both execute `UPDATE coupons SET
        count = count - 1`. What anomaly is this if they used plain READ
        COMMITTED without a WHERE guard?
      options:
        - Phantom read only
        - Split-brain
        - Deadlock
        - Lost update / negative inventory from non-atomic check-then-act
      answer: 3
      explanation: >-
        Both requests passed the application-level `count > 0` check before
        either decremented, driving `count` to -1. A single atomic `UPDATE
        coupons SET count = count - 1 WHERE code = 'SAVE20' AND count > 0` fixes
        it.
    - question: >-
        How does a database UNIQUE constraint prevent race conditions on 'insert
        if not exists' (e.g., user registration by email)?
      options:
        - >-
          It enforces uniqueness atomically inside the storage engine, so two
          concurrent inserts race to the index and only one succeeds while the
          other gets a duplicate-key error
        - It runs all inserts in a cron job
        - It locks the entire database for 10 seconds
        - It disables READ COMMITTED
      answer: 0
      explanation: >-
        Checking `SELECT ... WHERE email = ?` in app code before `INSERT` is a
        classic TOCTOU race; a `UNIQUE` index (optionally with `INSERT ... ON
        CONFLICT DO NOTHING`) makes uniqueness atomic.
    - question: What is 'write skew' in Snapshot Isolation (PostgreSQL REPEATABLE READ)?
      options:
        - Writing data to the wrong shard
        - >-
          Two transactions read overlapping data, then update DIFFERENT rows in
          a way that violates a shared invariant (e.g., leaving 0 doctors on
          call)
        - Clock drift between two database replicas
        - A disk sector failing during a write
      answer: 1
      explanation: >-
        Because Snapshot Isolation only detects write-write conflicts on the
        *same* row, two transactions modifying different rows based on a shared
        snapshot can violate cross-row invariants unless using `SERIALIZABLE` or
        `SELECT ... FOR UPDATE`.
scenario:
  prompt: >
    Your promo-code endpoint allows each user to redeem a coupon once (`max_uses
    = 100`).

    Currently the code runs under default `READ COMMITTED` isolation:

    ```sql

    -- Step 1: check user hasn't redeemed

    SELECT id FROM redemptions WHERE user_id = $1 AND coupon_id = $2;

    -- Step 2: check coupon has uses left

    SELECT uses_left FROM coupons WHERE id = $2;

    -- Step 3 (if both ok): insert redemption & decrement

    INSERT INTO redemptions (user_id, coupon_id) VALUES ($1, $2);

    UPDATE coupons SET uses_left = uses_left - 1 WHERE id = $2;

    ```

    During a marketing push, a single user double-clicks "Apply" and redeems the
    coupon twice, and `uses_left` drops to `-14`.


    Identify the two race conditions and rewrite the SQL/schema to make it
    race-free.
  hints:
    - How can you enforce 'once per user' at the schema level?
    - >-
      How can you make checking and decrementing `uses_left` a single atomic
      statement?
  answer: |
    1. **Two TOCTOU race conditions:**
       - Double-clicking sends two concurrent requests that both pass Step 1 (`SELECT` finds 0 rows) and both insert into `redemptions`.
       - Multiple users pass Step 2 (`uses_left > 0`) concurrently and drive `uses_left` negative.
    2. **Race-free fix:**
       - Add a **`UNIQUE (user_id, coupon_id)` constraint** on `redemptions` and wrap both writes in one transaction:
         ```sql
         BEGIN;
         INSERT INTO redemptions (user_id, coupon_id) VALUES ($1, $2);
         -- Fails immediately with unique_violation if user already redeemed!

         UPDATE coupons
         SET uses_left = uses_left - 1
         WHERE id = $2 AND uses_left > 0
         RETURNING uses_left;
         -- If 0 rows returned, ROLLBACK and return "Coupon exhausted"
         COMMIT;
         ```
       - Because PostgreSQL locks the `coupons` row during `UPDATE` and evaluates `WHERE uses_left > 0` on the latest committed row, `uses_left` can never go below `0`.
---

## Beginner

A **race condition** happens when two or more concurrent operations access and modify shared data at the same time, and the final outcome depends on which operation happens to win the timing race.

**Analogy:** Imagine two roommates checking the fridge at the same time, both seeing 1 carton of milk left, and both ordering groceries—or both trying to withdraw the last $50 from a joint bank account at two ATMs at the exact same second. Because neither knew the other was acting, the account goes negative.

```mermaid
sequenceDiagram
  participant R1 as "Request 1"
  participant R2 as "Request 2"
  participant DB as "Database (stock=1)"
  R1->>DB: SELECT stock (gets 1)
  R2->>DB: SELECT stock (gets 1)
  Note over R1,R2: Both see stock >= 1!
  R1->>DB: UPDATE stock = stock - 1 (now 0)
  R2->>DB: UPDATE stock = stock - 1 (now -1!)
```

### When race conditions appear
- **Check-then-act in application code:** Reading a value (`SELECT`), checking an `if` condition in code, and then writing (`UPDATE`/`INSERT`) in a separate query.
- **Double-clicks and automatic retries:** Two identical requests arriving milliseconds apart without idempotency or unique constraints.
- **Read-modify-write counters:** Computing `new_val = old_val + 1` in app memory instead of `SET count = count + 1` in SQL.

### When operations are naturally safe
- **Single atomic SQL statements:** `UPDATE ... SET count = count - 1 WHERE id = $1 AND count > 0` acquires a row lock and checks the condition atomically.
- **Database-enforced invariants:** `UNIQUE` constraints and `CHECK (balance >= 0)` constraints cannot be bypassed by concurrent timing.

## Intermediate

Eliminating race conditions requires moving invariants from **racy application-level checks** into **atomic database operations, constraints, or proper isolation levels**.

### Trade-offs and failure modes
- **Isolation level surprises:**
  - *Read Committed (default in PostgreSQL):* Each statement sees a fresh snapshot, so `SELECT` followed by `UPDATE` in the same transaction is still vulnerable to lost updates unless you use `FOR UPDATE` or atomic `UPDATE ... WHERE`.
  - *Repeatable Read / Snapshot Isolation:* Prevents non-repeatable reads and lost updates on the *same* row, but still allows **write skew** across *different* rows.
  - *Serializable:* Prevents all concurrency anomalies, at the cost of serialization failures (`40001`) that your application must be prepared to retry.
- **Application-level "if not exists" checks:** Checking `SELECT` before `INSERT` always has a race window; rely on `UNIQUE` constraints + `INSERT ... ON CONFLICT` instead.
- **Read-modify-write on JSON blobs:** Updating one key inside a JSON column by reading the whole JSON object in app code, mutating it, and writing it back overwrites concurrent edits to *other* keys.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Transaction isolation | `READ COMMITTED` + atomic SQL, or `SERIALIZABLE` | Balances throughput against automatic anomaly prevention |
| Schema constraints | `UNIQUE`, `CHECK (stock >= 0)` | Guarantees invariants even if application code has a bug |
| Serialization retry budget | `2–5` retries | Handles `40001` serialization conflicts cleanly |

### Common mistakes
- **Testing concurrency with sequential integration tests:** Always write parallel stress tests (e.g., 20 concurrent goroutines/promises hitting the same endpoint) for money, inventory, and uniqueness flows.
- **Using `application_id` checks without a `UNIQUE` index:** A `SELECT` check is a hint, never a guarantee.
- **Assuming `BEGIN ... COMMIT` automatically locks everything you read:** Plain `SELECT` statements in `READ COMMITTED` and `REPEATABLE READ` do not acquire write locks.
