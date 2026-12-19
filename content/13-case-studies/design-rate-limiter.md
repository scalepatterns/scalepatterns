---
slug: design-rate-limiter
number: 373
title: Design a Distributed Rate Limiter
track: interview-case-studies
summary: >-
  Distributed API gateway rate limiting with token bucket and sliding window
  algorithms, atomic Redis Lua execution, and fail-open vs fail-closed SRE
  policies.
prerequisites:
  - rate-limiting
  - api-gateways
related:
  - ddos-protection
  - backpressure
  - caching
  - circuit-breakers
verifiedAt: "2026-12-04"
sources:
  - title: "RFC 9110: HTTP Semantics (Retry-After)"
    org: "IETF"
    url: "https://www.rfc-editor.org/rfc/rfc9110"
    type: "standard"
    verifiedAt: "2026-12-04"
  - title: "Envoy Global Rate Limiting Architecture"
    org: "Envoy Proxy"
    url: "https://www.envoyproxy.io/docs/envoy/latest/intro/arch_overview/other_features/global_rate_limiting"
    type: "official-doc"
    verifiedAt: "2026-12-04"
  - title: "Redis Rate Limiting Patterns"
    org: "Redis"
    url: "https://redis.io/glossary/rate-limiting/"
    type: "official-doc"
    verifiedAt: "2026-12-04"
quiz:
  beginner:
    - question: >-
        Where should a distributed rate limiter typically sit in a microservice
        architecture?
      options:
        - Inside the database query planner
        - At the API Gateway or reverse proxy tier in front of application services
        - Inside the browser localStorage
        - Only on background cron workers
      answer: 1
      explanation: >-
        Placing rate limiting at the API gateway rejects excess traffic before
        it consumes downstream application CPU, threads, or database connections.
    - question: >-
        Which HTTP status code and response header pair best signals to clients
        that they have been rate-limited and when to retry?
      options:
        - 200 OK with X-Cache-Hit
        - 429 Too Many Requests with Retry-After
        - 404 Not Found with Content-Type
        - 502 Bad Gateway with ETag
      answer: 1
      explanation: >-
        HTTP 429 explicitly communicates rate-limit rejection and Retry-After
        tells well-behaved SDKs how long to wait before retrying.
    - question: >-
        Why is Redis commonly chosen as the backing store for distributed rate
        limiters?
      options:
        - Redis stores multi-terabyte video files cheaply
        - >-
          Redis provides sub-millisecond in-memory operations and single-threaded
          atomic Lua script execution
        - Redis automatically renders HTML pages
        - Redis eliminates the need for TCP
      answer: 1
      explanation: >-
        In-memory speed keeps overhead minimal on every request, while Lua
        scripts make read-check-update atomic without race conditions.
  intermediate:
    - question: >-
        Why do distributed rate limiters execute token-bucket or sliding-window
        checks inside a Redis Lua script instead of separate GET and SET calls?
      options:
        - Separate GET and SET calls create a check-then-act race condition under concurrent requests
        - Lua scripts bypass TCP sockets
        - Redis forbids SET commands from Go or Node.js
        - Lua scripts compress HTTP headers
      answer: 0
      explanation: >-
        Two concurrent requests can both read the same remaining token count
        before either decrements it; a Redis Lua script executes atomically on
        a single thread.
    - question: >-
        When the central Redis rate-limit cluster becomes unreachable, what is
        the trade-off between failing open versus failing closed?
      options:
        - Failing open causes a total API outage; failing closed lets all attacks pass
        - >-
          Failing open preserves API availability at the risk of temporary
          overload, while failing closed protects backends at the cost of
          blocking legitimate users
        - Both behaviors are identical in production
        - Failing closed automatically restarts Redis
      answer: 1
      explanation: >-
        General APIs typically fail open (often with a conservative local
        in-memory fallback), whereas high-cost or security-sensitive endpoints
        (e.g., OTP/login) may fail closed.
    - question: >-
        How can you prevent a single abusive tenant sending 100k RPS from
        saturating the Redis shard that owns their rate-limit key?
      options:
        - Disable TTLs on all Redis keys
        - >-
          Cache already-blocked 429 decisions in a short-TTL local in-memory
          L1 cache on each gateway node
        - Route all traffic through a single gateway instance
        - Switch from Token Bucket to DNS round-robin
      answer: 1
      explanation: >-
        Once Redis rejects a key, caching that rejection locally on gateway
        nodes for 1–5 seconds drops repeat flood traffic before it ever touches
        Redis.
