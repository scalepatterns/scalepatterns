---
slug: cap-theorem
number: 34
title: CAP Theorem
track: databases
summary: "During a network partition, a distributed data system cannot guarantee both linearizable consistency and availability for every request."
prerequisites:
  - replication
related:
  - eventual-consistency
  - leader-election
  - sharding
quiz:
  beginner:
    - question: "What do the three letters C, A, and P stand for in the CAP theorem?"
      options:
        - "Caching, Authentication, Partitioning"
        - "Consistency (linearizability), Availability, Partition Tolerance"
        - "Concurrency, Atomicity, Performance"
        - "Compression, Availability, Persistence"
      answer: 1
      explanation: "CAP states that in a distributed data store, you cannot simultaneously guarantee linearizable Consistency, 100% Availability for every non-failing node, and Partition Tolerance."
    - question: "Why is 'choosing CA' (Consistency + Availability without Partition Tolerance) not realistic for distributed systems over a network?"
      options:
        - "Network partitions (dropped packets, switch failures, fiber cuts) are unavoidable in real networks"
        - "CA databases cannot store integers"
        - "Availability is only possible on single-core CPUs"
        - "Partition tolerance is optional in TCP/IP"
      answer: 0
      explanation: "Because networks can always partition, a distributed system must choose between CP (rejecting writes/reads on the minority/partitioned side to stay consistent) or AP (serving requests on both sides and reconciling later)."
    - question: "What does a CP (Consistent + Partition-tolerant) system do when a node is cut off from the majority quorum?"
      options:
        - "It accepts writes anyway and hopes they match later"
        - "It refuses or errors out requests on the isolated side rather than serving stale or conflicting data"
        - "It shuts down the entire internet"
        - "It switches to eventual consistency automatically"
      answer: 1
      explanation: "CP systems like etcd, ZooKeeper, or Raft-backed primaries sacrifice availability on the partitioned minority side to preserve linearizable consistency."
  intermediate:
    - question: "What does the PACELC theorem add beyond CAP?"
      options:
        - "It states that even when there is NO network partition (Else), a system still trades off Latency vs. Consistency"
        - "It replaces Availability with Durability"
        - "It proves linearizability has zero latency cost"
        - "It only applies to single-node SQLite"
      answer: 0
      explanation: "CAP only describes behavior during a partition; PACELC notes that during normal operation (E = Else), coordinating replicas for strong consistency adds Latency (PC/EC) vs. faster local reads/writes (PA/EL)."
    - question: "In CAP terminology, what does 'Consistency' specifically mean?"
      options:
        - "Foreign key and CHECK constraints in SQL (ACID Consistency)"
        - "Linearizability (atomic consistency): every read sees the most recent completed write or an error"
        - "Eventual convergence after 5 minutes"
        - "Uniform schema formatting across tables"
      answer: 1
      explanation: "CAP's C is linearizability (single-copy semantics), which is different from ACID's C (application invariants like non-negative balances)."
    - question: "Which workload is typically the best fit for an AP (Available + Partition-tolerant) design?"
      options:
        - "Bank account ledger balances and unique username registration"
        - "Distributed lock leases and leader election"
        - "Shopping cart additions, social media 'likes', or telemetry counters where temporary staleness/merges are acceptable"
        - "Inventory reservation for the last 1 concert ticket"
      answer: 2
      explanation: "AP systems keep accepting reads and writes during partitions and resolve conflicts later (e.g., via CRDTs or LWW), making them great for carts or counters, but unsafe for strict uniqueness or overdraft prevention."
