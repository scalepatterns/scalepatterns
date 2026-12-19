---
slug: rate-limiting
number: 1
title: Rate Limiting
track: traffic
summary: >-
  Rate limiting protects capacity and enforces fair usage across clients by
  capping how many requests are allowed in a time window.
prerequisites: []
related:
  - api-gateways
  - ddos-protection
  - backpressure
quiz:
  beginner:
    - question: >-
        What HTTP status code should a server return when a client exceeds its
        rate limit?
      options:
        - 429 Too Many Requests
        - 404 Not Found
        - 401 Unauthorized
        - 500 Internal Server Error
      answer: 0
      explanation: >-
        HTTP 429 Too Many Requests explicitly signals rate-limit rejection and
        can be paired with a Retry-After header.
    - question: >-
        Which rate-limiting algorithm allows short bursts of traffic up to a
        configured capacity while enforcing a steady average refill rate?
      options:
        - Fixed window counter
        - Token bucket
        - Round robin
        - Consistent hashing
      answer: 1
      explanation: >-
        A token bucket accumulates tokens at a steady refill rate up to a
        maximum bucket size, allowing brief bursts without exceeding the
        long-term rate.
    - question: >-
        Why is rate limiting important even for authenticated internal or
        partner APIs?
      options:
        - It eliminates the need for TLS encryption
        - It automatically compresses JSON payloads
        - >-
          It prevents a buggy client loop or traffic spike from exhausting
          shared backend capacity
        - It guarantees zero database latency
      answer: 2
      explanation: >-
        A misconfigured retry loop or batch job from a legitimate partner can
        overwhelm shared services just as easily as malicious traffic.
  intermediate:
    - question: What is the main weakness of a naive fixed-window counter rate limiter?
      options:
        - It requires storing every request timestamp in a sorted set
        - It blocks all requests when a single client hits the limit
        - It cannot be implemented in Redis
        - >-
          Traffic concentrated at the end of one window and start of the next
          can allow 2x the intended burst
      answer: 3
      explanation: >-
        If the limit is 100 req/min, a client can send 100 requests at 12:00:59
        and 100 more at 12:01:01, resulting in 200 requests in two seconds.
    - question: >-
        When enforcing a global rate limit across 10 stateless API gateway
        nodes, what happens if each node tracks counters only in local memory?
      options:
        - >-
          A client spread across nodes can send up to 10x the intended limit
          unless counters are shared or traffic is sharded
        - Each node enforces 1/10th of the limit automatically
        - TCP connections are dropped at the load balancer
        - Local memory counters automatically synchronize over DNS
      answer: 0
      explanation: >-
        Without a shared store (such as Redis) or consistent routing per key,
        each gateway node counts independently and multiplies the effective
        quota.
    - question: >-
        Which combination of HTTP response headers best helps a well-behaved
        client back off after hitting a rate limit?
      options:
        - Content-Length and ETag
        - Retry-After and X-RateLimit-Remaining
        - Cache-Control and Vary
        - Location and Set-Cookie
      answer: 1
      explanation: >-
        Retry-After tells the client when to try again, and
        X-RateLimit-Remaining lets clients pace themselves before hitting 429.
scenario:
  prompt: >
    Your public search API has a limit of 60 requests per minute per API key.

    You notice that every minute on the :00 boundary, backend database CPU
    spikes to 95% for 3 seconds, even though no API key exceeds 60 requests in
    any single calendar minute.

    Currently, each of your 4 API gateway instances keeps an in-memory
    fixed-window counter per API key.


    Identify the two flaws in the current design and describe how you would fix
    them.
  hints:
    - >-
      Think about what happens at 12:00:59 followed by 12:01:00 with a fixed
      window.
    - Multiply the per-gateway limit by the number of gateway instances.
  answer: >
    - **Boundary bursts (fixed-window edge effect):** A client can send 60
    requests at the end of minute N and 60 more at the start of minute N+1,
    creating a 2x burst right across the `:00` boundary.

    - **Uncoordinated local counters:** With 4 independent gateway instances and
    round-robin load balancing, a single API key can actually send up to $4
    \times 60 = 240$ requests per minute.


    **What to change**

    1. **Move counters to a shared atomic store** (e.g., Redis using a Lua
    script for atomic check-and-decrement) or use a sliding window / token
    bucket algorithm to eliminate boundary spikes.

    2. **Add a small local in-memory cache or burst buffer** if Redis latency
    becomes a bottleneck, and return `429 Too Many Requests` with `Retry-After`
    so clients back off cleanly.
