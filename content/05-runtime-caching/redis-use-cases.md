---
slug: redis-use-cases
number: 385
title: Redis Patterns & Use Cases
track: runtime-caching
summary: >-
  Leveraging Redis data structures beyond key-value caching: distributed rate
  limiting, atomic locks, leaderboards, sessions, and pub/sub streams.
prerequisites:
  - caching
related:
  - caching
  - rate-limiting
  - distributed-locks
  - bloom-filters
quiz:
  beginner:
    - question: >-
        Which Redis data structure powers real-time leaderboards and sliding-window
        rate limiters?
      options:
        - Sorted Set (`ZSET`) ordered by numeric score
        - Plain String with no TTL
        - HyperLogLog
        - Unindexed list scanned linearly
      answer: 0
      explanation: >-
        Sorted Sets maintain elements ordered by score (`O(log N)` insert/range),
        making top-K leaderboards and timestamp-scored sliding windows fast.
    - question: >-
        Why does Redis serve most operations in sub-millisecond time?
      options:
        - It writes every read to magnetic tape
        - >-
          It stores active data in RAM using purpose-built data structures
          served by a fast single-threaded command loop (no lock contention)
        - It disables TCP sockets
        - It compiles JavaScript in the browser
      answer: 1
      explanation: >-
        In-memory execution plus single-threaded command atomicity eliminates
        disk seeks and thread-lock overhead on hot commands.
    - question: >-
        Which Redis command pattern atomically acquires a simple expiring lock?
      options:
        - "`GET` followed by `SET` in two round trips"
        - "`KEYS *` followed by `DEL`"
        - "`SET lock_key owner_token NX PX 30000`"
        - "`FLUSHALL`"
      answer: 2
      explanation: >-
        `NX` ensures only one caller wins when the key doesn't exist, and `PX`
        sets an atomic lease TTL so crashed holders don't deadlock forever.
  intermediate:
    - question: >-
        Why is `KEYS *` banned on production Redis clusters?
      options:
        - >-
          It blocks Redis's single-threaded event loop while scanning the entire
          keyspace, stalling every other client on the shard
        - It deletes all data
        - It disables replication permanently
        - It only returns integer keys
      answer: 0
      explanation: >-
        Because one thread executes commands sequentially, any `O(N)` blocking
        command (`KEYS *`, huge `HGETALL`/`SMEMBERS`, massive Lua loops) spikes
        latency for all callers; use cursor-based `SCAN` instead.
    - question: >-
        When storing millions of small user session objects in Redis, what is an
        operational downside of storing 100 MB values or unbounded collections?
      options:
        - Redis compresses 100 MB strings to 1 byte
        - Redis converts strings into SQL tables
        - TTLs stop expiring on keys > 1 MB
        - >-
          Large values stall the single-threaded event loop during network I/O,
          inflate fork Copy-on-Write memory spikes, and risk OOM evictions
      answer: 3
      explanation: >-
        Keep values small (KB range, not multi-MB blobs) and always attach TTLs
        or clear eviction policies (`allkeys-lru` / `volatile-ttl`).
    - question: >-
        How do Redis Streams (`XADD` / `XREADGROUP`) improve on classic Redis
        Pub/Sub (`PUBLISH` / `SUBSCRIBE`)?
      options:
        - Streams run inside CSS stylesheets
        - Classic Pub/Sub stores messages for 10 years
        - >-
          Streams persist messages in an append log with consumer groups and
          acknowledgments (`XACK`), whereas classic Pub/Sub drops messages for
          offline subscribers
        - Streams disable persistence
      answer: 2
      explanation: >-
        Use classic Pub/Sub only for ephemeral fire-and-forget fan-out; use
        Redis Streams (or Kafka/SQS) when consumers need durability and retries.
scenario:
  prompt: >
    Your team runs one Redis cluster for caching, rate limiting, and session
    storage. Last night, `allkeys-lru` eviction kicked in during a traffic
    spike and logged out 200,000 active users while also dropping distributed
    lock keys! Meanwhile, an engineer's `KEYS session:*` script froze API
    traffic for 4 seconds.


    Restructure how Redis is partitioned and configured across these workloads.
  hints:
    - >-
      Separate ephemeral caches (`allkeys-lru`) from durable/authoritative state
      (sessions, rate limits, locks using `noeviction`).
    - >-
      Replace `KEYS` with `SCAN` and enforce TTLs + memory headroom.
  answer: >
    1. **Separate Redis instances by eviction semantics:** Never mix ephemeral
    cache (`maxmemory-policy allkeys-lru` or `allkeys-lfu`) with sessions, locks,
    or rate-limiter counters (`noeviction` + dedicated cluster/persistence).

    2. **Ban `O(N)` blocking commands:** Disable/rename `KEYS` and `FLUSHALL` in
    `redis.conf`, use `SCAN` with bounded `COUNT`, and keep values small.

    3. **Use native atomic structures:** Use `ZSET` / Lua scripts for sliding
    window rate limits, `SET NX PX` + Lua compare-and-delete for locks, and
    `MGET`/pipelining to cut round trips.