scenario:
  prompt: |
    You are designing a global inventory service for a flash-sale e-commerce platform with warehouses in `us-east` and `eu-west`.
    Product managers ask for a system that:
    1. Always lets customers in both regions buy the last item in stock even if the transatlantic link is cut (100% availability).
    2. Never oversells an item beyond its true stock count (strict consistency).

    Using CAP and PACELC, explain why both requirements cannot hold simultaneously during a partition, and propose a practical design for each part of the checkout flow.
  hints:
    - "Identify what happens if US and EU both sell the last 1 unit while partitioned."
    - "Separate catalog browsing (AP/EL) from final inventory reservation (CP/EC or partitioned stock ownership)."
  answer: |
    1. **Why both cannot hold:** If the `us-east` and `eu-west` link partitions while 1 item remains, either both regions allow the purchase (violating Consistency -> overselling), or one/both regions reject or block the purchase until quorum is restored (sacrificing Availability -> CP).
    2. **Practical split design:**
       - **Catalog, prices, and shopping cart (AP / PA-EL):** Serve from local regional replicas with high availability and low latency; stale stock counts on a product page are fine.
       - **Inventory reservation (CP or sharded ownership):** Either route final stock decrement for a SKU to its single authoritative home-region Raft/primary shard (CP: fails closed if partitioned from that region), or **pre-allocate stock buckets per region** (e.g., 50 units owned by US, 50 by EU) so each region can be CP within its own local quorum without cross-ocean latency.
---

## Beginner

The **CAP theorem** states that a distributed data store can guarantee at most two of three properties at the same time: **Consistency** (every read sees the latest write), **Availability** (every non-failing node responds without error), and **Partition Tolerance** (the system keeps operating even when network messages between nodes are dropped or delayed).

**Analogy:** Imagine two notebook keepers across a river who must keep an identical guest list. If a storm washes out the bridge (a **network partition**), they have two choices: stop admitting guests until the bridge is fixed (**Consistency** over Availability), or both keep admitting guests independently and sort out duplicates later (**Availability** over Consistency).

```mermaid
flowchart TD
  P["Network Partition Occurs"] --> Choice{"System Design Choice"}
  Choice -- "CP: Consistency + Partition Tolerance" --> CP["Minority side rejects/errors requests; zero stale or conflicting writes"]
  Choice -- "AP: Availability + Partition Tolerance" --> AP["Both sides accept reads/writes; reconcile conflicts after recovery"]
```

### When to choose CP
- **Financial ledgers and inventory:** Preventing double-spending or overselling the last item requires rejecting writes when quorum is unreachable.
- **Locks, leases, and configuration stores:** Systems like etcd, ZooKeeper, and Consul must never grant the same lock to two callers.

### When to choose AP
- **User sessions, shopping carts, and feeds:** Returning slightly stale data or merging cart items later is far better than showing an error page.
- **Metrics, telemetry, and caches:** High availability and low latency matter more than strict global ordering.

## Intermediate

In practice, distributed systems are never purely "C" or "A" in binary terms—they sit on a spectrum, and **PACELC** reminds us that trade-offs exist even when the network is completely healthy.

### Trade-offs and failure modes
- **CAP's "C" vs. ACID's "C":** CAP Consistency means **linearizability** (all operations appear to execute atomically in a single global order). ACID Consistency means database invariants (foreign keys, `CHECK` constraints) remain valid.
- **Why CA is a myth in distributed systems:** Single-node databases can be CA because there is no network partition inside one machine. Across multiple nodes, partitions *will* happen, so the real choice during a partition is **CP vs. AP**.
- **PACELC (normal-case trade-off):** Even **E**lse (when there is no partition), strong consistency requires waiting for synchronous quorum/leader round trips (**L**atency cost), whereas asynchronous or local reads achieve lower latency at the cost of staleness.
- **Per-operation tunability:** Systems like Cassandra or DynamoDB let you choose per request—e.g., `QUORUM` reads/writes for critical updates, `ONE` / eventually consistent reads for dashboards.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Write quorum (`W`) | `1` (AP) to `quorum` (CP) | Controls how many replicas must ack before returning success |
| Read quorum (`R`) | `1` (fast/stale) to `quorum` (fresh) | Ensures $R + W > N$ for strong quorum reads |
| Partition/lease timeout | `2 s–15 s` | Controls how fast a partitioned minority stops serving writes |
| Conflict resolution policy | LWW, vector clocks, CRDTs | Defines how AP nodes merge divergent writes after healing |

### Common mistakes
- **Saying "we chose CA for our multi-region database":** Unless you've eliminated physics, transatlantic links can partition; claiming CA usually means you haven't tested what happens when the link drops.
- **Assuming AP means "no data loss":** With Last-Write-Wins (LWW) conflict resolution, concurrent writes during a partition silently overwrite one another.
- **Applying CP everywhere:** Requiring global synchronous quorum for non-critical views (like view counts) hurts availability and tail latency unnecessarily.