---

## Beginner

**Rate limiting** controls how many requests a client, user, IP address, or service can make within a given time period. Its goal is to protect shared infrastructure from overload, ensure fair access among tenants, and limit the blast radius of bugs or abuse.

**Analogy:** Think of a highway on-ramp meter that turns green once every two seconds. Even if fifty cars arrive at once, the meter spaces them out so the highway itself does not gridlock.

```mermaid
flowchart TD
  Client["Client sends request"] --> Check{"Tokens available?"}
  Check -- "Yes" --> Consume["Decrement counter or token"]
  Consume --> Upstream["Forward to backend"]
  Check -- "No" --> Reject["Return 429 + Retry-After"]
```

### How a basic limiter works
- **Fixed window:** Counts requests in each time slice (e.g., 100 requests per minute) and rejects extras with HTTP `429 Too Many Requests`.
- **Token bucket:** Adds tokens to a bucket at a steady rate up to a maximum burst size; each request spends one token, allowing short legitimate bursts while capping sustained traffic.

### When to use rate limiting
- **Public and partner APIs:** Enforce tiered quotas (e.g., free vs. paid plans) and stop runaway scripts.
- **Expensive endpoints:** Protect login, password reset, search, or report generation routes that consume heavy CPU or database locks.
- **Internal service-to-service boundaries:** Prevent a misbehaving batch job or retry storm from starving interactive user traffic.

### When rate limiting is not enough
- **Volumetric network attacks:** L7 rate limiting at your app tier cannot stop a massive L3/L4 flood that saturates your network link first; pair it with edge DDoS protection.
- **Slow-down vs. hard rejection:** For internal async pipelines, queues and backpressure may be better than dropping work with `429`.

## Intermediate

Choosing a rate-limiting algorithm balances **memory footprint**, **burst tolerance**, and **distributed coordination cost**.

### Algorithms and trade-offs
- **Fixed window counter:** Counts requests in discrete buckets (e.g., `12:01`). Simple and tiny in memory, but allows up to **2x the limit** across window boundaries.
- **Sliding window log / counter:** Tracks timestamps or interpolates between the previous and current window. Eliminates boundary spikes, at slightly higher memory or computation cost.
- **Token bucket:** Refills tokens at rate $r$ up to burst capacity $b$. Smooths sustained traffic while permitting short legitimate bursts.
- **Leaky bucket:** Processes requests at a constant outflow rate (like a FIFO queue), smoothing bursts into flat downstream load.

### Failure modes
- **Distributed race conditions:** A naive `GET` then `INCR` in Redis allows concurrent requests to slip past the limit; use atomic Lua scripts or single-command updates.
- **Hot keys and fail-open vs. fail-closed:** If the rate-limit store goes down, **failing closed** causes a total outage, while **failing open** leaves backends unprotected. Many teams fail open with a conservative local fallback limiter.
- **Over-broad keys:** Limiting solely by IP address can unfairly block thousands of mobile or corporate users behind a shared NAT gateway.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Sustained rate | `10–1,000 req/s` per key | Matches downstream capacity and plan tier |
| Burst capacity | `1.5x–3x` sustained rate | Absorbs normal UI page-load bursts |
| Window size | `1 s` to `1 min` | Shorter windows smooth spikes; longer windows enforce quotas |
| Fail mode | `Fail open + local cap` | Keeps traffic flowing if Redis has a brief blip |

### Common mistakes
- **Returning `500` or `403` instead of `429`:** Clients and SDKs only know to back off when they receive `429` with a `Retry-After` header.
- **Counting in local memory behind a load balancer:** Multiplying nodes silently multiplies the effective rate limit.
- **Forgetting unauthenticated endpoints:** Login and signup endpoints need strict IP/device limits to prevent credential stuffing.
