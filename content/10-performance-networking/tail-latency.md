---
slug: tail-latency
number: 94
title: Tail Latency
track: performance-networking
summary: "Tail latency refers to the slow end of the response-time distribution, such as p95, p99, and p99.9, amplified by fan-out."
prerequisites:
  - p99-latency
  - latency
related:
  - cold-starts
  - garbage-collection
  - circuit-breakers
  - timeouts
quiz:
  beginner:
    - question: "What is 'tail latency'?"
      options:
        - "The fastest 1% of requests in a system"
        - "The high-percentile, slowest portion of a response-time distribution (such as p95, p99, p99.9)"
        - "The time spent closing a TCP socket"
        - "The latency of background cron jobs only"
      answer: 1
      explanation: "On a latency distribution chart, the long right-hand 'tail' represents the slowest responses (p95, p99, p99.9)."
    - question: "Why does fan-out (calling many backend services in parallel for one page) amplify tail latency?"
      options:
        - "Parallel calls automatically disable caching"
        - "The overall response must wait for the slowest of all parallel sub-requests, making it far more likely that at least one hits a slow tail event"
        - "Fan-out forces TCP to use smaller packets"
        - "Each parallel call halves the server's RAM"
      answer: 1
      explanation: "If a page waits for 50 parallel backend calls and each has a 1% chance of being slow, the probability that at least one call is slow jumps to ~39%."
    - question: "What is a 'hedged request'?"
      options:
        - "Encrypting a request twice with TLS"
        - "Sending a duplicate read request to another replica if the first attempt hasn't responded within a short threshold (e.g., p95), and using whichever finishes first"
        - "Dropping every 100th request to save CPU"
        - "Caching a POST request in the browser"
      answer: 1
      explanation: "Hedged requests (for idempotent reads) trade a small amount of extra backend traffic to cut tail latency caused by isolated slow nodes."
  intermediate:
    - question: "A request fans out in parallel to 100 storage shards, and each shard has a p99 latency of 200 ms (and 10 ms otherwise). Roughly what percentage of user requests will take >= 200 ms?"
      options:
        - "1%"
        - "10%"
        - "63%"
        - "99%"
      answer: 2
      explanation: "Probability all 100 shards are fast = 0.99^100 ≈ 0.366, so 1 - 0.366 ≈ 63.4% of user requests experience >= 200 ms tail latency."
    - question: "When can hedged requests make a tail-latency incident *worse* instead of better?"
      options:
        - "When the backend is already globally overloaded, because duplicate requests double traffic and deepen queues"
        - "When using HTTP/2 multiplexing"
        - "When responses are smaller than 1 KB"
        - "When the client uses connection pooling"
      answer: 0
      explanation: "Hedging helps against *localized* stalls (one slow disk or GC pause on one replica), but during global overload it amplifies load; hedge only behind a small retry/hedge budget (~5-10%)."
    - question: "Which system-level factor is a common cause of sudden tail-latency spikes in microservice clusters?"
      options:
        - "Using UTC timestamps"
        - "Stop-the-world garbage collection pauses, noisy neighbors sharing CPU/I/O, or TCP packet loss retransmissions"
        - "Serving static files from RAM"
        - "Enabling HTTP keep-alive"
      answer: 1
      explanation: "Brief OS scheduling delays, GC pauses, noisy neighbors, or a single dropped TCP packet (waiting 200 ms+ for RTO) create heavy tails."
