---
slug: replication
number: 32
title: Replication
track: databases
summary: >-
  Replication copies data to other nodes for availability, read scale, or
  geographic locality.
prerequisites: []
related:
  - read-replicas
  - leader-election
  - cap-theorem
quiz:
  beginner:
    - question: What are the two main goals of database replication?
      options:
        - >-
          Improving fault tolerance (high availability) and scaling read
          throughput / geographic locality
        - Eliminating the need for SQL schemas and indexes
        - Compressing tables to 1% of their size
        - Preventing all race conditions in application code
      answer: 0
      explanation: >-
        Keeping up-to-date copies on multiple nodes lets another node take over
        if one fails and allows reads to be served closer to users or offloaded
        from the primary.
    - question: >-
        What is the key difference between synchronous and asynchronous
        replication?
      options:
        - Asynchronous replication never copies data to replicas
        - >-
          Synchronous replication waits for at least one replica to confirm the
          write before returning success to the client; asynchronous replication
          returns immediately after the primary writes
        - Synchronous replication only works for read queries
        - Asynchronous replication guarantees zero data loss on primary crash
      answer: 1
      explanation: >-
        Synchronous replication trades higher write latency (and availability
        risk if replicas are unreachable) for durability (RPO = 0); asynchronous
        replication keeps writes fast at the risk of losing unshipped tail
        commits on primary failure.
    - question: What is 'replication lag'?
      options:
        - The time it takes to create a database index
        - The timeout on a client's HTTP request
        - >-
          The delay between a write committing on the primary and appearing on a
          replica
        - The number of tables in a database
      answer: 2
      explanation: >-
        Replication lag is the time or byte offset by which a follower trails
        the leader's write-ahead log.
  intermediate:
    - question: >-
        Why does 'semi-synchronous' replication (waiting for 1 of N replicas,
        rather than all N) work well in production?
      options:
        - It guarantees zero latency even across continents
        - It automatically resolves multi-leader write conflicts
        - It eliminates the need for a leader
        - >-
          It ensures durability on at least two nodes while remaining available
          if one minority replica goes down or lags
      answer: 3
      explanation: >-
        Requiring all replicas to ack halts all writes if any single replica
        restarts; waiting for 1 (or a quorum) preserves durability without
        sacrificing availability for single-node failures.
    - question: What is the main risk of multi-leader (active-active) replication?
      options:
        - >-
          Write conflicts when two leaders concurrently modify the same record,
          requiring conflict resolution rules
        - Reads become impossible on both leaders
        - It cannot work across different regions
        - It doubles storage cost compared to single-leader with 1 replica
      answer: 0
      explanation: >-
        Because two leaders accept writes independently before syncing,
        concurrent updates to the same key conflict and need Last-Write-Wins
        (LWW), CRDTs, or custom merge logic.
    - question: >-
        Why is Row-Based Replication (RBR) generally safer than Statement-Based
        Replication (SBR)?
      options:
        - SBR cannot replicate INSERT statements
        - >-
          SBR can diverge on non-deterministic functions like NOW(), UUID(), or
          LIMIT without ORDER BY, whereas RBR replicates exact row changes
        - RBR requires zero network bandwidth
        - SBR only works in PostgreSQL
      answer: 1
      explanation: >-
        Re-executing `INSERT INTO t VALUES (NOW())` on a replica at a slightly
        later millisecond produces a different timestamp; replicating the
        concrete row image or WAL bytes keeps replicas identical.
scenario:
  prompt: >
    Your payment ledger runs on a single primary database in `us-east-1` with
    one asynchronous replica in `us-west-2` (RTT = 70 ms).

    During a sudden `us-east-1` power failure, the primary disk is lost and the
    team promotes the `us-west-2` replica.

    Auditors discover that the last 4 seconds of committed transactions (~1,200
    payments) are missing from the promoted database, even though clients
    received `200 OK`.


    Explain why data loss happened and design a replication topology that
    achieves RPO = 0 (zero data loss) without paying cross-coast 70 ms latency
    on every write.
  hints:
    - >-
      Think about placing a synchronous replica in a different Availability Zone
      within the same region (RTT ~1–2 ms).
    - Keep the cross-region replica asynchronous for disaster recovery.
  answer: >
    1. **Why data was lost:** With asynchronous replication, the primary
    acknowledged `200 OK` before the 70 ms cross-country link delivered the last
    4 seconds of WAL to `us-west-2`.

    2. **RPO = 0 without 70 ms write latency:**
       - Add at least one **synchronous (or quorum) replica in a separate Availability Zone within `us-east-1`** (1–2 ms RTT). Writes wait for local WAL + 1 intra-region AZ replica ack, surviving any single-node or single-AZ failure with zero data loss.
       - Keep the **`us-west-2` replica asynchronous** for regional disaster recovery so cross-continent RTT never slows down normal writes.
    3. **Operational guardrail:** Use a consensus-backed failover manager (or
    managed multi-AZ) with fencing so a partitioned old primary cannot accept
    stale writes.
