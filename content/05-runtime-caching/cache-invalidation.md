---
slug: cache-invalidation
number: 50
title: Cache Invalidation
track: runtime-caching
summary: >-
  Cache invalidation keeps cached results compatible with underlying data
  changes via TTLs, deletes, or write-through.
prerequisites:
  - caching
related:
  - edge-caching
  - cdn
  - eventual-consistency
quiz:
  beginner:
    - question: What is cache invalidation?
      options:
        - Encrypting cache entries with TLS
        - Increasing Redis memory limits
        - >-
          Removing or updating stale cached data when the underlying source of
          truth changes
        - Deleting the primary database table
      answer: 2
      explanation: >-
        Cache invalidation ensures clients do not read outdated data
        indefinitely after a write or update occurs.
    - question: >-
        What is the simplest, most common safety net for bounding how stale a
        cache entry can become?
      options:
        - Using HTTP 302 redirects
        - Disabling the cache completely
        - Restarting all web servers every minute
        - Time-To-Live (TTL) expiration
      answer: 3
      explanation: >-
        A TTL guarantees that even if an explicit invalidation event is missed,
        the stale entry will expire automatically after the configured duration.
    - question: >-
        In cache-aside (lazy loading), what should the application do after
        updating a record in the database?
      options:
        - >-
          Delete (invalidate) the corresponding cache key so the next read
          fetches fresh data
        - Nothing; wait 24 hours
        - Clear the entire database buffer pool
        - Switch to a read replica
      answer: 0
      explanation: >-
        Deleting the key rather than blindly overwriting it avoids race
        conditions where concurrent writers leave stale data in the cache.
  intermediate:
    - question: >-
        Why is 'delete cache after DB write' generally safer than 'update cache
        after DB write' under concurrent writes?
      options:
        - Deletes use less network bandwidth
        - >-
          Two concurrent updates can commit to the DB in order A then B, but
          write to the cache in order B then A, leaving A permanently stale
          until TTL
        - Redis does not support overwriting keys
        - Updates bypass TTLs
      answer: 1
      explanation: >-
        Out-of-order cache writes can leave an older value in cache; deleting
        the key forces the next read to load the latest committed state (though
        read-write races still justify a TTL).
    - question: >-
        What is a cache stampede (thundering herd) during invalidation, and how
        do you prevent it?
      options:
        - A disk failure on the cache server; prevented by RAID
        - A DNS timeout; prevented by lowering DNS TTL
        - >-
          Many concurrent requests miss on a newly expired/deleted hot key and
          all query the DB simultaneously; prevented by request coalescing
          (singleflight), locking, or probabilistic early refresh
        - Too many write-through operations; prevented by disabling writes
      answer: 2
      explanation: >-
        When a hot key expires or is purged, coalescing misses so only one
        worker recomputes the value protects the database from a sudden spike.
    - question: >-
        How do surrogate keys (cache tags) simplify invalidation for complex
        pages?
      options:
        - They encrypt every cache key
        - They force browsers to disable caching
        - They eliminate the need for a database
        - >-
          They associate multiple cached URLs with a domain entity (e.g.,
          `product:42`), letting one purge clear every page referencing that
          entity
      answer: 3
      explanation: >-
        A product update might affect `/products/42`, `/category/shoes`, and
        `/search?q=running`; tagging all of them with `product:42` allows
        targeted invalidation.
