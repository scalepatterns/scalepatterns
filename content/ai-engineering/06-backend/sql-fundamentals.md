---
slug: sql-fundamentals
number: 240
title: SQL
track: ai-backend
summary: >-
  Relational querying, joins, aggregations, and CTEs for application and
  analytics backends.
prerequisites: []
related:
  - transactions-and-acid
  - sqlalchemy-orm
  - database-indexing
quiz:
  beginner:
    - question: >-
        What is the difference between `WHERE` and `HAVING` in a SQL `SELECT`
        query?
      options:
        - '`HAVING` runs before `FROM`'
        - '`WHERE` only works on integers and `HAVING` only works on strings'
        - >-
          `WHERE` filters individual rows before grouping; `HAVING` filters
          aggregated groups after `GROUP BY`
        - They are interchangeable in all queries
      answer: 2
      explanation: >-
        SQL evaluates `FROM` -> `WHERE` -> `GROUP BY` -> `HAVING` -> `SELECT` ->
        `ORDER BY`. Use `WHERE` to filter raw rows early and `HAVING` to filter
        results of aggregate functions like `SUM(...) > 1000`.
    - question: >-
        When you need all rows from `users` even if a user has zero rows in
        `conversations`, which join should you use?
      options:
        - INNER JOIN
        - SELF JOIN
        - CROSS JOIN
        - LEFT JOIN
      answer: 3
      explanation: >-
        `LEFT JOIN` preserves every row from the left table (`users`) and fills
        columns from `conversations` with `NULL` when no match exists, whereas
        `INNER JOIN` drops users with no conversations.
    - question: Why should backend code always use parameterized SQL queries?
      options:
        - >-
          They separate SQL syntax from user-supplied data, preventing SQL
          injection and allowing query plan reuse
        - Parameterized queries bypass database permissions
        - They automatically create indexes on every column
        - They convert SQL into NoSQL documents
      answer: 0
      explanation: >-
        String-interpolating user input lets attackers alter SQL structure (SQL
        injection). Bound parameters are treated strictly as values.
  intermediate:
    - question: >-
        In PostgreSQL, why does `SELECT COUNT(*) ...` combined with `LEFT JOIN`
        sometimes return `1` instead of `0` for unmatched rows if you write
        `COUNT(*)`?
      options:
        - PostgreSQL counts `NULL` values as `1` in `COUNT(col)`
        - >-
          `COUNT(*)` counts the preserved left-table row even when right-table
          columns are `NULL`; use `COUNT(right_table.id)` to count actual
          matches
        - '`LEFT JOIN` duplicates every unmatched row'
        - '`COUNT(*)` is not supported with `LEFT JOIN`'
      answer: 1
      explanation: >-
        `COUNT(*)` counts rows in the joined result, including the `NULL`-padded
        row from a `LEFT JOIN`. `COUNT(c.id)` ignores `NULL`s and accurately
        returns `0` when there are no matching child rows.
    - question: >-
        What advantage do Common Table Expressions (`WITH ... AS (...)`) offer
        in complex backend queries?
      options:
        - They disable all transaction isolation
        - They persist permanent tables on disk
        - >-
          They break multi-step aggregations or window rankings into named,
          readable stages within a single query
        - They bypass `WHERE` clause filtering
      answer: 2
      explanation: >-
        CTEs structure multi-stage transformations (such as ranking or
        per-tenant rollups) cleanly without deeply nested subqueries.
    - question: >-
        How does a window function like `ROW_NUMBER() OVER (PARTITION BY user_id
        ORDER BY created_at DESC)` differ from `GROUP BY user_id`?
      options:
        - Window functions delete duplicate rows from the table
        - '`GROUP BY` is only valid in `DELETE` statements'
        - Window functions cannot use `ORDER BY`
        - >-
          `GROUP BY` collapses rows into one row per group, while a window
          function keeps each row and computes a value across its partition
      answer: 3
      explanation: >-
        Window functions let you rank or compute running totals per user while
        still selecting individual row columns (such as fetching the latest
        message per conversation).
scenario:
  prompt: >
    Your AI platform stores `tenants(id, name)` and `llm_calls(id, tenant_id,
    model, total_tokens, created_at)`.

    A junior engineer writes a dashboard query:

    ```sql

    SELECT t.name, COUNT(*) AS call_count, SUM(c.total_tokens) AS tokens

    FROM tenants t

    LEFT JOIN llm_calls c ON c.tenant_id = t.id

    GROUP BY t.name;

    ```

    They report two bugs:

    1. Tenants with zero LLM calls show `call_count = 1` instead of `0`.

    2. Two different tenants with the same name `"Acme"` got merged into one
    row.


    Fix the query and explain each change.
  hints:
    - Check what `COUNT(*)` vs `COUNT(c.id)` counts after a `LEFT JOIN`.
    - Check what column uniquely identifies a tenant in `GROUP BY`.
  answer: >
    ```sql

    SELECT
      t.id,
      t.name,
      COUNT(c.id) AS call_count,
      COALESCE(SUM(c.total_tokens), 0) AS tokens
    FROM tenants t

    LEFT JOIN llm_calls c ON c.tenant_id = t.id

    GROUP BY t.id, t.name;

    ```

    **Changes explained:**

    1. **`COUNT(c.id)` instead of `COUNT(*)`:** `COUNT(*)` counts the
    `NULL`-padded row produced by `LEFT JOIN` for tenants with no calls.
    `COUNT(c.id)` skips `NULL`s and returns `0`.

    2. **`COALESCE(SUM(c.total_tokens), 0)`:** Converts `NULL` sums for
    zero-call tenants into `0` for cleaner API responses.

    3. **`GROUP BY t.id, t.name`:** Grouping by the primary key `t.id` prevents
    distinct tenants that happen to share `"Acme"` from collapsing into a single
    row.
