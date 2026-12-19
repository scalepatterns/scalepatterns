---
slug: leader-election
number: 33
title: Leader Election
track: databases
summary: Leader election selects one node to coordinate a task or own writes.
prerequisites:
  - replication
related:
  - distributed-locks
  - cap-theorem
  - failover
quiz:
  beginner:
    - question: >-
        Why do distributed systems use leader election instead of letting every
        node act as a coordinator simultaneously?
      options:
        - Leader election eliminates the need for disk storage
        - Followers cannot connect to a TCP network
        - >-
          Having a single leader avoids conflicting writes and split-brain when
          coordinating shared state or singleton jobs
        - Only one server in a datacenter is allowed to run Linux
      answer: 2
      explanation: >-
        A single elected leader orders writes, schedules singleton tasks, and
        prevents two nodes from making contradictory decisions at the same time.
    - question: >-
        What happens if a cluster has an even number of voting nodes (e.g., 2
        nodes) and a network partition splits them 1 vs 1?
      options:
        - Both nodes become leaders safely
        - The cluster switches to 100% synchronous mode
        - The node with the lower IP address automatically deletes the other
        - >-
          Neither side can form a strict majority (quorum of 2), so no leader
          can be elected
      answer: 3
      explanation: >-
        Majority quorum requires floor(N/2) + 1 votes; in a 2-node cluster that
        is 2, so losing 1 node (or splitting 1-1) halts elections. Odd sizes
        like 3 or 5 tolerate (N-1)/2 failures.
    - question: What is 'split-brain' in the context of leader election?
      options:
        - >-
          When two nodes both believe they are the active leader at the same
          time and accept conflicting work
        - When a database splits a table into two partitions
        - When a leader runs out of memory
        - When a follower catches up with the leader
      answer: 0
      explanation: >-
        Split-brain causes data corruption or duplicate side effects because two
        leaders operate independently without knowing about each other.
  intermediate:
    - question: >-
        How do consensus algorithms like Raft or Paxos prevent two leaders from
        being elected in the same term/epoch?
      options:
        - They rely on synchronized wall-clock NTP timestamps
        - >-
          A candidate must win votes from a strict majority quorum, and any two
          majorities in a cluster of N nodes always share at least one
          overlapping voter
        - They elect the node with the highest CPU utilization
        - They pause all network traffic for 60 seconds during elections
      answer: 1
      explanation: >-
        By the pigeonhole principle, two majority quorums must intersect on at
        least one node, and each node votes for at most one candidate per term.
    - question: >-
        Why can an old leader still cause data corruption briefly after a new
        leader is elected, even with Raft/etcd leases?
      options:
        - Fencing tokens only work on UDP
        - etcd deletes all keys when a leader changes
        - >-
          A long GC pause or network delay can leave the old leader unaware its
          lease expired, so it continues issuing writes unless downstream
          resources check fencing tokens
        - Followers never reject writes from old leaders
      answer: 2
      explanation: >-
        Process pauses (GC, VM live migration) can freeze an old leader past its
        lease timeout; monotonic term/epoch fencing tokens allow
        storage/downstream systems to reject stale-term requests.
    - question: >-
        Why should election timeouts be randomized across nodes (e.g., 150–300
        ms in Raft)?
      options:
        - To save battery power on servers
        - To disable heartbeats
        - To ensure the slowest node always wins
        - >-
          To prevent split votes where all followers time out simultaneously and
          repeatedly split the vote
      answer: 3
      explanation: >-
        Randomized timeouts make it likely that one follower times out first,
        requests votes, and wins a majority before other followers start
        competing elections.
