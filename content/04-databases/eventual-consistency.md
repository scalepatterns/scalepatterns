---
slug: eventual-consistency
number: 35
title: Eventual Consistency
track: databases
summary: >-
  Eventual consistency guarantees that replicas converge if updates stop and
  communication recovers, without requiring immediate freshness.
prerequisites:
  - replication
  - cap-theorem
related:
  - read-replicas
  - cache-invalidation
  - distributed-transactions
quiz:
  beginner:
    - question: What does 'eventual consistency' guarantee?
      options:
        - >-
          If new updates stop, all replicas will eventually converge to the same
          value
        - Every read immediately sees the most recent write globally
        - Data is only saved to disk once a day
        - Writes never fail or conflict
      answer: 0
      explanation: >-
        Eventual consistency allows temporary staleness or divergence across
        replicas in exchange for low latency and high availability, promising
        convergence once updates propagate.
    - question: Why do many large-scale systems accept eventual consistency for reads?
      options:
        - It eliminates the need for network cables
        - >-
          Replicas can serve reads locally in milliseconds without waiting for
          global cross-region coordination
        - It guarantees zero replication lag
        - SQL databases cannot support strong consistency
      answer: 1
      explanation: >-
        Avoiding synchronous cross-node or cross-region coordination keeps read
        and write latency low and availability high.
    - question: Which user-facing symptom is a classic sign of eventual consistency?
      options:
        - A TLS certificate expiration
        - A syntax error in a SQL query
        - >-
          A user posts a comment, refreshes the page, and briefly doesn't see
          their own comment until a second refresh
        - A primary key constraint violation
      answer: 2
      explanation: >-
        Reading from a replica or cache that hasn't yet received the latest
        update causes temporary stale reads.
  intermediate:
    - question: >-
        What is the danger of using wall-clock Last-Write-Wins (LWW) to resolve
        concurrent updates in an eventually consistent store?
      options:
        - LWW blocks all reads during network partitions
        - LWW requires two-phase commit on every read
        - LWW only works for integer columns
        - >-
          Clock skew (NTP drift) between nodes can cause an older write to
          overwrite a newer write, silently losing data
      answer: 3
      explanation: >-
        If Node B's clock is 200 ms ahead of Node A's clock, Node B's older
        timestamp beats Node A's genuinely newer write, dropping updates
        silently.
    - question: >-
        Which consistency model ensures that once a client reads value v2, a
        subsequent read will never go backward and return v1?
      options:
        - Monotonic reads
        - Eventual consistency alone
        - Dirty reads
        - Random quorum
      answer: 0
      explanation: >-
        Monotonic reads prevent time-traveling UI glitches (e.g., hitting an
        up-to-date replica first and a lagging replica on the next request),
        often implemented by sticky routing per user session.
    - question: >-
        How do CRDTs (Conflict-free Replicated Data Types) help eventually
        consistent systems?
      options:
        - They lock all nodes globally before every write
        - >-
          They use mathematical merge rules (commutative, associative,
          idempotent) so replicas converge deterministically without
          coordination
        - They convert asynchronous replication into synchronous 2PC
        - They delete conflicting rows automatically
      answer: 1
      explanation: >-
        CRDTs (like grow-only counters, PN-counters, or OR-Sets) allow any
        replica to accept updates independently and merge states in any order to
        reach the exact same result.
scenario:
  prompt: >
    Your global notification service uses an eventually consistent multi-region
    key-value store.

    Users report two frustrating bugs:

    1. When a user marks a notification as "read" and reloads the page, it
    sometimes flips back to "unread" for a few seconds, then becomes "read"
    again.

    2. When two devices for the same user mark different notifications as read
    in the same list (stored as a single JSON array per user), one device's
    change occasionally disappears.


    Name both consistency anomalies and explain how to fix each one without
    making the whole system globally synchronous.
  hints:
    - Bug 1 involves read-your-writes / monotonic reads across replicas.
    - >-
      Bug 2 is a lost-update conflict on a coarse-grained JSON blob; think
      per-item keys or CRDTs.
  answer: >
    1. **Bug 1 (Read-your-own-writes / Monotonic-read violation):** Reloading
    hits a different, lagging replica. Fix by **sticky session routing**
    (pinning a user's reads to the same region/replica for a short window, or
    passing a version vector/LSN token so replicas wait until they reach that
    version).

    2. **Bug 2 (Lost update from coarse-grained LWW):** Storing all
    notifications in one JSON blob means LWW overwrites the whole array when two
    devices write concurrently. Fix by **splitting each notification into its
    own row/key** (or using a **CRDT set / per-notification `read_at`
    timestamp**), so marking notification A and notification B read never
    conflict.
