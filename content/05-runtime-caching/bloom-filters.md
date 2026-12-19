---
slug: bloom-filters
number: 384
title: Bloom Filters & Probabilistic Structures
track: runtime-caching
summary: >-
  Space-efficient probabilistic set membership (Bloom filters) and cardinality
  estimation (HyperLogLog) for stopping cache penetration and speeding lookups.
prerequisites:
  - caching
  - database-indexing
related:
  - caching
  - design-distributed-cache
  - redis-use-cases
quiz:
  beginner:
    - question: >-
        When a Bloom filter answers a membership query for key X, which two
        outcomes are valid?
      options:
        - '"Definitely NOT in the set" or "Possibly in the set"'
        - '"Definitely yes" or "Definitely no"'
        - '"Only valid for integers" or "Sorted alphabetically"'
        - '"Cached in Redis" or "Written to S3"'
      answer: 0
      explanation: >-
        Bloom filters have zero false negatives: if any bit is 0, X was never
        inserted. If all bits are 1, X is probably present (small false-positive
        rate).
    - question: >-
        Why do LSM-tree databases (like RocksDB, Cassandra, and ScyllaDB) attach
        Bloom filters to SSTable files?
      options:
        - To encrypt user passwords
        - >-
          To skip expensive disk reads on SSTables that definitely do not
          contain the queried key
        - To replace primary keys
        - To sort JSON payloads
      answer: 1
      explanation: >-
        Checking a tiny in-memory Bloom filter avoids scanning dozens of on-disk
        SSTables for non-existent or older keys.
    - question: >-
        How does a Bloom filter stop cache penetration attacks?
      options:
        - By compressing SQL queries
        - By doubling Redis TTLs to 10 years
        - >-
          By rejecting queries for non-existent IDs before they miss the cache
          and hammer the database
        - By blocking all authenticated users
      answer: 2
      explanation: >-
        If the Bloom filter says an ID definitely does not exist, the API returns
        404 immediately without hitting Redis or Postgres.
  intermediate:
    - question: >-
        Why cannot a standard Bloom filter delete an inserted key simply by
        setting its k bits back to 0?
      options:
        - >-
          Because other inserted keys may share those same bit positions;
          clearing them would introduce false negatives
        - Bit arrays are read-only in C++
        - Hash functions cannot hash deleted keys
        - Deletion doubles network latency
      answer: 0
      explanation: >-
        Clearing shared bits breaks the "no false negatives" guarantee; use
        Counting Bloom filters, Cuckoo filters, or periodic rebuilds when
        deletions are required.
    - question: >-
        Which probabilistic structure estimates millions of unique visitors
        (cardinality) in a few kilobytes of RAM?
      options:
        - Linked list
        - B+ Tree
        - Write-ahead log
        - HyperLogLog (HLL)
      answer: 3
      explanation: >-
        HyperLogLog tracks leading-zero patterns in hashed values to estimate
        distinct counts within ~1% error using roughly 1.5 KB–12 KB of memory.
    - question: >-
        What happens to a Bloom filter's false-positive rate if you insert 10x
        more items than its bit array was sized for?
      options:
        - False positives drop to zero
        - Memory expands automatically by 10x
        - >-
          Bits saturate toward 1s and the false-positive rate climbs sharply,
          sending almost every negative lookup to the DB
        - False negatives start occurring
      answer: 2
      explanation: >-
        Standard Bloom filters must be sized upfront (`m` bits, `k` hashes) for
        expected cardinality `n` and target false-positive rate `p`.
scenario:
  prompt: >
    Attackers are sending 40,000 req/s of random, non-existent `product_id`
    lookups (`GET /products/fake-991823`). Every request misses Redis and hits
    PostgreSQL, saturating DB CPU. You have 20 million valid product IDs.


    Design a Bloom-filter guard (and handle newly created or deleted products).
  hints:
    - >-
      Size the Bloom filter for ~20–30M keys at a 0.1%–1% false-positive rate
      (~25–45 MB in RAM) and pair with negative caching for rare false positives.
    - >-
      Handle inserts cleanly and rebuild periodically or use a Cuckoo/Counting
      filter for deletions.
  answer: >
    1. **Edge / API Bloom Filter:** Build a Bloom filter sized for 30M keys at
    `p = 0.005` (~40 MB in RAM/Redis). Before querying DB on a Redis miss, check
    `bloom.mightContain(productId)`; if `false`, return `404` immediately.

    2. **Handle new products & deletions:** Insert new `product_id`s into the
    filter synchronously (or via CDC stream) upon creation. For deletions (rare),
    let negative caching (`__NULL__` with 60s TTL) catch deleted keys until a
    daily background Bloom rebuild compacts them out.

    3. **Defense for the 0.5% false positives:** Those rare queries pass through
    to Redis negative caching so repeated hits on the same fake ID still cost
    zero DB queries.