---

## Beginner

**Replication** continuously copies data from one database node to one or more other nodes. It is the foundation for **high availability** (surviving a machine crash), **read scaling** (spreading `SELECT` traffic), and **disaster recovery** (keeping a copy in another region).

**Analogy:** Replication is like keeping a live backup notebook where an assistant copies every line you write into a second book. If your desk catches fire, the assistant's book has your work—though if they copy asynchronously, the very last sentence might still be in mid-air.

```mermaid
flowchart LR
  Client["Client"] -- "Write" --> Leader["Leader / Primary"]
  Leader -- "Sync (low latency, RPO=0)" --> AZ2["Standby (Same Region, AZ2)"]
  Leader -. "Async (DR, higher lag)" .-> DR["DR Replica (Remote Region)"]
```

### When to use replication
- **Any production database:** Single-node databases have a single point of failure; at least one standby replica is standard for availability.
- **High read volume:** Adding read-only followers offloads `SELECT` queries from the leader.
- **Geographic distribution:** Placing replicas near users in other regions reduces read latency.

### When replication alone isn't enough
- **Write bottlenecks:** Single-leader replication still sends all writes through one leader; scaling writes requires sharding.
- **Accidental `DROP TABLE` or bad migrations:** Replication faithfully copies human mistakes to every replica in milliseconds—you still need point-in-time backups.

## Intermediate

Replication forces a fundamental trade-off between **write latency / availability** and **durability / consistency** across three main topologies: **single-leader**, **multi-leader**, and **leaderless (quorum)**.

### Trade-offs and failure modes
- **Synchronous vs. asynchronous:**
  - *Synchronous:* Leader waits for replica WAL flush before committing. Guarantees `RPO = 0`, but adds network RTT to every write and stalls writes if the sync replica dies (unless using `k-of-N` quorum sync).
  - *Asynchronous:* Leader commits locally and ships WAL in the background. Low write latency, but unshipped commits are lost on sudden leader death.
- **Single-leader vs. multi-leader:** Single-leader avoids write conflicts completely; multi-leader allows local writes in multiple regions at the cost of concurrent update conflicts (solved via Last-Write-Wins, CRDTs, or application merges).
- **Leaderless (Dynamo-style quorum):** Clients write to $W$ nodes and read from $R$ nodes out of $N$. When $W + R > N$, reads overlap with the latest write, though sloppy quorums and read-repair / anti-entropy are needed to converge.
- **Split-brain:** If an old leader recovers from a network partition and both old and new leaders accept writes, data diverges. Strict fencing (STONITH, epochs/terms) is mandatory.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| `synchronous_commit` | `remote_write` / `on` (local AZ) | Balances commit durability against write latency |
| Quorum `N / W / R` | `N=3, W=2, R=2` | Ensures read-write overlap for strong quorum consistency |
| WAL retention (`wal_keep_size`) | `1 GB–10 GB` (or slots) | Prevents replicas from falling too far behind to catch up |
| Failover lag limit | `< 1 MB` or `< 5 s` | Blocks promoting a stale replica during automatic failover |

### Common mistakes
- **Using cross-region synchronous replication for OLTP:** Paying 70–150 ms RTT on every transaction destroys throughput; sync within-region across AZs, async cross-region.
- **Forgetting replication slots cleanup:** An offline replica with an active replication slot pins WAL files on the primary until the primary disk fills up and crashes.
- **Testing failover only on paper:** Unrehearsed failovers often reveal missing connection-string updates, DNS TTL caching, or broken fencing.
