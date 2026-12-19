---
slug: distributed-transactions
number: 18
title: Distributed Transactions
track: messaging
summary: >-
  A distributed transaction coordinates state changes that span independently
  managed systems.
prerequisites:
  - idempotency
  - message-queues
related:
  - saga-pattern
  - eventual-consistency
  - leader-election
quiz:
  beginner:
    - question: >-
        What makes a distributed transaction fundamentally harder than a
        single-database ACID transaction?
      options:
        - Single databases do not support SQL
        - Distributed transactions cannot use primary keys
        - >-
          Multiple independent nodes can fail or partition mid-operation, with
          no shared memory or single commit point
        - Network cables only carry one byte at a time
      answer: 2
      explanation: >-
        When state spans separate databases or services, network partitions and
        partial crashes mean one participant can succeed while another fails.
    - question: 'In Two-Phase Commit (2PC), what are the two phases?'
      options:
        - Read and Write
        - Publish and Subscribe
        - Encrypt and Decrypt
        - Prepare (voting) and Commit/Abort
      answer: 3
      explanation: >-
        In Phase 1 (Prepare), the coordinator asks all participants to lock
        resources and vote whether they can commit; in Phase 2, it tells them
        all to commit or abort.
    - question: >-
        Why do most high-scale microservices avoid Two-Phase Commit across
        service boundaries?
      options:
        - >-
          2PC holds locks across network round-trips and blocks if the
          coordinator crashes after Prepare
        - 2PC requires every service to be written in Java
        - 2PC only works on mobile browsers
        - 2PC deletes indexes on every commit
      answer: 0
      explanation: >-
        Holding locks across network calls hurts throughput and availability; if
        the coordinator crashes during Phase 2, participants remain stuck
        holding locks until it recovers.
  intermediate:
    - question: >-
        During Two-Phase Commit, when is a participant in an 'in-doubt'
        (blocking) state?
      options:
        - Before the transaction begins
        - >-
          After it votes 'Yes' in the Prepare phase, if the coordinator crashes
          before sending Commit or Abort
        - Immediately after rolling back locally
        - Whenever a read-only query runs
      answer: 1
      explanation: >-
        Once a participant votes 'Yes', it has promised to either commit or
        abort and cannot unilaterally release its locks until it hears the
        coordinator's final decision.
    - question: >-
        How do distributed databases like Spanner or CockroachDB make
        distributed transactions practical within a single database cluster?
      options:
        - By disabling durability on disk
        - By running all queries on a single CPU thread
        - >-
          By combining 2PC with replicated Raft/Paxos consensus groups so the
          coordinator and participants are fault-tolerant
        - By ignoring network partitions
      answer: 2
      explanation: >-
        Replicating both the transaction coordinator record and participant
        shards via Raft/Paxos eliminates the single-point-of-failure blocking
        problem of classic single-node 2PC.
    - question: >-
        When coordinating across independent third-party APIs (e.g., Stripe +
        Inventory + Shipping) that do not support 2PC, which pattern is
        typically used instead?
      options:
        - XA distributed locks
        - Single-node SQLite locking
        - Disabling TLS
        - The Saga pattern with idempotent steps and compensating actions
      answer: 3
      explanation: >-
        External APIs and microservices rarely expose XA/2PC interfaces; sagas
        break the workflow into local transactions with compensating actions if
        a later step fails.
scenario:
  prompt: >
    A legacy billing system uses XA Two-Phase Commit (2PC) across an Orders
    PostgreSQL database and a Billing Oracle database.

    During a brief network maintenance window, the transaction coordinator pod
    crashes right after both databases vote "Yes" in the Prepare phase, and
    takes 4 minutes to restart.

    During those 4 minutes, checkout requests pile up and time out, even for
    unrelated customers.


    Explain why the entire checkout flow stalled and what architectural
    alternatives you would consider.
  hints:
    - >-
      Think about what locks the Orders and Billing databases hold after voting
      'Yes' in Phase 1.
    - >-
      Consider how sagas or replicated coordinators avoid single-coordinator
      blocking.
  answer: >
    - **Blocking in-doubt transactions:** After voting "Yes" in the Prepare
    phase, both databases durably hold row locks on the prepared records.
    Because the coordinator crashed before sending Commit/Abort, neither
    database can release those locks until the coordinator recovers, causing
    lock contention and cascading timeouts for other requests.


    **Alternatives to consider**

    1. **Replace cross-service 2PC with a Saga + Transactional Outbox:** Commit
    the order locally in Orders DB, emit an event via an outbox, and have
    Billing process asynchronously with idempotency and compensating actions on
    failure.

    2. **Consolidate tightly coupled tables:** If Orders and Billing truly
    require atomic ACID commits on every write and belong to the same bounded
    context, co-locating them in one database removes the distributed
    transaction entirely.

    3. **If 2PC is unavoidable, replicate the coordinator:** Persist coordinator
    state in a consensus-replicated log and set aggressive
    lock/prepared-transaction timeouts with alerting.