tradeoff:
  constraint: >-
    Checking exact membership or counting unique items across tens of millions
    of keys in exact hash sets consumes gigabytes of RAM or costly disk/DB I/O.
  decision: >-
    Use compact probabilistic structures—Bloom filters for membership pre-checks
    and HyperLogLog for unique counts—with tiny memory footprints.
  tradeoffAccepted: >-
    Controlled false-positive / approximation error rates (e.g., 0.1%–1%) and
    inability of standard Bloom filters to delete keys without extra structure.
  flipCondition: >-
    When exact zero-error counts or membership is legally required (billing,
    financial ledgers) or sets are small (<100k keys), use exact sets/indexes.
---

## Beginner

Sometimes you do not need a slow, expensive exact lookup to answer *"Does this key exist?"* or *"How many unique users visited today?"* **Probabilistic data structures** trade a tiny, tunable approximation error for massive savings in RAM and database I/O.

**Analogy:** A **Bloom filter** is like a bouncer with a fast UV stamp check: if you have *no* stamp on your hand, you definitely were not at the event (100% certain rejection). If you *do* have a smudged mark, you might have attended—so the bouncer checks the full guest list just to be sure.

```mermaid
flowchart LR
  Req["GET /products/:id"] --> Redis{"In Redis Cache?"}
  Redis -- "Hit" --> Ret["Return Cached Product"]
  Redis -- "Miss" --> Bloom{"Bloom Filter: Might Exist?"}
  Bloom -- "Definitely NO" --> NotFound["Return 404 (0 DB Queries)"]
  Bloom -- "Possibly YES" --> DB["Query Backing DB + Cache Result"]
```

### Two must-know probabilistic structures
1. **Bloom Filter:** Answers *"is X in the set?"* with **zero false negatives** and a small tunable **false-positive** rate (`0.1%–1%`) using just ~10–14 bits per item.
2. **HyperLogLog (HLL):** Estimates unique element counts (distinct DAU, unique IPs) in ~1.5 KB–12 KB of RAM with ~1% standard error.

## Intermediate

### Sizing & Choosing Probabilistic Variants

| Structure | Supports Deletes? | Typical Memory | Primary Scale Use Case |
| :--- | :--- | :--- | :--- |
| **Standard Bloom Filter** | No | ~10 bits/item (`p ≈ 1%`) | SSTable read skipping (RocksDB/Cassandra), cache penetration shield |
| **Counting / Cuckoo Filter** | Yes | ~12–40 bits/item | Dynamic sets with frequent removals (revoked sessions, active inventories) |
| **HyperLogLog** | No (mergeable) | Fixed ~12 KB (`PFADD` in Redis) | Real-time unique visitors, distinct event cardinality |

### Optimal Bloom filter sizing math
For expected items `n` and target false-positive probability `p`:
- Bit array size: $m \approx -\frac{n \ln p}{(\ln 2)^2}$
- Optimal hash count: $k \approx \frac{m}{n} \ln 2$

For `n = 10,000,000` keys at `p = 0.01` (`1%`): `m ≈ 95.8M` bits (**~12 MB of RAM**), using `k = 7` hashes—tiny compared to storing 10 million 64-byte string keys (~640+ MB before hash-table overhead).

### Production guardrails and failure modes
- **Saturation silently kills value:** Never let an append-only Bloom filter grow past its target capacity `n` without rotating or rebuilding; once fill ratio crosses ~50%, false positives rise sharply and leak misses straight to the database.
- **Replication and cold restarts:** If an in-memory Bloom filter sits on app servers, persist snapshots or rebuild asynchronously at startup—otherwise a cold pod either bypasses the filter or rejects valid items (false negatives!).
- **Pair with negative caching:** Even a 0.5% false-positive rate lets repeated attacks on the same fake ID pass through, so cache negative lookups briefly (`30–60s`) in Redis.

## Worked Example

An illustrative compact Bloom filter implementation in TypeScript demonstrating bit-array sizing, insertion, and zero-false-negative membership checks:

```ts
import crypto from "node:crypto";

class BloomFilter {
  private bits: Uint8Array;
  private bitSize: number;
  private hashes: number;

  constructor(expectedItems: number, falsePositiveRate = 0.01) {
    const m = Math.ceil((-expectedItems * Math.log(falsePositiveRate)) / Math.LN2 ** 2);
    this.bitSize = m;
    this.hashes = Math.max(1, Math.round((m / expectedItems) * Math.LN2));
    this.bits = new Uint8Array(Math.ceil(m / 8));
  }

  private positions(item: string): number[] {
    const digest = crypto.createHash("sha256").update(item).digest();
    const h1 = digest.readUInt32BE(0);
    const h2 = digest.readUInt32BE(4) || 1;
    const out: number[] = [];
    for (let i = 0; i < this.hashes; i++) {
      out.push(((h1 + i * h2) >>> 0) % this.bitSize);
    }
    return out;
  }

  add(item: string): void {
    for (const pos of this.positions(item)) {
      this.bits[pos >> 3] |= 1 << (pos & 7);
    }
  }

  mightContain(item: string): boolean {
    return this.positions(item).every((pos) => (this.bits[pos >> 3] & (1 << (pos & 7))) !== 0);
  }
}

const bf = new BloomFilter(100_000, 0.01);
bf.add("prod_12345");
console.log({ exists: bf.mightContain("prod_12345"), missing: bf.mightContain("prod_fake") });
```