scenario:
  prompt: |
    Your search aggregator fans out in parallel to 30 independent index shards to build every search results page.
    Each individual shard has a great median latency of 12 ms and a p99 of 180 ms.
    Yet your end-to-end search page p95 latency is 210 ms, and 26% of all searches feel slow.

    Explain the math behind this and list three architectural techniques to tame the tail latency without rewriting the search engine.
  hints:
    - "Compute 1 - 0.99^30 to see why 26% of searches hit a shard's p99."
    - "Consider hedging, partial results/degradation, and eliminating per-shard stalls."
  answer: |
    **Why it happens:** Even though each shard is fast 99% of the time, the aggregator waits for *all 30* shards. The probability that all 30 avoid a p99 stall is $0.99^{30} \approx 0.74$, meaning $1 - 0.74 = 26\%$ of user searches wait on at least one slow shard.

    **Three ways to tame tail latency:**
    1. **Hedged requests (with a tight budget):** If a shard hasn't replied after ~25 ms (above p95), send a duplicate read to a second replica of that shard and take the first response. Cap hedging at <=5–10% of total traffic so it cannot trigger a retry storm.
    2. **Partial results / soft deadlines:** Set a strict fan-out deadline (e.g., 60 ms). If 29 of 30 shards have responded, return the available results immediately with a subtle indicator rather than stalling the entire user search on 1 straggler.
    3. **Isolate noisy neighbors and GC pauses:** Pin latency-sensitive shard pods with dedicated CPU requests/limits, tune GC (or use low-pause collectors), and keep queue depth bounded with load shedding.
---

## Beginner

**Tail latency** describes the slowest end of a system's response-time distribution—typically `p95`, `p99`, and `p99.9`. While median (`p50`) latency reflects the typical request, tail latency reflects the worst experiences your users actually encounter.

**Analogy:** Imagine a group of 20 friends meeting for dinner where nobody orders until everyone arrives. Even if 19 friends arrive in 10 minutes on average, if there is just a 5% chance any one friend hits traffic and takes 40 minutes, the whole table ends up waiting 40 minutes on most nights.

```mermaid
flowchart TD
  Agg["Aggregator waits for all N shards"] --> S1["Shard 1: 12 ms"]
  Agg --> S2["Shard 2: 14 ms"]
  Agg --> S3["Shard 3: 240 ms (GC pause)"]
  S1 --> Wait["Total latency = max = 240 ms"]
  S2 --> Wait
  S3 --> Wait
```

### When tail latency dominates
- **Scatter-gather / fan-out architectures:** Search, feeds, and microservices that wait for dozens of parallel sub-calls (`1 - 0.99^N` amplification).
- **Strict SLA contracts:** Payment, trading, and real-time bidding platforms with tight `p99.9` bounds.

### When tail latency is less urgent
- **Single-hop background jobs:** Async workers where occasional 500 ms variance has no human waiting on a screen.

## Intermediate

In distributed systems, **tail at scale** is inevitable: hardware jitter, background compaction, OS page faults, GC pauses, and TCP packet loss happen constantly across large fleets. The engineering goal is to prevent a single slow component from stalling the whole user request.

### Trade-offs and failure modes
- **Fan-out amplification:** Waiting for `N` independent calls means your probability of hitting a `p99` stall is $1 - 0.99^N$. At $N = 100$, more than 63% of requests hit a tail event.
- **Hedged requests vs. load amplification:** Re-sending a slow idempotent read after a short delay (e.g., at `p95`) cuts tail latency dramatically, but without a **hedge budget** (e.g., max 5–10% extra load) it worsens global overload.
- **Head-of-line blocking:** A single slow request on a shared thread pool, connection, or TCP stream can stall unrelated fast requests behind it.
- **Completeness vs. speed:** Returning 98% of search shards at a 50 ms deadline beats waiting 900 ms for the last 2% of shards.

### Tunable knobs

| Technique | Typical setting | Purpose |
| --- | --- | --- |
| Hedge delay | `p95` of single-call latency | Avoids wasting duplicate calls on normal requests |
| Hedge budget | `5%–10%` of traffic | Prevents hedging from amplifying outages |
| Fan-out deadline | `2x–3x` normal `p50` | Bounds wait time and enables partial-result fallback |
| Connection pool sizing | Bounded + fast fail | Stops slow downstreams from exhausting caller threads |

### Common mistakes
- **Retrying or hedging non-idempotent writes:** Only read or idempotency-keyed operations can be safely hedged.
- **Using infinite or multi-second timeouts on internal fan-out:** One hung shard holds caller threads open until the whole service runs out of capacity.
- **Ignoring background maintenance spikes:** Compaction, log rotation, and cache eviction storms often align on cron schedules and create periodic `p99.9` spikes.
