---
slug: event-driven-architecture
number: 17
title: Event-Driven Architecture
track: messaging
summary: >-
  Event-driven services react to domain facts such as OrderCreated rather than
  relying only on synchronous calls.
prerequisites:
  - message-queues
  - pub-sub
related:
  - saga-pattern
  - eventual-consistency
  - schema-versioning
quiz:
  beginner:
    - question: 'In event-driven architecture, what does an event represent?'
      options:
        - An immutable fact that something significant happened in the domain
        - A command telling a specific service to run an internal SQL query
        - A temporary HTTP session cookie
        - A synchronous lock held across multiple microservices
      answer: 0
      explanation: >-
        Events record past-tense domain facts (such as OrderCreated or
        PaymentCaptured) that any interested service can react to independently.
    - question: >-
        What is a key advantage of event-driven communication over long chains
        of synchronous HTTP calls?
      options:
        - It eliminates eventual consistency completely
        - >-
          It reduces cascading failures because producers do not block waiting
          on downstream services
        - It removes the need for monitoring or tracing
        - It guarantees zero network latency
      answer: 1
      explanation: >-
        Because services emit events asynchronously instead of blocking on every
        downstream hop, a slowdown in Analytics or Email does not break
        checkout.
    - question: >-
        Which challenge becomes more prominent when moving from synchronous
        calls to event-driven architecture?
      options:
        - Complete loss of audit trails
        - Inability to scale consumers horizontally
        - Debugging and tracing flows across asynchronous boundaries
        - Inability to use JSON payloads
      answer: 2
      explanation: >-
        Without a single call stack, understanding end-to-end behavior requires
        correlation IDs, distributed tracing, and clear event schemas.
  intermediate:
    - question: >-
        What problem does the Transactional Outbox pattern solve in event-driven
        services?
      options:
        - It compresses event payloads by 90%
        - It automatically deletes old database backups
        - It converts pub/sub topics into synchronous REST APIs
        - >-
          It prevents dual-write inconsistency between committing a database
          change and publishing an event
      answer: 3
      explanation: >-
        Writing the domain state and an outbox event row in the same local ACID
        transaction—then asynchronously relaying the outbox to the
        broker—prevents committing DB state without emitting the event (or vice
        versa).
    - question: >-
        What is the difference between event notification and event-carried
        state transfer?
      options:
        - >-
          Event notification carries only a minimal ID/fact, while event-carried
          state transfer includes enough data for consumers to act without
          calling back
        - >-
          Event notification is synchronous, while event-carried state transfer
          uses UDP
        - Event-carried state transfer forbids schema versioning
        - There is no difference; both terms mean the same thing
      answer: 0
      explanation: >-
        Thin notification events keep payloads small but can cause callback
        storms to the producer API; event-carried state transfer trades larger
        messages for consumer autonomy.
    - question: Why must consumers in an event-driven system handle out-of-order events?
      options:
        - Brokers intentionally shuffle all events for security
        - >-
          Retries, multi-partition topics, and network delays can cause an
          OrderCancelled event to arrive before OrderCreated
        - Databases cannot store timestamps
        - HTTP/2 forbids ordered delivery
      answer: 1
      explanation: >-
        Across partitions or retries, events can arrive out of order; consumers
        use version numbers, timestamps, or state-machine guards to ignore stale
        events or buffer until prerequisites arrive.
scenario:
  prompt: >
    Your User Service updates a user's email in PostgreSQL and then immediately
    calls `kafka.publish("UserEmailChanged", ...)`.

    Roughly 0.5% of the time, the database commit succeeds, but the Kafka
    publish fails due to a brief broker timeout—leaving Search Index and Billing
    permanently out of sync with the database.

    On other occasions, the publish succeeds before a rolled-back transaction,
    emitting phantom events.


    Identify this failure mode and explain how to fix it reliably without
    distributed 2PC.
  hints:
    - >-
      Publishing to a message broker and committing to a database are two
      separate systems—this is the dual-write problem.
    - >-
      Think about how you can record the event inside the same local database
      transaction.
  answer: >
    - **Dual-write inconsistency:** Writing to PostgreSQL and publishing to
    Kafka are separate network operations that cannot share an atomic commit
    without heavy 2PC. Either can succeed while the other fails, causing lost
    events or phantom events.


    **Fix: Transactional Outbox pattern**

    1. **Write state + event atomically:** Inside the same PostgreSQL
    transaction that updates the user's email, insert a row into an
    `outbox_events` table with `event_id`, `aggregate_id`, `event_type`, and
    `payload`.

    2. **Relay asynchronously:** Run a background poller or Change Data Capture
    (CDC) connector (e.g., Debezium reading the WAL) to publish committed outbox
    rows to Kafka and mark them published.

    3. **Make consumers idempotent:** Because the outbox relay uses
    at-least-once delivery, include `event_id` so Search Index and Billing
    deduplicate any redelivered events.