tradeoff:
  constraint: >-
    Backing databases cannot serve sub-millisecond reads, atomic counters,
    leaderboards, or ephemeral coordination under heavy concurrent load.
  decision: >-
    Use Redis's in-memory data structures (Strings, Hashes, ZSETs, Streams,
    HLL, Lua) for hot-path state, separated by eviction policy.
  tradeoffAccepted: >-
    RAM costs per GB, single-threaded shard sensitivity to huge values/`O(N)`
    commands, and async replication risks on failover.
  flipCondition: >-
    For multi-terabyte durable datasets, strict ACID durability, or complex
    ad-hoc queries, keep data in PostgreSQL or disk-backed storage.
---

## Beginner

Many engineers treat Redis as just a simple `GET`/`SET` cache. In reality, Redis is an **in-memory data-structure server** that solves half a dozen classic scaling problems in sub-millisecond time.

**Analogy:** Using Redis only as a flat string cache is like buying a Swiss Army knife and only ever using the toothpick.

```mermaid
flowchart LR
  App["App Fleet"] --> Cache["Cache Pool (allkeys-lfu / TTLs)"]
  App --> State["State Pool (noeviction: Locks, Rate Limits, Sessions)"]
  Cache -. "Strings / Hashes" .-> App
  State -. "ZSET / SET NX / Streams" .-> App
```

### Top 6 production Redis use cases
1. **Cache-Aside & Negative Caching:** Shield databases from hot reads (`SET key val EX ttl` + `MGET` batching).
2. **Rate Limiting:** Token buckets or sliding windows via `ZSET` + atomic Lua scripts.
3. **Leaderboards & Priority Queues:** `ZADD` / `ZREVRANGE` for real-time top-K rankings.
4. **Session Store:** Fast shared auth state across stateless API pods (`HSET` + `EXPIRE`).
5. **Distributed Locks & Singleflight:** `SET key owner NX PX 10000` with lease TTLs.
6. **Lightweight Messaging & Uniques:** Redis Streams (`XADD`/`XREADGROUP`) for durable consumer groups and HyperLogLog (`PFADD`/`PFCOUNT`) for distinct counts.

## Intermediate

### Choosing the Right Redis Pattern & Eviction Policy

| Workload | Data Structure | Eviction Policy | Key Guardrail |
| :--- | :--- | :--- | :--- |
| **Ephemeral Cache** | String / Hash | `allkeys-lfu` or `allkeys-lru` | Jitter TTLs to prevent stampedes; cap value size |
| **Sessions / Locks / Rate Limits** | String / Hash / ZSET | `noeviction` (separate cluster!) | Never share a cluster with `allkeys-lru` cache or locks get evicted |
| **Top-K / Sliding Windows** | Sorted Set (`ZSET`) | `noeviction` / `volatile-ttl` | Periodically prune old scores (`ZREMRANGEBYSCORE`) |
| **Unique Counts** | HyperLogLog (`PFADD`) | `allkeys-lru` or `noeviction` | ~12 KB fixed memory per key with ~0.81% std error |

### Single-threaded event loop rules
Redis processes commands sequentially per shard. Never run `KEYS *`, unbounded `LRANGE 0 -1`, or multi-megabyte values on hot shards—one slow command stalls p99 for every client sharing that shard.

### Capacity, replication, and Lua atomicity
- **Keep memory headroom at 30–35%:** Running Redis near 95% RAM leaves no room for copy-on-write fork spikes (`BGSAVE`/AOF rewrite) or replica sync buffers, triggering OOM crashes.
- **Lua scripts for multi-step atomicity:** Sliding-window rate limiters (`ZREMRANGEBYSCORE` + `ZCARD` + `ZADD`) and safe lock releases (`GET` compare + `DEL`) should run inside short Lua scripts so no concurrent client interleaves between check and mutation.
- **Async replication caveats:** Because Redis replicates asynchronously by default, a primary crash right after `SET NX` can lose a lock; use fencing tokens on downstream storage when strict mutual exclusion is required.
