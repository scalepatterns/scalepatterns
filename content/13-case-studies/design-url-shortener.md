---
slug: design-url-shortener
number: 372
title: Design a URL Shortener
track: interview-case-studies
summary: >-
  End-to-end architecture for a high-read URL shortener covering Base62 ID
  generation, 301 vs 302 redirects, Redis caching, and hot-key SRE mitigations.
prerequisites:
  - caching
  - sharding
related:
  - cdn
  - edge-caching
  - database-indexing
  - rate-limiting
verifiedAt: "2026-12-04"
sources:
  - title: "RFC 9110: HTTP Semantics (Redirection 3xx)"
    org: "IETF"
    url: "https://www.rfc-editor.org/rfc/rfc9110"
    type: "standard"
    verifiedAt: "2026-12-04"
  - title: "Caching Overview and Strategies"
    org: "Redis"
    url: "https://redis.io/docs/latest/"
    type: "official-doc"
    verifiedAt: "2026-12-04"
  - title: "Cloudflare Cache Documentation"
    org: "Cloudflare"
    url: "https://developers.cloudflare.com/cache/"
    type: "official-doc"
    verifiedAt: "2026-12-04"
quiz:
  beginner:
    - question: >-
        Why do URL shorteners typically use Base62 encoding (0-9, a-z, A-Z)
        instead of Base10 for short codes?
      options:
        - Base62 encrypts the destination URL automatically
        - >-
          Base62 represents large numeric IDs in far fewer characters while
          staying URL-safe
        - Base62 eliminates the need for a database
        - Base62 guarantees zero network latency
      answer: 1
      explanation: >-
        With 62 URL-safe characters per position, a 7-character Base62 string
        provides 62^7 (over 3.5 trillion) unique aliases without special
        percent-encoding.
    - question: >-
        What is the primary operational difference between returning HTTP 301
        versus HTTP 302 on a short URL redirect?
      options:
        - 301 is cached aggressively by browsers and CDNs, reducing server hits but hiding click analytics
        - 302 permanently deletes the short link after one use
        - 301 only works over UDP
        - 302 is not supported by modern browsers
      answer: 0
      explanation: >-
        Per RFC 9110, 301 Moved Permanently is cacheable by default, so repeat
        clicks bypass your origin servers; 302 Found routes requests back to
        your redirect service for accurate click tracking.
    - question: >-
        Why is a distributed cache like Redis placed in front of the primary
        database on the redirect path?
      options:
        - To replace TLS termination
        - >-
          Because redirects are overwhelmingly read-heavy and a small working
          set of hot links receives most traffic
        - To sort URLs alphabetically before returning 404
        - To avoid using HTTP status codes
      answer: 1
      explanation: >-
        URL shorteners often see 100:1 or higher read-to-write ratios, making
        in-memory key-value caching essential for sub-50ms p99 redirect latency.
  intermediate:
    - question: >-
        If you use a truncated cryptographic hash (e.g., first 42 bits of
        SHA-256) to generate short codes, what extra step is required on write?
      options:
        - A read-before-write collision check against the database and deterministic salting on conflict
        - Switching all redirects from 302 to 410
        - Storing the hash in DNS TXT records
        - Disabling database indexing on the short_code column
      answer: 0
      explanation: >-
        Truncated hashes can collide due to the birthday paradox, so the write
        path must verify uniqueness in the store and re-hash with a salt or
        counter if a collision occurs.
    - question: >-
        A viral marketing link suddenly receives 200,000 requests/sec and its
        Redis TTL expires at the exact same moment. What happens if you have no
        stampede protection?
      options:
        - Redis automatically serves stale data forever
        - >-
          Thousands of concurrent redirect workers miss the cache simultaneously
          and overwhelm the database
        - The CDN upgrades 302 responses to 200 OK
        - Base62 decoding reverses itself
      answer: 1
      explanation: >-
        Simultaneous cache expiration causes a thundering herd (cache stampede)
        against the backing database; request coalescing (singleflight) or an L1
        in-process cache prevents this.
    - question: >-
        Why should click analytics ingestion be decoupled from the redirect
        HTTP response path via a message broker like Kafka?
      options:
        - Kafka generates Base62 IDs faster than PostgreSQL
        - >-
          Synchronous analytics writes would inflate redirect tail latency and
          cause redirect outages if the analytics store slows down
        - Browsers ignore 302 redirects if Kafka is not used
        - Kafka replaces the need for an API gateway
      answer: 1
      explanation: >-
        The redirect path is user-facing and latency-critical; emitting click
        events asynchronously keeps the hot path fast and isolates it from
        analytics warehouse backpressure.