---

## Beginner

**Eventual consistency** is a consistency model where updates made to one replica propagate asynchronously to other replicas. For a brief period, different nodes may return different values, but if no new updates are made, all replicas will **eventually converge** to the same state.

**Analogy:** When you update your phone number with your bank's call center, the mobile app might still show your old number for a few minutes while background systems sync. Eventually, every screen shows the new number.

```mermaid
sequenceDiagram
  participant User
  participant NodeA as "Node A (Write)"
  participant NodeB as "Node B (Replica)"
  User->>NodeA: Write name = "Ada"
  NodeA-->>User: 200 OK
  User->>NodeB: Read name
  NodeB-->>User: "Grace" (stale!)
  NodeA--)NodeB: Async sync: name = "Ada"
  User->>NodeB: Read name
  NodeB-->>User: "Ada" (converged)
```

### When eventual consistency works well
- **Social feeds, counters, and catalogs:** Seeing a like count of 1,042 instead of 1,043 for two seconds is completely harmless.
- **DNS and CDN caches:** Global propagation within seconds or minutes enables massive scale and resilience.
- **Multi-region low-latency apps:** Serving reads from the nearest region without waiting for a cross-ocean round trip.

### When eventual consistency is dangerous
- **Bank balances and inventory limits:** Checking an outdated balance can allow double-spending or overselling.
- **Unique constraints and permissions:** Revoking an admin's access or claiming a unique username needs immediate consistency.

## Intermediate

"Eventual consistency" is a weak guarantee on its own because it says nothing about *how long* divergence lasts or *which* anomalies users see in the meantime. Strong user experiences pair eventual consistency with **client-centric guarantees** and **deterministic conflict resolution**.

### Trade-offs and failure modes
- **Session guarantees (fixing UX glitches without global locks):**
  - *Read-your-writes:* A user always sees their own updates immediately (via sticky routing to the write region or version tokens).
  - *Monotonic reads:* A user's reads never move backward in time (achieved by pinning a session to one replica or tracking the highest seen version).
- **Conflict resolution strategies:**
  - *Last-Write-Wins (LWW):* Picks the highest timestamp. Simple, but vulnerable to NTP clock skew and silent data loss on concurrent edits.
  - *Version vectors / siblings:* Tracks causality and asks the application to merge conflicting versions (like Dynamo's shopping cart).
  - *CRDTs:* Data structures (counters, sets, registers) whose merge operation is mathematically guaranteed to converge identically on all nodes.
- **Anti-entropy and read repair:** Background Merkle-tree comparisons (anti-entropy) and repairing stale replicas during `QUORUM` reads ensure replicas actually converge even after dropped packets.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Read/write consistency level | `LOCAL_QUORUM` vs `ONE` | Tunes freshness vs. cross-node latency per query |
| Read-repair probability | `10%–100%` | Fixes stale replicas opportunistically during reads |
| Sticky-session TTL | `5 s–60 s` | Preserves read-your-writes after a mutation |
| Tombstone / GC grace period | `days` (e.g., `10 days`) | Prevents deleted records from resurrecting ("zombie data") |

### Common mistakes
- **Storing unrelated fields in one blob with LWW:** Updating `email` on Device 1 and `theme` on Device 2 concurrently will wipe out one change; model fine-grained keys or column-level timestamps.
- **Forgetting tombstones on deletes:** Simply removing a row on Node A lets an offline Node B re-replicate the deleted row back later; deletes must replicate as tombstones.
- **Assuming "eventually" means "10 ms":** Under backlogs or partitions, convergence can take minutes or hours—design UIs and workflows for staleness.