scenario:
  prompt: >
    Your API Gateway (12 Envoy nodes) enforces a 1,000 req/min limit per API key
    using a centralized Redis Cluster. During a DDoS-style credential-stuffing
    event, one attacker key sends 80,000 req/sec, maxing out CPU on a single
    Redis shard and causing p99 latency spikes for all other tenants whose keys
    hash to that shard.


    Explain how to redesign the gateway-to-Redis interaction and failure policy
    to isolate the blast radius.
  hints:
    - Think about what happens after a key is already known to be over its limit.
    - Consider local fallback limits and circuit breaking on Redis latency.
  answer: >
    1. **Local L1 negative cache:** When Redis returns `rejected` for a key,
    cache that `429` verdict in each Envoy/gateway node's local memory for a
    short window (e.g., 1–5 seconds). Subsequent flood packets for that key are
    rejected locally at sub-millisecond cost without hitting Redis.

    2. **Edge WAF / L4 protection:** Push volumetric IP/ASN floods upstream to
    the CDN/WAF before they reach the API Gateway.

    3. **Timeout + Circuit Breaker + Fail-Open with Local Cap:** Enforce a
    strict 2–5ms timeout on Redis calls; if a shard degrades, trip a circuit
    breaker and fall back to a conservative local per-node token bucket so
    healthy tenants on that shard are not blocked.
---

## Beginner

A **distributed rate limiter** enforces request quotas (per user, API key, IP, or tenant) across a fleet of stateless servers so that no single caller can overwhelm shared backend capacity.

**Analogy:** Imagine an amusement park with 10 entrance gates. If each gate lets in 50 people per minute without talking to the others, 500 people enter every minute. By checking a shared digital counter at a central booth, all 10 gates enforce a single unified park capacity.

```mermaid
flowchart TD
  Client["Client Request"] --> Edge["Cloudflare / WAF"]
  Edge --> GW["API Gateway Fleet (Envoy / Kong)"]
  GW --> L1{"Local L1 Block Cache?"}
  L1 -- "Blocked" --> R429["Return 429 + Retry-After"]
  L1 -- "Miss" --> RL["Rate Limit Service (Go / gRPC)"]
  RL --> Redis["Redis Cluster (Atomic Lua Script)"]
  Redis -- "Allowed" --> Upstream["Backend Microservices"]
  Redis -- "Exceeded" --> R429
  RL -- "Metrics" --> Prom["Prometheus + Grafana"]
```

### Tech stack and information flow
- **Gateway (`Envoy` / `Kong`):** Extracts the rate-limit key (`api_key`, `user_id`, or `IP`) and rule tier, then queries the Rate Limit Service over gRPC (or executes Redis directly via Lua).
- **L1 Short-Circuit Cache:** Each gateway node keeps a tiny in-memory map of keys recently rejected with `429` so repeat floods are dropped locally without hitting Redis.
- **State Store (`Redis Cluster`):** Stores per-key token buckets or sliding-window counters with TTLs, updated atomically via **Lua scripts** using Redis server time (`TIME`).
- **Response Headers:** Allowed requests carry `X-RateLimit-Limit` and `X-RateLimit-Remaining` (or the standardized IETF `RateLimit` / `RateLimit-Policy` headers); rejected requests return `429 Too Many Requests` with `Retry-After`.

### When to use distributed vs. local rate limiting
- **Distributed (Redis-backed):** Needed for strict customer plan quotas, billing tiers, and login/OTP brute-force protection across many gateway nodes.
- **Local in-memory:** Ideal as a fast **emergency fallback** or for coarse per-instance overload shedding when exact global counts are unnecessary.

## Intermediate

Production rate limiters balance **coordination latency**, **boundary accuracy**, and **blast-radius isolation** when Redis or networks degrade.

### Key architecture trade-offs

| Decision | Option A | Option B | Trade-off & Recommendation |
| :--- | :--- | :--- | :--- |
| **Algorithm** | Token Bucket | Sliding Window Counter | **Token Bucket** allows controlled bursts and uses minimal state (2 fields); **Sliding Window Counter** prevents 2x boundary spikes with $O(1)$ memory. |
| **Sync model** | Synchronous Redis check per request | Local counters + async batch sync | Sync Redis is accurate (~1–2ms hop); async batching cuts latency to <0.1ms and survives brief Redis blips at the cost of slight over-admission. |
| **Failure policy** | Fail-open | Fail-closed | **Fail-open** (with a local per-node cap) protects availability for general APIs; **fail-closed** protects expensive AI/payment or auth endpoints. |

