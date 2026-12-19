---
slug: caching
number: 2
title: Caching
track: traffic
summary: >-
  Caching lowers latency and backend load by reusing previously computed or
  fetched data from a faster tier.
prerequisites: []
related:
  - cache-invalidation
  - cdn
  - reverse-proxies
quiz:
  beginner:
    - question: >-
        In a cache-aside (lazy loading) pattern, what does the application do on
        a cache miss?
      options:
        - Return an HTTP 404 error immediately
        - Delete the database row and restart the cache
        - >-
          Read from the primary database, store the result in the cache, and
          return it
        - Wait for a background cron job to populate the cache
      answer: 2
      explanation: >-
        With cache-aside, the application checks the cache first; on a miss, it
        fetches from the database, writes the value to the cache with a TTL, and
        returns the data.
    - question: Which metric best measures how effectively a cache is serving requests?
      options:
        - DNS TTL
        - TCP window size
        - Disk sector count
        - Cache hit ratio
      answer: 3
      explanation: >-
        Cache hit ratio (hits divided by total lookups) shows what fraction of
        requests are served from the fast cache rather than hitting the origin.
    - question: What is a TTL (Time-To-Live) on a cache entry?
      options:
        - The duration after which the entry expires and is evicted or refreshed
        - The maximum size of the cached value in bytes
        - The number of replicas in a Redis cluster
        - The TLS handshake timeout
      answer: 0
      explanation: >-
        A TTL bounds staleness by automatically expiring cached entries after a
        fixed time.
  intermediate:
    - question: What happens during a cache stampede (thundering herd)?
      options:
        - A cache node runs out of CPU because keys are too short
        - >-
          A popular key expires and many concurrent requests miss at once,
          overwhelming the database
        - Two different keys hash to the same shard
        - The cache evicts cold keys too slowly
      answer: 1
      explanation: >-
        When a hot key expires under high concurrency, dozens or thousands of
        requests simultaneously miss and run the same expensive origin query.
    - question: >-
        Which eviction policy removes the entry that has not been accessed for
        the longest time when memory is full?
      options:
        - 'FIFO (First In, First Out)'
        - Random replacement
        - LRU (Least Recently Used)
        - Write-through
      answer: 2
      explanation: >-
        LRU tracks recency of access and evicts the least recently used item
        first, keeping hot working-set data in memory.
    - question: How does request coalescing (singleflight) mitigate a cache stampede?
      options:
        - It disables TTLs on all keys
        - It switches the cache from LRU to FIFO
        - It replicates every key to all application servers
        - >-
          It allows only one in-flight origin fetch per missing key and shares
          the result with waiting callers
      answer: 3
      explanation: >-
        Singleflight deduplicates concurrent misses for the same key so the
        database only computes the value once instead of N times.
scenario:
  prompt: >
    Your e-commerce homepage fetches a "Top 10 Trending Products" list from
    Redis with a 5-minute TTL.

    Every 5 minutes on the dot, database CPU spikes to 100% for 8 seconds and
    API p99 latency jumps from 25 ms to 4 seconds.

    Traffic is steady at 3,000 requests per second.


    Explain why this happens and list three concrete ways to eliminate the
    periodic spikes.
  hints:
    - >-
      Think about how many requests miss Redis in the milliseconds right after
      the 5-minute TTL expires.
    - >-
      Consider how to refresh or coalesce the query without all 3,000 req/s
      hitting the DB.
  answer: >
    - **Cache stampede (thundering herd):** When the 5-minute TTL expires, the
    trending query takes ~1–2 seconds to compute, so thousands of concurrent
    requests miss Redis and hit the database simultaneously.


    **How to fix it**

    1. **Request coalescing (singleflight):** Deduplicate concurrent cache
    misses per key in the application or proxy so only one worker queries the
    database while others wait for its result.

    2. **Stale-while-revalidate / background refresh:** Serve the slightly stale
    value for a few seconds while a single background job refreshes the key
    before the hard TTL expires.

    3. **Jittered TTLs:** Add random jitter to TTLs across keys so multiple
    popular keys do not expire at the exact same second.
---

## Beginner

**Caching** stores copies of frequently accessed data in a faster storage layer—such as in-process memory, Redis, or a CDN edge—so future requests can be served without repeating expensive database queries or computations.

**Analogy:** Instead of walking to the library basement every time someone asks for the same reference book, a librarian keeps the five most-requested books right on the front desk.

```mermaid
sequenceDiagram
  participant C as Client
  participant A as App Server
  participant R as Cache
  participant D as Database
  C->>A: GET /product/42
  A->>R: Lookup product:42
  alt Cache Hit
    R-->>A: Return cached JSON
    A-->>C: 200 OK (fast)
  else Cache Miss
    R-->>A: nil
    A->>D: SELECT * FROM products WHERE id=42
    D-->>A: Row data
    A->>R: SET product:42 with TTL
    A-->>C: 200 OK
  end
```

### When to cache
- **Read-heavy workloads:** Product catalogs, user profiles, configuration, and rendered HTML/JSON fragments where reads vastly outnumber writes.
- **Expensive computations:** Aggregations, leaderboards, or external API responses that take tens or hundreds of milliseconds to build.

### When not to cache
- **Strict real-time accuracy:** Account balances, inventory locks, or security permissions where stale reads cause correctness bugs.
- **Unique or unrepeatable queries:** Arbitrary free-text search combinations with near-zero hit rates only waste cache memory.

## Intermediate

Caching trades **freshness and memory cost** for **lower latency and higher throughput**. Most production cache incidents stem from invalidation bugs, stampedes, or unbounded memory growth.

### Patterns and failure modes
- **Cache-aside vs. write-through:** Cache-aside loads lazily on miss and is resilient to cache restarts, while write-through updates cache and database together (risking wasted cache space for cold writes).
- **Cache stampede (thundering herd):** When a hot key expires, thousands of concurrent callers miss and hammer the database at once. Mitigate with **singleflight** (request coalescing), **stale-while-revalidate**, or **probabilistic early expiration**.
- **Cache penetration:** Repeated queries for nonexistent IDs (`id=-1`) miss both cache and DB. Cache negative results (`nil`) with a short TTL or guard with a Bloom filter.
- **Hot-key skew:** A single viral key routed to one Redis shard can saturate that shard's CPU or NIC; replicate hot keys locally in app memory for a few seconds.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| TTL | `5 s` to `24 h` | Bounds maximum staleness; jitter by `±10%` |
| Eviction policy | `allkeys-lru` or `allkeys-lfu` | Evicts cold keys cleanly when memory fills |
| Negative cache TTL | `10–60 s` | Stops repeated misses on nonexistent keys |
| Singleflight timeout | `< request deadline` | Prevents waiting callers from hanging if origin stalls |

### Common mistakes
- **No TTL on cached keys:** Unbounded keys eventually trigger OOM evictions of active data or serve stale data forever after a missed invalidation.
- **Caching user-specific data under a shared key:** Missing `userId` or `tenantId` in the cache key causes severe cross-user data leaks.
- **Assuming cache is always available:** Your database must survive a cold cache restart without collapsing; warm critical keys or rate-limit origin fallback.
