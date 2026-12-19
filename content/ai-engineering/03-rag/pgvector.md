---
slug: pgvector
number: 158
title: pgvector
track: ai-rag
summary: >-
  PostgreSQL extension enabling vector similarity search and relational
  filtering in one database.
prerequisites:
  - vector-databases
related:
  - hnsw-indexes
  - metadata-filtering
  - cosine-similarity
quiz:
  beginner:
    - question: >-
        What is the main operational advantage of using pgvector for a
        small-to-medium RAG application?
      options:
        - >-
          Vectors, chunk text, ACL tables, and transactional updates live in one
          PostgreSQL database with no cross-system sync
        - It eliminates the need for an embedding model
        - It automatically parses scanned PDFs
        - It stores vectors without using any disk or RAM
      answer: 0
      explanation: >-
        Keeping embeddings inside PostgreSQL lets you use standard SQL joins,
        ACID transactions, backups, and existing operational tooling without
        running a separate vector cluster.
    - question: >-
        In pgvector, which distance operator computes cosine distance (`1 -
        cosine similarity`)?
      options:
        - '`<->`'
        - '`<=>`'
        - '`<#>`'
        - '`<~>`'
      answer: 1
      explanation: >-
        In pgvector, `<->` is L2 (Euclidean) distance, `<=>` is cosine distance,
        and `<#>` is negative inner product.
    - question: >-
        Why must you specify an operator class like `vector_cosine_ops` when
        creating an HNSW index in pgvector?
      options:
        - To compress text columns
        - To disable MVCC transactions
        - >-
          PostgreSQL only uses the vector index if the query's distance operator
          matches the operator class the index was built with
        - To convert float32 to text
      answer: 2
      explanation: >-
        An HNSW index built with `vector_cosine_ops` only accelerates `<=>`
        queries; querying with `<->` falls back to a slow sequential scan.
  intermediate:
    - question: Why does pgvector's `<#>` operator return the *negative* inner product?
      options:
        - Because PostgreSQL does not support positive floating-point numbers
        - To prevent SQL injection
        - To convert cosine similarity into L2 distance
        - >-
          So `ORDER BY embedding <#> $1 ASC` returns the highest inner-product
          matches first, allowing PostgreSQL index scans to work uniformly
      answer: 3
      explanation: >-
        PostgreSQL k-NN index scans always order by ascending distance. Negating
        the inner product (`- (A · B)`) turns "maximize similarity" into
        "minimize distance."
    - question: >-
        What happens in pgvector when a selective `WHERE tenant_id = $2` filter
        is combined with `ORDER BY embedding <=> $1 LIMIT 10` on an HNSW index
        without iterative scan?
      options:
        - >-
          HNSW visits up to `ef_search` global neighbors and filters afterward,
          potentially returning fewer than 10 rows (or 0) for rare tenants
        - PostgreSQL always returns 10 results in 1 ms
        - The HNSW index automatically splits into one table per tenant
        - PostgreSQL throws a syntax error
      answer: 0
      explanation: >-
        In standard post-filtered HNSW traversal, if only 1% of rows match the
        filter, visiting `ef_search = 40` global candidates may yield fewer than
        10 matching rows. Enabling `hnsw.iterative_scan` (pgvector 0.8+) or
        partitioning solves this.
    - question: How does `halfvec` (float16) in pgvector help scale an HNSW index?
      options:
        - It converts SQL queries into Cypher graph queries
        - >-
          It halves vector storage and index RAM footprint while supporting up
          to 4,000 dimensions
        - It doubles the accuracy of BM25
        - It removes the need for `VACUUM`
      answer: 1
      explanation: >-
        Storing embeddings as `halfvec(1536)` cuts vector memory in half
        compared to `vector(1536)` (float32), allowing larger HNSW graphs to
        stay in `shared_buffers` / RAM.
scenario:
  prompt: >
    You added a `pgvector` HNSW index on a 2-million-row `chunks` table using
    `vector_l2_ops`, and your RAG query runs:

    `SELECT id, text FROM chunks WHERE org_id = 42 ORDER BY embedding <=> $1
    LIMIT 10;`

    Query latency is 1.4 seconds, and `org_id = 42` only has 1,500 rows, so
    sometimes the query returns only 2 rows instead of 10 if you switch to
    cosine ops.


    Explain both problems and write the exact SQL fixes.
  hints:
    - >-
      Compare the operator class in `CREATE INDEX` (`vector_l2_ops`) with the
      query operator (`<=>`).
    - >-
      Consider `hnsw.iterative_scan` (pgvector 0.8+), partial/partitioned
      indexes, and `maintenance_work_mem`.
  answer: >
    1. **Index mismatch (`1.4s` sequential scan):** The index was built with
    `vector_l2_ops` (`<->`), while the query uses `<=>` (cosine distance).
    PostgreSQL cannot use the index and falls back to a sequential scan over 2M
    rows. Fix: recreate the index with `vector_cosine_ops` (or
    `halfvec_cosine_ops` for 2x RAM savings).

    2. **Under-filled `LIMIT 10` on selective `org_id`:** With `org_id = 42`
    representing `< 0.1%` of the table, standard HNSW stops after
    `hnsw.ef_search` global hops and filters out non-matching orgs.

    3. **Fixes:**
       - Rebuild with `CREATE INDEX CONCURRENTLY chunks_emb_hnsw ON chunks USING hnsw (embedding vector_cosine_ops) WITH (m = 16, ef_construction = 64);`
       - Enable iterative index scanning in pgvector 0.8+: `SET hnsw.iterative_scan = relaxed_order;` (and raise `hnsw.ef_search = 100`), OR partition `chunks` by `org_id` / use list partitioning for large tenants so each tenant has a dense local index.
