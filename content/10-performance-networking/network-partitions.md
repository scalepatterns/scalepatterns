---
slug: network-partitions
number: 95
title: Network Partitions
track: performance-networking
summary: >-
  A network partition prevents some nodes from communicating even while they
  remain healthy.
prerequisites:
  - replication
  - cap-theorem
related:
  - leader-election
  - eventual-consistency
  - distributed-locks
  - failover
quiz:
  beginner:
    - question: What is a network partition (split-brain) in a distributed system?
      options:
        - >-
          A break in network communication where healthy nodes are split into
          groups that cannot reach each other
        - A hard drive running out of disk space
        - Splitting a SQL table into monthly partitions
        - Shutting down all servers for maintenance
      answer: 0
      explanation: >-
        During a network partition, nodes on both sides are still running and
        receiving traffic, but messages between the two sides are dropped or
        delayed.
    - question: >-
        Why can't a node tell the difference between a dead peer and a
        partitioned peer?
      options:
        - Dead peers always send a goodbye packet
        - >-
          Both look identical from the sender's perspective: no response arrives
          before the timeout
        - Network switches broadcast partition maps to every process
        - TCP automatically repairs partitions in 1 millisecond
      answer: 1
      explanation: >-
        In an asynchronous network, silence can mean the peer crashed, the
        network link is cut, or the peer is simply paused (e.g., long GC).
    - question: >-
        If two sides of a partitioned database both accept conflicting writes to
        the same account balance, what happens?
      options:
        - CPU clocks synchronize to fix the conflict
        - The network automatically merges the balances
        - >-
          Data corruption or split-brain divergence that requires conflict
          resolution later
        - The database converts itself to read-only forever
      answer: 2
      explanation: >-
        Allowing both sides to accept writes without coordination creates
        split-brain state where two leaders believe they own the truth.
  intermediate:
    - question: >-
        In a 5-node Raft/consensus cluster partitioned into 3 nodes on one side
        and 2 nodes on the other, which side can elect a leader and commit
        writes?
      options:
        - Both sides can commit writes independently
        - Neither side can ever recover
        - 'Only the 2-node side, because it has less network traffic'
        - >-
          Only the 3-node side, because it holds a strict majority quorum (3 of
          5)
      answer: 3
      explanation: >-
        Quorum-based systems require a majority (> N/2) to elect a leader or
        commit writes, ensuring at most one partition can make progress.
    - question: What is an 'asymmetric' (partial) network partition?
      options:
        - >-
          A partition where Node A can reach Node B, Node B can reach Node C,
          but Node A cannot reach Node C
        - A partition that only happens at night
        - A partition where all nodes lose power simultaneously
        - A partition caused by a full disk
      answer: 0
      explanation: >-
        Real-world switch/firewall misconfigurations often create non-transitive
        connectivity (A↔B, B↔C, but not A↔C), which can confuse naive leader
        election or health checks.
    - question: >-
        How do fencing tokens prevent split-brain corruption when an old
        partitioned leader wakes up and tries to write to shared storage?
      options:
        - They encrypt the disk with a new password every second
        - >-
          Each new leader receives a monotonically increasing epoch/term number,
          and storage rejects writes carrying a lower number
        - They disable TCP keep-alive
        - They force clients to retry 10 times
      answer: 1
      explanation: >-
        Even if an isolated old leader thinks it still holds a lease, storage
        checks the monotonic fencing token and rejects stale writes from older
        epochs.