### SRE failure modes and mitigations
- **Redis hot shard:** One abusive tenant hashes to a single Redis shard, degrading unrelated tenants on that shard. **Mitigation:** Cache `429` rejections in gateway L1 memory for 1–5s; use Redis read/write timeouts (2–5ms) with a circuit breaker.
- **Clock skew across gateways:** App servers with drifted clocks compute different window boundaries. **Mitigation:** Always call `redis.call('TIME')` inside the Lua script instead of passing client timestamps.
- **Redis memory exhaustion:** Millions of one-off IPs fill Redis RAM. **Mitigation:** Always set `PEXPIRE` / `EXPIRE` on every rate-limit key equal to the window/refill duration, and configure `volatile-lru` / `allkeys-lru`.

### Tunable knobs and SLOs

| Knob / Target | Typical range | Purpose |
| :--- | :--- | :--- |
| Limiter decision p99 latency | `< 3–5 ms` | Avoids adding noticeable overhead to API calls |
| Redis call timeout | `2–5 ms` | Prevents slow Redis from stalling gateway worker threads |
| L1 negative cache TTL | `1–5 s` | Absorbs abusive floods before they hit Redis |
| Key TTL | `1x–2x` window size | Automatically reclaims memory from idle keys |

### Capacity estimation, rule distribution & multi-region quotas
- **Illustrative sizing:** At 200k gateway RPS across 1M active API keys, each Redis token-bucket hash (`tokens` + `last_refill` + key overhead) takes ~100–150 bytes, requiring only ~150 MB of Redis RAM. A single Redis shard handles ~100k Lua ops/sec, so a 6–10 shard cluster comfortably absorbs peak load with headroom.
- **Dynamic rule distribution:** Store tenant/route quota rules (`tier -> {capacity, refill_rate, cost_map}`) in a versioned control-plane DB and push updates via **etcd/Consul watch** or S3 polling so gateways hot-reload rules in seconds without restarts.
- **Cost-weighted & concurrency limits:** Beyond `1 request = 1 token`, pass endpoint weights (e.g., `requested = 10` for heavy GraphQL/batch/LLM-token calls) into the Lua script, and pair RPS limits with **in-flight concurrency limits** (semaphore counters with short TTLs) to protect slow downstream DBs from thread-pool exhaustion.
- **Multi-region & observability:** Avoid cross-ocean Redis RTT on every API call by giving each region a local Redis cluster with a proportional share of the global quota (or dynamic allocation synced asynchronously every 1–5s). Alert on Redis `p99 > 5 ms`, circuit-breaker open events, and `429` surge anomalies per tenant.

### Common mistakes
- **Using `GET` + `INCR` without Lua:** Concurrent requests race past the limit.
- **Rate limiting solely by IP:** Corporate VPNs and mobile carrier NATs share one IP across thousands of legitimate users; prefer `user_id` or `api_key` for authenticated routes.
- **Omitting `Retry-After`:** Without `Retry-After`, poorly written clients retry immediately in a tight loop, amplifying load.

## Worked Example

Suppose an illustrative API gateway enforces a **Token Bucket** limit (capacity `100` tokens, refill rate `10` tokens/sec) using an atomic Redis Lua script so concurrent requests never race:

```lua
-- KEYS[1] = rate limit key, ARGV[1] = capacity, ARGV[2] = refill_per_sec, ARGV[3] = requested
local key = KEYS[1]
local capacity = tonumber(ARGV[1])
local refill_rate = tonumber(ARGV[2])
local requested = tonumber(ARGV[3])

local time = redis.call("TIME")
local now = tonumber(time[1]) + (tonumber(time[2]) / 1000000)

local data = redis.call("HMGET", key, "tokens", "last_refill")
local tokens = tonumber(data[1])
local last_refill = tonumber(data[2])

if tokens == nil then
  tokens = capacity
  last_refill = now
else
  local elapsed = math.max(0, now - last_refill)
  tokens = math.min(capacity, tokens + elapsed * refill_rate)
  last_refill = now
end

local allowed = 0
if tokens >= requested then
  tokens = tokens - requested
  allowed = 1
end

redis.call("HMSET", key, "tokens", tokens, "last_refill", last_refill)
redis.call("EXPIRE", key, math.ceil(capacity / refill_rate) * 2)

return { allowed, math.floor(tokens) }
```
