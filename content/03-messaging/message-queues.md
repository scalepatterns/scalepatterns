---
slug: message-queues
number: 15
title: Message Queues
track: messaging
summary: A message queue decouples producers and consumers and smooths traffic spikes.
prerequisites:
  - retries
  - idempotency
related:
  - pub-sub
  - dead-letter-queues
  - backpressure
quiz:
  beginner:
    - question: >-
        What is the primary benefit of placing a message queue between a
        producer and a consumer?
      options:
        - >-
          It decouples producer and consumer lifecycles and absorbs traffic
          bursts
        - It eliminates the need for network serialization
        - It guarantees sub-millisecond synchronous responses to the caller
        - It replaces the primary relational database for ad-hoc SQL queries
      answer: 0
      explanation: >-
        A queue buffers work durably so producers can enqueue tasks quickly
        without waiting for consumers to finish, smoothing sudden spikes and
        tolerating temporary consumer downtime.
    - question: >-
        In a point-to-point message queue, how many consumers typically process
        a single message?
      options:
        - Every subscribed consumer receives a copy
        - One consumer in the worker pool processes each message
        - Zero consumers; messages are only logged
        - Only the producer that sent the message
      answer: 1
      explanation: >-
        Unlike pub/sub fan-out, a point-to-point work queue delivers each
        message to a single competing consumer so work is shared across workers.
    - question: Why must queue consumers generally be idempotent?
      options:
        - >-
          Queues deliver messages in random order only when consumers are
          stateful
        - Message queues strip primary keys from payloads
        - >-
          At-least-once delivery means a message can be redelivered if an
          acknowledgment is lost
        - Consumers cannot open database connections without idempotency
      answer: 2
      explanation: >-
        If a worker processes a message and crashes before sending the ACK, or
        the visibility timeout expires, the broker redelivers the
        message—requiring idempotent handling to avoid duplicate side effects.
  intermediate:
    - question: >-
        What happens if a consumer takes longer to process a message than the
        queue's visibility timeout?
      options:
        - The broker permanently deletes the message mid-processing
        - The queue automatically switches to FIFO ordering
        - The producer receives an HTTP 504 Gateway Timeout
        - >-
          The broker makes the message visible again and another worker can
          process it concurrently
      answer: 3
      explanation: >-
        When the visibility timeout expires before an ACK arrives, the broker
        assumes the worker died and redelivers the message, causing duplicate
        concurrent processing unless the worker extends the lease or finishes
        faster.
    - question: >-
        Which delivery guarantee avoids lost messages without requiring
        distributed two-phase commit across the broker and consumer database?
      options:
        - At-least-once delivery paired with idempotent consumers
        - At-most-once delivery
        - Fire-and-forget UDP delivery
        - Unacknowledged memory-only buffering
      answer: 0
      explanation: >-
        At-least-once delivery retries unacknowledged messages so nothing is
        silently dropped, while idempotent consumers (e.g., deduplication keys
        or conditional writes) prevent duplicate effects.
    - question: >-
        Why can strict global FIFO ordering limit throughput in a distributed
        message queue?
      options:
        - FIFO queues cannot store JSON payloads
        - >-
          Strict ordering prevents multiple consumers from processing messages
          in the same partition concurrently
        - 'FIFO requires TLS 1.0, which caps bandwidth'
        - Producers must wait for every consumer to restart before sending
      answer: 1
      explanation: >-
        Maintaining strict order forces sequential processing per ordered stream
        (partition or message group). High throughput requires sharding into
        many independent partitions or message groups.
scenario:
  prompt: >
    Your e-commerce checkout API enqueues an `OrderPlaced` job to generate a PDF
    invoice and send a confirmation email.

    During a flash sale, queue depth climbs to 150,000 messages. Suddenly,
    customers report receiving 3 to 4 duplicate confirmation emails for the same
    order, even though the checkout API only published one message per order.

    Inspecting worker logs shows PDF generation occasionally takes 45 seconds
    under CPU pressure, while the queue's visibility timeout is set to 30
    seconds.


    Diagnose the root cause and describe the fixes you would apply.
  hints:
    - >-
      Compare the 45-second processing time against the 30-second visibility
      timeout.
    - >-
      Think about what happens when the broker redelivers a message that is
      still being processed, and how consumers handle duplicates.
  answer: >
    - **Visibility timeout expiration causing redelivery:** Because PDF
    generation takes 45 seconds under load while the visibility timeout is 30
    seconds, the broker assumes the worker crashed at 30 s and makes the message
    visible to another worker. Multiple workers process the same job and send
    duplicate emails.


    **Fixes to apply**

    1. **Right-size or extend the visibility timeout:** Set the initial
    visibility timeout comfortably above the p99 processing duration (e.g., 120
    s), or have workers periodically heartbeat/extend the visibility lease while
    actively working.

    2. **Make consumers idempotent:** Store a unique `order_id` + `step`
    deduplication record (or check a status column before sending the email) so
    a redelivered message becomes a safe no-op.

    3. **Separate slow work from fast work:** Split PDF generation and email
    sending into separate jobs or scale workers on queue depth, and configure a
    Dead Letter Queue (DLQ) after max receive attempts so stuck jobs do not loop
    forever.
