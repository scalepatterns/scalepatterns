---
slug: distributed-locks
number: 38
title: Distributed Locks
track: databases
summary: >-
  A distributed lock coordinates exclusive access across processes, often using
  a lease and fencing tokens.
prerequisites:
  - leader-election
related:
  - pessimistic-locking
  - idempotency
  - cap-theorem
quiz:
  beginner:
    - question: Why must a distributed lock always have a lease (TTL / expiration time)?
      options:
        - To compress the lock key in memory
        - To allow two processes to hold the lock at the same time
        - >-
          So that if the lock-holding process crashes or is killed, the lock
          eventually expires instead of staying stuck forever
        - To speed up DNS resolution
      answer: 2
      explanation: >-
        In a distributed system, a process can crash (SIGKILL, OOM, power loss)
        without ever sending an unlock request; a TTL lease ensures liveness.
    - question: >-
        What is the main difference between using a distributed lock for
        efficiency vs. for strict correctness?
      options:
        - There is no difference
        - Efficiency locks never expire
        - >-
          Correctness locks can use an un-replicated single Redis instance
          safely
        - >-
          Efficiency locks avoid duplicate work (like sending a duplicate
          email); correctness locks prevent data corruption and require fencing
          tokens
      answer: 3
      explanation: >-
        If a lock is only for efficiency, an occasional double-run is harmless.
        If a double-run corrupts data, a plain TTL lock is unsafe without
        fencing tokens.
    - question: >-
        Why should an unlock operation check a unique owner token (e.g., via Lua
        compare-and-delete) before deleting the lock key?
      options:
        - >-
          To prevent Process A from accidentally deleting Process B's newly
          acquired lock after Process A's lease expired
        - To make Redis faster
        - To encrypt the lock value
        - To extend the TTL automatically
      answer: 0
      explanation: >-
        If Process A stalls past its TTL, Process B acquires the lock; if A
        wakes up and blindly runs DEL lock_key, it would delete B's active lock.
  intermediate:
    - question: >-
        How do fencing tokens solve the 'GC pause / slow network' problem with
        distributed locks?
      options:
        - They prevent garbage collection from running in the JVM or Go runtime
        - >-
          The lock service issues a monotonically increasing token on each
          acquisition, and the storage/resource server rejects any write with a
          token older than the highest token it has seen
        - They double the lease TTL automatically
        - They run all writes through a single client thread
      answer: 1
      explanation: >-
        Even if Process A wakes up after a 30-second GC pause thinking it still
        holds the lock, its fencing token (e.g., 33) is rejected by storage that
        already saw Process B's token (34).
    - question: >-
        Why is a single-node Redis lock with asynchronous replication unsafe for
        strict mutual exclusion?
      options:
        - Redis cannot store strings
        - 'Redis TTLs only work in hours, not seconds'
        - >-
          If the Redis primary crashes before replicating the lock key to its
          replica, the promoted replica has no record of the lock and grants it
          to a second client
        - Redis blocks all reads when a key has a TTL
      answer: 2
      explanation: >-
        Async replication can lose the lock key on failover, allowing two
        clients to hold the same lock simultaneously; consensus-backed stores
        (etcd, ZooKeeper, Raft) avoid this.
    - question: >-
        What is a 'watchdog' or lease-renewal thread, and what hazard does it
        introduce?
      options:
        - A database index on lock_id
        - A firewall rule that blocks Redis
        - A script that deletes all locks every midnight
        - >-
          A background thread that extends the lock TTL while work is running;
          if the worker thread deadlocks while the watchdog stays alive, the
          lock is held forever
      answer: 3
      explanation: >-
        Lease renewal helps long-running jobs avoid premature expiry, but you
        must bound total renewal duration or tie renewal to actual forward
        progress so a hung worker doesn't hold the lock indefinitely.
