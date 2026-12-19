---
slug: case-jeff-dean-latency-numbers
number: 404
title: "Jeff Dean's Latency Numbers at Scale"
track: "production-case-studies"
summary: >-
  How each order of magnitude of latency and traffic shifts your bottleneck
  across L1 cache, RAM, NVMe, intra-DC RPC, and cross-region WAN.
prerequisites:
  - latency
  - p99-latency
  - tail-latency
related:
  - latency
  - tail-latency
  - caching
  - n-plus-1-queries
quiz:
  beginner:
    - question: >-
        Roughly how much slower is reading from RAM compared to an L1 CPU cache
        reference?
      options:
        - Roughly 100x slower (~1 ns vs ~100 ns)
        - About the same speed
        - 1,000,000x slower
        - Faster than L1 cache
      answer: 0
      explanation: >-
        Even RAM is two orders of magnitude slower than L1 cache—and disk or
        network calls are orders of magnitude slower still.
    - question: >-
        Why is memorizing the exact year-2012 hardware numbers less important
        than learning the orders of magnitude between tiers?
      options:
        - Hardware speeds never change
        - >-
          The relative gaps (cache << RAM << SSD/NVMe << intra-DC network <<
          cross-continent WAN) tell you instantly which bottleneck dominates
        - Cross-continent fiber gets faster than light every year
        - RAM is slower than spinning disks
      answer: 1
      explanation: >-
        Speed-of-light WAN latency (~40-150 ms) remains millions of times
        slower than RAM (~100 ns), guiding architectural priorities across eras.
    - question: >-
        If a request makes 1 cross-region WAN call (60 ms) and 100 RAM lookups
        (100 ns each), which one dominates response time?
      options:
        - The 100 RAM lookups
        - L1 cache misses
        - >-
          The single cross-region WAN call (60 ms vs 0.01 ms total for RAM)
        - JSON integer parsing
      answer: 2
      explanation: >-
        Eliminating even one unnecessary cross-region round trip saves more
        time than optimizing thousands of in-memory operations.
  intermediate:
    - question: >-
        Why does an N+1 database query pattern look harmless at 10 req/s in dev
        yet cripple production at 5,000 req/s?
      options:
        - >-
          50 sequential intra-DC round trips add tens of milliseconds per
          request, saturate connection pools, and multiply network/CPU load by
          50x
        - SQL queries stop using indexes at 5,000 req/s
        - TCP packets shrink to 1 byte
        - RAM latency increases linearly with RPS
      answer: 0
      explanation: >-
        At scale, each extra network round trip multiplies both request tail
        latency and total cluster QPS/egress cost.
    - question: >-
        How does every 10x increase in traffic typically shift what engineers
        optimize?
      options:
        - Start with custom assembly, end with adding indexes
        - High QPS removes the need for caching
        - Traffic volume never changes optimization targets
        - >-
          Low QPS optimizes developer velocity -> medium QPS eliminates N+1
          DB/RPC waterfalls -> high QPS optimizes intra-DC fan-out, caching, and
          memory locality
      answer: 3
      explanation: >-
        Prematurely micro-optimizing nanoseconds at 5 RPS wastes time, whereas
        ignoring network round trips at 50,000 RPS causes outages.
    - question: >-
        What happens to tail latency when a single API request fans out
        synchronously to 50 shards in parallel, each with a 1% chance of a 50
        ms GC or network hiccup?
      options:
        - Overall P99 stays under 5 ms
        - Parallel calls average out the slowest shard
        - >-
          The probability that at least one shard hits the 50 ms tail rises to
          ~39% (1 - 0.99^50), making slowness the common case
        - Network packets skip the slow shard automatically
      answer: 2
      explanation: >-
        High fan-out amplifies rare single-node hiccups into frequent end-user
        tail-latency spikes (tail at scale).
scenario:
  prompt: >
    A profile page endpoint takes 185 ms at P50 and 420 ms at P99. A trace shows:
    - 1 cross-region auth token introspection call: 65 ms
    - 30 sequential same-AZ Redis `GET` calls: 30 x 1.2 ms = 36 ms
    - 12 sequential Postgres queries (N+1 loop): 12 x 4 ms = 48 ms
    - In-process JSON formatting + business logic: 2 ms


    Rank these optimizations by latency ROI using Jeff Dean's orders-of-magnitude
    lens.
  hints:
    - >-
      Compare 65 ms (WAN) and 36-48 ms (sequential round trips) against 2 ms
      (local CPU/RAM).
    - >-
      Look at local verification vs remote WAN calls, `MGET`/pipelining for
      Redis, and batching `WHERE id IN (...)` for Postgres.
  answer: >
    1. **Eliminate the 65 ms cross-region WAN call first:** Validate signed
    short-lived JWTs locally using cached JWKS keys (`~0.05 ms` in RAM),
    saving ~65 ms immediately.

    2. **Batch the 12 sequential Postgres queries (48 ms -> ~4-6 ms):** Replace
    the N+1 loop with a single batched `JOIN` or `WHERE id = ANY($1)` query.

    3. **Pipeline/MGET the 30 Redis calls (36 ms -> ~1.5 ms):** Issue one Redis
    `MGET` or pipeline batch instead of 30 sequential round trips.

    4. **Leave the 2 ms local CPU/JSON work alone:** Micro-optimizing local RAM
    saves <1 ms while the first three network fixes cut latency from ~151 ms to
    under 10 ms.
