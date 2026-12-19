---
slug: pub-sub
number: 16
title: Pub/Sub
track: messaging
summary: >-
  Publish/subscribe delivers events from publishers to interested subscribers,
  often enabling fan-out.
prerequisites:
  - message-queues
related:
  - event-driven-architecture
  - dead-letter-queues
  - schema-versioning
quiz:
  beginner:
    - question: >-
        How does publish/subscribe differ from a single point-to-point work
        queue?
      options:
        - Pub/sub deletes messages before any subscriber reads them
        - Pub/sub only works over HTTP GET polling
        - >-
          Pub/sub broadcasts each published event to every interested subscriber
          independently
        - >-
          Pub/sub requires the publisher to know the IP address of every
          subscriber
      answer: 2
      explanation: >-
        In pub/sub, publishers emit events to a topic without knowing who is
        listening, and each independent subscription receives its own copy of
        the event.
    - question: What is 'fan-out' in a pub/sub system?
      options:
        - Compressing multiple small messages into one binary blob
        - Routing failed messages back to the publisher
        - Shutting down idle worker pods during low traffic
        - >-
          Delivering a single published event to multiple downstream subscribers
          in parallel
      answer: 3
      explanation: >-
        Fan-out lets one event (such as UserSignedUp) trigger billing,
        analytics, welcome emails, and fraud checks simultaneously without
        coupling the publisher to any of them.
    - question: >-
        Why should a publisher avoid embedding subscriber-specific instructions
        in an event?
      options:
        - >-
          It tightly couples the publisher to downstream consumers, defeating
          independent evolution
        - Event brokers reject payloads larger than 64 bytes
        - Subscribers cannot parse JSON objects
        - Topic names must match SQL table names
      answer: 0
      explanation: >-
        Publishers should emit domain facts (what happened), letting each
        subscriber decide what action to take so new subscribers can be added
        without modifying the publisher.
  intermediate:
    - question: >-
        How do systems combine pub/sub fan-out with horizontal worker scaling
        for each downstream service?
      options:
        - By turning off message acknowledgments
        - >-
          By giving each downstream service its own subscription queue (or
          consumer group) attached to the topic
        - By forcing all services to share a single consumer process
        - By disabling topic partitioning
      answer: 1
      explanation: >-
        In the topic-to-queue (or consumer-group) pattern, the topic fans out to
        one logical subscription per service, and multiple worker instances
        compete within each subscription to scale throughput.
    - question: >-
        What happens in a push-based pub/sub system when one subscriber becomes
        slow or unreachable?
      options:
        - All other healthy subscribers are automatically deleted
        - The publisher's local disk is immediately formatted
        - >-
          Unacknowledged deliveries back up for that subscription, requiring
          isolated per-subscription queues, backoff, and a DLQ
        - The broker silently drops events for every topic in the cluster
      answer: 2
      explanation: >-
        A slow subscriber must not block healthy ones; isolating
        per-subscription state with independent retry/backoff policies and DLQs
        protects the rest of the fan-out.
    - question: >-
        When using broker-side message filtering on a pub/sub topic, what is the
        main advantage?
      options:
        - It converts asynchronous events into synchronous RPCs
        - It eliminates the need for schema versioning
        - It guarantees zero replication lag across regions
        - >-
          Subscribers receive only matching events, saving network bandwidth and
          consumer compute
      answer: 3
      explanation: >-
        Filtering on message attributes (e.g., event_type = 'refund') at the
        broker avoids waking up and deserializing irrelevant payloads in every
        subscriber.
scenario:
  prompt: >
    Your `OrderCompleted` topic currently has 4 subscribers: Analytics,
    EmailReceipt, LoyaltyPoints, and WarehouseFulfillment.

    A new team deploys a FraudAudit subscriber that takes 8 seconds per message
    and occasionally returns HTTP 500.

    Within an hour, WarehouseFulfillment stops receiving timely events because
    your custom pub/sub dispatcher loops synchronously over all 5 subscribers in
    a single thread for each event.


    Explain why this failure occurred and how you would redesign the pub/sub
    delivery architecture.
  hints:
    - >-
      Look at how a single shared delivery loop couples all subscribers
      together.
    - >-
      Think about how isolating per-subscriber queues or consumer groups
      prevents one slow consumer from stalling others.
  answer: >
    - **Head-of-line blocking across subscribers:** Because one dispatcher
    thread loops synchronously over all subscribers, FraudAudit's 8-second
    latency and retries stall delivery to WarehouseFulfillment and every other
    healthy subscriber.


    **Redesign**

    1. **Isolate each subscriber with its own queue or consumer group:** Use a
    topic-to-queue fan-out (or partitioned log with independent consumer groups)
    so each subscriber reads at its own pace without blocking peers.

    2. **Enforce per-subscription timeouts, exponential backoff, and DLQs:**
    Give FraudAudit bounded retry attempts and a dedicated Dead Letter Queue so
    failing events are quarantined rather than stalling its own backlog
    indefinitely.

    3. **Scale slow subscribers independently:** Allow FraudAudit to run a
    larger worker pool or batch-process audits asynchronously while
    WarehouseFulfillment maintains low-latency delivery.