scenario:
  prompt: >
    Your e-commerce service caches product pages in Redis with a 1-hour TTL
    using cache-aside.

    A flash-sale script updates product prices in PostgreSQL and immediately
    deletes the Redis key `product:991`.

    Two things go wrong during the flash sale:

    1. Right after `DEL product:991`, 4,000 concurrent users miss the cache and
    hammer PostgreSQL with the exact same `SELECT * FROM products WHERE id =
    991`, spiking DB CPU to 100%.

    2. Occasionally, a user still sees the old pre-sale price for up to an hour
    because a concurrent read loaded the old price just before the DB commit and
    wrote it back to Redis right after `DEL`.


    How do you fix both the stampede and the stale-write race?
  hints:
    - 'How do you ensure only 1 request recomputes `product:991` on a cache miss?'
    - >-
      How can you prevent an older read from overwriting a newer DB write in
      Redis?
  answer: >
    1. **Fix the stampede with request coalescing (singleflight) / distributed
    mutex:** On a cache miss, allow only one worker per key (using in-process
    `singleflight` or a short Redis lease) to query PostgreSQL and populate
    Redis, while other concurrent callers wait briefly for that result.
    Alternatively, use **soft TTL / probabilistic early expiration** so a single
    background refresh updates the key before it expires.

    2. **Fix the stale-write race:**
       - **Shorter TTL + versioned writes:** Reduce TTL (e.g., 1–5 minutes) as a safety bound, and include a monotonic `version` / `updated_at` timestamp in the cached payload (or Lua CAS script) so an older read cannot overwrite a newer version.
       - **Write-through or CDC invalidation:** Update/invalidate Redis from the database's Change Data Capture (CDC) stream (e.g., Debezium) or perform a **delayed double-delete** (delete before/after commit, or after a brief delay) for high-contention keys.
---

## Beginner

**Cache invalidation** is the process of removing or updating cached data when the underlying source of truth (like a database) changes. Because caches store copies of data, every caching strategy must decide how much staleness is acceptable and how updates propagate.

**Analogy:** If you write the daily menu on a chalkboard outside a café, changing the soup in the kitchen means someone must erase and update the chalkboard—otherwise customers walk in ordering soup that sold out an hour ago.

```mermaid
flowchart TD
  Write["App updates DB record"] --> Strategy{"Invalidation strategy"}
  Strategy -- "TTL only" --> Wait["Stale until TTL expires"]
  Strategy -- "Explicit delete" --> Del["Delete cache key"]
  Strategy -- "Write-through" --> Update["Update cache + DB together"]
  Del --> Next["Next read misses and loads fresh data"]
```

### Common invalidation approaches
- **TTL (Time-To-Live):** Every key expires after a fixed duration (e.g., 60 seconds). Simple and self-healing, but data can be stale until expiry.
- **Explicit delete (cache-aside):** After writing to the database, delete the cache key so the next read fetches fresh data.
- **Write-through / CDC:** Update or invalidate the cache synchronously on write, or asynchronously via database Change Data Capture (CDC) events.

### When TTL alone is enough
- **Non-critical read views:** View counts, trending lists, or leaderboards where 30–60 seconds of staleness is harmless.

## Intermediate

Cache invalidation is famously one of the hardest problems in distributed systems because **database commits and cache updates are not atomic across two separate systems**.

### Trade-offs and failure modes
- **Read-after-write race condition:** Thread A reads old data from DB (miss), Thread B writes new data to DB and deletes the cache key, and then Thread A finishes writing its stale read into the cache—leaving stale data until the TTL expires.
- **Cache stampede (thundering herd):** Invalidating or expiring a hot key under heavy traffic causes thousands of concurrent cache misses to hit the database at once.
- **Cascade / multi-key invalidation:** A single entity change may affect dozens of derived cache keys (list pages, search results, aggregates). **Surrogate keys (cache tags)** or **versioned key namespaces** (incrementing a version prefix like `v42:product:991`) avoid scanning and deleting thousands of keys.

### Strategy comparison

| Strategy | Consistency | Complexity | Stampede risk |
| --- | --- | --- | --- |
| TTL only | Eventual (bounded by TTL) | Very low | Medium on hot keys |
| Cache-aside + `DEL` | High (small race window) | Low–Medium | High without coalescing |
| Write-through + version check | Very high | Medium | Low (key stays warm) |
| CDC event invalidation | Near-real-time eventual | High (needs Kafka/Debezium) | Low–Medium |

### Common mistakes
- **Using infinite TTLs with manual deletes:** If an application crashes between the DB commit and the cache `DEL`, the stale value lives forever. Always set a finite TTL as a safety net.
- **Running `KEYS *` or `FLUSHALL` in production:** Pattern-scanning millions of keys blocks single-threaded Redis; use versioned key prefixes or surrogate-key indexes instead.
- **Ignoring read-replica lag during invalidation:** If a cache miss immediately reads from an asynchronous read replica right after a primary write, it can cache the pre-write value. Read from the primary on miss after a recent write, or use CDC from the primary's WAL.
