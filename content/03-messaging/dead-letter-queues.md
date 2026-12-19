---
slug: dead-letter-queues
number: 20
title: Dead Letter Queues
track: messaging
summary: >-
  A DLQ stores messages that repeatedly fail processing so poison events do not
  block normal throughput.
prerequisites:
  - message-queues
  - retries
related:
  - exponential-backoff
  - idempotency
  - alerts
quiz:
  beginner:
    - question: What is the primary purpose of a Dead Letter Queue (DLQ)?
      options:
        - To compress old messages for cheaper archival storage
        - To broadcast events to all subscribers simultaneously
        - >-
          To quarantine messages that repeatedly fail processing so they do not
          block healthy messages
        - To encrypt payloads at rest
      answer: 2
      explanation: >-
        A DLQ isolates 'poison pill' messages after a bounded number of failed
        attempts, keeping the main queue flowing and preserving failed payloads
        for inspection.
    - question: What is a 'poison pill' message?
      options:
        - A message sent over TLS 1.3
        - A message that expires before being read
        - A scheduled cron job
        - >-
          A message that consistently causes consumers to crash or fail
          validation every time it is processed
      answer: 3
      explanation: >-
        Malformatted JSON, unexpected null fields, or bugs triggered by specific
        data can cause a consumer to crash repeatedly; without a DLQ, the
        message loops forever.
    - question: Why should a DLQ have monitoring and alerts attached to it?
      options:
        - >-
          Because messages sitting in a DLQ represent failed work that requires
          triage, bug fixes, or replay
        - Because DLQs automatically delete messages after 1 second
        - Because DLQs double database read throughput
        - Because producers cannot publish unless the DLQ is full
      answer: 0
      explanation: >-
        A DLQ is not a trash can; unmonitored DLQs silently drop customer
        orders, invoices, or notifications.
  intermediate:
    - question: >-
        What happens if you replay all messages from a DLQ back into the main
        queue immediately after a downstream outage?
      options:
        - The main queue automatically deduplicates every message
        - >-
          A sudden flood of replayed messages can re-trigger overload or starve
          live traffic unless rate-limited
        - The DLQ permanently disables retries
        - Consumers switch to at-most-once delivery
      answer: 1
      explanation: >-
        Replaying thousands of DLQ messages at full speed can cause a second
        outage; replay tools should throttle injection rate and verify the
        underlying bug or outage is resolved first.
    - question: Which metadata should be preserved when a message is routed to a DLQ?
      options:
        - Only the raw timestamp
        - Only the consumer's private TLS key
        - >-
          Original payload, failure reason/stack trace, attempt count, source
          queue, and correlation/trace ID
        - Nothing; strip all headers to save space
      answer: 2
      explanation: >-
        Without error context, attempt count, and trace IDs, engineers cannot
        diagnose why a message landed in the DLQ or safely fix and replay it.
    - question: 'Why is setting `maxReceiveCount` too low (e.g., 1) problematic?'
      options:
        - It prevents consumers from sending ACKs
        - It disables TLS encryption on the broker
        - It forces FIFO ordering across all partitions
        - >-
          It causes permanent messages to be routed to the DLQ on brief
          transient blips before normal retries can succeed
      answer: 3
      explanation: >-
        A single network hiccup or rolling pod restart shouldn't send a healthy
        message to the DLQ; 3–5 attempts with backoff absorb transient failures
        while still catching true poison pills.
scenario:
  prompt: >
    Your payment-notification queue processes 2,000 messages/sec with 10 worker
    pods.

    After a mobile app release, 0.2% of events contain a null `currency` field,
    causing an unhandled `TypeError` that crashes the worker process
    immediately.

    Because the queue has no DLQ configured and `maxReceiveCount` is unlimited,
    those 4 bad messages/sec keep re-entering the queue, crashing worker pods in
    a loop until all 10 pods are in `CrashLoopBackOff` and healthy payments
    stall.


    Explain how to stop the cascading crash and prevent this failure mode going
    forward.
  hints:
    - >-
      Think about what happens when a single bad payload crashes the entire
      worker process before it can NACK or hit a retry limit.
    - >-
      Consider how schema validation, error handling, maxReceiveCount, and a DLQ
      work together.
  answer: >
    - **Unbounded poison-pill loop:** Because unhandled exceptions crash the
    worker process, the broker never receives an ACK, redelivers the same poison
    messages endlessly, and takes down the entire worker fleet.


    **Immediate & long-term fixes**

    1. **Configure a DLQ with a bounded `maxReceiveCount` (e.g., 3–5):** After
    3–5 failed attempts, the broker moves the poison message out of the main
    queue into a dedicated DLQ so healthy messages keep flowing.

    2. **Catch per-message exceptions and validate schemas:** Wrap message
    handlers in a `try/catch` (and validate against a schema) so bad payloads
    NACK cleanly with an error reason instead of crashing the worker pod.

    3. **Alert on DLQ depth and build a safe replay workflow:** Page or alert
    when DLQ messages > 0, attach failure metadata (`error`, `trace_id`,
    `source_queue`), fix the bug/null handling, and rate-limit replay back to
    the main queue.
