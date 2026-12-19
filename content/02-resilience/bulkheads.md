---
slug: bulkheads
number: 382
title: Bulkhead Pattern
track: resilience
summary: >-
  Isolating connection pools, threads, queues, and compute partitions so one
  failing dependency or noisy tenant cannot sink unrelated traffic.
prerequisites:
  - timeouts
  - circuit-breakers
related:
  - circuit-breakers
  - timeouts
  - blast-radius
quiz:
  beginner:
    - question: Where does the 'bulkhead' pattern get its name and core idea?
      options:
        - From ship hulls divided into sealed watertight compartments so one leak does not sink the whole vessel
        - From database B-tree leaf pages
        - From browser CSS grid containers
        - From TLS handshake compression
      answer: 0
      explanation: >-
        Just like watertight ship compartments, isolated resource pools stop a
        slow or failing dependency from exhausting capacity for healthy paths.
    - question: >-
        What happens when a service uses ONE shared HTTP/DB thread pool for both
        fast checkout calls and a slow third-party analytics webhook?
      options:
        - Fast checkout calls run twice as fast
        - >-
          When the slow webhook stalls, its waiting calls consume every thread
          and starve checkout too
        - Analytics webhooks automatically cancel checkout timeouts
        - The OS adds unlimited CPU cores
      answer: 1
      explanation: >-
        Shared pools turn localized slowness into a total service outage.
    - question: >-
        Which resource boundaries commonly act as bulkheads in backend
        systems?
      options:
        - Separate connection pools, worker queues, semaphore caps, and tenant pods
        - Shared global static variables
        - Disabling all timeouts globally
        - Single-threaded blocking file I/O
      answer: 0
      explanation: >-
        Bounding concurrency per dependency, endpoint priority, or tenant
        prevents noisy neighbors from starving critical paths.
  intermediate:
    - question: >-
        How do bulkheads complement circuit breakers and timeouts?
      options:
        - Bulkheads replace timeouts completely
        - >-
          Timeouts bound how long a call waits, circuit breakers fail fast after
          sustained errors, and bulkheads cap how many concurrent slots one
          dependency can occupy right now
        - Bulkheads only apply to SQL schemas
        - Circuit breakers isolate disk partitions
      answer: 1
      explanation: >-
        Even before a circuit breaker trips, a bulkhead cap prevents a suddenly
        stalled dependency from consuming 100% of worker threads.
    - question: >-
        What is the primary resource-utilization trade-off of strict fixed-size
        bulkheads across 10 dependencies?
      options:
        - Zero memory consumption
        - >-
          Idle reserved capacity inside one bulkhead cannot be borrowed by
          another busy pool, reducing peak global utilization
        - Automatic elimination of network latency
        - Infinite horizontal autoscaling
      answer: 1
      explanation: >-
        Static partitioning trades peak pooling efficiency for strict failure
        isolation—so partition sizes must balance headroom against waste.
    - question: >-
        In a multi-tenant worker fleet, how do 'shuffle sharding' bulkheads
        improve isolation without dedicating a separate cluster to every tenant?
      options:
        - Every tenant gets 100% of all servers
        - >-
          Each tenant maps to a small overlapping subset of k workers out of N,
          making it unlikely two tenants share the exact same failure blast
          radius
        - Tenants share a single FIFO queue
        - Workers reject all odd-numbered tenant IDs
      answer: 1
      explanation: >-
        Shuffle sharding gives near-dedicated isolation at a fraction of the
        cost of single-tenant clusters.
