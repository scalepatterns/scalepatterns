---
slug: design-news-feed
number: 375
title: Design a Social Media News Feed
track: interview-case-studies
summary: >-
  Hybrid push/pull fan-out timeline architecture, Redis sorted-set caching,
  cursor pagination, CDN media delivery, and ML ranking fallback.
prerequisites:
  - caching
  - pub-sub
related:
  - cdn
  - message-queues
  - read-replicas
  - tail-latency
verifiedAt: "2026-12-04"
sources:
  - title: "Redis Sorted Sets Documentation"
    org: "Redis"
    url: "https://redis.io/docs/latest/develop/data-types/sorted-sets/"
    type: "official-doc"
    verifiedAt: "2026-12-04"
  - title: "Google SRE Book: Addressing Cascading Failures"
    org: "Google SRE"
    url: "https://sre.google/sre-book/addressing-cascading-failures/"
    type: "engineering-guide"
    verifiedAt: "2026-12-04"
  - title: "Apache Kafka Documentation"
    org: "Apache Kafka"
    url: "https://kafka.apache.org/documentation/"
    type: "official-doc"
    verifiedAt: "2026-12-04"
quiz:
  beginner:
    - question: >-
        What is the main advantage of fan-out on write (push) for normal users
        with a few hundred followers?
      options:
        - >-
          Each follower's timeline is already precomputed in cache, making feed
          reads O(1) and very fast
        - It eliminates the need for a database
        - It prevents celebrities from posting
        - It compresses images automatically
      answer: 0
      explanation: >-
        Pre-populating followers' timeline caches on publish avoids expensive
        multi-user joins when users open the app.
    - question: >-
        Why does fan-out on write (push) fail for celebrity accounts with 50M
        followers?
      options:
        - Redis sorted sets cannot store integers
        - >-
          A single post triggers 50M cache writes, causing massive write
          amplification and queue lag
        - Browsers block posts from verified users
        - SQL databases cannot store more than 1,000 rows
      answer: 1
      explanation: >-
        Writing to 50M timelines for every celebrity post saturates workers and
        caches; hybrid architectures pull celebrity posts at read time instead.
    - question: >-
        Where should images and videos attached to feed posts be served from?
      options:
        - Directly from the Post Service's local disk
        - Inside Redis sorted sets as Base64 strings
        - From Object Storage (S3/GCS) fronted by a global CDN
        - Inside Kafka topic headers
      answer: 2
      explanation: >-
        Media blobs are large and static; serving them via CDN offloads
        compute and delivers low-latency downloads globally.
  intermediate:
    - question: >-
        Why is cursor-based pagination (e.g., before_post_id) preferred over
        SQL OFFSET/LIMIT for social feeds?
      options:
        - OFFSET/LIMIT is not valid SQL
        - >-
          New posts inserted at the top shift row offsets, causing duplicate or
          skipped items as users scroll
        - Cursor pagination removes the need for indexes
        - Cursor pagination only works with 301 redirects
      answer: 1
      explanation: >-
        In a live feed, new items arrive continuously; a stable cursor anchored
        to a post ID/timestamp prevents duplicate items across pages.
    - question: >-
        How can a feed service avoid wasting terabytes of Redis RAM on
        precomputed timelines for dormant users?
      options:
        - Delete dormant user accounts after 24 hours
        - >-
          Skip fan-out writes for users inactive for N days and rebuild their
          timeline on demand when they return
        - Store all timelines in DNS
        - Lower the Redis key limit to 100 bytes
      answer: 1
      explanation: >-
        Focusing fan-out cache writes on recently active users cuts memory
        usage dramatically while keeping active users' feeds instant.
    - question: >-
        If the ML Ranking Service experiences a latency spike or outage during
        peak traffic, what is the best SRE degradation strategy?
      options:
        - Return HTTP 500 for all feed requests
        - Retry the ML service 20 times synchronously
        - Disable the CDN
        - >-
          Trip a circuit breaker and fall back to the cached chronological
          timeline
      answer: 3
      explanation: >-
        Degrading gracefully to chronological order preserves core feed
        availability and prevents cascading timeouts across the request path.