---

## Beginner

A **message queue** is an asynchronous buffer that sits between services that produce work (**producers**) and services that execute work (**consumers**). Instead of calling a downstream service synchronously and waiting for it to finish, a producer places a message onto the queue and moves on. Consumers pull messages at their own pace and acknowledge (**ACK**) each one after completing it.

**Analogy:** Think of a coffee shop order counter. The cashier takes orders and places tickets on a rail (the queue), then immediately helps the next customer. Baristas (consumers) pull tickets from the rail one at a time and call out drinks as they finish. A sudden rush of ten customers forms a line of tickets without forcing the cashier to brew every espresso before taking the next order.

```mermaid
flowchart LR
  P["Producer API"] --> Q["Message Queue"]
  Q --> W1["Worker 1"]
  Q --> W2["Worker 2"]
  W1 -- "ACK" --> Q
  W2 -- "ACK" --> Q
```

### When to use a message queue
- **Traffic smoothing:** Absorb sudden bursts (flash sales, webhook storms) without overwhelming databases or third-party APIs.
- **Slow or variable background work:** Offload email delivery, video transcoding, report generation, or billing exports outside the user-facing request path.
- **Fault isolation:** If a worker pool restarts or goes down for maintenance, messages remain safely buffered until consumers recover.

### Delivery guarantees & safe retries
- **At-least-once delivery:** Most production queues guarantee a message will be delivered at least once, meaning a crashed or slow consumer can cause the same message to be delivered twice.
- **Idempotency:** Consumers should be **idempotent**—handling a duplicate message safely (for example, by checking an `order_id` before sending an email or charging a card) so redelivery never causes double side effects.

### When not to use a message queue
- **Immediate synchronous results:** If the caller needs the computed result in the same HTTP response (such as an authentication check or live price lookup), a queue adds unnecessary indirection.
- **Tiny, low-latency internal calls:** Adding a broker hop introduces serialization and network latency when a direct RPC suffices.

## Intermediate

Message queues trade **immediate synchronous feedback** for **temporal decoupling, load leveling, and independent scaling**. Designing a reliable queue pipeline requires choosing delivery semantics, bounding in-flight work, and planning for slow or failing consumers.

### Trade-offs and failure modes
- **At-most-once vs. at-least-once vs. effectively-once:** At-most-once drops messages if a consumer crashes after receiving them. At-least-once keeps messages until explicitly ACKed, which means network blips or expired leases cause duplicates. True exactly-once across external side effects is impossible without end-to-end idempotency; in practice, systems combine at-least-once delivery with idempotent consumers.
- **Visibility timeout races:** If processing exceeds the visibility timeout (or consumer lease), the broker redelivers the message while the first worker is still running, causing duplicate work and race conditions.
- **Head-of-line blocking and poison pills:** A malformed message that crashes every worker will be retried endlessly unless bounded by a max-receive count and routed to a Dead Letter Queue (DLQ).
- **Ordering vs. concurrency:** Strict FIFO ordering restricts concurrency to a single active consumer per ordered partition or message group. Partitioning by entity key (such as `tenant_id` or `order_id`) preserves per-entity order while scaling horizontally across partitions.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Visibility timeout | `2x–6x` p99 job duration | Prevents premature redelivery during normal processing |
| Max receive count | `3–5` attempts | Bounds retries before moving poison messages to a DLQ |
| Batch size / prefetch | `1–10` (heavy jobs) or `10–100` (light) | Balances throughput against head-of-line blocking and rebalance cost |
| Retention period | `1–14` days | Keeps unconsumed messages during prolonged consumer outages |

### Common mistakes
- **Assuming messages arrive only once:** Always design consumers to be idempotent using deduplication keys or conditional database updates.
- **Unbounded prefetch:** Pulling 1,000 messages into one worker's memory starves other workers and causes massive redeliveries if that worker restarts.
- **Monitoring only CPU instead of queue age:** CPU can look healthy while queue depth and oldest-message age silently climb for hours.