scenario:
  prompt: >
    Your API server handles `/checkout` (critical revenue path, 5 ms SLA) and
    `/export-pdf` (calls a third-party PDF renderer). Yesterday the PDF vendor
    stalled for 25 seconds per request; all 200 shared application threads
    blocked waiting on PDF sockets, causing `/checkout` health checks to time
    out and crash the whole fleet.


    Design a bulkhead isolation strategy for this service.
  hints:
    - >-
      Cap concurrency and queue depth for the PDF client separately from
      `/checkout`.
    - >-
      Combine dependency-level semaphores/pools with separate worker queues or
      dedicated pods for heavy exports.
  answer: >
    1. **Dependency bulkhead:** Wrap the PDF client in a dedicated bounded
    connection pool and semaphore (`maxConcurrent = 20`, `maxWait = 100 ms`)
    plus a `3s` timeout + circuit breaker so stalled PDF calls fail fast with
    `503` instead of consuming the remaining 180 threads.

    2. **Workload / process isolation:** Move PDF generation to an async job
    queue (`POST /exports -> 202 Accepted`) processed by an isolated worker pool,
    leaving `/checkout` pods completely decoupled from third-party PDF latency.
tradeoff:
  constraint: >-
    Shared thread pools, connection pools, and queues let a single slow
    dependency or noisy tenant starve unrelated critical endpoints.
  decision: >-
    Partition concurrency caps, connection pools, worker queues, or pod pools
    per dependency criticality and tenant tier (bulkheads).
  tradeoffAccepted: >-
    Lower aggregate resource utilization because idle capacity reserved in one
    bulkhead cannot absorb bursts in another, plus extra pool tuning overhead.
  flipCondition: >-
    In tiny low-load services with uniform fast dependencies, a single shared
    pool keeps operations simple until traffic skew or dependency stalls bite.
---

## Beginner

A **bulkhead** is a resilience pattern that divides system resources into isolated compartments so a failure in one area cannot take down the entire service.

**Analogy:** Modern ships divide their hulls into watertight compartments separated by bulkheads. If one compartment floods after hitting a rock, the rest of the ship stays afloat.

```mermaid
flowchart LR
  Req["Incoming API Traffic"] --> PoolA["Checkout Pool (120 Slots, Protected)"]
  Req --> PoolB["PDF Vendor Bulkhead (20 Slots Max + 3s Timeout)"]
  PoolB -- "Pool Full (>20 In-Flight)" --> Reject["Fast Fail 503 (Checkout Untouched)"]
```

### Why shared pools fail together
If 100% of threads, database connections, or queue workers sit in one shared pool, a single stalled downstream dependency quickly fills every slot. Healthy endpoints then queue behind stuck calls, fail health checks, and trigger fleet-wide cascading restarts. By reserving separate bounded capacity for critical checkout paths versus slow optional features, one degraded integration stays contained to its own compartment instead of sinking the entire application.

## Intermediate

### Bulkhead Isolation Levels

| Level | Mechanism | Best For |
| :--- | :--- | :--- |
| **Semaphore / Thread Pool** | Cap max concurrent calls per downstream client | Blocking slow third-party APIs inside one service |
| **Connection Pool Split** | Separate DB pools for OLTP reads/writes vs heavy admin/export queries | Preventing analytics scans from starving checkout writes |
| **Queue / Worker Isolation** | Dedicated priority queues & worker autoscaling groups | Async pipelines where large tenant backlogs block small urgent jobs |
| **Shuffle Sharding** | Assign each tenant `k` random nodes out of `N` | Multi-tenant SaaS protecting against noisy neighbors cheaply |

### Pairing bulkheads with timeouts and circuit breakers
1. **Timeout** bounds how long any single slot can stay occupied.
2. **Bulkhead** caps the maximum slots one dependency can claim *even before* timeouts fire.
3. **Circuit breaker** stops sending new traffic altogether once failure rates cross threshold.

### Sizing rules and common mistakes
- **Avoid thread-pool starvation at the caller:** Semaphore-style bulkheads reject immediately with `503` without blocking caller threads, whereas bounded queue-backed thread pools risk queueing delays unless queue capacity stays tiny or zero.
- **Monitor per-bulkhead saturation:** Alert when rejection counts spike or active slots stay above 85%, since silent saturation hides upstream slowness until queues overflow.
- **Separate critical vs. background tenants:** Giving bulk batch exports their own worker fleet prevents one large enterprise customer from starving interactive user requests.