scenario:
  prompt: >
    You are designing a URL shortener expected to handle 100M new links per
    month and 10B redirects per month (100:1 read/write ratio), with a redirect
    p99 latency SLO of <50ms. During a live product launch, one short link goes
    viral and starts receiving 150,000 redirects/second, saturating a single
    Redis shard and causing elevated p99 latency.


    Outline the architecture, tech stack, and two concrete mitigations for the
    hot-key saturation without breaking click analytics.
  hints:
    - Consider what sits in front of Redis (in-process L1 cache or CDN) and how 302 vs 301 affects analytics.
    - Think about how to keep analytics asynchronous so it never blocks redirects.
  answer: >
    1. **Core stack:** Envoy/NGINX API Gateway -> Stateless Go/Rust Redirect
    & Shortening Services -> Redis Cluster (read cache) + Sharded DynamoDB or
    PostgreSQL (source of truth) + Kafka -> ClickHouse for async click
    analytics.

    2. **Hot-key mitigation (L1 in-process cache):** Add a tiny, short-TTL
    in-process LRU cache (e.g., 5–10s TTL) on each stateless redirect instance.
    Viral keys are served directly from app RAM at ~0.1ms without hitting the
    single Redis shard.

    3. **Preserving analytics:** Keep returning `302 Found` with `Cache-Control:
    private, no-store` so browsers still hit the redirect tier, and buffer
    click events in memory to batch-produce to Kafka asynchronously so
    analytics never block the HTTP `302` response.
---

## Beginner

A **URL shortener** maps an arbitrarily long URL (such as a campaign link with dozens of query parameters) to a compact, URL-safe alias and redirects visitors to the original destination with minimal latency.

**Analogy:** Think of a coat-check counter at a busy venue. Instead of carrying a bulky winter coat everywhere, you hand it to the attendant and receive a small numbered ticket. Presenting that ticket later lets anyone retrieve the exact coat in seconds.

```mermaid
flowchart LR
  Client["Client / Browser"] --> Edge["Cloudflare CDN + WAF"]
  Edge --> GW["API Gateway (Envoy)"]
  GW -- "POST /shorten" --> WriteSvc["Shortener Service (Go)"]
  WriteSvc --> KGS["Snowflake / KGS ID Gen"]
  WriteSvc --> DB["Primary DB (DynamoDB / Sharded Postgres)"]
  GW -- "GET /:code" --> ReadSvc["Redirect Service (Go)"]
  ReadSvc --> L1["Local L1 LRU Cache"]
  L1 -- "miss" --> Redis["Redis Cluster"]
  Redis -- "miss" --> DB
  ReadSvc -- "async click event" --> Kafka["Kafka"]
  Kafka --> Analytics["Flink + ClickHouse"]
```

