---
slug: optimistic-locking
number: 36
title: Optimistic Locking
track: databases
summary: >-
  Optimistic locking assumes collisions are uncommon and checks a version or
  timestamp at commit time.
prerequisites:
  - race-conditions
related:
  - pessimistic-locking
  - idempotency
  - retries
quiz:
  beginner:
    - question: >-
        How does optimistic locking prevent two users from silently overwriting
        each other's edits?
      options:
        - It locks the entire table before anyone opens the edit page
        - It puts all requests into a single-threaded queue
        - >-
          It includes a version number (or ETag) in the UPDATE WHERE clause and
          rejects the write if someone else incremented it first
        - It disables database transactions
      answer: 2
      explanation: >-
        Each update checks `WHERE id = $1 AND version = $expected` and
        increments `version`; if 0 rows match, a concurrent edit occurred and
        the caller must reload or retry.
    - question: Why is optimistic locking called 'optimistic'?
      options:
        - It only works on read replicas
        - It never returns errors to the client
        - It automatically merges conflicting text
        - >-
          It assumes conflicts are rare, so it avoids holding database locks
          while reading or thinking
      answer: 3
      explanation: >-
        Instead of blocking other transactions upfront, it lets work proceed
        without locks and verifies at write/commit time that no conflict
        happened.
    - question: >-
        What should an application do when an optimistic lock check fails (0
        rows updated)?
      options:
        - >-
          Re-read the latest state and retry (if safe) or return a 409 Conflict
          to the user
        - Ignore it and return 200 OK
        - Drop and recreate the table
        - Switch to UDP
      answer: 0
      explanation: >-
        Automated workflows can re-fetch the new version and recompute the
        update, while interactive user forms should surface a 409 Conflict so
        the user doesn't blindly overwrite changes.
  intermediate:
    - question: >-
        Why is an integer `version` column generally safer for optimistic
        locking than a `updated_at` timestamp?
      options:
        - Timestamps cannot be indexed
        - >-
          Two concurrent updates within the same clock tick (or clock skew) can
          produce identical timestamps, missing a conflict (ABA/collision)
        - Integers take 1 KB of RAM
        - SQL databases cannot compare timestamps in WHERE clauses
      answer: 1
      explanation: >-
        A monotonically incremented integer `version = version + 1` guarantees
        every single update produces a distinct value, regardless of clock
        resolution or skew.
    - question: When does optimistic locking perform WORSE than pessimistic locking?
      options:
        - When reads vastly outnumber writes
        - When users edit documents over HTTP
        - >-
          Under high contention on the same hot row, where constant version
          conflicts cause excessive wasted work and retry storms
        - When tables have fewer than 100 rows
      answer: 2
      explanation: >-
        If 50 workers update the exact same inventory counter simultaneously, 49
        fail their version check and retry repeatedly, wasting CPU and DB round
        trips; pessimistic locking serializes them cleanly.
    - question: How do HTTP APIs expose optimistic locking to web and mobile clients?
      options:
        - Using WebSocket ping frames
        - Using CORS headers
        - Using DNS TXT records
        - >-
          Using ETag response headers and If-Match request headers (returning
          HTTP 412 Precondition Failed on mismatch)
      answer: 3
      explanation: >-
        HTTP natively supports optimistic concurrency control via `ETag` on
        `GET` and `If-Match` on `PUT`/`PATCH`, returning `412 Precondition
        Failed` or `409 Conflict` if the resource changed.
