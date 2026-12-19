---
slug: n-plus-1-queries
number: 27
title: N+1 Queries
track: databases
summary: >-
  An N+1 query pattern issues one parent query and another query for each
  returned item, producing excessive database round trips.
prerequisites:
  - query-optimization
related:
  - database-indexing
  - connection-pooling
  - caching
quiz:
  beginner:
    - question: What is an N+1 query problem?
      options:
        - A query that returns N+1 columns instead of N
        - A database running on N+1 replicas
        - >-
          Issuing 1 query to fetch N parent records, followed by N separate
          queries to fetch related child records
        - Adding 1 extra index to every table
      answer: 2
      explanation: >-
        When fetching 50 posts (1 query) and then looping to fetch each post's
        author (50 queries), total database round trips scale linearly as N+1.
    - question: >-
        Why are N+1 queries slow even if each individual child query takes less
        than 1 ms?
      options:
        - SQL cannot return child rows over TCP
        - Databases reject more than 10 SELECTs per minute
        - Each child query triggers a full table vacuum
        - >-
          Network round-trip latency, query parsing, and connection contention
          multiply by N
      answer: 3
      explanation: >-
        Even at 0.5 ms per round trip, 500 child queries add 250 ms of
        sequential network overhead plus 500x more query planning and lock/pool
        traffic.
    - question: What is the most common cause of N+1 queries in application code?
      options:
        - ORM lazy loading inside a loop or template renderer
        - Using database connection pools
        - Adding a composite primary key
        - Using prepared statements
      answer: 0
      explanation: >-
        ORMs often load relationships lazily on property access (e.g.,
        order.customer.name inside a loop), silently firing a SQL query on every
        iteration.
  intermediate:
    - question: >-
        When fixing an N+1 query on a one-to-many relationship (e.g., 50 orders
        each having 10 items), why is a separate IN (...) batch query often
        preferred over a single LEFT JOIN?
      options:
        - LEFT JOIN is deprecated in SQL
        - >-
          A JOIN duplicates parent row columns across every child row, inflating
          payload size and breaking LIMIT on parents
        - IN (...) queries never use indexes
        - LEFT JOIN cannot filter by foreign key
      answer: 1
      explanation: >-
        Eager loading via a second query (`WHERE order_id IN (...)`) avoids
        multiplying parent columns in the result set and preserves clean parent
        pagination.
    - question: >-
        How does GraphQL commonly suffer from N+1 queries, and what pattern
        solves it?
      options:
        - GraphQL only supports one table; solved by denormalizing everything
        - GraphQL disables SQL indexes; solved by full-text search
        - >-
          Field resolvers execute per parent item; solved by request-scoped
          batching (e.g., DataLoader)
        - GraphQL runs in UDP; solved by switching to gRPC
      answer: 2
      explanation: >-
        In GraphQL, a child field resolver runs once per item in a list;
        DataLoader collects all requested IDs within a single event-loop tick
        and issues one batched IN (...) query.
    - question: >-
        What risk can appear if you blindly replace an N+1 query with WHERE id
        IN (...) for a huge list of IDs?
      options:
        - TCP packets are dropped by the OS
        - The database automatically deletes the parent rows
        - The query becomes non-idempotent
        - >-
          Unbounded IN lists (e.g., 100,000 IDs) can exceed parameter limits,
          bloat query plans, or cause memory spikes
      answer: 3
      explanation: >-
        Always paginate parent queries and chunk large IN lists (e.g., batches
        of 500–1,000 IDs) or use a JOIN/array parameter (`= ANY($1)`) to keep
        plans bounded.
scenario:
  prompt: >
    An API endpoint `GET /api/orders?limit=100` suddenly takes 650 ms at p95
    after moving the database to a separate availability zone (network RTT = 1.2
    ms).

    Database CPU is 85%, and your APM trace shows 201 SQL queries per HTTP
    request:

    - 1 query: `SELECT * FROM orders ORDER BY created_at DESC LIMIT 100`

    - 100 queries: `SELECT * FROM customers WHERE id = $1`

    - 100 queries: `SELECT * FROM order_items WHERE order_id = $1`


    Explain why the AZ move made this worse and how you would refactor the data
    access layer.
  hints:
    - Calculate the sequential network RTT cost for 201 queries at 1.2 ms each.
    - >-
      Compare JOIN vs batched IN/ANY queries for customers (many-to-one) and
      order_items (one-to-many).
  answer: >
    1. **Why the AZ move exposed it:** 201 sequential round trips x 1.2 ms RTT =
    ~241 ms of pure network waiting alone, plus 201x query parse/execute
    overhead on the DB.

    2. **Refactor to 2–3 total queries:**
       - Fetch the 100 `orders` (or `JOIN customers` directly since each order has 1 customer).
       - Batch-fetch `customers` with `WHERE id = ANY($1)` (1 query) if not joined.
       - Batch-fetch `order_items` with `WHERE order_id = ANY($1)` (1 query) and group by `order_id` in application memory.
    3. **Guardrails:** Disable implicit lazy loading in production/tests (or add
    an N+1 detector in CI/staging) and enforce `LIMIT` on parent queries.
---

## Beginner