scenario:
  prompt: >
    You are running a 2-node PostgreSQL cluster (Primary + Standby) with an
    automatic failover script that promotes the Standby whenever it cannot ping
    the Primary for 5 seconds.

    During a brief switch flap between the two nodes, the Standby promotes
    itself while the Primary is still healthy and serving app traffic on another
    NIC.

    Both nodes accept writes for 90 seconds before an engineer notices.


    Explain why this split-brain happened and redesign the architecture to
    prevent it.
  hints:
    - >-
      Why can a 2-node cluster without a third witness/consensus store never
      safely decide who is isolated?
    - Mention majority quorum (3+ nodes / witness) and fencing.
  answer: >
    1. **Why split-brain happened:** A 2-node cluster has no majority
    tiebreaker. When the link between them dropped, neither node could
    distinguish "the other node is dead" from "the network between us is
    partitioned," so the Standby promoted itself while the Primary stayed up.

    2. **Architectural fix:**
       - Use a **3-node (or 5-node) consensus quorum** (e.g., Patroni backed by a 3-node etcd/Consul cluster, or a 3rd witness/arbiter node in a third AZ).
       - Only the side that holds a **majority quorum (2 of 3)** can hold or acquire the leader lease.
       - Add **fencing** (old leader steps down immediately if it cannot renew its lease, plus storage/VIP/epoch fencing) so an isolated old primary rejects writes instead of serving stale traffic.
---

## Beginner

**Leader election** is the process by which a group of nodes in a distributed system agrees on **one single node** to act as the leader (coordinator or primary writer). If the current leader crashes or becomes unreachable, the remaining nodes automatically elect a new leader.

**Analogy:** When a team of firefighters arrives at a scene, they don't all shout conflicting orders—they designate one Incident Commander. If that commander's radio goes dead, the remaining crew confirms who takes command so everyone follows one plan.

```mermaid
flowchart TD
  L["Leader sends heartbeats"] --> Check{"Heartbeat received in time?"}
  Check -- "Yes" --> L
  Check -- "No (timeout)" --> Cand["Follower becomes Candidate (Term + 1)"]
  Cand --> Vote{"Won majority quorum?"}
  Vote -- "Yes" --> NewL["Become New Leader"]
  Vote -- "No (split vote)" --> Wait["Random backoff & retry"]
  Wait --> Cand
```

### When to use leader election
- **Single-primary databases:** Ensuring only one node accepts writes at a time (e.g., PostgreSQL with Patroni, Raft-based stores like etcd/CockroachDB).
- **Singleton background coordinators:** Running one active scheduler, partition assigner, or billing aggregator without duplicate execution.

### When you don't need leader election
- **Stateless services behind a load balancer:** Web servers that share no local coordinator state can all run active-active without a leader.
- **Leaderless / idempotent worker pools:** Queue consumers pulling independent jobs can scale horizontally without electing a boss.

## Intermediate

Reliable leader election requires **majority quorum** and **fencing**—not just timeouts and pings. Without consensus, network partitions cause **split-brain**, where two nodes both act as leader and corrupt state.

### Trade-offs and failure modes
- **Quorum math ($2f + 1$):** A cluster of $N$ nodes tolerates $f = \lfloor (N - 1)/2 \rfloor$ failures. A 3-node cluster tolerates 1 failure; a 5-node cluster tolerates 2. Even-numbered clusters (2 or 4) add cost without increasing fault tolerance (4 nodes still tolerate only 1 failure, because majority is 3).
- **Split votes and livelock:** If two followers start elections at the exact same time, neither may reach a majority. Randomized election timeouts break symmetry quickly.
- **Clock skew & GC pauses (zombie leaders):** A leader that freezes for 10 seconds during a garbage-collection pause may wake up still believing its lease is valid, while the cluster already elected a new leader. Downstream storage must validate a **monotonic term/epoch (fencing token)** on writes.
- **Leader flapping:** Overly aggressive heartbeat timeouts cause unnecessary elections during brief network jitter, hurting availability more than a real crash.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Heartbeat interval | `50 ms–1 s` | Frequency of leader liveness signals |
| Election / lease timeout | `5x–10x` heartbeat (`500 ms–10 s`) | Avoids false failovers on minor jitter while bounding recovery time |
| Consensus cluster size | `3` or `5` nodes | Balances fault tolerance ($1$ or $2$ node losses) against quorum write latency |
| Pre-vote phase | Enabled | Prevents a partitioned node returning to the cluster from disrupting a healthy leader |

### Common mistakes
- **Running a 2-node active-passive failover without a 3rd witness:** A 2-node cluster cannot distinguish a dead peer from a broken cable.
- **Deploying all 3 consensus nodes in one Availability Zone or rack:** A single power/network event takes out the entire quorum.
- **Trusting wall-clock time instead of logical terms:** NTP jumps backward or forward can break lease expiration assumptions; use monotonic clocks and term numbers.
