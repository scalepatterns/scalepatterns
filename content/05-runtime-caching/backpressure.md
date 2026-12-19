---
slug: backpressure
number: 44
title: Backpressure
track: runtime-caching
summary: Backpressure prevents fast producers from overwhelming slower consumers.
prerequisites:
  - message-queues
  - rate-limiting
related:
  - autoscaling
  - connection-pooling
  - circuit-breakers
quiz:
  beginner:
    - question: What problem does backpressure solve?
      options:
        - Slow DNS propagation across regions
        - Encrypting payloads between microservices
        - >-
          A fast producer overwhelming a slower downstream consumer with more
          work than it can process
        - Automatically migrating database schemas
      answer: 2
      explanation: >-
        Without backpressure, unbounded queues or buffers fill up until the
        consumer crashes with OOM or latency explodes.
    - question: >-
        Which HTTP status code is commonly used to signal backpressure to an API
        client?
      options:
        - 200 OK
        - 404 Not Found
        - 301 Moved Permanently
        - >-
          429 Too Many Requests or 503 Service Unavailable (often with
          Retry-After)
      answer: 3
      explanation: >-
        Returning 429 or 503 with a Retry-After header tells the caller to slow
        down instead of queueing unbounded work.
    - question: >-
        What happens when a service uses an unbounded in-memory queue between a
        fast producer and a slow consumer?
      options:
        - Queue depth and latency grow until the process runs out of memory
        - Throughput automatically doubles
        - The producer automatically pauses without any signal
        - Network bandwidth drops to zero
      answer: 0
      explanation: >-
        An unbounded queue hides overload briefly while memory climbs and queue
        wait times balloon, eventually ending in an OOM kill.
  intermediate:
    - question: >-
        Why is dropping or rejecting excess work early (load shedding) better
        than letting every request wait in a deep queue?
      options:
        - It increases total CPU usage
        - >-
          It preserves low latency for accepted requests and prevents clients
          from timing out after work is already done
        - It eliminates the need for TLS
        - It guarantees zero errors for all users
      answer: 1
      explanation: >-
        If a request sits in a queue for 5 seconds when the client's timeout is
        2 seconds, processing it wastes capacity on an already-abandoned
        request.
    - question: How does TCP flow control implement backpressure at the transport layer?
      options:
        - By closing the socket after 100 packets
        - By compressing packet headers
        - >-
          By advertising a shrinking receive window (rwnd) when the receiver's
          buffer fills up, forcing the sender to pause
        - By switching from TCP to UDP
      answer: 2
      explanation: >-
        When a consumer stops reading from a socket, the kernel receive buffer
        fills and TCP advertises a zero window, stalling the producer.
    - question: >-
        What is the risk of using purely reactive backpressure without timeouts
        or load shedding in a multi-hop call chain?
      options:
        - Requests complete too quickly
        - Load balancers stop performing health checks
        - DNS records expire prematurely
        - >-
          Slowness at the leaf database propagates backward, filling thread
          pools and stalling every upstream service
      answer: 3
      explanation: >-
        Backpressure propagates stall signals upstream; if upstream services do
        not shed load or enforce timeouts, the entire call chain can lock up.