scenario:
  prompt: >
    Your social platform uses pure fan-out on write into Redis `ZSET` timelines.
    When an account with 40M followers posts, Kafka consumer lag spikes to 18
    minutes, delaying feed updates for all normal users on the platform.


    Redesign the fan-out pipeline to isolate high-follower accounts and protect
    normal users' feed freshness SLO (<5 seconds).
  hints:
    - Separate normal accounts from high-follower accounts (hybrid fan-out).
    - Consider queue/topic isolation and read-time merging.
  answer: >
    1. **Hybrid fan-out:** Introduce a follower-count threshold (e.g., 50k
    followers). Normal users stay on fan-out on write; accounts above the
    threshold write only to their own `user_timeline` cache and are **pulled
    and merged at read time** by the Feed Service.

    2. **Topic/worker isolation:** Route any residual high-fan-out jobs to a
    separate Kafka topic and worker pool so spikes never starve normal users'
    `<5s` freshness SLO.

    3. **Active-user filtering:** Skip pushing to followers who have not opened
    the app in the last 14 days to reduce write amplification and Redis RAM.
---

## Beginner

A **social media news feed** lets users publish posts and read a continuously updating, personalized stream of content from accounts they follow.

**Analogy:** Think of a local newspaper vs. breaking-news wire. For regular friends, a courier drops their letter directly into your mailbox as soon as it's written (push). For a global celebrity, instead of mailing 50 million letters, they pin a notice on a central billboard that you glance at when you walk by (pull).

```mermaid
flowchart LR
  User["User App"] --> CDN["CDN (Media Blobs)"]
  User --> GW["API Gateway"]
  GW -- "POST /posts" --> PostSvc["Post Service"]
  PostSvc --> PostDB["Sharded Postgres / Cassandra"]
  PostSvc --> S3["S3 Media Storage"]
  PostSvc --> Kafka["Kafka (PostCreated)"]
  Kafka --> Fanout["Fan-out Workers"]
  Fanout -- "normal users" --> RedisTL["Redis Timeline Cache (ZSET)"]
  GW -- "GET /feed" --> FeedSvc["Feed Service"]
  FeedSvc --> RedisTL
  FeedSvc -- "merge celebrity posts" --> CelebCache["Celebrity Post Cache"]
  FeedSvc --> Ranker["ML Ranking Service (Circuit Broken)"]
```

### Tech stack and information flow
- **Publish Path:** User uploads media via pre-signed URLs to **S3/CDN**, then calls `POST /posts`. The Post Service persists metadata to **Postgres/Cassandra** and publishes `PostCreated` to **Kafka**.
- **Fan-out Path:** Fan-out workers check the author's follower count. For normal accounts, workers push `post_id` into each active follower's **Redis `ZSET`** timeline (capped at e.g. 500–1,000 IDs).
- **Read Path:** `GET /feed` fetches `post_id`s from the user's Redis timeline, merges recent posts from any followed celebrity accounts, hydrates post objects from cache/DB, optionally scores via the **ML Ranking Service**, and returns cursor-paginated JSON.

### When to use push, pull, or hybrid
- **Push (fan-out on write):** Fastest reads; ideal when follower counts are small.
- **Pull (fan-out on read):** Zero write amplification; best for celebrities or cold/inactive users.
- **Hybrid:** Combines both so normal feeds stay sub-200ms without choking on celebrity posts.

## Intermediate

News feeds are **read-heavy** in aggregate (users scroll far more than they post), yet **write-amplified** when high-fan-out accounts publish.

### Key architecture trade-offs

| Decision | Option A | Option B | Trade-off & Recommendation |
| :--- | :--- | :--- | :--- |
| **Fan-out model** | Pure push or pure pull | Hybrid (push normal, pull celebrities) | **Hybrid** avoids 50M-write storms while keeping 99%+ of feed reads $O(1)$ from Redis. |
| **Pagination** | `OFFSET / LIMIT` | Cursor (`before_score` / `before_id`) | **Cursor pagination** avoids duplicate/skipped posts as new items arrive at the top. |
| **Feed hydration** | Store full post JSON in every follower's timeline | Store only `post_id` in timelines + hydrate from Post Cache | Storing only `post_id` slashes Redis RAM and lets edits/deletes reflect everywhere immediately. |

### SRE failure modes and mitigations
- **Fan-out queue lag:** Viral accounts or celebrity posts back up Kafka consumers. **Mitigation:** Enforce hybrid pull above a follower threshold and isolate high-fan-out topics from standard queues.
- **ML Ranker timeout cascade:** Heavy inference slows `GET /feed` and exhausts gateway threads. **Mitigation:** Strict 50–100ms timeout + circuit breaker that falls back to chronological ordering.
- **Deleted/blocked content leaking:** A deleted post ID remains in millions of Redis timelines. **Mitigation:** Filter out `deleted` / `blocked` flags during the Post Cache hydration step rather than scanning millions of timelines.

