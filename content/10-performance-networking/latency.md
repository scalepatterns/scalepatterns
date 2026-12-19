---
slug: latency
number: 91
title: Latency
track: performance-networking
summary: >-
  Latency is the time taken by an operation, measured end-to-end or broken down
  by component.
prerequisites: []
related:
  - throughput
  - p99-latency
  - tail-latency
  - caching
quiz:
  beginner:
    - question: What does latency measure in a software system?
      options:
        - >-
          The elapsed time from when a request starts until its response is
          received
        - The total number of servers in a cluster
        - The maximum disk capacity of a database
        - The number of requests completed per second
      answer: 0
      explanation: >-
        Latency measures duration (time per operation, e.g., 45 ms), whereas
        throughput measures rate (operations per unit time, e.g., 2,000 RPS).
    - question: >-
        Why is a cross-continent network round trip inherently slower than a
        local cache lookup?
      options:
        - JSON cannot be compressed across oceans
        - >-
          The speed of light in fiber and router hops impose an unavoidable
          physical propagation delay
        - Local caches use UDP instead of memory
        - Cross-continent requests skip DNS resolution
      answer: 1
      explanation: >-
        Signals in fiber-optic cable travel at roughly two-thirds the speed of
        light in a vacuum, making a US-to-Europe round trip take ~70–100 ms
        before any server work even begins.
    - question: >-
        Which technique reduces perceived user latency for static assets without
        changing backend database speed?
      options:
        - Adding more retries to database queries
        - Increasing log verbosity to DEBUG
        - Serving assets from a geographically closer CDN edge node
        - Switching from HTTP/2 to HTTP/1.0
      answer: 2
      explanation: >-
        Placing cached content at edge PoPs near the user cuts network
        round-trip distance dramatically.
  intermediate:
    - question: >-
        Why is tracking only the arithmetic mean (average) latency misleading in
        production?
      options:
        - Means cannot be computed for numbers under 100 ms
        - Mean latency ignores DNS lookups
        - Averages always equal the p99 latency
        - >-
          A small fraction of very slow requests can be hidden by fast requests,
          masking poor experience for many users
      answer: 3
      explanation: >-
        Latency distributions are right-skewed; 99 fast requests at 10 ms and 1
        slow request at 2,000 ms average ~30 ms, hiding a 2-second stall.
    - question: >-
        According to queuing theory, what happens to request latency as system
        utilization approaches 100%?
      options:
        - Queue wait time grows nonlinearly and spikes toward infinity
        - Latency decreases linearly
        - Latency stays flat until 100% and then drops to zero
        - Throughput doubles automatically
      answer: 0
      explanation: >-
        Even small bursts cannot drain when utilization nears 100%, causing
        queue depth and wait time to explode.
    - question: >-
        A checkout page makes 6 sequential RPC calls of 25 ms each instead of
        running independent calls in parallel. What is the minimum RPC latency?
      options:
        - 25 ms
        - 150 ms
        - 50 ms
        - 6 ms
      answer: 1
      explanation: >-
        Sequential calls add up (6 x 25 ms = 150 ms), whereas parallelizing
        independent calls bounds latency to the slowest single call (~25 ms plus
        coordination overhead).