scenario:
  prompt: >
    Your team is building two features in the same e-commerce backend:

    1. **Admin Product Editor:** Product managers open a product page, spend 5
    minutes editing the description and price, and click Save.

    2. **Flash-Sale Inventory Counter:** 500 checkout requests/sec decrement
    `stock_count` on a single viral SKU.


    Which feature should use optimistic locking, which should NOT, and why? Show
    the exact SQL pattern for the optimistic lock check.
  hints:
    - >-
      Compare low-contention human think-time (5 minutes) vs. high-contention
      hot-row updates (500/sec).
    - Include `version = version + 1` and `AND version = $expected` in the SQL.
  answer: >
    1. **Use optimistic locking for the Admin Product Editor:** Holding a
    database lock for 5 minutes of human think-time would block connections and
    cause timeouts. Instead, send `version` (or `ETag`) with the product, and
    save with:
       ```sql
       UPDATE products
       SET price_cents = $1, description = $2, version = version + 1
       WHERE id = $3 AND version = $4;
       ```
       If `rowCount === 0`, return `409 Conflict` so the admin sees the newer version instead of silently overwriting it.
    2. **Do NOT use optimistic locking for the Flash-Sale Inventory Counter:**
    At 500 concurrent updates/sec on 1 row, optimistic locking will fail 99% of
    attempts and trigger a retry storm. Use **pessimistic locking** (`SELECT ...
    FOR UPDATE`), atomic conditional decrement (`UPDATE inventory SET stock =
    stock - $qty WHERE sku = $1 AND stock >= $qty`), or sharded/Redis counters.
---

## Beginner

**Optimistic locking** is a concurrency control strategy that lets transactions read data without acquiring locks, and then checks at update time whether another transaction modified the data in the meantime. If a conflict occurred, the update is rejected and must be retried or resolved.

**Analogy:** Optimistic locking is like two people editing a shared document by downloading a copy labeled "v3." Whoever uploads first saves "v4." When the second person tries to upload their changes based on "v3," the server says, "Someone already saved v4—please review the new version before saving."

```mermaid
sequenceDiagram
  participant A as "Worker A"
  participant B as "Worker B"
  participant DB as "Database (version=1)"
  A->>DB: SELECT balance, version (gets 100, v1)
  B->>DB: SELECT balance, version (gets 100, v1)
  A->>DB: UPDATE SET balance=80, version=2 WHERE id=1 AND version=1
  DB-->>A: 1 row updated (Success)
  B->>DB: UPDATE SET balance=50, version=2 WHERE id=1 AND version=1
  DB-->>B: 0 rows updated (Conflict! Retry or 409)
```

### When to use optimistic locking
- **Low-to-medium contention:** Most updates touch different rows, so conflicts are rare.
- **Long human think-time:** Web forms, CMS editors, and multi-step UIs where holding a database lock across HTTP requests is impossible or dangerous.
- **Read-heavy workloads:** Avoids lock overhead on normal reads.

### When not to use optimistic locking
- **High-contention hot rows:** Flash-sale inventory, global sequence counters, or heavily shared wallets where constant conflicts cause retry storms.

## Intermediate

Optimistic locking trades **retry overhead on conflict** for **zero lock contention during reads and think-time**. It is typically implemented with a monotonic `version` column (compare-and-swap / CAS) or HTTP `ETag` / `If-Match` headers.

### Trade-offs and failure modes
- **Retry storms under contention:** If $K$ workers read the same version simultaneously, 1 succeeds and $K - 1$ fail and retry. Under heavy contention, throughput collapses as retries burn CPU and DB connections.
- **Unbounded retries:** Retrying forever on a hot row can hang requests; always cap retries (e.g., 3–5 attempts) with small jitter and return `409 Conflict` when exhausted.
- **Timestamp vs. integer version:** Using `updated_at` timestamps can miss two updates within the same millisecond or suffer from clock skew; a strictly incremented integer `version` (or UUID/hash) is immune to clock issues.
- **ORM silent-overwrite trap:** If your ORM does not automatically include `WHERE version = ?` (or if developers bypass it with raw SQL), optimistic locking is silently defeated.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Max retry attempts | `2–5` retries | Prevents infinite loops on hot rows |
| Retry backoff | `10 ms–100 ms` + jitter | Desynchronizes competing workers after a conflict |
| Version type | `BIGINT` (`version + 1`) | Avoids clock-resolution collisions |
| HTTP conflict status | `409 Conflict` / `412 Precondition Failed` | Signals clients to refresh state |

### Common mistakes
- **Checking the version in a separate `SELECT` before `UPDATE`:** Reading `version` in app code and then running `UPDATE ... WHERE id = $1` (without `AND version = $2`) still has a race condition between the check and the write.
- **Retrying blindly without re-reading:** Retrying with the *old* `version` will fail every time; you must re-read the row and recompute the business logic.
- **Returning `500 Internal Server Error` on conflict:** Optimistic lock failures are expected concurrency events (`409`/`412`), not server crashes.
