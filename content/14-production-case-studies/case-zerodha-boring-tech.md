---
slug: case-zerodha-boring-tech
number: 402
title: "Zerodha: Boring Tech Stack Economics"
track: "production-case-studies"
summary: >-
  Handling bursty retail brokerage traffic with a lean team by squeezing
  maximum predictability out of Postgres, Redis, Go, and Python.
prerequisites:
  - postgresql
  - caching
  - query-optimization
related:
  - cost-optimization
  - redis-use-cases
  - case-37signals-cloud-exit
quiz:
  beginner:
    - question: >-
        What does Zerodha mean by 'boring tech' in production architecture?
      options:
        - >-
          Choosing mature, well-understood tools (PostgreSQL, Redis, Go,
          Python) whose failure modes and tuning knobs the team deeply knows
        - Using outdated languages with no security patches
        - Avoiding automated monitoring and logs
        - Writing every application in assembly language
      answer: 0
      explanation: >-
        Mature infrastructure has predictable failure modes, strong tooling,
        and minimal framework churn—letting a small team focus on domain
        problems.
    - question: >-
        Before splitting a slow workload across 10 distributed services, what
        does Zerodha's approach optimize first?
      options:
        - Adding Kubernetes multi-cloud service meshes
        - >-
          SQL queries, indexes, data layout, and network round trips inside the
          existing database and cache layer
        - Buying 200 extra microservices
        - Disabling database backups
      answer: 1
      explanation: >-
        Eliminating N+1 queries, fixing indexes, and reducing network I/O often
        delivers 10x gains without distributed-systems overhead.
    - question: >-
        Why does 'boring tech' matter financially when infrastructure bills are
        real?
      options:
        - Managed trendy services are always free
        - Boring tech turns off TLS encryption
        - >-
          Simpler stacks avoid cross-service serialization/egress taxes, heavy
          managed-service markups, and large DevOps headcount
        - Postgres does not use disk storage
      answer: 2
      explanation: >-
        Every unnecessary managed abstraction or network hop adds latency, cloud
        egress fees, and operational headcount.
  intermediate:
    - question: >-
        When standard relational reporting queries start hurting live OLTP
        Postgres latency, what pragmatic alternative fits a lean 'boring tech'
        stack?
      options:
        - >-
          Offload reporting to read replicas or purpose-built lightweight
          stores (e.g., partitioned/sharded local engines or pre-aggregated
          tables) while keeping client interfaces simple
        - Put analytical scans directly onto the primary OLTP table
        - Disable ACID transactions on live orders
        - Move every table into browser localStorage
      answer: 0
      explanation: >-
        Isolating heavy analytical scans away from hot order-execution paths
        protects trading latency without adopting sprawling big-data clusters.
    - question: >-
        Why can a 30–35 person core engineering team operate India's largest
        retail brokerage reliably?
      options:
        - Stock exchanges never have traffic spikes
        - They never deploy updates to production
        - They ignore P99 latency metrics
        - >-
          Stack consolidation and small, focused internal tools minimize moving
          parts and cognitive load during high-stakes market hours
      answer: 3
      explanation: >-
        Fewer technologies mean deep shared mastery across the team and faster
        root-cause triage when market volatility spikes traffic.
    - question: >-
        What is the main risk of pushing a single database and boring stack to
        extreme limits?
      options:
        - SQL queries become non-deterministic
        - Redis stops supporting strings
        - >-
          You may eventually hit single-engine ceilings requiring custom local
          workarounds (like sharded SQLite stores) and deep DB expertise
        - Go binaries stop compiling
      answer: 2
      explanation: >-
        Stretching boring tech works brilliantly when your team understands OS
        and DB internals—but leaves less automatic cloud elasticity if traffic
        grows unpredictably across regions.
scenario:
  prompt: >
    Every weekday at 09:15 market open, your trading platform experiences a 10x
    read/write burst for 20 minutes while remaining moderate the rest of the
    day. A consultant recommends replacing your Postgres + Redis + Go stack with
    a 14-microservice Kafka + Cassandra + Kubernetes mesh.


    Defend a "boring tech" alternative that absorbs the 09:15 burst reliably and
    keeps costs and team overhead low.
  hints:
    - >-
      Target hot read paths with Redis + local in-memory caching, and protect
      Postgres with connection pooling (PgBouncer) and pre-market warm-ups.
    - >-
      Isolate reporting/ledger exports from live order execution.
  answer: >
    1. **Protect Postgres connections:** Put PgBouncer in transaction-pooling
    mode in front of Postgres so 10x client burst connections don't exhaust
    backend worker processes.

    2. **Absorb read spikes in Redis / L1 RAM:** Pre-warm market metadata,
    positions, and auth sessions in Redis before 09:15; serve immutable lookup
    data from in-process memory.

    3. **Separate OLTP vs reporting:** Route heavy portfolio/tax reports to an
    async replica or offline batch store, and optimize slow queries/indexes
    before adding distributed infrastructure.