### Tech stack and information flow
- **Edge & Ingress (`Cloudflare` + `Envoy`):** Terminates TLS, absorbs L3/L4 DDoS floods, and enforces per-IP/API-key rate limits on `POST /shorten` so bots cannot exhaust key space.
- **Write flow (`POST /shorten`):** The Shortener Service validates the URL (blocking `javascript:` or internal SSRF targets), obtains a unique integer ID from a **Key Generation Service (KGS)** or **Snowflake generator**, Base62-encodes it, writes `{short_code, long_url, expires_at}` to the database, and returns `201 Created`. Note the bit-width math: `7 chars` of Base62 provides $62^7 \approx 3.52 \times 10^{12}$ (~41.7 bits), whereas a full 64-bit Snowflake ID ($2^{64}$) requires up to `11 chars` in Base62—so 7-character codes typically use a 41-bit range-allocated KGS counter with bit-shuffling rather than raw 64-bit Snowflakes.
- **Read flow (`GET /:code`):** The Redirect Service checks a local in-process L1 cache, then **Redis Cluster**, falling back to the primary database only on a cold miss. It responds with HTTP `301` or `302` (`Location: <long_url>`) and asynchronously emits a click event to **Kafka**.

### When to use custom aliases vs. generated IDs
- **Generated Base62 IDs:** Best for high-throughput programmatic shortening where predictable, collision-free latency matters.
- **Custom aliases:** Stored in the same table with a unique index; requires checking availability before commit and enforcing reserved-word lists (e.g., `api`, `admin`, `health`).

## Intermediate

Designing a URL shortener for production scale is primarily an exercise in **read-path optimization**, **collision-free ID generation**, and **hot-key isolation**.

### Key architecture trade-offs

| Decision | Option A | Option B | Trade-off & Recommendation |
| :--- | :--- | :--- | :--- |
| **ID generation** | Truncated SHA-256 / MD5 hash | Distributed counter / Snowflake + Base62 | Hashing is stateless but requires a DB lookup to detect collisions; **Snowflake/KGS + Base62** guarantees uniqueness in $O(1)$ without read-before-write. |
| **Redirect HTTP code** | `301 Moved Permanently` | `302 Found` | Per RFC 9110, `301` is cacheable by browsers/CDNs (lowest origin load, breaks click analytics); **`302`** routes clicks through your origin so analytics and link edits work. |
| **Primary store** | Sharded PostgreSQL | DynamoDB / Cassandra | Postgres gives strong ACID constraints for custom aliases; NoSQL scales horizontally with predictable single-digit millisecond key-value lookups. |
| **Analytics pipeline** | Synchronous DB increment | Async Kafka + ClickHouse | Synchronous counter updates turn every read into a DB write; async streaming keeps redirect latency flat. |

### SRE failure modes and mitigations
- **Hot-key Redis saturation:** Consistent hashing maps one viral `short_code` to a single Redis shard. **Mitigation:** Place a short-TTL (5–10s) L1 LRU cache inside each stateless Redirect Service instance, or replicate hot keys across $N$ suffixed Redis keys.
- **Cache stampede & 404 penetration:** Thousands of concurrent requests miss Redis on TTL expiry, or bots scan random non-existent codes (`GET /:random`) straight to the DB. **Mitigation:** Use request coalescing (`singleflight`) for misses, plus a Bloom filter or short-TTL negative cache (`__404__` for 60s) to block invalid-code DB scans.
- **KGS single point of failure:** A centralized ID allocator can become a write bottleneck or SPOF. **Mitigation:** Pre-allocate disjoint counter ranges (e.g., 100k-ID blocks leased via etcd/ZooKeeper or a two-table `unused_keys`/`used_keys` pool) into each Shortener pod's RAM so pods generate IDs locally with zero network hop.
- **Abuse & domain blocklisting:** Attackers shorten phishing URLs to hijack your domain's reputation. **Mitigation:** Run asynchronous URL reputation checks on creation, enforce strict write rate limits, and broadcast tombstones over Redis Pub/Sub so every pod's L1/L2 cache purges disabled links within seconds.

