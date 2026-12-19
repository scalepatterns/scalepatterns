---
slug: saga-pattern
number: 19
title: Saga Pattern
track: messaging
summary: >-
  A saga models a long-running business transaction as local transactions with
  compensating steps.
prerequisites:
  - idempotency
  - distributed-transactions
related:
  - event-driven-architecture
  - message-queues
  - dead-letter-queues
quiz:
  beginner:
    - question: >-
        How does a saga undo earlier steps if a later step in a multi-service
        workflow fails?
      options:
        - >-
          By executing compensating transactions that semantically reverse the
          earlier local commits
        - By holding a global SQL lock across all services until the end
        - By rebooting all participating servers
        - By deleting the production database
      answer: 0
      explanation: >-
        Because each step commits locally, a saga cannot use a database
        rollback; instead, it runs compensating actions (such as refunding a
        charge or releasing reserved inventory) to undo prior effects.
    - question: What are the two main ways to coordinate a saga?
      options:
        - Polling and Caching
        - >-
          Choreography (event-driven reactions) and Orchestration (central
          coordinator)
        - Sharding and Replication
        - Blue-green and Canary
      answer: 1
      explanation: >-
        Choreography lets services react to each other's events without a
        central controller, while orchestration uses a dedicated saga
        orchestrator to command each step and compensation.
    - question: Why does a saga lack the 'Isolation' property of ACID transactions?
      options:
        - Sagas do not use primary keys
        - Sagas only run in single-threaded scripts
        - >-
          Intermediate local commits are visible to other concurrent requests
          before the entire saga finishes
        - Sagas forbid database indexes
      answer: 2
      explanation: >-
        Because each step commits its local database transaction immediately,
        other users can observe intermediate states (like temporarily reserved
        inventory) while the saga is still in flight.
  intermediate:
    - question: 'In a saga, what is a ''pivot transaction''?'
      options:
        - A step that always fails and triggers compensation
        - A load balancer health check
        - A database migration that rotates columns
        - >-
          The point of no return: if it succeeds, the saga will complete
          forward; if it fails, prior steps compensate
      answer: 3
      explanation: >-
        Steps before the pivot are compensatable; once the pivot transaction
        (such as capturing payment) succeeds, remaining steps (like scheduling
        shipping) are retried until completion.
    - question: >-
        When is an orchestrated saga generally preferred over a choreographed
        saga?
      options:
        - >-
          When workflows have 4+ steps, complex branching, timeouts, or need
          clear visibility into saga state
        - When there are only 2 services and zero branching logic
        - When you want to avoid tracking any state
        - >-
          When you want every service to subscribe to every other service's
          events
      answer: 0
      explanation: >-
        Choreography becomes hard to trace and prone to cyclic dependencies as
        steps grow; an orchestrator centralizes state transitions, timeouts, and
        compensation ordering.
    - question: Why must compensating actions in a saga be idempotent and retriable?
      options:
        - Compensations are never actually executed
        - >-
          Network failures can happen during rollback, so compensations must be
          retried until they succeed without double-undoing
        - Compensations bypass authentication
        - Brokers convert compensations into HTTP GET requests
      answer: 1
      explanation: >-
        A saga cannot abandon compensation halfway through; if a refund or
        release-inventory call times out, retrying it safely requires
        idempotency.
scenario:
  prompt: >
    Your travel booking workflow runs a 3-step saga:

    1. Reserve Flight (Service A)

    2. Reserve Hotel (Service B)

    3. Charge Credit Card (Service C)


    Recently, Service C declined a card due to insufficient funds. The
    orchestrator triggered `CancelHotel` and `CancelFlight`, but `CancelHotel`
    timed out due to a brief network blip and was never retried.

    The customer was not charged, yet the hotel room remained permanently
    booked.

    Additionally, while a saga is in progress, a concurrent user occasionally
    sees a seat marked "booked" that disappears 2 seconds later.


    Explain how to fix the stuck compensation and how to handle the isolation
    visibility issue.
  hints:
    - >-
      Compensating steps are local transactions too—they can fail transiently
      and must be retried.
    - >-
      Think about semantic locking (e.g., `PENDING` status) to manage
      intermediate visibility.
  answer: >
    - **Unretried compensation:** Compensating actions cannot be
    fire-and-forget. Because `CancelHotel` is a backward-recovery step, the
    orchestrator must persist saga state and retry `CancelHotel` with
    exponential backoff (and route to a DLQ/alert if exhausted) until it
    succeeds. Make `CancelHotel` idempotent using the `booking_id`.

    - **Lack of isolation (dirty reads):** Sagas commit locally at each step,
    exposing intermediate states. Use **semantic locking**: mark the flight seat
    and hotel room as `PENDING_BOOKING` (with a TTL) during Step 1–2, and
    transition to `CONFIRMED` only after payment succeeds—or `RELEASED` on
    compensation. That way concurrent queries know the reservation is tentative.