scenario:
  prompt: >
    Users in Sydney report that your product search page takes 1.8 seconds to
    load, even though your US-East application server metrics show an average
    handler time of 40 ms.

    A browser waterfall trace reveals:

    - DNS + TCP + TLS handshake to US-East: 420 ms.

    - HTML document fetch: 210 ms.

    - 8 sequential API calls from the browser to populate filters, prices, and
    stock: 8 x 140 ms = 1,120 ms.


    Identify the root causes of the high end-to-end latency and propose a plan
    to get load time under 400 ms.
  hints:
    - >-
      Notice the difference between server-side handler time (40 ms) and
      client-observed end-to-end latency (1,800 ms).
    - Look at both physical distance (RTT) and sequential waterfalls.
  answer: >
    1. **Eliminate the 8-step sequential waterfall:** Consolidate the 8 browser
    API calls into a single aggregated `/search-bootstrap` endpoint (or execute
    independent calls in parallel over HTTP/2), cutting 8 round trips down to 1
    (~140 ms instead of 1,120 ms).

    2. **Terminate TLS and cache at the edge:** Put a CDN/edge proxy in front of
    the origin so Sydney users complete TCP + TLS handshakes at a local Sydney
    PoP (~15 ms RTT instead of 210 ms RTT to US-East) and reuse persistent
    connections.

    3. **Deploy regional read replicas or edge compute:** Cache non-personalized
    filter/catalog data at the edge, and if personalization requires low-latency
    DB reads, place read replicas in APAC.

    4. **Measure end-to-end RUM (Real User Monitoring):** Track client-side
    `p50`/`p95`/`p99` alongside server-side latency so network RTTs are never
    invisible.
---

## Beginner

**Latency** is the time it takes for a single operation to complete—from the moment a client sends a request until it receives the response. It is typically measured in milliseconds (`ms`) or microseconds (`us`) and can be broken down into network propagation, connection setup, queuing, compute, and storage I/O.

**Analogy:** Latency is how long it takes one car to drive from home to the grocery store and back. Even if a highway has ten lanes (high throughput), each car still takes at least the travel time required by the distance and speed limit.

```mermaid
flowchart LR
  Client["Client sends request"] --> Net1["Network RTT + TLS"]
  Net1 --> Queue["Server queue wait"]
  Queue --> Compute["App CPU work"]
  Compute --> DB["Database or cache I/O"]
  DB --> Net2["Response travels back"]
```

### When to optimize latency
- **Interactive user flows:** Search, checkout, autocomplete, and dashboards where >200–500 ms feels sluggish.
- **High fan-out backends:** When one user request triggers dozens of internal RPCs, every millisecond on a shared dependency multiplies.

### When latency is less critical
- **Offline batch pipelines:** Nightly analytics, backups, and billing exports optimize for throughput and cost rather than sub-second response times.

## Intermediate

End-to-end latency is the sum of **serial components** (`DNS + TCP + TLS + Queue + Processing + Downstream I/O`). Improving a component that only represents 5% of the critical path barely moves the needle; always profile the critical path first.

### Trade-offs and failure modes
- **Latency vs. throughput (batching):** Grouping 50 messages into one batch boosts throughput and lowers per-item overhead, but forces the first message in the batch to wait until the batch fills or a timer expires.
- **Latency vs. consistency:** Reading from a local read replica or cache is fast, but risks serving slightly stale data compared to a synchronous cross-region primary read.
- **Chatty waterfalls:** Making `N` sequential network calls multiplies RTT by `N`; `N+1` database queries inside a loop turn a 2 ms query into a 200 ms stall.
- **Queueing near saturation:** Above ~70–80% CPU or pool utilization, small arrival bursts create queues that dominate total latency.

### Tunable knobs

| Component | Typical latency budget | How to reduce it |
| --- | --- | --- |
| L1/RAM lookup | `< 100 us` | Keep hot data in process memory or local cache |
| Same-AZ DB / Redis | `0.5–3 ms` | Use connection pooling, indexes, and batch queries |
| Cross-region RTT | `40–150 ms` | Terminate TLS at CDN edge; replicate read data closer |
| Queuing delay | `< 5–10%` of total | Autoscale early, shed load, and bound queue depth |

### Common mistakes
- **Measuring only server-side duration:** Ignoring DNS, TLS handshakes, and client-to-edge RTT hides the majority of user-perceived latency.
- **Optimizing average (mean) latency:** Averages conceal slow outliers; track percentiles (`p50`, `p95`, `p99`) instead.
- **Ignoring connection reuse:** Opening a fresh TCP + TLS connection per request adds 2–3 extra network round trips before any data is sent.