scenario:
  prompt: >
    Your billing service runs 10 worker pods. To ensure only one worker charges
    a customer's monthly invoice, each worker acquires a Redis lock `SET
    invoice:123 <uuid> NX PX 10000`, calls the Payment Gateway (which takes 2–15
    seconds), writes `status = 'paid'` to PostgreSQL, and runs `DEL
    invoice:123`.

    Occasionally, customers are double-charged during GC pauses or slow Payment
    Gateway responses.


    Identify all three flaws in this locking design and propose a safe
    architecture.
  hints:
    - Compare the 10-second lock TTL against the 15-second Payment Gateway call.
    - >-
      Look at blind `DEL`, lack of fencing tokens on the DB write, and lack of
      idempotency keys on the Payment Gateway.
  answer: >
    1. **TTL shorter than work + blind `DEL`:** A 15-second Payment Gateway call
    (or GC pause) exceeds the 10-second TTL, letting Worker 2 acquire the lock
    while Worker 1 is still in flight. Then Worker 1's blind `DEL` deletes
    Worker 2's lock.

    2. **No fencing or DB-level enforcement:** Even with a longer TTL or Lua
    compare-and-delete, a stalled Worker 1 can still write to PostgreSQL after
    Worker 2 starts.

    3. **Safe architecture:**
       - Pass a deterministic **idempotency key** (`invoice:123`) to the Payment Gateway so duplicate API calls cannot double-charge.
       - Use **PostgreSQL state-machine / fencing** (`UPDATE invoices SET status = 'charging', attempt = attempt + 1 WHERE id = 123 AND status = 'open'`) or a consensus-backed lock (etcd/ZooKeeper) with a monotonic **fencing token** checked by PostgreSQL.
       - Use a **Lua compare-and-delete** script on unlock so a worker only deletes its own `<uuid>` token.
---

## Beginner

A **distributed lock** coordinates exclusive access to a shared resource across multiple separate servers or processes. Only one process at a time should hold the lock—for example, to run a scheduled billing job or update a shared external resource.

**Analogy:** A distributed lock is like a "talking stick" passed around a conference call. Whoever holds the stick can speak, and if someone's internet drops while holding it, a timer eventually passes the stick to the next person so the meeting doesn't freeze forever.

```mermaid
sequenceDiagram
  participant W1 as "Worker 1 (token=33)"
  participant W2 as "Worker 2 (token=34)"
  participant Lock as "Lock Service (etcd/ZK)"
  participant DB as "Storage (checks token)"
  W1->>Lock: Acquire lock
  Lock-->>W1: Granted (fencing=33, TTL=10s)
  Note over W1: W1 freezes for 15s (GC pause) -> lease expires
  W2->>Lock: Acquire lock
  Lock-->>W2: Granted (fencing=34)
  W2->>DB: Write (token=34)
  DB-->>W2: OK (last_token=34)
  W1->>DB: Stale Write (token=33)
  DB-->>W1: Rejected! (33 < 34)
```

### When to use distributed locks
- **Efficiency / deduplication:** Avoiding wasted duplicate work (e.g., two cron pods regenerating the same cache or sending the same digest).
- **Coordinating external non-transactional systems:** Guarding access to a third-party API or hardware device that has no database transaction support.

### When not to use distributed locks
- **Inside a single relational database:** Database transactions, `SELECT ... FOR UPDATE`, or `UNIQUE` constraints are far simpler and stronger than an external Redis lock.
- **As a substitute for idempotency:** External APIs like payment gateways should always use idempotency keys rather than relying solely on a lock.

## Intermediate

Distributed locks are notoriously subtle because of **asynchronous networks, process pauses (GC/VM stalls), and clock drift**. A lock with just a TTL cannot guarantee strict mutual exclusion on its own.

### Trade-offs and failure modes
- **Fencing tokens:** Because a process can pause after acquiring a lock and wake up after its lease expired, the lock service (such as ZooKeeper `zxid` or etcd `revision`) must return a monotonically increasing **fencing token**. The downstream storage server stores the highest token seen and rejects writes with smaller tokens.
- **Safe unlock (compare-and-delete):** Never run a raw `DEL key`. Always verify the lock's random owner value matches yours (e.g., via a Redis Lua script) so an expired holder never deletes another worker's active lock.
- **Consensus vs. single-node Redis:** A single Redis node with async replication can lose locks on failover. For correctness-critical locks, use a Raft/Paxos-backed store (etcd, ZooKeeper, Consul) or database-backed advisory/row locks.
- **Lease renewal (watchdogs):** Extending the TTL in a background heartbeat avoids premature expiry on slow jobs, but must have a hard upper bound so a deadlocked worker cannot hold the lock forever.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Lease TTL | `10 s–60 s` | Balances fast crash recovery against false expiry during brief pauses |
| Acquire retry / wait | `100 ms–5 s` with jitter | Prevents thundering herds when a lock is released |
| Max renewal cap | `2x–5x` expected job duration | Prevents a hung process from renewing a lease forever |
| Fencing token check | Monotonic `BIGINT` | Rejects stale writes from zombie lock holders |

### Common mistakes
- **Using a 5-second TTL for a 30-second job:** Guaranteed overlapping execution.
- **Calling `DEL` without checking the owner UUID:** Leads to cascading lock theft under load.
- **Assuming Redis Redlock makes fencing unnecessary:** Even multi-node quorum locks do not protect against a client pausing *after* acquiring the lock; you still need fencing tokens or idempotent storage checks.