An **N+1 query** happens when an application executes **1 query** to fetch a list of $N$ parent records, and then executes **$N$ additional queries**—one for each record—to fetch related data. For 100 orders, that means 101 round trips to the database instead of 1 or 2.

**Analogy:** Imagine going to the grocery store for 20 items, but instead of taking a shopping cart and grabbing all 20 in one trip, you drive home after putting each single item in your trunk and drive back 19 more times.

```mermaid
sequenceDiagram
  participant App
  participant DB
  App->>DB: SELECT * FROM orders LIMIT 50
  DB-->>App: 50 orders
  loop For each of 50 orders
    App->>DB: SELECT * FROM customers WHERE id = ?
    DB-->>App: 1 customer
  end
```

### When N+1 queries happen
- **ORM lazy loading in loops:** Iterating over `orders` and reading `order.customer.name` when `customer` was not eager-loaded.
- **Per-item API serializers or GraphQL resolvers:** Formatting each item in a list triggers a separate lookup for nested fields.
- **Hidden helper methods:** Calling `getUserPermissions(userId)` inside a `for` loop over 200 users.

### When separate queries are actually fine
- **Single-item detail pages:** Fetching 1 order and its items is just $1 + 1 = 2$ queries, not an $N+1$ problem.
- **Bounded pagination with batched loading:** 1 parent query + 1 batched child query (`WHERE parent_id IN (...)`) is $O(1)$ round trips regardless of $N$.

## Intermediate

N+1 queries hurt both **application tail latency** (multiplying network round-trip time by $N$) and **database capacity** (multiplying query parsing, planner overhead, connection-pool checkouts, and index traversals).

### Trade-offs and failure modes
- **Eager loading via `JOIN` vs. `IN (...)` batching:**
  - *`JOIN` (1 query):* Great for many-to-one or one-to-one relationships (e.g., `orders -> customer`). For one-to-many (e.g., `orders -> order_items`), a `JOIN` repeats the parent row's columns for every child row and breaks `LIMIT` on the parent unless wrapped in a subquery.
  - *Batched `IN (...)` / `= ANY($1)` (2 queries):* Fetches $N$ parents in query 1, collects unique IDs, fetches all children in query 2, and stitches them together in memory. Keeps payloads small and pagination exact.
- **Query plan cache bloat:** Sending `WHERE id IN ($1, $2, ...)` with varying numbers of placeholders creates different SQL strings per length. Using `WHERE id = ANY($1)` (PostgreSQL array) keeps a single prepared statement plan.
- **DataLoader / request-scoped batching:** In component trees or GraphQL resolvers, batching loaders collect keys during a tick and flush one `IN` query per level of the tree.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Page size (`LIMIT`) | `20–100` | Bounds $N$ so even batched queries stay fast and memory-safe |
| `IN` / `ANY` chunk size | `500–1,000` IDs | Avoids huge parameter lists or oversized query plans |
| ORM lazy-loading mode | Disabled / warn in dev & CI | Catches accidental N+1 loops before production |
| Query count assertion | `< 10` queries per list endpoint | Automated regression test in integration suites |

### Common mistakes
- **Testing only with 3 seed rows locally:** $3 + 1 = 4$ queries looks instant on localhost (0.05 ms RTT), but explodes to seconds in production with 200 rows across Availability Zones.
- **Using `JOIN` across multiple one-to-many tables:** Joining `orders` with both `order_items` (10x) and `shipments` (3x) produces a $10 \times 3 = 30\times$ Cartesian row explosion per order.
- **Ignoring N+1 writes:** Issuing $N$ individual `UPDATE` or `INSERT` statements in a loop instead of bulk `INSERT ... VALUES (...), (...)` or `UPDATE ... FROM unnest(...)`.

## Worked Example

Suppose an application renders a list of 50 orders with each order's line items.

**Before (N+1 queries — 51 round trips):**

```typescript
// 1 query: fetches 50 orders
const orders = await db.query(
  "SELECT id, customer_id, total_cents FROM orders ORDER BY created_at DESC LIMIT 50"
);

// N queries: 50 separate round trips!
for (const order of orders) {
  order.items = await db.query(
    "SELECT id, sku, qty FROM order_items WHERE order_id = $1",
    [order.id]
  );
}
```

**After (Batched eager loading — 2 round trips):**

```typescript
// Query 1: fetch the 50 parent orders
const orders = await db.query(
  "SELECT id, customer_id, total_cents FROM orders ORDER BY created_at DESC LIMIT 50"
);

if (orders.length > 0) {
  const orderIds = orders.map((o) => o.id);

  // Query 2: fetch all matching items in a single round trip
  const items = await db.query(
    "SELECT id, order_id, sku, qty FROM order_items WHERE order_id = ANY($1)",
    [orderIds]
  );

  // Group in memory in O(M)
  const byOrder = new Map<number, typeof items>();
  for (const item of items) {
    const list = byOrder.get(item.order_id) ?? [];
    list.push(item);
    byOrder.set(item.order_id, list);
  }
  for (const order of orders) {
    order.items = byOrder.get(order.id) ?? [];
  }
}
```

Make sure `order_items(order_id)` is indexed. Total database round trips drop from **51** to **2**, regardless of whether `LIMIT` is 20 or 100.
