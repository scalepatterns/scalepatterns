---
slug: vertical-scaling
number: 47
title: Vertical Scaling
track: runtime-caching
summary: >-
  Vertical scaling increases the CPU, RAM, or I/O resources of a single
  instance.
prerequisites: []
related:
  - horizontal-scaling
  - autoscaling
  - garbage-collection
quiz:
  beginner:
    - question: What is vertical scaling (scaling up)?
      options:
        - 'Upgrading an existing server with more CPU, memory, or faster storage'
        - Adding more servers behind a load balancer
        - Moving static files to a CDN
        - Splitting a database into 16 shards
      answer: 0
      explanation: >-
        Vertical scaling increases the capacity of a single machine rather than
        adding more machines.
    - question: What is a key advantage of vertical scaling?
      options:
        - It eliminates the need for backups
        - >-
          It requires no distributed systems changes—no sharding, load
          balancing, or cross-node synchronization
        - It scales infinitely without hardware limits
        - It guarantees zero downtime during hardware upgrades
      answer: 1
      explanation: >-
        Because everything still runs on one node, existing single-node code,
        transactions, and in-memory caches work without architectural rewrites.
    - question: >-
        What is the main availability risk of relying solely on one vertically
        scaled server?
      options:
        - Network latency between nodes is too high
        - Load balancers cannot route to large machines
        - That single machine remains a single point of failure (SPOF)
        - DNS records expire faster
      answer: 2
      explanation: >-
        If the single host experiences a hardware fault, kernel panic, or
        reboot, the entire service goes down.
  intermediate:
    - question: Why does vertical scaling eventually hit diminishing returns?
      options:
        - Cloud providers ban instances with more than 8 CPUs
        - Databases cannot use more than 4 CPU cores
        - TCP stops working above 64 GB of RAM
        - >-
          Hardware hits physical/cost ceilings, NUMA memory access adds latency,
          and software lock contention limits multi-core speedup
      answer: 3
      explanation: >-
        Large multi-socket machines cost disproportionately more per core,
        suffer NUMA penalties, and expose lock contention in single-process
        software.
    - question: >-
        When is vertical scaling often the right first move for a primary
        relational database?
      options:
        - >-
          When you want to avoid the complexity of sharding and your workload
          still fits comfortably on a larger instance
        - When you need multi-region active-active writes
        - When you have 100 PB of data
        - When you want to eliminate database indexes
      answer: 0
      explanation: >-
        Sharding a relational database adds major complexity (cross-shard joins,
        distributed transactions); scaling up a single primary + read replicas
        often carries teams very far.
    - question: >-
        What operational challenge occurs when vertically scaling a single
        stateful instance in production?
      options:
        - Consistent hashing rings must be recomputed
        - >-
          Resizing the instance typically requires a restart or failover,
          causing brief downtime unless paired with a standby replica
        - CDN caches must be purged globally
        - All client TLS certificates become invalid
      answer: 1
      explanation: >-
        Changing VM/container CPU or RAM usually requires stopping/restarting
        the instance, so high availability still requires a standby or replica
        to fail over to.
scenario:
  prompt: >
    Your startup's PostgreSQL primary database runs on a 4-vCPU, 16 GB RAM
    instance and is hitting 85% CPU and heavy disk I/O during peak hours due to
    a growing working set.

    An engineer proposes immediately sharding the database into 16 shards across
    16 servers.

    You have 3 weeks before a major product launch.


    Should you shard now or scale vertically (plus targeted optimizations), and
    why?
  hints:
    - >-
      Compare the engineering risk and timeline of sharding vs. upgrading the
      instance and tuning queries.
    - How do you resize a primary DB without prolonged downtime?
  answer: >
    - **Recommendation:** Scale vertically first (e.g., to 16 vCPU / 64 GB RAM
    with faster NVMe IOPS) and pair it with query/index optimization and read
    replicas—do **not** shard 3 weeks before launch.


    **Why & How**

    1. **Avoid unnecessary distributed complexity:** Sharding requires rewriting
    queries, handling cross-shard joins/transactions, and migrating live
    data—high risk in 3 weeks.

    2. **Working set in RAM:** Moving from 16 GB to 64 GB RAM lets PostgreSQL
    cache the hot working set in `shared_buffers` and OS page cache, drastically
    cutting disk I/O.

    3. **Minimize downtime during resize:** Upgrade a standby replica first, let
    it catch up, then perform a controlled failover (typically < 30–60 seconds
    of write pause) rather than resizing the live primary in place.

    4. **Plan future headroom:** Add read replicas for read-heavy
    analytics/reporting and monitor growth so you only shard when a single node
    truly approaches hardware limits.
---

## Beginner

**Vertical scaling** (scaling up) increases the capacity of a system by giving a single machine more resources—such as faster CPUs, more RAM, higher network bandwidth, or faster SSDs—rather than adding more machines.

**Analogy:** Instead of buying three small delivery vans and hiring three drivers, you trade in your small van for a larger box truck so one driver can carry three times the cargo with no coordination needed.

```mermaid
flowchart LR
  Before["Small Instance: 2 vCPU, 8 GB RAM"] -->|"Resize / Upgrade"| After["Large Instance: 16 vCPU, 64 GB RAM"]
  After --> Benefit["More capacity with zero distributed-code changes"]
```

### When to scale vertically
- **Early-stage and moderate workloads:** Upgrading a single server or database is fast, simple, and avoids distributed-systems bugs.
- **Memory-bound caches or databases:** Giving a database enough RAM to hold its hot working set can yield 10x better latency than adding app servers.
- **Single-threaded or tightly coupled bottlenecks:** Workloads that cannot easily be partitioned across machines.

### When vertical scaling falls short
- **High availability:** A single huge server is still a single point of failure; you still need at least a standby or multiple instances for resilience.
- **Hardware ceiling:** Every cloud provider and physical motherboard has a maximum size.

## Intermediate

Vertical scaling is often underrated in modern cloud architectures because distributed systems are fashionable, yet scaling up frequently delivers the **highest reliability-per-engineering-hour** until true single-node limits are reached.

### Trade-offs and failure modes
- **Simplicity vs. ceiling:** Vertical scaling preserves ACID transactions, local joins, and zero network serialization overhead. However, beyond a certain tier, hardware cost per unit of compute rises non-linearly, and you eventually hit the largest available instance type.
- **Restart / failover downtime:** Unlike adding a stateless pod horizontally, resizing a VM or database instance usually requires a reboot. Production systems mitigate this by resizing a standby replica and failing over.
- **NUMA and lock contention:** On very large multi-socket hosts (e.g., 64–128+ cores), memory access across CPU sockets (NUMA) and contention on global runtime locks or garbage collectors can limit actual speedup.

### Comparison knobs

| Factor | Vertical Scaling | Horizontal Scaling |
| --- | --- | --- |
| Code changes required | Minimal / none | Statelessness, sharding, or coordination |
| Availability | Needs standby/replica for failover | Built-in redundancy across nodes |
| Upper limit | Largest single machine | Practically unbounded |
| Best fit | Databases, monoliths, memory-heavy jobs | Web/API tiers, workers, partitioned stores |

### Common mistakes
- **Sharding prematurely:** Partitioning a database that easily fits on a mid-sized instance wastes months of engineering time.
- **Forgetting to tune runtime config after scaling up:** Upgrading RAM from 16 GB to 64 GB does nothing if database `shared_buffers` or JVM `-Xmx` is still hard-coded for 16 GB.
- **Scaling up to hide a memory leak:** Bigger RAM only delays an OOM crash if memory grows unboundedly.