scenario:
  prompt: >
    An ingestion service reads events from Kafka and writes them to an analytics
    database.

    During a marketing campaign, Kafka event rate jumps 5x, while the analytics
    DB can only sustain 2,000 writes/sec.

    The ingestion service uses an unbounded internal channel between the Kafka
    consumer loop and 20 DB writer goroutines.

    Within 10 minutes, ingestion pods OOM-kill (`Exit Code 137`), even though
    Kafka still has plenty of disk retention.


    How do you redesign the ingestion pipeline to apply backpressure safely?
  hints:
    - >-
      Why did the pods OOM when Kafka could have held the backlog safely on
      disk?
    - >-
      Think about bounding the internal buffer and pausing Kafka partition
      consumption when the buffer fills.
  answer: >
    - **Root cause:** The unbounded internal channel pulled events out of Kafka
    faster than the DB could write them, shifting the backlog from Kafka's
    durable disk into the pod's limited RAM until OOM.


    **Redesign with Backpressure**

    1. **Replace the unbounded channel with a bounded queue** (e.g., capacity
    1,000–5,000 items) sized to fit safely in memory.

    2. **Block or pause the consumer on full buffer:** When the bounded channel
    is full, stop calling `poll()` or explicitly pause Kafka partition
    consumption so the backlog stays safely in Kafka.

    3. **Bound poll batch size & session timeouts:** Keep `max.poll.records`
    small enough that a paused consumer still sends heartbeats within
    `max.poll.interval.ms` to avoid unnecessary consumer-group rebalances.

    4. **Add downstream protection:** Batch DB writes for higher throughput and
    add a circuit breaker or adaptive concurrency limit so DB overload doesn't
    cause cascading timeouts.
---

## Beginner

**Backpressure** is a flow-control mechanism that allows a slower consumer to signal an upstream producer to slow down, pause, or shed load when the consumer's capacity is full. Instead of buffering infinite work in memory until the system crashes, backpressure pushes the wait or rejection back to the source.

**Analogy:** Imagine a highway tollbooth with three open lanes. When traffic surges, cars cannot all squeeze through at once—they back up onto the on-ramp, and metering lights turn red to slow cars entering the highway so the toll plaza does not gridlock.

```mermaid
flowchart LR
  Producer["Fast Producer"] -->|"Sends work"| Buffer["Bounded Buffer or Queue"]
  Buffer -->|"Drains at max rate"| Consumer["Slower Consumer"]
  Buffer -.->|"Full: 429, pause, or block"| Producer
```

### When to apply backpressure
- **Streaming and queue consumers:** Pausing reads from a broker or socket when internal worker pools are saturated.
- **Synchronous APIs under overload:** Returning `429 Too Many Requests` or `503 Service Unavailable` when concurrency limits are reached.

### When buffering without backpressure fails
- **Sustained overload:** A buffer only absorbs *short* bursts. If the average arrival rate exceeds the consumer's processing rate for minutes, any finite buffer fills and any unbounded buffer OOMs.

## Intermediate

Designing backpressure requires choosing **where** work is allowed to wait and **how** excess load is rejected when limits are exceeded.

### Trade-offs and failure modes
- **Blocking vs. dropping (load shedding):** Blocking the producer (like TCP flow control or pausing a Kafka consumer) preserves every message but increases end-to-end latency. For interactive user requests, dropping excess requests immediately (`503`) keeps latency healthy for the users you *can* serve.
- **Head-of-line blocking and rebalance storms:** In message brokers, pausing consumption too long without tuning heartbeat/poll intervals can trick the broker into thinking the consumer is dead, triggering a consumer-group rebalance that worsens the backlog.
- **Cascading stalls:** If Service A blocks waiting on Service B, and Service B blocks on the DB, Service A's worker threads exhaust quickly unless timeouts and bounded queues are enforced at every boundary.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Bounded queue capacity | `1–5x` worker concurrency | Absorbs micro-bursts without hiding sustained overload |
| Max in-flight requests | Derived from Little's Law (`L = λW`) | Prevents thread/connection pool exhaustion |
| Queue wait timeout | `< 50%` of caller deadline | Drops stale work before the caller gives up |
| Rejection status + header | `429` / `503` + `Retry-After` | Guides well-behaved clients to back off |

### Common mistakes
- **Using unbounded queues by default:** Many frameworks default to unbounded task queues; always configure an explicit capacity.
- **Letting requests sit in a queue past the client's timeout:** Processing a request whose caller already disconnected wastes CPU and DB capacity.
- **Retrying immediately on backpressure signals:** If clients ignore `429`/`503` and retry in a tight loop, backpressure turns into a retry storm.