tradeoff:
  constraint: >-
    Treating memory, disk, intra-DC network, and WAN calls as equally cheap
    leads to chatty RPCs, N+1 loops, and wasted optimization effort on the wrong
    bottlenecks.
  decision: >-
    Anchor architectural choices to orders-of-magnitude latency tiers: batch
    network round trips, cache hot reads in RAM/L1, compress WAN payloads, and
    keep data local to compute.
  tradeoffAccepted: >-
    Higher memory usage, cache invalidation complexity, coarser batched APIs,
    and tighter coupling between data placement and service topology.
  flipCondition: >-
    At very low traffic (<10 RPS) without strict latency SLAs, optimizing
    sub-millisecond tiers is premature optimization; ship clean code first.
---

## Beginner

Jeff Dean's famous "Latency Numbers Every Programmer Should Know" is not a trivia quiz to memorize—it is a **compass** that tells you which bottleneck actually matters before you write a single line of optimization code.

**Analogy:** Walking from your desk to the kitchen takes 10 seconds; flying across the country takes 5 hours. Worrying about tying your shoes 1 second faster does nothing if you are taking three unnecessary flights every morning.

```mermaid
flowchart LR
  L1["L1/L2 Cache (~1–5 ns)"] --> RAM["Main RAM (~100 ns)"]
  RAM --> NVMe["NVMe SSD (~10–100 us)"]
  NVMe --> DC["Same-DC Network (~0.1–0.5 ms)"]
  DC --> WAN["Cross-Region WAN (~40–150 ms)"]
```

### The orders of magnitude that drive design
1. **CPU Cache (~1–10 ns) vs RAM (~100 ns):** ~10–100× gap; matters inside tight inner loops, search indexes, and serialization engines.
2. **RAM (~100 ns) vs NVMe SSD (~10–100 µs):** ~100–1,000× gap; explains why caching hot working sets in memory transforms read throughput.
3. **SSD (~100 µs) vs Intra-DC Network (~200–500 µs) vs Cross-Region WAN (~50–150 ms):** Network round trips dominate business APIs whenever calls run sequentially (N+1 queries or chatty RPCs).

## Intermediate

### How each 10× jump in traffic shifts what you optimize

| Traffic Tier | Dominant Bottleneck | Highest-ROI Optimization |
| :--- | :--- | :--- |
| **1–10 RPS** | Engineering velocity | Clean code, simple SQL indexes, zero premature caching |
| **100–1,000 RPS** | Sequential network & DB round trips | Fix N+1 queries, add connection pooling, batch/pipeline RPCs |
| **10k–100k RPS** | DB CPU/IOPS, cross-AZ bandwidth, tail amplification | Redis/L1 caching, read replicas/sharding, hedged requests, co-located AZ routing |
| **1M+ RPS** | Memory locality, serialization CPU, GC pauses, NIC limits | Thread-per-core/C++/Rust, zero-copy parsing, compression, request coalescing |

### Fan-out and tail amplification
Even if a single backend shard responds in 5 ms 99% of the time and 100 ms 1% of the time, fanning out synchronously to 50 shards gives a `1 - 0.99^50 ≈ 39.5%` chance that *every* user request waits on the 100 ms tail. Reducing fan-out, using hedged requests, or precomputing results eliminates tail amplification.

### Practical techniques across the latency ladder
- **Batching and pipelining:** Sending 50 Redis keys in one `MGET` or 50 DB IDs in one `WHERE id = ANY($1)` collapses 50 intra-DC round trips (~25 ms) into a single ~0.5–2 ms trip.
- **Compression on slow links:** Spending ~0.2 ms of local CPU to compress a 2 MB JSON payload can shave 20–80 ms off mobile or cross-WAN transfers—always trade cheap CPU for expensive network bytes.
- **Avoid chatty cross-AZ calls:** Pin read replicas and service meshes to prefer local availability-zone peers first before falling back across zones.

## Worked Example

An illustrative trace latency calculator comparing sequential round trips against batched and cached execution across Jeff Dean tiers:

```ts
interface TraceProfile {
  wanCalls: number;
  wanMs: number;
  intraDcCalls: number;
  intraDcMs: number;
  ramLookups: number;
  ramNs: number;
}

function totalCriticalPathMs(p: TraceProfile): number {
  const wanTotal = p.wanCalls * p.wanMs;
  const dcTotal = p.intraDcCalls * p.intraDcMs;
  const ramTotal = (p.ramLookups * p.ramNs) / 1_000_000;
  return Number((wanTotal + dcTotal + ramTotal).toFixed(3));
}

const unoptimized = totalCriticalPathMs({
  wanCalls: 1,
  wanMs: 65,
  intraDcCalls: 42, // N+1 DB + unbatched Redis
  intraDcMs: 2,
  ramLookups: 500,
  ramNs: 100,
});

const batchedAndLocal = totalCriticalPathMs({
  wanCalls: 0, // Local JWKS verification in RAM
  wanMs: 65,
  intraDcCalls: 2, // 1 batched DB query + 1 Redis MGET
  intraDcMs: 2,
  ramLookups: 1500,
  ramNs: 100,
});

console.log({ unoptimizedMs: unoptimized, batchedAndLocalMs: batchedAndLocal }); // 149.05 ms -> 4.15 ms
```
