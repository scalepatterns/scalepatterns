---
slug: design-distributed-cache
number: 376
title: Design a Distributed Cache
track: interview-case-studies
summary: >-
  Consistent hashing with virtual nodes, LRU/LFU eviction, cache-aside vs
  write-through trade-offs, and thundering herd or hot-key protection.
prerequisites:
  - caching
  - cache-invalidation
related:
  - partitioning
  - replication
  - load-balancing
  - tail-latency
verifiedAt: "2026-12-04"
sources:
  - title: "Redis Cluster Specification"
    org: "Redis"
    url: "https://redis.io/docs/latest/operate/oss_and_stack/reference/cluster-spec/"
    type: "official-doc"
    verifiedAt: "2026-12-04"
  - title: "AWS Builders' Library: Caching Challenges"
    org: "AWS"
    url: "https://aws.amazon.com/builders-library/caching-challenges-and-strategies/"
    type: "engineering-guide"
    verifiedAt: "2026-12-04"
  - title: "Google SRE Book: Load Balancing in the Datacenter"
    org: "Google SRE"
    url: "https://sre.google/sre-book/load-balancing-datacenter/"
    type: "engineering-guide"
    verifiedAt: "2026-12-04"
quiz:
  beginner:
    - question: >-
        Why does a distributed cache use consistent hashing instead of simple
        modulo hashing (hash(key) % N)?
      options:
        - >-
          Adding or removing a node under modulo hashing remaps almost every
          key, causing a massive cache-miss storm
        - Modulo hashing cannot hash strings
        - Consistent hashing doubles RAM capacity automatically
        - Consistent hashing eliminates TCP connections
      answer: 0
      explanation: >-
        With consistent hashing, adding or removing a node only moves roughly
        1/N of the keys, keeping the cache hit ratio stable during scaling or
        failures.
    - question: >-
        What is the purpose of virtual nodes (vnodes) on a consistent hash ring?
      options:
        - To encrypt cached values with RSA
        - >-
          To spread each physical server across many points on the ring so key
          distribution and failover load stay balanced
        - To replace LRU eviction with FIFO
        - To persist cache data to tape
      answer: 1
      explanation: >-
        Without virtual nodes, a small number of physical servers can cluster
        unevenly on the ring and one failed node dumps its entire load onto a
        single neighbor.
    - question: >-
        In the cache-aside (lazy loading) pattern, what happens on a cache
        miss?
      options:
        - The cache node queries the database directly and locks all tables
        - The client retries with HTTP 301
        - >-
          The application reads from the database, writes the result into the
          cache with a TTL, and returns the value
        - The cache deletes all other keys
      answer: 2
      explanation: >-
        Cache-aside keeps the application in control: only actually requested
        data enters the cache, and cache outages degrade to DB reads rather than
        total failures.
  intermediate:
    - question: >-
        Why can LRU (Least Recently Used) eviction perform poorly when a batch
        job scans millions of cold keys?
      options:
        - LRU rejects all reads during batch jobs
        - >-
          The one-time scan fills the cache with cold items and evicts genuinely
          hot working-set keys (scan pollution)
        - LRU requires an SQL database
        - LRU cannot enforce TTLs
      answer: 1
      explanation: >-
        Frequency-aware policies like LFU or TinyLFU protect frequently accessed
        keys from being evicted by one-off sequential scans.
    - question: >-
        How does a Bloom filter placed in front of a cache protect against cache
        penetration attacks?
      options:
        - It compresses keys to 1 byte
        - >-
          It quickly rejects queries for keys that definitely do not exist in
          the database without hitting the DB
        - It replicates keys across 5 regions
        - It converts write-back to write-through
      answer: 1
      explanation: >-
        Repeated queries for non-existent IDs always miss the cache and hit the
        DB; a Bloom filter (or negative caching) stops those queries early.
    - question: >-
        What is the main risk of the write-back (write-behind) caching pattern?
      options:
        - Reads are slower than disk
        - It cannot be used with hash tables
        - It disables TTL expiration
        - >-
          If a cache node crashes before flushing dirty entries to the database,
          committed writes can be permanently lost
      answer: 3
      explanation: >-
        Write-back acknowledges writes after updating RAM and flushes to disk
        asynchronously, trading durability for high write throughput.
