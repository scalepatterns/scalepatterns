---
slug: event-sourcing-and-cqrs
number: 386
title: Event Sourcing & CQRS
track: messaging
summary: >-
  Separating write models from read projections (CQRS) and storing state as an
  append-only sequence of immutable domain events (Event Sourcing).
prerequisites:
  - message-queues
  - event-driven-architecture
related:
  - event-driven-architecture
  - saga-pattern
  - read-replicas
quiz:
  beginner:
    - question: What is the core idea of CQRS (Command Query Responsibility Segregation)?
      options:
        - >-
          Using separate models and optimization paths for state-changing writes
          (Commands) and read queries (Queries)
        - Putting all SQL queries inside CSS
        - Deleting all read replicas
        - Disabling primary keys on databases
      answer: 0
      explanation: >-
        CQRS lets writes optimize for strict validation and invariants while
        reads query denormalized, fast materialized views or search indexes.
    - question: >-
        How does Event Sourcing store the current state of an order or bank
        account?
      options:
        - By overwriting one mutable row with no history
        - >-
          By appending immutable domain events (e.g., AccountOpened,
          FundsDeposited) to an ordered event log and deriving state by
          replaying them
        - By caching state only in browser cookies
        - By deleting every record after 60 seconds
      answer: 1
      explanation: >-
        An append-only event log preserves complete audit history and enables
        building new read projections retroactively by replaying events.
    - question: >-
        Can you use CQRS without Event Sourcing?
      options:
        - No, they are legally inseparable
        - Only in Erlang
        - >-
          Yes—many systems write to a standard relational OLTP database and sync
          projections to Elasticsearch or read-optimized tables via CDC
        - Only when latency exceeds 10 seconds
      answer: 2
      explanation: >-
        CQRS is simply separating write and read models; Event Sourcing is one
        possible way to store the write side.
  intermediate:
    - question: >-
        Why do event-sourced systems save periodic 'snapshots' for long-lived
        entities?
      options:
        - >-
          So loading current state does not require replaying millions of
          historical events from day zero on every command
        - To compress PNG images
        - To bypass idempotency checks
        - To turn asynchronous projections synchronous
      answer: 0
      explanation: >-
        Replaying only events after the latest snapshot keeps command-load
        latency bounded even after years of history.
    - question: >-
        What consistency model do CQRS read projections almost always exhibit
        relative to writes?
      options:
        - Zero-lag global linearizability
        - Read-only immutability
        - Strict two-phase commit on every search query
        - >-
          Eventual consistency: a write commits before async projection workers
          finish updating the read views
      answer: 3
      explanation: >-
        UI flows that "read your own writes" immediately after a command must
        account for projection lag (e.g., optimistic UI, version tokens, or
        reading write-side state briefly).
    - question: >-
        What makes evolving event schemas tricky in a multi-year Event-Sourced
        system?
      options:
        - Append-only logs delete old events automatically
        - Events cannot store timestamps
        - >-
          Old v1 events remain forever in the log, requiring upcasters or
          backward-compatible event deserializers during replays
        - JSON cannot represent arrays
      answer: 2
      explanation: >-
        You cannot easily rewrite millions of immutable historical events in
        place, so consumers must version and upcast older event shapes cleanly.
scenario:
  prompt: >
    Your e-commerce platform runs complex customer search, seller analytics, and
    order timelines directly via 8-table `JOIN`s against the checkout Postgres
    primary. Checkout writes are slowing down during flash sales, and compliance
    now demands an immutable audit trail of every inventory and price change.


    Explain whether to apply CQRS alone, Event Sourcing + CQRS, or read
    replicas, and address read-your-own-writes consistency after checkout.
  hints:
    - >-
      Separate the write-side transactional model from read-optimized search/UI
      projections via CDC/outbox events.
    - >-
      Evaluate whether immutable audit requirements justify full Event Sourcing
      or an explicit audit/outbox table alongside standard OLTP state.
  answer: >
    1. **Apply CQRS + Outbox/CDC first:** Keep checkout writes on a clean,
    normalized Postgres write schema (plus an immutable `audit_events` / outbox
    table), and stream changes asynchronously via Kafka/Debezium into
    denormalized read projections (Elasticsearch for search, read-optimized
    tables for timelines/analytics).

    2. **Reserve full Event Sourcing selectively:** Only adopt full event-replay
    state reconstruction for the ledger/inventory domain if point-in-time state
    rebuilds and replayability outweigh schema-upcasting complexity.

    3. **Handle read-your-own-writes:** Return the created `order_id` and
    `event_version` from the write command so the confirmation page either
    renders the write response directly or waits briefly until the read
    projection catches up to `event_version`.