---

## Beginner

A **distributed transaction** coordinates a set of state changes across two or more independent databases, services, or message brokers so that either all changes succeed together or none take effect. While a single database gives you ACID transactions out of the box, spanning separate machines means partial failures—where Machine A commits and Machine B crashes—are always possible.

**Analogy:** Imagine transferring a house deed and a bank wire between two people in different cities. If the buyer wires money first and the seller refuses to sign, the buyer is stuck. Classic **Two-Phase Commit (2PC)** acts like an escrow agent: first asking both sides "Are you ready and locked in?" (**Prepare**), and only after both say "Yes" telling them both "Finalize now" (**Commit**).

```mermaid
sequenceDiagram
  participant C as Coordinator
  participant A as Orders DB
  participant B as Billing DB
  C->>A: Prepare
  C->>B: Prepare
  A-->>C: Vote Yes (locks held)
  B-->>C: Vote Yes (locks held)
  C->>A: Commit
  C->>B: Commit
```

### When to use distributed transactions (2PC)
- **Within a single distributed SQL database:** Modern NewSQL databases coordinate transactions across shards internally using consensus-backed 2PC.
- **Strict financial/ledger invariants inside controlled infrastructure:** When eventual consistency is unacceptable and all participants support XA/2PC over fast, reliable networks.

### When not to use distributed transactions
- **Across microservices or third-party APIs:** External services (payment gateways, email providers) do not participate in 2PC, and holding locks across WAN calls destroys availability.
- **High-throughput user-facing paths:** Cross-node lock contention and coordinator round-trips severely limit concurrency.

## Intermediate

Distributed transactions trade **throughput and availability during partitions** for **strong cross-system atomicity**. Understanding classic **Two-Phase Commit (2PC)** and why modern architectures often prefer **sagas** or **outbox messaging** is essential for resilient system design.

### Trade-offs and failure modes
- **2PC blocking problem:** 2PC is a blocking protocol. If a participant votes "Yes" in Phase 1 and the coordinator crashes before Phase 2, the participant cannot safely commit or abort—it must hold locks in an "in-doubt" state until the coordinator recovers.
- **Tail-latency amplification:** Every 2PC transaction pays at least two synchronous network round-trips across all participants, plus disk `fsync` on both Prepare and Commit logs. Latency is bounded by the slowest participant.
- **Three-Phase Commit (3PC) limitations:** 3PC adds a "Pre-Commit" phase to avoid blocking on coordinator crashes, but still fails under network partitions (where split-brain participants can make conflicting decisions) and adds extra latency, so it is rarely used in practice.
- **Consensus-backed 2PC vs. Sagas:** Distributed databases (like Spanner or CockroachDB) solve 2PC's single-coordinator risk by replicating both coordinator state and participant shards with Paxos/Raft. Across independent microservices, teams instead use the **Saga pattern**, trading immediate isolation for high availability and eventual consistency.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Prepare / lock timeout | `1s–10s` | Prevents stalled participants from holding locks indefinitely |
| Coordinator log sync | `fsync` per phase | Ensures coordinator recovery knows whether to commit or abort |
| Max concurrent txns | Bounded by pool size | Limits lock contention across distributed shards |
| Saga compensation timeout | `5s–30s` (with retries) | Bounds recovery time when a distributed workflow must roll back |

### Common mistakes
- **Using 2PC across independent microservices:** Creates tight runtime coupling where one slow service stalls locks in every other service.
- **Assuming 2PC protects against application bugs:** 2PC ensures atomic commit, not idempotency—retrying an aborted or timed-out transaction from a client still requires idempotency keys.
- **Splitting one bounded context across two databases prematurely:** Keeping tightly coupled tables in a single database avoids distributed transactions altogether.