---

## Beginner

**SQL (Structured Query Language)** is the standard declarative language for storing, querying, and aggregating data in relational databases like **PostgreSQL**. Instead of writing loops to scan files, you describe *what* rows, joins, and summaries you want, and the database's query planner figures out *how* to fetch them efficiently.

**Analogy:** SQL is like ordering from a restaurant kitchen: you specify the ingredients and filters on the ticket (`SELECT ... FROM ... WHERE`), and the chef (the query planner) decides which pantry shelf or index to grab them from fastest.

```mermaid
flowchart LR
  From["FROM + JOIN"] --> Where["WHERE row filter"]
  Where --> Group["GROUP BY + Aggregates"]
  Group --> Having["HAVING group filter"]
  Having --> Select["SELECT columns"]
  Select --> Order["ORDER BY + LIMIT"]
```

### When SQL shines in AI backends
- **Operational state:** Users, tenants, API keys, conversation metadata, and billing ledgers with strict foreign-key integrity.
- **Analytics and cost rollups:** Aggregating token usage, latency percentiles, and eval scores per model or tenant with `GROUP BY`, CTEs, and window functions.

### Core building blocks
- **Joins:** `INNER JOIN` returns matching rows; `LEFT JOIN` keeps all rows from the left table even without matches.
- **CTEs (`WITH`):** Name intermediate query steps so complex logic reads top-to-bottom.

## Intermediate

Writing correct SQL is only half the job; writing **predictably fast** SQL at scale requires understanding execution order, index usage, and how joins multiply rows.

### Trade-offs and failure modes
- **Accidental fan-out joins:** Joining a table to two independent one-to-many child tables in the same `SELECT` multiplies rows (a Cartesian product per parent), inflating `SUM()` and `COUNT()` silently. Pre-aggregate each child in a CTE before joining.
- **`SELECT *` in production paths:** Fetching unused wide columns (like raw document text or large JSONB blobs) saturates network I/O and prevents index-only scans.
- **Non-sargable predicates:** Wrapping an indexed column in a function like `WHERE DATE(created_at) = '2026-01-15'` forces a sequential scan. Use half-open ranges: `created_at >= '2026-01-15' AND created_at < '2026-01-16'`.
- **SQL injection:** Never build queries with Python f-strings; always pass bound parameters (`$1` in asyncpg, `:param` in SQLAlchemy).

### Common SQL patterns and trade-offs

| Pattern | Use case | Watch out for |
| --- | --- | --- |
| `LEFT JOIN` + `COUNT(child.id)` | Include zero-activity parents | `COUNT(*)` returns `1` for unmatched rows |
| CTE (`WITH ... AS`) | Pre-aggregate before joining | Keeps multi-step queries readable and avoids fan-out |
| Window functions (`OVER (...)`) | Top-N per group (latest message per thread) | Sort cost without a matching composite index |
| `EXPLAIN ANALYZE` | Inspect actual row counts and scan types | Runs the query—be careful with `EXPLAIN ANALYZE` on writes unless wrapped in `ROLLBACK` |

### Common mistakes
- **Filtering left-joined tables in `WHERE`:** Writing `LEFT JOIN orders o ... WHERE o.status = 'paid'` turns the `LEFT JOIN` into an `INNER JOIN` because `NULL` rows fail `= 'paid'`. Put the condition in `ON ... AND o.status = 'paid'`.
- **Grouping by non-unique names:** Always include the primary key in `GROUP BY`.

## Worked Example

This PostgreSQL query computes each tenant's token spend over the last 7 days and identifies their most-used model using two CTEs and a window function—without fan-out bugs.

```sql
WITH recent_usage AS (
  SELECT
    tenant_id,
    model,
    COUNT(*) AS request_count,
    SUM(input_tokens + output_tokens) AS total_tokens
  FROM llm_requests
  WHERE created_at >= NOW() - INTERVAL '7 days'
  GROUP BY tenant_id, model
),
ranked_models AS (
  SELECT
    tenant_id,
    model,
    request_count,
    total_tokens,
    ROW_NUMBER() OVER (
      PARTITION BY tenant_id
      ORDER BY total_tokens DESC
    ) AS rank_by_tokens
  FROM recent_usage
)
SELECT
  t.id AS tenant_id,
  t.name AS tenant_name,
  COALESCE(SUM(r.request_count), 0) AS total_requests,
  COALESCE(SUM(r.total_tokens), 0) AS total_tokens,
  MAX(CASE WHEN r.rank_by_tokens = 1 THEN r.model END) AS top_model
FROM tenants t
LEFT JOIN ranked_models r ON r.tenant_id = t.id
GROUP BY t.id, t.name
ORDER BY total_tokens DESC
LIMIT 50;
```

Notice how `WHERE created_at >= NOW() - INTERVAL '7 days'` uses a sargable range predicate, `recent_usage` pre-aggregates before joining `tenants`, and `LEFT JOIN` + `COALESCE` ensures new tenants with zero requests still appear with `0`.
