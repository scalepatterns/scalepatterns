---
slug: postgresql
number: 354
title: PostgreSQL
track: fde-backend
summary: >-
  Relational schema design, MVCC isolation, JSONB, EXPLAIN ANALYZE, and
  operational tuning for production PostgreSQL workloads.
verifiedAt: "2026-12-04"
sources:
  - title: PostgreSQL Documentation — Concurrency Control (MVCC)
    org: PostgreSQL
    url: https://www.postgresql.org/docs/current/mvcc-intro.html
    type: official-doc
    verifiedAt: "2026-12-04"
  - title: PostgreSQL Documentation — Using EXPLAIN
    org: PostgreSQL
    url: https://www.postgresql.org/docs/current/using-explain.html
    type: official-doc
    verifiedAt: "2026-12-04"
prerequisites:
  - sql-fundamentals
related:
  - database-indexing
  - connection-pooling
  - pgvector
quiz:
  beginner:
    - question: What does PostgreSQL's MVCC (Multi-Version Concurrency Control) allow?
      options:
        - Readers do not block writers and writers do not block readers
        - Tables require no primary keys
        - SQL queries skip transaction isolation completely
        - All tables are stored only in RAM
      answer: 0
      explanation: >-
        MVCC maintains row versions so concurrent transactions see a consistent
        snapshot without read locks blocking writes.
    - question: When is JSONB preferable to plain JSON in PostgreSQL?
      options:
        - Never; JSONB is deprecated
        - When you want binary parsed storage that supports indexing (GIN) and fast key/path queries
        - Only when storing raw binary images
        - When you want to preserve exact whitespace formatting
      answer: 1
      explanation: >-
        JSONB stores decomposed binary JSON, eliminating re-parsing on reads
        and supporting GIN indexes for fast containment queries.
    - question: Which command shows both the planned query strategy and actual execution timings?
      options:
        - SELECT * FROM pg_stat
        - EXPLAIN ANALYZE
        - VACUUM FULL
        - CREATE INDEX
      answer: 1
      explanation: >-
        EXPLAIN ANALYZE actually executes the query and compares estimated row
        counts and costs against measured execution times.
  intermediate:
    - question: Why does PostgreSQL require VACUUM (typically via autovacuum)?
      options:
        - To compress backup tarballs
        - To reclaim dead tuple space left by MVCC updates/deletes and prevent transaction ID wraparound
        - To restart the database server nightly
        - To convert B-tree indexes into hash indexes
      answer: 1
      explanation: >-
        MVCC marks old row versions as dead rather than overwriting them in
        place; autovacuum cleans dead tuples and freezes old transaction IDs.
    - question: Which index type is best for querying JSONB containment (@>) or full-text tsvector columns in PostgreSQL?
      options:
        - B-tree
        - GIN (Generalized Inverted Index)
        - BRIN
        - Hash
      answer: 1
      explanation: >-
        GIN indexes map composite values (JSONB keys/values, array elements,
        lexemes) to matching rows efficiently.
    - question: Why should high-concurrency FastAPI services sit behind a connection pooler like PgBouncer?
      options:
        - PostgreSQL spawns a dedicated OS process per connection, so thousands of idle connections exhaust RAM and CPU
        - PostgreSQL does not support TCP connections natively
        - PgBouncer automatically writes SQL migrations
        - FastAPI cannot open more than one socket
      answer: 0
      explanation: >-
        Each PostgreSQL backend process consumes memory and coordination
        overhead; pooling multiplexes many application workers onto a bounded
        set of DB connections.
scenario:
  prompt: >-
    A customer dashboard query filtering on a JSONB `metadata->>'tenant_id'`
    column takes 3.2 seconds on a 5M-row table, and EXPLAIN ANALYZE shows a
    Sequential Scan.
  hints:
    - Look at why a standard B-tree index on the whole JSONB column is not used by `->>` expressions.
    - Consider an expression index or a GIN index with `@>` containment.
  answer: >-
    Create a B-tree expression index on `(metadata->>'tenant_id')` (or promote
    `tenant_id` to a dedicated indexed column) or use a GIN index with `@>`
    containment queries, then re-run EXPLAIN ANALYZE to confirm an Index Scan.
---

## Beginner

PostgreSQL is the default relational database for modern backend and AI applications because it combines strict ACID transactions, rich indexing, JSONB semi-structured storage, and extensions like `pgvector` in one battle-tested engine.

### Core Concepts

- **Schemas & Constraints**: Enforce data integrity in the database with `PRIMARY KEY`, `FOREIGN KEY`, `NOT NULL`, `UNIQUE`, and `CHECK` constraints rather than relying solely on application code.
- **MVCC (Multi-Version Concurrency Control)**: Readers see a consistent snapshot of committed data without blocking writers, and writers do not block readers.
- **JSONB**: Store flexible metadata alongside relational columns, while still supporting indexing and query operators (`@>`, `->>`).
- **Extensions**: Add capabilities like `pgvector` for embeddings or `pg_trgm` for fuzzy text search without running a separate database.

## Intermediate

### Performance & Operations

1. **EXPLAIN ANALYZE**: Always inspect query plans on realistic data sizes. Watch for `Seq Scan` on large tables, huge gaps between `estimated` and `actual` rows (stale `ANALYZE` stats), and expensive `Sort` or `Hash Join` spills to disk.
2. **Indexing Choices**:
   - **B-tree** (default): equality (`=`), range (`<`, `>`), sorting (`ORDER BY`).
   - **GIN**: JSONB containment (`@>`), arrays, full-text search (`tsvector`).
   - **Partial Indexes**: `CREATE INDEX ... WHERE status = 'pending'` keeps indexes tiny for hot subsets.
3. **Autovacuum**: MVCC leaves dead tuples after `UPDATE`/`DELETE`. Keep autovacuum healthy so tables do not bloat and transaction IDs do not wrap around.
4. **Connection Pooling**: Because each PostgreSQL connection is an OS process, pair serverless or multi-worker backends with PgBouncer or bounded SQLAlchemy pools.
5. **Safe Migrations & Locking**: Never run unindexed `ALTER TABLE` locks or long-running backfills inside a single transaction during peak traffic. Use `CREATE INDEX CONCURRENTLY` outside a transaction block, set `lock_timeout` so migrations fail fast rather than queuing behind long reads, and prefer expand-and-contract column rollouts so old and new application containers can run side by side during zero-downtime deploys.

## Worked Example

```sql
CREATE TABLE documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'indexed', 'failed')),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Fast lookup for active tenant documents
CREATE INDEX idx_documents_tenant_created
    ON documents (tenant_id, created_at DESC);

-- GIN index for arbitrary JSONB containment queries
CREATE INDEX idx_documents_metadata_gin
    ON documents USING GIN (metadata);

EXPLAIN ANALYZE
SELECT id, status
FROM documents
WHERE tenant_id = 'acme-corp'
  AND metadata @> '{"source": "confluence"}'::jsonb
ORDER BY created_at DESC
LIMIT 20;
```