scenario:
  prompt: >
    You manage a 20-shard Redis Cluster backing a product catalog API. One
    shard suffers a sudden OOM crash, and because you used consistent hashing
    without virtual nodes, 100% of its keys shift onto a single neighboring
    shard—causing that neighbor to OOM as well in a cascading failure.


    Explain how to prevent this cascade and protect the backing database during
    shard recovery.
  hints:
    - Think about how virtual nodes distribute a failed shard's keys.
    - Consider what happens when a brand-new empty shard joins and starts receiving misses.
  answer: >
    1. **Virtual nodes (or hash slots like Redis Cluster's 16,384 slots):**
    Assign many vnodes/slots per physical node so a failed node's keys are
    redistributed evenly across all 19 surviving shards (~5% extra load each
    instead of 100% on one neighbor).

    2. **Replica promotion + memory headroom:** Pair each primary shard with a
    warm replica for instant failover, and size clusters at <=60–70% RAM
    utilization to absorb failover traffic without OOM.

    3. **Stampede protection:** Use `singleflight` request coalescing and
    rate-limited DB fallback on the app tier while cold shards warm up.
---

## Beginner

A **distributed cache** pools RAM across multiple servers to serve key-value lookups in sub-millisecond to low-millisecond time, shielding slower databases from repetitive read traffic.

**Analogy:** Instead of walking to the warehouse (database) every time a customer asks for a popular item, clerks keep a small shelf right behind the counter (cache). Splitting the counter across multiple clerks using a predictable numbering rule lets everyone find items immediately without bumping into one another.

```mermaid
flowchart LR
  App["App Servers"] --> Router["Client SDK / Proxy (Consistent Hash Ring)"]
  Router -- "Hash Slot 0..5460" --> S1["Cache Shard 1 (Primary + Replica)"]
  Router -- "Hash Slot 5461..10922" --> S2["Cache Shard 2 (Primary + Replica)"]
  Router -- "Hash Slot 10923..16383" --> S3["Cache Shard 3 (Primary + Replica)"]
  App -- "on cache miss (singleflight)" --> DB["Backing Database"]
```

### Tech stack and information flow
- **Routing Layer (`Redis Cluster` 16,384 hash slots or `Envoy`/`Twemproxy`):** Hashes each key (`CRC16(key) % 16384` or consistent hash ring with virtual nodes) to route `GET`/`SET` directly to the owning shard.
- **Storage Engine (`Redis` / `Memcached`):** Combines an $O(1)$ in-memory hash table with an eviction structure (doubly linked list for **LRU** or frequency sketches for **LFU**) and background active/passive TTL expiration.
- **Cache-Aside Flow:** App checks cache $\rightarrow$ on hit, returns immediately; on miss, queries DB (ideally via `singleflight`), writes `SET key val EX ttl` to cache, and returns.

### When to use write-through vs. cache-aside
- **Cache-aside:** Best default for read-heavy workloads; only caches requested keys and degrades cleanly on cache misses.
- **Write-through:** Updates cache and DB together on writes; keeps cache warm and fresher, at the cost of higher write latency.

## Intermediate

Operating a distributed cache at scale requires defending against **hot keys**, **cache stampedes**, **penetration**, and **cascading OOMs**.

### Key architecture trade-offs

| Decision | Option A | Option B | Trade-off & Recommendation |
| :--- | :--- | :--- | :--- |
| **Routing** | Smart Client SDK (local ring/slot map) | Centralized Proxy (Twemproxy/Envoy) | Smart clients save a network hop; proxies simplify connection pooling and client upgrades across languages. |
| **Eviction policy** | LRU (Least Recently Used) | LFU / TinyLFU | LRU is simple but vulnerable to one-off scan pollution; **LFU** protects hot keys better. |
| **Write pattern** | Cache-Aside | Write-Back (Write-Behind) | **Cache-Aside** is safe and simple; Write-Back boosts write throughput but risks data loss on node crash. |

### SRE failure modes and mitigations
- **Thundering herd (cache stampede):** A hot key expires and 10,000 requests hit the DB at once. **Mitigation:** Request coalescing (`singleflight`), jittered TTLs (`ttl + rand(0, 10%)`), or probabilistic early refresh.
- **Hot key saturation:** One celebrity/config key overwhelms a single shard's CPU/NIC. **Mitigation:** Replicate hot keys across $N$ suffixed keys (`key#1..key#N`) or add a tiny local in-process L1 cache.
- **Cache penetration:** Queries for non-existent IDs always miss and hit the DB. **Mitigation:** Cache negative results (`__NULL__` with a 30–60s TTL) or check a Bloom filter first.

### Tunable knobs and SLOs

| Knob / Target | Typical range | Purpose |
| :--- | :--- | :--- |
| Cache `GET` p99 latency | `< 1–3 ms` | Keeps total API latency budget intact |
| Target cache hit ratio | `> 90–98%` | Protects DB from read amplification |
| Max memory utilization | `<= 65–75%` | Leaves headroom for failover and fragmentation |
| TTL jitter | `±10%` of base TTL | Prevents synchronized mass expirations |

### Capacity estimation, replication, resharding & invalidation races
- **Illustrative sizing:** Caching 100M objects averaging 2 KB each requires ~200 GB raw RAM; adding ~25% allocator/metadata overhead and a 35% failover headroom target yields ~350 GB usable primary RAM (e.g., 12 $\times$ 32 GB shards, doubled to 24 nodes with 1:1 replicas). At 1M `GET`/sec, total cluster egress is ~2 GB/s (~16 Gbps), requiring network-bandwidth budgeting across AZs.
- **Replication, split-brain & `MOVED`/`ASK` redirections:** Async primary-to-replica replication risks losing recent writes on failover and serving stale reads from replicas. During live **resharding** (adding shards and migrating hash slots), nodes return `-ASK <slot> <target>` for keys mid-migration and `-MOVED` once ownership transfers so smart clients update their slot map without dropping traffic.
- **Memory & expiration internals:** Understand **slab allocation** (Memcached—fast, zero fragmentation, but susceptible to slab calcifications) vs. **`jemalloc`** (Redis—flexible sizes, requires `active-defrag` monitoring). Pair lazy expiration (on `GET`) with bounded active probabilistic sampling so expired keys don't silently bloat RAM, and disable RDB `BGSAVE`/AOF on pure ephemeral caches to avoid fork Copy-on-Write latency spikes.
- **CDC invalidation & write-race mitigations:** For strong cache-DB convergence, stream DB binlogs via **Debezium/Kafka** to invalidate/update keys asynchronously. To prevent a concurrent DB write and stale cache-aside fill from leaving old data in cache until TTL expiry, use **versioned keys** (`key:v{row_version}`) or **delayed double-deletion**.
- **Multi-region & security:** Keep caches regional (cross-region cache reads defeat sub-millisecond latency) and invalidate remote regions asynchronously via CDC. Enforce TLS in transit, Redis ACLs/AUTH, and namespace prefixes per tenant; alert on eviction rate spikes, `used_memory_rss` fragmentation ratio `> 1.5`, and replication lag.
### Common mistakes
- **Running at 95% RAM:** Leaves no headroom when one shard fails over or when fork-based persistence (`BGSAVE`) triggers copy-on-write memory spikes.
- **Unbounded keys without TTLs:** Causes silent memory leaks until eviction degrades hit rates.
- **Storing huge values (>1MB) in Redis:** Blocks Redis's single-threaded event loop and spikes tail latency for all other keys on that shard.

## Worked Example

Suppose an illustrative client library implements **Consistent Hashing with Virtual Nodes** (e.g., 150 vnodes per physical shard) and **TTL jitter** so keys distribute evenly and never expire in synchronized waves:

```ts
import crypto from "node:crypto";

class ConsistentHashRing {
  private ring: Array<{ hash: number; node: string }> = [];

  constructor(nodes: string[], vnodes = 150) {
    for (const node of nodes) {
      for (let i = 0; i < vnodes; i++) {
        this.ring.push({ hash: this.hashKey(`${node}#${i}`), node });
      }
    }
    this.ring.sort((a, b) => a.hash - b.hash);
  }

  private hashKey(key: string): number {
    const digest = crypto.createHash("md5").update(key).digest();
    return digest.readUInt32BE(0);
  }

  getNode(key: string): string {
    const h = this.hashKey(key);
    let lo = 0;
    let hi = this.ring.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (this.ring[mid].hash >= h) hi = mid - 1;
      else lo = mid + 1;
    }
    return this.ring[lo < this.ring.length ? lo : 0].node;
  }
}

function jitteredTtlSeconds(baseSec: number): number {
  const jitter = Math.floor(baseSec * 0.1 * Math.random());
  return baseSec + jitter;
}
```
