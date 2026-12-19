---
slug: throughput
number: 92
title: Throughput
track: performance-networking
summary: >-
  Throughput measures completed work per unit time, such as requests or messages
  per second.
prerequisites:
  - latency
related:
  - horizontal-scaling
  - backpressure
  - message-queues
  - p99-latency
quiz:
  beginner:
    - question: Which metric represents throughput?
      options:
        - 42 milliseconds per request
        - 99.9% uptime over 30 days
        - '12,000 requests per second'
        - 512 MB of RAM per container
      answer: 2
      explanation: >-
        Throughput is a rate of completed work over time (requests/sec, MB/sec,
        jobs/min), whereas milliseconds measure latency.
    - question: >-
        A single worker takes 50 ms (0.05 s) to process one request
        sequentially. What is its maximum theoretical throughput?
      options:
        - 5 requests per second
        - 200 requests per second
        - 50 requests per second
        - 20 requests per second
      answer: 3
      explanation: >-
        At 0.05 seconds per request, one worker can complete 1 / 0.05 = 20
        requests per second.
    - question: >-
        How does batching database writes typically affect throughput and
        per-item latency?
      options:
        - >-
          It increases throughput by amortizing round-trip overhead, while
          slightly increasing wait latency for items in the batch
        - It decreases throughput and decreases latency
        - It eliminates the need for indexes
        - It forces all writes to run on a single CPU core
      answer: 0
      explanation: >-
        Sending 100 rows in one network round trip amortizes framing, parsing,
        and fsync overhead, boosting rows/sec at the cost of waiting for the
        batch to form.
  intermediate:
    - question: >-
        By Little's Law (L = lambda * W), if a service sustains 500 requests/sec
        and average response time is 40 ms (0.04 s), how many requests are
        concurrently in flight on average?
      options:
        - 12.5 requests
        - 20 requests
        - 125 requests
        - 500 requests
      answer: 1
      explanation: >-
        Little's Law gives L = 500 req/s * 0.04 s = 20 concurrent requests in
        flight.
    - question: >-
        Why can increasing concurrency (thread pool size) beyond a bottleneck's
        capacity actually *reduce* total throughput?
      options:
        - Extra threads disable TCP checksums
        - Higher concurrency forces DNS TTLs to zero
        - >-
          Context switching, lock contention, and cache thrashing consume CPU
          without doing useful work (retrograde scaling)
        - Threads automatically convert HTTP/2 to HTTP/1.1
      answer: 2
      explanation: >-
        Past the saturation point, adding more workers increases lock/DB
        contention and context switches, causing goodput (useful completed work)
        to drop.
    - question: What is the difference between raw throughput and 'goodput'?
      options:
        - There is no difference; they are synonyms
        - Goodput includes TCP retransmissions and failed 500 responses
        - Goodput only applies to UDP video streams
        - >-
          Goodput measures only successful, non-retried, non-dropped application
          work per second
      answer: 3
      explanation: >-
        During an overload or retry storm, a server may process 10,000
        requests/sec of timeouts and 503s (high raw RPS) while delivering
        near-zero useful goodput.
scenario:
  prompt: >
    Your event-ingestion service reads messages from a Kafka topic and inserts
    them into PostgreSQL.

    Currently, 10 consumer pods run 1 thread each, inserting 1 row per
    transaction. Each DB round trip takes 5 ms, capping total throughput at
    ~2,000 rows/sec while a 500,000-row backlog grows.

    Simply scaling pods from 10 to 100 caused PostgreSQL CPU to hit 100% and
    throughput to *drop* to 1,200 rows/sec due to connection and lock
    contention.


    How do you scale throughput to >20,000 rows/sec without overwhelming
    PostgreSQL?
  hints:
    - >-
      Look at why 100 pods made throughput drop: 100x more tiny transactions and
      connections.
    - Think about amortizing per-row round-trip and commit overhead.
  answer: >
    1. **Batch inserts:** Instead of committing 1 row per round trip, accumulate
    batches of 100–500 rows (or up to a 50 ms linger window) and insert them in
    a single multi-row `INSERT` or `COPY` statement. At 100 rows/batch, 10 pods
    can ingest ~200,000 rows/sec with the same 2,000 DB round trips/sec.

    2. **Bound DB concurrency:** Keep pod/worker count aligned with Kafka
    partitions and use a bounded connection pool (e.g., 20–40 connections total)
    so PostgreSQL does not thrash on locks and context switches.

    3. **Add backpressure:** Pause consumer polling when the in-memory batch
    buffer is full so OOMs do not occur during DB slowdowns.

    4. **Partition/shard if needed:** If a single primary's disk I/O still
    saturates at higher rates, partition hot tables or shard by tenant/key.
---

## Beginner

**Throughput** is the rate at which a system completes useful work over a given period—commonly expressed as requests per second (`RPS`), transactions per second (`TPS`), messages per second, or megabytes per second (`MB/s`).

**Analogy:** If latency is how fast one car crosses a bridge, throughput is how many cars cross the bridge per minute. Adding more lanes (parallelism) or packing more passengers into a bus (batching) increases throughput even if each individual vehicle moves at the same speed.

```mermaid
flowchart LR
  In["Incoming work: lambda req/s"] --> Queue["Bounded Queue"]
  Queue --> W1["Worker 1"]
  Queue --> W2["Worker 2"]
  Queue --> W3["Worker 3"]
  W1 --> Out["Completed: Goodput req/s"]
  W2 --> Out
  W3 --> Out
```

### When to optimize throughput
- **Data pipelines and ingestion:** Log collectors, analytics consumers, and ETL jobs moving millions of events.
- **High-traffic APIs:** Services approaching CPU, network, or database IOPS saturation.

### When throughput is not the bottleneck
- **Low-QPS interactive flows:** If an admin dashboard serves 2 requests/minute, optimizing for 10,000 RPS adds complexity with zero user benefit.

## Intermediate

Throughput is bounded by the **slowest stage in the pipeline** (the bottleneck resource: CPU, memory bandwidth, disk IOPS, network NIC, or a shared lock). Improving any non-bottleneck stage will not increase end-to-end throughput.

### Trade-offs and failure modes
- **Throughput vs. latency (Little's Law):** `L = lambda * W` (concurrency = throughput × latency). To sustain higher throughput without lowering latency, you must increase concurrency; past saturation, queuing increases `W` and degrades both.
- **Retrograde scaling under contention:** Pushing concurrency past the knee of the curve (too many threads, DB connections, or lock waiters) causes throughput to **fall** as CPU burns on context switches and lock retries.
- **Goodput vs. raw RPS:** Under overload, retries and fast-failing `503` responses inflate raw RPS while actual completed business work (**goodput**) collapses.
- **Async vs. sync I/O:** Event-loop or non-blocking I/O handles tens of thousands of concurrent network waits with minimal thread overhead compared to thread-per-request blocking models.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Batch size | `50–1,000 items` | Amortizes network RTT and disk `fsync` overhead |
| Batch linger time | `5–100 ms` | Caps added latency when traffic is light |
| Worker concurrency | `1–4x CPU cores` (CPU-bound) | Maximizes utilization without context-switch thrashing |
| Target utilization | `60%–75%` max | Leaves headroom for bursts before queuing spikes |

### Common mistakes
- **Scaling workers without checking the bottleneck:** Adding 50 app pods when the single primary database is at 95% CPU only increases lock contention.
- **Unbounded queues:** Letting queues grow infinitely masks throughput deficits until memory runs out or timeouts cascade.
- **Ignoring backpressure:** Fast producers must slow down or shed load when downstream consumers hit max sustainable throughput.