---

## Beginner

A **Dead Letter Queue (DLQ)** is a secondary queue where a message broker sends messages that cannot be processed successfully after a configured number of attempts. Instead of letting a broken or malformed message retry forever and clog the main queue, the broker moves it aside for inspection.

**Analogy:** Think of a postal sorting center. Most letters have valid addresses and move smoothly down the conveyor belt. When a letter has an unreadable address or damaged barcode, a worker does not stop the entire belt forever—after a couple of failed scans, they place it in a "Dead Letter" bin so a specialist can inspect and fix it later without delaying everyone else's mail.

```mermaid
flowchart LR
  Prod["Producer"] --> Main["Main Queue"]
  Main --> Worker["Consumer Worker"]
  Worker -- "Success" --> Ack["ACK & Delete"]
  Worker -- "Fail (attempt < 5)" --> Main
  Worker -- "Fail (attempt >= 5)" --> DLQ["Dead Letter Queue"]
  DLQ --> Triage["Alert + Inspect + Replay"]
```

### When to use a Dead Letter Queue
- **Every production work queue or pub/sub subscription:** Transient retries alone are not enough when bad payloads, schema bugs, or missing downstream records cause permanent failures.
- **Protecting worker stability:** Prevents a handful of poison-pill messages from consuming 100% of worker capacity or triggering crash loops.

### When not to use a Dead Letter Queue
- **Ephemeral, best-effort telemetry:** If dropping an occasional metric or log line is acceptable and replay has no value, discarding after max retries may be simpler than maintaining a DLQ.

## Intermediate

A DLQ trades **extra operational surface area (storage, alerting, replay tooling)** for **queue availability and zero silent data loss**. Designing an effective DLQ strategy requires tuning retry thresholds, capturing diagnostic metadata, and controlling replay.

### Trade-offs and failure modes
- **Transient vs. permanent failures:** Routing to a DLQ too aggressively (`maxReceiveCount = 1`) floods the DLQ during minor dependency blips. Setting `maxReceiveCount` too high delays quarantine and wastes worker CPU. Pairing exponential backoff (or delayed redelivery) with `3–5` attempts handles transient blips without stalling.
- **FIFO head-of-line blocking:** In strict FIFO queues, a single poison message at the head of a partition blocks all subsequent messages for that partition until it hits `maxReceiveCount` and moves to the DLQ. Keeping `maxReceiveCount` modest and isolating partitions by entity key limits blast radius.
- **Replay storms:** Dumping 50,000 DLQ messages back into the main queue all at once after a bug fix can overwhelm downstream databases and starve real-time traffic. Replay tools should support filtering, rate limiting, and dry-run inspection.
- **Retention expiry in the DLQ:** If a DLQ has the same short retention (e.g., 4 days) as the main queue and nobody monitors it over a long weekend, failed business events can expire permanently.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Max receive count | `3–5` attempts | Balances transient recovery against fast poison-pill isolation |
| DLQ retention period | `14–30` days | Gives engineers ample time to diagnose, deploy fixes, and replay |
| Replay rate limit | `10%–25%` of normal QPS | Prevents replayed backlogs from starving live production traffic |
| DLQ alert threshold | `> 0` (critical flows) | Ensures failed messages are triaged rather than forgotten |

### Common mistakes
- **Using a DLQ as a "fire-and-forget" graveyard:** A DLQ without alerts and an owner is just delayed data loss.
- **Dropping failure context:** Moving only the raw body without the exception message, stack trace, `trace_id`, and failure timestamp makes root-cause debugging painful.
- **Replaying without idempotency or bug fixes:** Replaying unfixed poison messages just sends them right back to the DLQ (or causes duplicate side effects for partially processed jobs).
