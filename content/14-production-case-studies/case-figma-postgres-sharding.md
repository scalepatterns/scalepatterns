---
slug: case-figma-postgres-sharding
number: 399
title: "Figma: Scaling Postgres with Colos & DBProxy"
track: "production-case-studies"
summary: >-
  Knowing when replicas and caching saturate, grouping tables into colocation
  units, and migrating via logical views to sharded Postgres behind DBProxy.
prerequisites:
  - read-replicas
  - sharding
  - partitioning
related:
  - sharding
  - read-replicas
  - case-discord-live-migrations
quiz:
  beginner:
    - question: >-
        Which bottleneck eventually limits read replicas and caching on a
        single-primary PostgreSQL database?
      options:
        - Read replicas cannot serve SELECT queries
        - >-
          Single-primary write IOPS, multi-terabyte table bloat, and VACUUM
          overhead still concentrate on one primary node
        - Caching increases read bandwidth to zero
        - Postgres does not support foreign keys
      answer: 1
      explanation: >-
        Replicas offload reads, but every INSERT/UPDATE/DELETE, WAL stream, and
        autovacuum cycle still hits the single primary instance.
    - question: >-
        What is a 'colo' (colocation group) in Figma's sharding architecture?
      options:
        - A data center building in Virginia
        - >-
          A group of related tables sharded together by the same entity key
          (e.g., organization/workspace ID) so joins stay on one shard
        - A caching proxy written in Python
        - A read-only backup disk
      answer: 1
      explanation: >-
        Co-locating related tables on the same shard key preserves local SQL
        joins and transactions without cross-shard coordination.
    - question: >-
        Why did Figma introduce 'logical sharding' using PostgreSQL views
        before moving physical data onto separate servers?
      options:
        - Views automatically double RAM
        - >-
          To validate query routing and break cross-shard joins safely while
          data still lived on one physical database
        - Views replace the need for indexes
        - Views encrypt all rows automatically
      answer: 1
      explanation: >-
        Logical sharding decoupled the application layer and caught unsupported
        cross-shard queries before risking physical data splits.
  intermediate:
    - question: >-
        Why did Figma build DBProxy (a Go SQL AST-parsing proxy) instead of
        forcing every application developer to manage shard connections manually?
      options:
        - >-
          To inspect SQL queries centrally, route shard-scoped queries to the
          right physical shard, and execute scatter-gather when needed
        - Go proxies bypass TCP handshakes
        - Developers were not allowed to write SQL
        - PgBouncer cannot pool connections
      answer: 0
      explanation: >-
        DBProxy sits behind connection pooling (PgBouncer) and keeps
        application code largely unaware of physical shard topology.
    - question: >-
        Why did Figma choose to shard standard RDS PostgreSQL rather than
        migrating to a distributed NewSQL database?
      options:
        - NewSQL databases cannot run on AWS
        - >-
          To retain deep operational familiarity with Postgres, existing tooling,
          and predictable query behavior without rewriting the whole data layer
        - Postgres requires zero maintenance once sharded
        - NewSQL databases do not support primary keys
      answer: 1
      explanation: >-
        Sticking with a known engine avoided unfamiliar distributed-consensus
        failure modes during hypergrowth.
    - question: >-
        What is the main operational risk of issuing queries without a shard key
        in a DBProxy-routed sharded Postgres cluster?
      options:
        - The query automatically drops tables
        - >-
          DBProxy must scatter-gather across all shards, multiplying cluster
          load and tying tail latency to the slowest shard
        - Read replicas stop replicating WAL
        - PgBouncer closes all idle connections
      answer: 1
      explanation: >-
        Global scatter-gather works for rare admin queries but destroys
        horizontal scalability if placed on hot user paths.
scenario:
  prompt: >
    Your SaaS Postgres primary is at 85% write IOPS despite adding 5 read
    replicas, Redis caching, and vertically partitioning large audit tables into
    a second DB. `VACUUM` freeze warnings are appearing on a 4 TB `files` table.


    Propose a staged horizontal sharding plan modeled on Figma's approach.
  hints:
    - >-
      Identify a natural colocation key (e.g., `workspace_id` or `org_id`) and
      separate logical sharding from physical shard splits.
    - >-
      Use a query-routing proxy layer so app engineers don't hand-route
      connections.
  answer: >
    1. **Define colos:** Group `orgs`, `projects`, `files`, and `permissions`
    into a colocation group keyed by `org_id` so core joins stay shard-local.

    2. **Logical sharding first:** Introduce logical shard views/prefixes on the
    existing DB and deploy an AST-aware routing proxy (`DBProxy` pattern) above
    PgBouncer to verify that hot queries include `org_id` and catch cross-shard
    joins in staging/prod shadow traffic.

    3. **Physical split:** Replicate shards logically/physically onto
    independent RDS Postgres instances, verify parity, and cut over shard ranges
    incrementally with minimal downtime.