---

## Beginner

**Event-driven architecture (EDA)** is a design style in which services communicate by producing and reacting to **events**—immutable records of facts that have already happened, such as `OrderCreated`, `PaymentSettled`, or `InventoryReserved`. Instead of Service A commanding Service B synchronously for every step, Service A emits a fact and lets interested services react asynchronously.

**Analogy:** Consider an airport departure board. When a flight's gate changes, operations posts one update (`GateChanged`) to the board. Baggage handlers, catering trucks, gate agents, and passengers' mobile apps all observe that update and adjust their own work without the tower phoning each person individually.

```mermaid
flowchart LR
  Checkout["Checkout Service"] -- "OrderCreated" --> Bus["Event Bus / Broker"]
  Bus --> Inv["Inventory Service"]
  Bus --> Pay["Billing Service"]
  Bus --> Notif["Notification Service"]
  Inv -- "InventoryReserved" --> Bus
```

### When to use event-driven architecture
- **Decoupled business workflows:** Multiple independent domains need to react to the same business milestone without creating brittle synchronous dependency chains.
- **Auditability and derived views:** Rebuilding search indexes, analytics pipelines, or materialized read models from a stream of domain facts.
- **High availability:** Core user paths stay fast and available even when non-critical downstream consumers are temporarily degraded.

### When not to use event-driven architecture
- **Simple CRUD or tightly coupled steps:** If a single service owns all the data and needs immediate consistency, a local database transaction is vastly simpler.
- **Immediate user validation:** Checking password validity or inventory availability before confirming a user action still benefits from synchronous reads or reservations.

## Intermediate

Event-driven architecture trades **simple linear control flow** for **loose coupling, resilience, and independent scalability**. Moving to events introduces subtle distributed-systems challenges around consistency, ordering, and observability.

### Trade-offs and failure modes
- **Dual-write problem:** Updating a database and publishing an event to a broker in two separate calls is not atomic. If the DB commits and the broker call fails (or the DB rolls back after publishing), state diverges permanently. The **Transactional Outbox** pattern solves this by writing the event to an outbox table in the same local ACID transaction and relaying it asynchronously.
- **Eventual consistency:** Consumers see state updates milliseconds to seconds after the producer commits. UIs and APIs must account for stale reads (e.g., showing a "processing" state or reading from the authoritative write store immediately after a mutation).
- **Thin notifications vs. event-carried state transfer:** Emitting only `{ orderId }` keeps events small and avoids stale data, but forces every consumer to call back to the producer API—creating a thundering herd. Including relevant snapshot fields avoids callbacks but requires careful schema evolution.
- **Out-of-order and duplicate events:** Retries and partitioned streams can deliver events out of order or more than once. Consumers must be idempotent and use sequence numbers or timestamps to ignore stale updates.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Outbox poll / CDC lag | `50ms–1s` | Bounds how quickly committed DB writes become published events |
| Partition key | `entity_id` or `tenant_id` | Preserves per-entity ordering while scaling across partitions |
| Event retention | `7–30` days (or compacted) | Supports replay, debugging, and rebuilding downstream projections |
| Schema compatibility | `BACKWARD` or `FULL` | Lets producers and consumers deploy independently without breaking |

### Common mistakes
- **Distributed monolith via "event-driven RPC":** Naming events like commands (`SendEmailNow`) and expecting synchronous side effects couples services just as tightly as REST, with worse latency.
- **Missing correlation IDs:** Without propagating a `trace_id` and `correlation_id` in event headers, debugging a multi-service flow across logs is nearly impossible.
- **No schema governance:** Changing field types or deleting fields in-place silently breaks downstream consumers.