### Tunable knobs and SLOs

| Knob / Target | Typical range | Purpose |
| :--- | :--- | :--- |
| Feed read p99 latency | `< 200–300 ms` | Smooth infinite-scroll experience |
| Normal fan-out lag SLO | `< 5 s` | Posts appear promptly in followers' feeds |
| Timeline `ZSET` cap | `500–1,000` IDs/user | Bounds Redis memory per user |
| Celebrity pull threshold | `10k–100k` followers | Balances write amplification vs. read merge cost |

### Capacity estimation, social graph, engagement & lifecycle
- **Illustrative sizing:** For 50M DAU opening the feed 10 times/day (~500M reads/day $\approx$ 5.8k avg, ~25k peak RPS) and 10M posts/day (~115 avg writes/sec), storing 500 `post_id`s (8 bytes + 8-byte score) per active user `ZSET` takes ~16 KB/user $\times$ 50M DAU $\approx$ 800 GB of Redis RAM (excluding replication).
- **Social graph & privacy enforcement:** Maintain a sharded adjacency-list **Social Graph Service** (cached in Redis/TAO-style graph store) for `followers(u)` / `following(u)` plus `blocked` / `muted` sets. Enforce account privacy and blocklists during both fan-out and read-time hydration.
- **Cold-start, dormant users & follow/unfollow backfill:** Skip fan-out writes for users inactive >14 days; when a dormant user returns, rebuild their `timeline:{userId}` on demand by fanning in recent `user_posts:{author}` `ZSET`s for their top followed accounts. On `follow(A, B)`, asynchronously backfill `B`'s last $K$ posts into `A`'s timeline; on `unfollow`, filter at read time or prune lazily.
- **High-velocity engagement counters & seen-state:** Viral posts receive tens of thousands of likes/comments per second—aggregate counts in **sharded Redis counters** (`like:{post_id}:shard_{0..N}`) flushed periodically to the DB rather than updating one row. Track a compact per-user seen-post Bloom filter/ring buffer so refreshes don't repeat top posts, and inject sponsored/ad slots after ML ranking.
- **API, multi-region & observability:** `GET /v1/feed?cursor=<opaque_token>&limit=20` returns `{items, next_cursor}`. Deploy regional feed caches + read replicas closer to users, and alert on fan-out Kafka lag, ML Ranker circuit-breaker trips, and hydration cache miss rates.
### Common mistakes
- **Duplicating full post text in every follower's Redis list:** Wastes 10x+ memory and makes post edits/deletes inconsistent.
- **Pushing to inactive users:** Filling Redis with timelines for users who haven't logged in for months wastes RAM.
- **No circuit breaker on ranking:** Letting an ML service outage take down the entire home feed.

## Worked Example

Suppose an illustrative Feed Service stores timeline `post_id`s in Redis `ZSET`s scored by Unix timestamp (`ms`) and merges celebrity posts at read time using cursor pagination:

```ts
// Illustrative hybrid feed read with cursor pagination and ranking fallback
async function getHomeFeed(userId: string, beforeScore: number, limit = 20) {
  // 1. Pull precomputed timeline IDs for normal followed accounts
  const pushedIds = await redis.zrevrangebyscore(
    `timeline:${userId}`,
    beforeScore - 1,
    "-inf",
    "LIMIT",
    0,
    limit
  );

  // 2. Pull recent posts from followed celebrity accounts (bounded list)
  const celebIds = await getFollowedCelebrityIds(userId);
  const celebPostArrays = await Promise.all(
    celebIds.map((cid) =>
      redis.zrevrangebyscore(`user_posts:${cid}`, beforeScore - 1, "-inf", "LIMIT", 0, 10)
    )
  );

  // 3. Merge, deduplicate, hydrate from Post Cache, and degrade gracefully if ranker fails
  const candidateIds = Array.from(new Set([...pushedIds, ...celebPostArrays.flat()]));
  const posts = await hydratePostsFromCacheOrDb(candidateIds);

  try {
    return await rankerClient.scoreWithTimeout(userId, posts, { timeoutMs: 80 });
  } catch {
    // Fallback to chronological order on ML ranker timeout/outage
    return posts.sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, limit);
  }
}
```
