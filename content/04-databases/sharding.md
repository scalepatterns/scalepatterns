---
slug: sharding
number: 30
title: Sharding
track: databases
summary: >-
  Sharding distributes data across separate database nodes using a shard key,
  increasing write and storage capacity.
prerequisites:
  - partitioning
  - read-replicas
related:
  - replication
  - cap-theorem
  - distributed-transactions
quiz:
  beginner:
    - question: How does sharding differ from adding read replicas?
      options:
        - >-
          Sharding splits data across multiple independent databases to scale
          writes and storage, whereas read replicas hold full copies for reads
        - Sharding only works for read-only queries
        - >-
          Read replicas split tables by column, while sharding duplicates the
          whole DB
        - Sharding requires zero application or routing changes
      answer: 0
      explanation: >-
        Each shard owns a disjoint subset of rows and handles its own writes and
        storage, allowing horizontal scaling beyond a single primary's limits.
    - question: What is a 'shard key'?
      options:
        - The TLS private key used to encrypt database traffic
        - >-
          The column or attribute (such as tenant_id or user_id) used to decide
          which shard stores a row
        - The password for the admin database user
        - A primary key that must be auto-incrementing integer
      answer: 1
      explanation: >-
        The router hashes or maps the shard key to determine the target shard
        for reads and writes.
    - question: >-
        What happens if you shard a table by a poorly chosen key like country =
        'US' where 80% of users live in the US?
      options:
        - Queries run faster because all data is on one node
        - The database automatically moves US users to other countries' shards
        - >-
          The US shard becomes a hot shard carrying 80% of data and traffic
          while other shards sit mostly idle
        - Replication lag drops to zero
      answer: 2
      explanation: >-
        Skewed shard keys create hot spots that defeat horizontal scaling
        because one node still hits CPU, I/O, or disk limits.
  intermediate:
    - question: >-
        Why is hash-based sharding (e.g., hash(user_id) % N) difficult to resize
        with simple modulo arithmetic?
      options:
        - Modulo arithmetic cannot run on 64-bit integers
        - Modulo sharding prevents primary keys
        - Hash functions always produce the same output for every user
        - >-
          Changing N from 4 to 5 remaps almost every key, requiring massive data
          migration across shards
      answer: 3
      explanation: >-
        Simple `hash % N` moves ~(N-1)/N of all keys when N changes; consistent
        hashing or virtual shards (pre-allocating many logical shards mapped to
        fewer physical nodes) avoids full-cluster reshuffling.
    - question: >-
        What is the biggest operational downside of queries that do not include
        the shard key?
      options:
        - >-
          They trigger scatter-gather across every shard, increasing tail
          latency and multiplying load
        - They automatically delete rows from non-matching shards
        - They bypass connection pooling
        - They convert B-tree indexes into hash indexes
      answer: 0
      explanation: >-
        Without the shard key, the router must query all shards in parallel and
        merge results, so the slowest shard dictates p99 latency and every shard
        does work.
    - question: >-
        Why are cross-shard transactions and foreign keys avoided in sharded
        architectures?
      options:
        - SQL databases cannot parse JOIN syntax
        - >-
          Cross-shard ACID transactions require distributed coordination (e.g.,
          2PC), adding latency, lock contention, and failure modes
        - Foreign keys only work on unindexed columns
        - Shards cannot communicate over TCP
      answer: 1
      explanation: >-
        Once rows live on separate database nodes, atomic multi-shard updates
        require two-phase commit or sagas, and databases cannot natively enforce
        foreign keys across separate servers.
scenario:
  prompt: >
    Your multi-tenant SaaS database has grown to 6 TB on a single PostgreSQL
    primary.

    Write IOPS and vacuum overhead are maxing out the largest available
    instance.

    Most queries filter by `tenant_id`, though one large enterprise tenant
    accounts for 25% of all rows and traffic, and an admin page searches users
    by `email` across all tenants.


    Design a sharding strategy: pick a shard key, address the 25% enterprise
    tenant, and explain how to handle the cross-tenant `email` lookup.
  hints:
    - >-
      Think about virtual shards vs. simple modulo, and whether one mega-tenant
      can be isolated.
    - Consider a global secondary index or lookup table for email -> tenant_id.
  answer: >
    1. **Shard key & virtual shards:** Shard by `tenant_id` using **consistent
    hashing / logical (virtual) shards** (e.g., 1,024 logical shards mapped to 8
    physical DBs) so you can rebalance by moving logical shards without
    rehashing all keys.

    2. **Handling the 25% enterprise tenant:** Pin that mega-tenant to its **own
    dedicated physical shard** (explicit directory/routing override) so it
    cannot starve smaller tenants, or sub-shard it by `(tenant_id, user_id)` if
    it outgrows one node.

    3. **Cross-tenant `email` lookup:** Avoid scatter-gather across all shards.
    Maintain a small, globally replicated **lookup table (`email ->
    tenant_id`)** (or search index) so login/admin lookups resolve `tenant_id`
    in 1 hop, then route directly to the owning shard.
