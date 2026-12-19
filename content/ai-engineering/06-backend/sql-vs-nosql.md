---
slug: sql-vs-nosql
number: 248
title: SQL vs NoSQL
track: ai-backend
summary: >-
  Choosing relational consistency and joins versus flexible document or
  wide-column scale.
prerequisites:
  - sql-fundamentals
  - transactions-and-acid
related:
  - pgvector
  - caching
  - multi-tenant-design
quiz:
  beginner:
    - question: >-
        Which workload is a classic fit for a relational SQL database like
        PostgreSQL?
      options:
        - >-
          Multi-table user accounts, billing ledgers, and permissions requiring
          ACID transactions and joins
        - Sub-millisecond ephemeral rate-limit counters with TTLs
        - Storing raw 500 MB video files
        - Replacing an in-memory Python dictionary
      answer: 0
      explanation: >-
        Relational databases excel at structured, interconnected entities where
        foreign keys, ad-hoc queries, and multi-row ACID transactions matter.
    - question: >-
        Why do many AI backends use PostgreSQL with `JSONB` instead of adding a
        separate document database early on?
      options:
        - PostgreSQL `JSONB` cannot store nested objects
        - >-
          `JSONB` lets you store flexible metadata (such as tool-call payloads
          or document attributes) alongside relational tables and ACID
          transactions in one database
        - MongoDB does not support JSON
        - '`JSONB` disables all disk persistence'
      answer: 1
      explanation: >-
        PostgreSQL `JSONB` (plus `GIN` indexes) handles semi-structured metadata
        well while keeping your operational stack simple with a single database.
    - question: Which NoSQL category is Redis most commonly used for in AI backends?
      options:
        - Long-term multi-year audit archiving
        - Complex multi-table SQL joins
        - >-
          In-memory key-value caching, rate-limit counters, and short-lived job
          queues
        - Storing large PDF binaries
      answer: 2
      explanation: >-
        Redis provides sub-millisecond in-memory reads/writes and atomic
        increments/TTLs, making it ideal for caching, rate limiting, and broker
        queues alongside Postgres.
  intermediate:
    - question: >-
        What is the primary trade-off when modeling data in a NoSQL document or
        wide-column store (like DynamoDB) compared to SQL?
      options:
        - NoSQL databases cannot store strings
        - SQL databases cannot handle concurrent users
        - NoSQL databases never scale horizontally
        - >-
          You must design collections and partition keys around known access
          patterns upfront, often denormalizing data because cross-collection
          joins are limited or unsupported
      answer: 3
      explanation: >-
        NoSQL scales writes horizontally by partitioning on a shard/partition
        key, at the cost of limited ad-hoc querying and manual denormalization
        when data is read in multiple ways.
    - question: >-
        When does a dedicated NoSQL store (such as DynamoDB or Cassandra)
        genuinely outperform a single PostgreSQL primary?
      options:
        - >-
          When you need predictable single-digit millisecond key-value lookups
          at massive write scale across dozens of shards with known access
          patterns
        - 'When you have 50,000 rows and 3 joins'
        - Whenever your team prefers writing Python instead of SQL
        - When you need complex `GROUP BY` analytics
      answer: 0
      explanation: >-
        Wide-column and partitioned key-value stores shine at extreme write
        throughput and horizontal partitioning when queries always target a
        known partition key.
    - question: >-
        What is a common failure mode when teams denormalize data into a
        document store for an AI SaaS?
      options:
        - Indexes become 100% automatic
        - >-
          Updating a shared entity (like renaming a workspace or revoking a
          user's role) requires fanning out updates across many duplicated
          documents, risking stale copies
        - Documents cannot exceed 10 bytes
        - Queries automatically become ACID across all shards
      answer: 1
      explanation: >-
        Denormalization speeds up single-document reads but makes updates to
        shared attributes harder to keep consistent.
scenario:
  prompt: >
    A startup is building an AI customer-support platform storing:

    1. Tenants, users, RBAC roles, and prepaid credit ledgers

    2. Conversation messages with varying tool-call JSON payloads

    3. Per-minute API rate-limit counters (`tenant_id + minute`)

    4. Document embeddings for RAG (~2 million chunks)


    A developer proposes using MongoDB for everything, plus Cassandra for rate
    limits.

    Recommend a simpler, fit-for-purpose storage architecture and justify each
    choice.
  hints:
    - Check which workloads need ACID + joins vs sub-millisecond TTL counters.
    - Remember PostgreSQL supports both `JSONB` and `pgvector`.
  answer: >
    **Recommended stack: PostgreSQL (+ `JSONB` + `pgvector`) and Redis.**

    1. **Tenants, users, RBAC, and credit ledgers -> PostgreSQL:** Relational
    foreign keys and ACID transactions prevent negative balances and permission
    bugs.

    2. **Conversation messages with variable tool-call JSON -> PostgreSQL
    `JSONB`:** Keeps messages tied to `tenant_id` and `conversation_id` with
    foreign keys while allowing flexible `tool_calls` schemas.

    3. **Per-minute rate-limit counters -> Redis (not Cassandra):** Redis atomic
    `INCR` + `EXPIRE` handles rate limits in sub-millisecond memory with far
    less operational overhead than Cassandra.

    4. **2M RAG embeddings -> PostgreSQL `pgvector` (with HNSW index):** At 2M
    chunks, `pgvector` lets you combine vector similarity with relational
    tenant/ACL filtering in a single ACID store before ever needing a separate
    vector DB.
---

## Beginner

Choosing between **SQL (relational)** and **NoSQL (non-relational)** databases comes down to how your data is structured, how often it changes, and what consistency guarantees you need.

- **SQL databases** (PostgreSQL, MySQL) store data in normalized tables with schemas, foreign keys, joins, and strong **ACID** transactions.
- **NoSQL databases** trade joins and rigid schemas for specialized data models or horizontal partitioning: **Key-Value** (Redis), **Document** (MongoDB), and **Wide-Column** (DynamoDB, Cassandra).

**Analogy:** A SQL database is like a well-organized filing cabinet with cross-referenced folders and strict rules so nothing gets out of sync. NoSQL is like a warehouse of labeled shipping containers—incredibly fast to drop off and scale out if you already know the exact container ID you will ask for later.

```mermaid
flowchart TD
  Need["Data Workload"] --> Rel{"Need joins, ACID, or ad-hoc queries?"}
  Rel -- "Yes" --> SQL["SQL: PostgreSQL + JSONB + pgvector"]
  Rel -- "No" --> Access{"Primary access pattern?"}
  Access -- "Fast cache / TTL counters" --> KV["Key-Value: Redis"]
  Access -- "Massive partitioned key writes" --> Wide["Wide-Column / Document: DynamoDB / MongoDB"]
```

### When SQL is the right default
- **Most AI application backends:** Users, billing, permissions, conversation history, and metadata (plus `JSONB` for flexible tool payloads and `pgvector` for embeddings).

### When NoSQL earns its keep
- **Ephemeral state & caching:** Redis for rate limits, semantic/response caches, and job queues.
- **Extreme write scale with fixed key lookups:** High-volume telemetry or IoT ingestion partitioned by key.

## Intermediate

The old "SQL doesn't scale, NoSQL has no schema" slogan is outdated. Modern PostgreSQL handles terabytes of data, flexible `JSONB` columns, and vector search (`pgvector`), while modern NoSQL systems offer optional transactions—at a latency and cost trade-off.

### Trade-offs and failure modes
- **Polyglot persistence sprawl:** Adding MongoDB, Cassandra, and a dedicated vector DB for a 10,000-user app triples your backup, IAM, monitoring, and failure surface area. Start with PostgreSQL + Redis and split out only when a clear bottleneck demands it.
- **Access-pattern lock-in in NoSQL:** Wide-column stores like DynamoDB require designing partition/sort keys around exact query patterns. A new product filter ("sort by status within date range") can require backfilling a new Global Secondary Index or scanning the table.
- **Denormalization drift:** Duplicating a user's `plan_tier` inside millions of NoSQL message documents speeds up reads but creates consistency bugs when the user upgrades or downgrades.

### Storage comparison for AI backends

| Store | Best for | Weaknesses |
| --- | --- | --- |
| **PostgreSQL** (`+ JSONB`, `+ pgvector`) | Core app data, billing, RAG metadata + ACLs | Single-primary write ceiling at extreme scale |
| **Redis** | Rate limits, response cache, session state, queues | In-memory cost; not a primary system of record |
| **MongoDB** | Nested, evolving document trees with few joins | Cross-document updates & analytical joins |
| **DynamoDB / Cassandra** | Predictable key lookups at massive write throughput | Rigid access patterns; no ad-hoc joins |

### Common mistakes
- **Choosing NoSQL "because JSON":** PostgreSQL `JSONB` with a `GIN` index handles flexible JSON payloads natively without sacrificing foreign keys or ACID transactions.
- **Using Redis as a durable primary database:** Unless carefully configured with persistence and replication trade-offs, treat Redis as cache/ephemeral state and keep the source of truth in Postgres.

## Worked Example

In an AI backend, you often need relational integrity (tenant, user, foreign keys) *and* flexible per-provider LLM metadata. PostgreSQL `JSONB` gives you both in one table:

```sql
CREATE TABLE llm_traces (
  id BIGSERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  model TEXT NOT NULL,
  total_tokens INTEGER NOT NULL CHECK (total_tokens >= 0),
  -- Flexible per-provider metadata (tool calls, finish_reason, cache hits)
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Fast tenant + time-range queries
CREATE INDEX idx_llm_traces_tenant_created
  ON llm_traces (tenant_id, created_at DESC);

-- Optional GIN index if you filter inside JSONB keys
CREATE INDEX idx_llm_traces_metadata_gin
  ON llm_traces USING GIN (metadata);

-- Query combining relational filter + JSONB attribute
SELECT id, model, total_tokens, metadata->>'finish_reason' AS finish_reason
FROM llm_traces
WHERE tenant_id = '11111111-1111-1111-1111-111111111111'
  AND metadata @> '{"cached": true}'
ORDER BY created_at DESC
LIMIT 20;
```

This avoids running a separate document database while keeping strict `tenant_id` foreign-key integrity and fast indexed lookups.