---

## Beginner

**Publish/subscribe (pub/sub)** is a messaging pattern where **publishers** send events to a named **topic** without knowing which services will read them, and **subscribers** register interest in that topic to receive copies of those events. Unlike a single work queue where one worker consumes each message, pub/sub enables **fan-out**: one event can notify many independent systems at once.

**Analogy:** Think of a radio broadcast. A station (the publisher) transmits a program on a frequency (the topic) without knowing how many cars or homes are tuned in. Every radio tuned to that frequency (the subscribers) hears the same broadcast independently, and turning off one radio does not stop anyone else from listening.

```mermaid
flowchart LR
  Pub["Order Service (Publisher)"] --> Topic["Topic: OrderCompleted"]
  Topic --> SubA["Analytics Subscription"]
  Topic --> SubB["Email Subscription"]
  Topic --> SubC["Loyalty Subscription"]
  SubA --> W1["Analytics Workers"]
  SubB --> W2["Email Workers"]
  SubC --> W3["Loyalty Workers"]
```

### When to use pub/sub
- **Broadcasting domain events:** Notify billing, search indexing, notifications, and analytics whenever a key business event occurs.
- **Extensibility:** Add new downstream consumers later without modifying or redeploying the publishing service.
- **Real-time fan-out:** Distribute live updates (chat rooms, price tickers, sports scores) to many listeners.

### When not to use pub/sub
- **Single-owner task execution:** If an action should happen exactly once by one worker (such as charging a card), a point-to-point message queue is clearer and safer.
- **Strict request-response workflows:** When the caller needs an immediate answer or validation error before proceeding, use synchronous RPC/HTTP.

## Intermediate

Pub/sub trades **simpler point-to-point coordination** for **loose coupling and multi-consumer fan-out**. At scale, production pub/sub architectures separate **topic fan-out** from **worker competition** and isolate slow subscribers.

### Trade-offs and failure modes
- **Push vs. pull delivery:** Push subscriptions deliver events via HTTP webhooks to subscribers, which is simple for serverless endpoints but requires careful rate limiting and backpressure so bursts do not overwhelm receivers. Pull subscriptions let consumers fetch batches at their own pace, naturally applying backpressure.
- **Slow-subscriber isolation:** Each subscriber must have an independent cursor or dedicated queue. If subscribers share a delivery loop or buffer, one slow or failing consumer blocks healthy subscribers.
- **Fan-out amplification and cost:** Publishing one event to 20 subscribers multiplies storage, network egress, and broker CPU by 20. Attribute-based filtering at the broker reduces wasted deliveries when subscribers only care about a subset of events.
- **Schema drift:** Because publishers do not control subscriber deploy schedules, breaking payload changes can crash older consumers. Backward-compatible schema evolution and schema registries are essential.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Subscription ack deadline | `10s–600s` | Controls how long a subscriber has before redelivery |
| Max delivery attempts | `5–10` | Routes persistently failing events to a per-subscription DLQ |
| Filter expressions | Attribute match rules | Drops irrelevant events at the broker before delivery |
| Retention / replay window | `1–7` days | Allows new or recovering subscribers to replay missed events |

### Common mistakes
- **Sharing one consumer group across different services:** Two different services sharing the same subscription name will steal messages from each other instead of each receiving every event.
- **Publishing fat, mutable database rows without versioning:** Downstream services break when columns are renamed; publish explicit, versioned event contracts instead.
- **Ignoring per-subscription lag:** Topic publish rate can look normal while one subscriber's backlog grows silently until retention expires and data is lost.