---

## Beginner

**Sharding** (horizontal partitioning across multiple servers) splits a large database into smaller, independent databases called **shards**. Each shard holds a distinct subset of the data and handles its own reads, writes, and storage.

**Analogy:** Instead of one giant library building that runs out of shelf space and checkout counters, sharding opens 10 neighborhood branches—books A–C go to Branch 1, D–F to Branch 2—so each branch handles only a fraction of visitors and shelves.

```mermaid
flowchart TD
  App["App / Shard Router"] --> Key{"Hash of shard_key (tenant_id)"}
  Key -- "0..33%" --> S1["Shard 1 (Primary + Replicas)"]
  Key -- "34..66%" --> S2["Shard 2 (Primary + Replicas)"]
  Key -- "67..100%" --> S3["Shard 3 (Primary + Replicas)"]
```

### When to use sharding
- **Write throughput exceeds one primary:** CPU, WAL I/O, or lock contention cannot be solved by vertical scaling or read replicas.
- **Dataset exceeds practical single-node limits:** Multi-terabyte tables where backups, vacuums, and index rebuilds take too long on one machine.
- **Natural isolation boundary:** Multi-tenant SaaS (`tenant_id`) or user-centric data (`user_id`) where most queries stay inside one entity.

### When not to shard
- **Before exhausting simpler wins:** Indexing, query tuning, connection pooling, caching, read replicas, and single-node partitioning are far simpler to operate.
- **Highly relational cross-entity workloads:** If every request joins arbitrary tables across all users, sharding will hurt performance.

## Intermediate

Sharding unlocks near-linear write and storage scaling, but at a high operational cost: **cross-shard joins, global uniqueness, distributed transactions, and resharding**.

### Trade-offs and failure modes
- **Hash vs. range sharding:**
  - *Hash sharding:* Spreads writes evenly, preventing sequential write hot spots, but breaks range queries (`WHERE created_at BETWEEN ...`) across shards.
  - *Range sharding:* Keeps adjacent keys together for range scans, but risks **hot shards** (e.g., all new writes hitting today's date or the newest ID range).
- **Resharding pain:** Using `hash(key) % N` forces moving almost all data when `N` changes. Using **virtual shards** (e.g., 1,024 logical buckets mapped via a routing table to $N$ physical nodes) or **consistent hashing** lets you migrate only $1/N$ of buckets when adding a node.
- **Scatter-gather queries:** Any query lacking the shard key must fan out to all shards, making tail latency equal to the slowest shard.
- **Hot keys / celebrity tenants:** Even a good hash cannot split a single `tenant_id` that generates 30% of traffic; directory-based overrides can isolate whale tenants onto dedicated shards.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Virtual shard count | `256–4,096` logical shards | Decouples routing from physical node count for easy rebalancing |
| Scatter-gather fan-out limit | Disabled or `< 16` shards | Prevents unkeyed queries from saturating the entire fleet |
| Per-shard connection pool | `10–30` connections | Bounds connections per physical shard node |
| Resharding batch rate | `1,000–5,000` rows/sec | Throttles backfill copy so live OLTP traffic stays healthy |

### Common mistakes
- **Sharding too early:** Premature sharding adds years of operational complexity for a workload that a well-indexed single node could handle.
- **Picking a mutable or low-cardinality shard key:** Changing a row's shard key requires moving it between servers; low-cardinality keys (like `country`) create severe skew.
- **Assuming `AUTO_INCREMENT` IDs stay unique:** Independent shards will generate colliding `1, 2, 3` IDs unless you use UUIDs, Snowflake IDs, or disjoint ID ranges.