---

## Beginner

The **Saga pattern** manages a multi-service business workflow as a sequence of **local transactions** rather than one giant distributed lock. Each service updates its own database and emits an event or replies to a coordinator to trigger the next step. If a step fails, the saga runs **compensating transactions** in reverse order to undo the work committed by earlier steps.

**Analogy:** Booking a vacation involves reserving a flight, a hotel, and a rental car with three separate companies. They do not lock all their systems together in one global transaction. Instead, you book each one individually; if the rental car is sold out at the end, you call the hotel and airline to cancel your earlier bookings (compensating actions).

```mermaid
flowchart TD
  S1["1. Reserve Flight"] --> S2["2. Reserve Hotel"]
  S2 --> S3{"3. Charge Card"}
  S3 -- "Success" --> Done["Booking Confirmed"]
  S3 -- "Declined" --> C2["Compensate: Cancel Hotel"]
  C2 --> C1["Compensate: Cancel Flight"]
  C1 --> Failed["Booking Failed"]
```

### When to use the Saga pattern
- **Cross-service workflows:** Checkout, travel booking, or loan origination spanning independent microservices or external APIs.
- **Long-running processes:** Workflows that take seconds, minutes, or human approval steps where holding database locks is impossible.

### When not to use the Saga pattern
- **Single-database operations:** If all tables live in one database, a standard ACID transaction is far simpler and provides full isolation.
- **Strict isolation requirements:** If concurrent users must never see intermediate pending states and semantic locking is impractical.

## Intermediate

Sagas trade **ACID isolation** for **high availability and loose service coupling** (often summarized as **ACD**: Atomicity via compensation, Consistency eventually, Durability per local commit).

### Trade-offs and failure modes
- **Choreography vs. Orchestration:**
  - *Choreography:* Each service listens for events and emits its own (`OrderCreated` -> `PaymentCharged` -> `InventoryReserved`). Great for 2–3 steps, but becomes difficult to trace and debug as branching grows.
  - *Orchestration:* A central state machine (orchestrator) commands each participant and tracks saga state durably. Easier to reason about timeouts, retries, and compensation order, though the orchestrator itself must be highly available.
- **No isolation (anomalies):** Because Step 1 commits before Step 3 finishes, concurrent transactions can read uncommitted saga state (dirty reads) or overwrite it (lost updates). Mitigate this with **semantic locks** (e.g., `PENDING` status flags), **commutative updates** (credit/debit deltas instead of absolute overwrites), or **pessimistic view ordering** (doing risky checks like fraud/payment before reserving scarce inventory).
- **Backward vs. forward recovery:** Steps before the **pivot transaction** (e.g., payment capture) must be **compensatable**. Steps after the pivot must be **retriable** until they succeed, because you cannot easily "un-ship" a package.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Step timeout | `2s–30s` | Triggers retry or compensation if a participant hangs |
| Compensation max retries | `5–20` (with backoff) | Ensures backward recovery completes despite transient blips |
| Semantic lock TTL | `5–15` minutes | Auto-expires abandoned `PENDING` reservations if a saga stalls |
| Outbox / state persistence | Durable DB per step | Lets orchestrators resume after a crash without losing progress |

### Common mistakes
- **Forgetting that compensations can fail:** Treating compensation as best-effort leaves orphaned charges or reservations; compensations must be idempotent and retried until acknowledged.
- **Executing non-compensatable actions too early:** Sending a physical shipment or irreversible email before payment succeeds forces messy manual recovery.
- **Skipping idempotency keys:** Orchestrator retries after timeouts will double-charge or double-cancel unless every participant deduplicates by `(saga_id, step)`.