tradeoff:
  constraint: >-
    A single normalized database model struggles to satisfy high-throughput
    transactional writes, complex multi-view search/analytics reads, and full
    historical auditability simultaneously.
  decision: >-
    Separate write commands from denormalized read projections (CQRS), and
    optionally persist state as an immutable append-only event log (Event
    Sourcing) with periodic snapshots.
  tradeoffAccepted: >-
    Eventual consistency lag on read views, operational complexity of projection
    workers and replay pipelines, and long-term event-schema upcasting burden.
  flipCondition: >-
    For standard CRUD apps where a primary DB + read replica + indexes handle
    queries comfortably, CQRS and Event Sourcing add unnecessary complexity.
---

## Beginner

Most applications start with one database table serving both writes (`UPDATE orders`) and reads (`SELECT ... JOIN ...`). At scale, those two needs pull in opposite directions: writes want normalized, lock-free invariants, while reads want pre-joined, search-indexed views. **CQRS** splits them apart, and **Event Sourcing** takes writes one step further by recording *every change as an immutable fact*.

**Analogy:** A bank checking account is **Event Sourced**: the bank does not just overwrite your balance number and erase history—it stores an append-only ledger of deposits and withdrawals, and your statement/balance view (**CQRS read projection**) is derived from that ledger.

```mermaid
flowchart LR
  Cmd["Write Command (PlaceOrder)"] --> WriteModel["Write Store / Event Log (Append-Only)"]
  WriteModel --> Bus["Outbox / Event Stream"]
  Bus --> ProjA["Read Projection A (Order Summary DB)"]
  Bus --> ProjB["Read Projection B (Search Index)"]
  Query["Read Query"] --> ProjA
```

### CQRS vs. Event Sourcing in plain terms
- **CQRS:** Separate the write model from the read model (even if writes still use regular SQL rows + CDC/Outbox).
- **Event Sourcing:** Store state as a sequence of immutable domain events (`OrderPlaced`, `ItemShipped`) instead of overwriting rows in place.

## Intermediate

### When Each Pattern Pays Off

| Architecture | Complexity | Best Fit |
| :--- | :--- | :--- |
| **Standard CRUD + Replicas** | Low | 80% of apps where SQL indexes + read replicas keep queries fast |
| **CQRS (SQL Write + Async Read Views)** | Medium | Heavy search/dashboard read patterns hurting OLTP write paths |
| **Event Sourcing + CQRS** | High | Financial ledgers, audit-heavy domains, workflows needing exact time-travel or new retroactive projections |

### Production pitfalls to guard against
1. **Eventual consistency surprises:** A user clicks "Save" and refreshes immediately before the async projection catches up. Fix with optimistic UI, returning updated payloads from commands, or version-token polling.
2. **Unbounded event replay:** Snapshot entity state every `N` events (e.g., 100 events) so reads/commands never replay 10 years of history.
3. **Immutable schema lock-in:** Historical events stay in the log forever—use additive fields and versioned upcasters when schemas evolve.
4. **Dual-write inconsistency on publish:** Never commit to your write DB and publish to Kafka in two separate non-atomic calls; use a transactional outbox table or CDC tailing the write-ahead log so projections never miss or invent events.
5. **Non-idempotent projection workers:** At-least-once event delivery means projection consumers must store `last_processed_sequence` or deduplicate by `event_id` so replays never double-increment counters.