tradeoff:
  constraint: >-
    High-frequency retail brokerage traffic spikes sharply at market open while
    requiring strict financial correctness, low latency, and sustainable unit
    economics with a ~35-engineer core team.
  decision: >-
    Consolidate around battle-tested tools (PostgreSQL, Redis, Go, Python),
    optimize queries and network I/O ruthlessly, and build small targeted tools
    only where off-the-shelf tech hits hard walls.
  tradeoffAccepted: >-
    Building occasional bespoke workarounds (such as sharded SQLite blob stores
    or custom reporting runners) and relying on deep in-house DB/Linux tuning
    instead of managed auto-magic cloud services.
  flipCondition: >-
    For globally distributed, unpredictable workloads or teams without strong
    database/systems tuning expertise, managed distributed services lower risk.
---

## Beginner

In architecture reviews, hype often beats math. Zerodha—India's largest retail stockbroker—became famous for scaling millions of daily trades with a remarkably small engineering team (~30–35 core engineers) by choosing **boring technology**: PostgreSQL, Redis, Go, and Python.

**Analogy:** Commercial airlines fly proven twin-engine jets for decades rather than building an experimental rocket every time a route gets busy. Known failure modes beat exciting new surprises when real money is on the line.

```mermaid
flowchart LR
  Clients["Traders (Market Open Burst)"] --> GoAPI["Lean Go / Python Services"]
  GoAPI --> Redis["Redis (Hot State, Sessions, Caching)"]
  GoAPI --> Pool["PgBouncer (Connection Pooling)"]
  Pool --> PG["PostgreSQL (Tuned Indexes & OLTP)"]
  PG -. "Async Offload" .-> Reports["Replica / Custom Reporting Store"]
```

### Why boring wins when the bill is real
1. **Fewer network hops:** Keeping data in tuned Postgres + Redis avoids serialization, cross-AZ egress, and microservice retry amplification.
2. **Predictable failure modes:** When Postgres or Redis slows down at 09:15, engineers know immediately how to inspect `EXPLAIN ANALYZE`, locks, and memory—rather than debugging 12 distributed operators.
3. **High team leverage:** A small team masters four core technologies deeply instead of spreading thinly across twenty.

## Intermediate

### Optimization hierarchy before adding distributed boxes

| Step | What to Fix | Typical Impact |
| :--- | :--- | :--- |
| **1. Query & Index Hygiene** | Eliminate N+1 queries, add covering/partial indexes, inspect `EXPLAIN (ANALYZE, BUFFERS)` | Often 5–50× speedup with zero new servers |
| **2. Connection & Memory Discipline** | Transaction-mode `PgBouncer`, bounded pools, hot data in Redis / local RAM | Prevents connection-storm collapses during bursts |
| **3. Workload Separation** | Keep heavy analytical/reporting queries off the OLTP primary | Protects order-path tail latency |
| **4. Pragmatic Custom Engines** | Only when standard tools hit walls, build tiny focused tools (e.g., sharded SQLite behind standard protocols) | Solves the exact bottleneck without adopting heavy cluster bloat |

### Common mistakes teams make chasing "modern" scale
Splitting a 50-table Postgres schema into microservices before fixing missing indexes turns one 2 ms local join into four 15 ms network calls, adds cross-AZ cloud transfer bills, and requires distributed tracing just to debug a slow page.

### Guardrails when stretching a lean stack
- **Pre-warm before predictable market spikes:** Warm Redis caches, connection pools, and autoscaled stateless workers ahead of the 09:15 open rather than reacting mid-burst.
- **Respect single-node limits early:** Keep transaction durations short, monitor `pg_stat_activity` lock waits and vacuum lag, and offload heavy historical exports out of band before primary IOPS saturate.

## Worked Example

An illustrative query-and-pooling budget showing why fixing N+1 queries and connection pooling absorbs bursts without adding database nodes:

```ts
interface EndpointCost {
  requestsPerSec: number;
  queriesPerRequest: number;
  avgQueryMs: number;
}

function dbLoadSummary(cost: EndpointCost) {
  const totalQps = cost.requestsPerSec * cost.queriesPerRequest;
  // Concurrency required by Little's Law: L = lambda * W
  const concurrentDbSlots = totalQps * (cost.avgQueryMs / 1000);
  return {
    totalQps,
    concurrentDbSlots: Number(concurrentDbSlots.toFixed(1)),
  };
}

// Before: N+1 pattern (25 queries/req at 4 ms) -> 500 concurrent DB slots at 5k RPS
console.log("Before:", dbLoadSummary({ requestsPerSec: 5000, queriesPerRequest: 25, avgQueryMs: 4 }));

// After: batched JOIN + Redis cache hit (1.2 queries/req at 2 ms) -> 12 concurrent DB slots
console.log("After:", dbLoadSummary({ requestsPerSec: 5000, queriesPerRequest: 1.2, avgQueryMs: 2 }));
```