### Capacity estimation, API contracts & multi-region lifecycle
- **Illustrative sizing:** At 10B redirects/month (~3,850 avg RPS, ~15,000 peak RPS) and 100M writes/month (~38 avg RPS), 5 years of links (6B rows $\times$ ~500 B) needs ~3 TB of primary storage. Caching the hot 20% working set of daily active links (~10M links $\times$ 500 B $\approx$ 5 GB) easily fits in a small Redis cluster, while egress at 500 B/redirect $\times$ 15k peak RPS is only ~7.5 MB/s (~60 Mbps).
- **API contract & deduplication:** `POST /v1/urls` accepts `{long_url, custom_alias?, expires_at?, idempotency_key}` and returns `201 Created` (`409 Conflict` on taken custom alias, `422` on invalid/SSRF URL). Generating a fresh code per write (rather than deduplicating identical `long_url`s globally) isolates per-user analytics and deletion without cross-tenant coupling.
- **Multi-region, archival & GDPR deletion:** Deploy read replicas + regional Redis clusters active-active across regions (`us-east`, `eu-west`, `ap-south`) so `GET /:code` stays local, while routing `POST /v1/urls` to the owning region or using disjoint per-region KGS ID prefixes. Run a background TTL-reaper job scanning `idx_short_urls_expires_at` to soft-delete expired links, and support GDPR hard-deletion (`DELETE /v1/urls/:code`) that purges DB, Redis, and broadcasts an L1 cache invalidation event.
- **Observability & rollout:** Alert on redirect `p99 > 50 ms`, `5xx` rate, L1/Redis hit-ratio drops, and KGS block-lease exhaustion; validate schema changes with expand-and-contract migrations.

### Tunable knobs and SLOs

| Knob / Target | Typical range | Purpose |
| :--- | :--- | :--- |
| Redirect availability SLO | `99.99%` | Core user-facing contract |
| Redirect p99 latency | `< 30–50 ms` | Keeps link clicks feeling instantaneous |
| L1 in-process cache TTL | `5–10 s` | Shields Redis shards from viral hot keys |
| Redis cache TTL | `1–24 h` (LRU eviction) | Holds the active working set (~20% of links) |

### Common mistakes
- **Returning `301` when product requires click analytics:** Browsers cache `301` locally, making analytics undercount severely.
- **Serving unvalidated redirects:** Failing to validate URL schemes (`http://` / `https://`) enables open-redirect phishing or `javascript:` XSS vectors.
- **Using auto-incrementing SQL IDs directly:** Exposes total link volume and makes enumeration trivial; pair internal IDs with Base62 + non-sequential bit shuffling or Snowflake IDs.

## Worked Example

Suppose an illustrative service handles 10B redirects/month (~3,850 avg RPS, ~15,000 peak RPS) and 100M writes/month (~38 avg RPS). Storing 5 years of links (6B records at ~500 bytes/record) requires ~3 TB of primary storage.

Below is a PostgreSQL schema for sharded/partitioned link storage and a Go-style `singleflight` + L1/L2 lookup pattern:

```sql
CREATE TABLE short_urls (
  short_code   VARCHAR(16) PRIMARY KEY,
  long_url     TEXT NOT NULL,
  user_id      BIGINT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at   TIMESTAMPTZ,
  is_disabled  BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX idx_short_urls_expires_at
  ON short_urls (expires_at)
  WHERE expires_at IS NOT NULL;
```

```ts
// Illustrative redirect lookup with L1 -> Redis L2 -> DB fallback
async function resolveShortCode(code: string): Promise<string | null> {
  const l1Hit = l1Cache.get(code);
  if (l1Hit !== undefined) return l1Hit;

  const redisHit = await redis.get(`url:${code}`);
  if (redisHit !== null) {
    l1Cache.set(code, redisHit, { ttlMs: 5000 });
    return redisHit;
  }

  // Coalesce concurrent misses for the same code in-process
  return singleflight.do(code, async () => {
    const row = await db.queryOne(
      "SELECT long_url, is_disabled, expires_at FROM short_urls WHERE short_code = $1",
      [code]
    );
    if (!row || row.is_disabled || (row.expires_at && row.expires_at < new Date())) {
      return null;
    }
    await redis.set(`url:${code}`, row.long_url, { EX: 3600 });
    l1Cache.set(code, row.long_url, { ttlMs: 5000 });
    return row.long_url;
  });
}
```