---

## Beginner

**pgvector** is an open-source PostgreSQL extension that adds a `vector` data type, distance operators, and approximate nearest neighbor indexes (`HNSW` and `IVFFlat`) directly inside PostgreSQL.

**Analogy:** Instead of buying a separate specialized refrigerator just for beverages, pgvector is like adding a dedicated cold drawer inside your existing kitchen fridge—everything stays in one place, under one power bill, and one backup schedule.

```mermaid
flowchart TD
  App["RAG API"] --> SQL["Single SQL Query (Vector + ACL + Metadata)"]
  SQL --> PG["PostgreSQL + pgvector"]
  PG --> HNSW["HNSW Index Scan (<=> Cosine Distance)"]
  PG --> Rel["Relational Tables (Users, Docs, ACLs)"]
  HNSW --> Join["Transactional Join + Top-k Rows"]
  Rel --> Join
```

### Key pgvector distance operators
- `<->`: Euclidean (L2) distance.
- `<=>`: Cosine distance (`1 - cosine similarity`).
- `<#>`: Negative inner product (for unit-normalized vectors, fastest).

### When pgvector is the right choice
- **Unified data model:** You need transactional consistency between document permissions, metadata, and chunk embeddings.
- **Scale sweet spot:** Up to a few million (or tens of millions with `halfvec` and partitioning) vectors on a single beefy Postgres instance or read replica.

## Intermediate

Using pgvector well requires understanding PostgreSQL's query planner, memory settings, and index operator rules.

### Trade-offs and failure modes
- **Operator class mismatch:** An index created with `vector_cosine_ops` only accelerates `<=>`. If your query uses `<->` or `ORDER BY 1 - (embedding <=> $1) DESC`, Postgres silently ignores the HNSW index and performs a full sequential scan.
- **Index build memory (`maintenance_work_mem`):** Building an HNSW index is memory-intensive. If the graph exceeds `maintenance_work_mem`, build times degrade dramatically from minutes to hours.
- **Filtered HNSW recall collapse:** Before pgvector 0.8 (`hnsw.iterative_scan`), selective `WHERE` clauses post-filtered the `ef_search` candidates, returning fewer than `LIMIT k` rows. Even with iterative scan, very selective filters (`< 1%` selectivity) are much faster with **table partitioning** or **partial indexes**.
- **HNSW vs. IVFFlat:** `HNSW` offers much better query speed-vs-recall and needs no training step, at the cost of higher RAM usage and slower inserts. `IVFFlat` uses less memory and builds faster, but requires `VACUUM`/`ANALYZE` and periodic rebuilds as data distribution shifts.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| `m` (HNSW build) | `16 – 32` | Max bidirectional links per node; higher improves recall and RAM use |
| `ef_construction` (HNSW build) | `64 – 200` | Search depth during index build; higher improves graph quality |
| `hnsw.ef_search` (query) | `40 – 200` | Candidate list size at query time; higher improves recall vs. latency |
| `hnsw.iterative_scan` | `relaxed_order` / `strict_order` | Continues scanning HNSW when `WHERE` filters reject candidates |
| `maintenance_work_mem` | `2GB – 16GB` (session) | Prevents disk spills while building HNSW indexes |

### Common mistakes
- **Ordering by `1 - (embedding <=> $1) DESC`:** Forces a sequential scan; always `ORDER BY embedding <=> $1 ASC` and compute similarity in the `SELECT` list.
- **Building `vector(1536)` when `halfvec(1536)` fits:** `halfvec` (float16) halves index RAM with negligible recall impact.
- **Forgetting `EXPLAIN ANALYZE`:** Always verify the query plan shows `Index Scan using ...` rather than `Seq Scan`.

## Worked Example

Here is a complete production-style pgvector schema, HNSW index setup, and filtered search query:

```sql
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE document_chunks (
    id          BIGSERIAL PRIMARY KEY,
    tenant_id   TEXT NOT NULL,
    doc_id      TEXT NOT NULL,
    content     TEXT NOT NULL,
    metadata    JSONB NOT NULL DEFAULT '{}'::jsonb,
    embedding   halfvec(1536) NOT NULL
);

-- B-tree index for tenant isolation + HNSW index for cosine distance
CREATE INDEX idx_chunks_tenant ON document_chunks (tenant_id);

SET maintenance_work_mem = '4GB';
CREATE INDEX idx_chunks_emb_hnsw
    ON document_chunks
    USING hnsw (embedding halfvec_cosine_ops)
    WITH (m = 16, ef_construction = 64);

-- Query time: enable iterative scan so selective tenant filters still fill LIMIT 10
BEGIN;
SET LOCAL hnsw.ef_search = 100;
SET LOCAL hnsw.iterative_scan = relaxed_order;

SELECT
    id,
    doc_id,
    content,
    1 - (embedding <=> $1::halfvec) AS cosine_similarity
FROM document_chunks
WHERE tenant_id = $2
  AND (metadata->>'status') = 'published'
ORDER BY embedding <=> $1::halfvec ASC
LIMIT 10;
COMMIT;
```