tradeoff:
  constraint: >-
    100x growth pushed RDS PostgreSQL past IOPS and VACUUM limits even after
    read replicas, caching, and vertical table splits, while the product
    depended on relational semantics.
  decision: >-
    Stay on RDS Postgres, group co-queried tables into colocation units
    ("colos"), decouple app code via logical views, and split physically behind
    a Go SQL AST proxy (DBProxy).
  tradeoffAccepted: >-
    Building and operating custom SQL-parsing proxy infrastructure, handling
    scatter-gather latency for global queries, and forbidding cross-colo joins.
  flipCondition: >-
    If queries cannot be cleanly anchored to a tenant/workspace shard key, a
    distributed NewSQL database (Spanner/CockroachDB) beats custom sharding.
---

## Beginner

Most teams scale PostgreSQL in predictable steps: **vertical upgrade → caching → read replicas → vertical partitioning** (moving independent tables to another DB). Figma's story teaches *where each step stops paying for itself* and how to cross the hardest bridge—**horizontal sharding**—without breaking hundreds of developers.

**Analogy:** When one restaurant kitchen hits max grill capacity, hiring more waiters (read replicas) or pre-packing popular snacks (caching) stops helping—only one stove can cook orders. Horizontal sharding opens multiple independent kitchens, and grouping co-ordered dishes into the same kitchen ("colos") avoids running across town to assemble one meal.

```mermaid
flowchart LR
  App["App Services"] --> Pool["PgBouncer"]
  Pool --> Proxy["DBProxy (SQL AST Router)"]
  Proxy -- "hash(org_id) -> Shard A" --> S1["Postgres Shard 1"]
  Proxy -- "hash(org_id) -> Shard B" --> S2["Postgres Shard 2"]
  Proxy -. "No Shard Key (Scatter-Gather)" .-> S1
  Proxy -. "No Shard Key (Scatter-Gather)" .-> S2
```

### When each scaling step stops paying off
1. **Caching & Read Replicas:** Pay off immediately for read-heavy traffic, but do **not** reduce primary write IOPS, WAL generation, or `VACUUM` pressure.
2. **Vertical Partitioning:** Pays off when separate domains (`billing` vs `files`) can live on separate DBs—until a single core table grows past multi-terabyte `VACUUM` and IOPS limits.
3. **Horizontal Sharding:** Required once one table's writes and storage exceed the largest single primary.

## Intermediate

### Figma's Two-Phase Migration: Logical → Physical

| Phase | What Changes | Why It De-Risks the 9-Month Project |
| :--- | :--- | :--- |
| **1. Colos (Colocation)** | Group tightly joined tables under one shard key (`org_id`) | Keeps core joins and ACID transactions local to a single shard |
| **2. Logical Sharding** | Partition tables logically via Postgres views on the *same* physical DB | Forces app code and ORMs to pass shard keys and eliminates cross-shard joins before moving bytes |
| **3. DBProxy** | Go proxy parses SQL AST behind PgBouncer and routes by shard key | Shields product engineers from manual connection/shard-map management |
| **4. Physical Split** | Move logical shard ranges onto independent RDS Postgres clusters | Zero-surprise cutover because app queries are already shard-compliant |

### Why not switch to NoSQL or NewSQL?
Migrating away from PostgreSQL would have forced data-model rewrites, new consistency semantics, and unfamiliar operational failure modes during hypergrowth. Keeping standard RDS Postgres preserved in-house expertise while isolating sharding logic into `DBProxy`.

### Handling cross-shard edge cases in practice
- **Global lookups without a shard key:** Secondary lookup tables (like user `email -> org_id`) or rare global admin queries require either a dedicated unsharded directory table or bounded scatter-gather across shards with strict timeouts.
- **Hot enterprise tenants:** Sharding by `org_id` handles millions of SMB workspaces cleanly, yet one huge enterprise tenant can still dominate its assigned shard—requiring dedicated isolated shards for whale tenants via flexible shard-map overrides inside `DBProxy`.

## Worked Example

An illustrative shard-routing helper mirroring how a query router maps a colocation key (`org_id`) to logical shards and physical Postgres hosts:

```ts
import crypto from "node:crypto";

const LOGICAL_SHARD_COUNT = 1024;
const PHYSICAL_NODES = ["pg-shard-01", "pg-shard-02", "pg-shard-03", "pg-shard-04"];

function resolvePhysicalShard(orgId: string): { logicalShard: number; host: string } {
  const digest = crypto.createHash("sha256").update(orgId).digest();
  const logicalShard = digest.readUInt32BE(0) % LOGICAL_SHARD_COUNT;
  // Map fixed logical shards evenly across physical Postgres primaries
  const shardsPerHost = LOGICAL_SHARD_COUNT / PHYSICAL_NODES.length;
  const hostIdx = Math.floor(logicalShard / shardsPerHost);
  return { logicalShard, host: PHYSICAL_NODES[hostIdx] };
}

console.log(resolvePhysicalShard("org_figma_design"));
```