scenario:
  prompt: >
    You run a 3-node database cluster across three availability zones (AZ-1,
    AZ-2, AZ-3), with Node 1 in AZ-1 as primary.

    A misconfigured security group isolates AZ-1 from AZ-2 and AZ-3 for 4
    minutes, while clients can still reach all three AZs.

    - Nodes 2 and 3 (in AZ-2 and AZ-3) form a majority and elect Node 2 as the
    new primary.

    - However, Node 1 in AZ-1 never steps down and continues accepting client
    writes for 4 minutes.

    When the security group is fixed, both Node 1 and Node 2 have divergent
    committed data.


    Explain why split-brain happened and what mechanisms prevent it.
  hints:
    - >-
      Why was Node 1 able to commit writes when it could no longer reach a
      majority of nodes?
    - 'Think about quorum acks, leases, and fencing.'
  answer: >
    **Why it happened:** Node 1 was configured with asynchronous replication (or
    without requiring a majority quorum acknowledgment before committing), so it
    kept committing writes locally even after losing contact with Nodes 2 and 3.


    **How to prevent split-brain:**

    1. **Require majority quorum for commits and leader leases:** A primary must
    receive acknowledgments from a majority of nodes (`2 of 3`) before
    committing writes, and must step down if it cannot renew its quorum lease
    within the election timeout.

    2. **Add fencing tokens / epoch numbers:** Increment a monotonic term/epoch
    on every leader election and enforce it at the storage/proxy layer so a
    stale primary cannot apply writes.

    3. **Route clients via quorum-aware proxies:** Health checks should verify
    that a node is part of the active majority quorum before routing write
    traffic to it.
---

## Beginner

A **network partition** occurs when a network failure (such as a severed fiber link, switch outage, or misconfigured firewall) splits a distributed system into two or more isolated groups of nodes. The nodes themselves are still healthy and running, but they cannot communicate across the break.

**Analogy:** Imagine two managers at different branches of a bank whose phone and internet lines are cut. Both managers are awake and helping customers, but neither can ask the other whether a customer already withdrew the last $100 at the other branch.

```mermaid
flowchart LR
  subgraph SideA["Partition A (Minority)"]
    N1["Node 1 (Isolated)"]
  end
  subgraph SideB["Partition B (Majority)"]
    N2["Node 2 (New Leader)"] --- N3["Node 3 (Follower)"]
  end
  N1 -. "Packets dropped" .- N2
```

### When partitions force a choice
- **Consistency-first (CP):** Only the majority side accepts writes; the minority side rejects writes to prevent conflicting data.
- **Availability-first (AP):** Both sides accept writes and reconcile conflicts later using timestamps, CRDTs, or application rules.

### When partitions are rare but still matter
- **Single-region multi-AZ apps:** Cross-AZ fiber or control-plane blips still happen; assuming "the network never splits" guarantees data corruption when it does.

## Intermediate

Because **partitions are indistinguishable from slow nodes or crashes**, distributed algorithms cannot rely on timeouts alone to declare a peer dead without risking **split-brain**.

### Trade-offs and failure modes
- **Majority quorum (`N/2 + 1`):** Consensus protocols (Raft, Paxos) require an odd number of voting nodes (3, 5, 7) so at most one partition can hold a majority. In an even-sized 2-node or 4-node cluster, a 50/50 split stalls *both* sides.
- **Asymmetric / partial partitions:** Node A may reach B, and B may reach C, while A cannot reach C. Naive peer-to-peer health checks can oscillate leadership or misclassify healthy nodes.
- **Zombie leaders after partition heal:** A partitioned old leader (or a node waking from a long GC pause) may still hold stale in-memory state and issue writes unless blocked by **fencing tokens**.
- **Partition recovery storms:** When a partition heals, queued replication logs and client retries flood the network simultaneously, triggering secondary overload.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Cluster voting size | `3` or `5` nodes | Tolerates `1` or `2` node/AZ failures with clear majority |
| Heartbeat / election timeout | `150 ms–2 s` | Balances fast failover against false positives from jitter |
| Replication mode | Majority quorum sync | Prevents minority-side stale commits during split-brain |

### Common mistakes
- **Deploying a 2-node active-active cluster:** Without a 3rd tie-breaker/witness node, any network split causes either total downtime or split-brain.
- **Testing only clean node kills (`kill -9`):** Crashing a process closes its TCP sockets immediately; real partitions drop packets silently and leave half-open connections hanging.
- **Ignoring asymmetric routing:** Assuming "if A can't reach B, B is down" fails when only one direction or one security group is broken.
