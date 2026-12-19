---
slug: failover
number: 85
title: Failover
track: data-dr
summary: >-
  Failover moves traffic or leadership from a failed instance or site to a
  healthy one.
prerequisites:
  - health-checks
  - leader-election
related:
  - disaster-recovery
  - multi-region-deployment
  - dns
quiz:
  beginner:
    - question: What is the primary goal of failover?
      options:
        - >-
          To shift traffic or leadership from an unhealthy component to a
          healthy standby
        - To increase database query complexity
        - To delete old logs after an incident
        - To prevent clients from caching responses
      answer: 0
      explanation: >-
        Failover maintains availability by automatically or manually routing
        traffic and ownership away from a failed instance, zone, or region to a
        healthy replacement.
    - question: What is 'split-brain' during a database or cluster failover?
      options:
        - When a query runs across two indexes at once
        - >-
          When two nodes both believe they are the active leader and accept
          conflicting writes
        - When a load balancer uses round-robin routing
        - When TLS certificates expire on two servers
      answer: 1
      explanation: >-
        Split-brain occurs when a network partition prevents nodes from agreeing
        on leadership, causing two primaries to accept divergent writes and
        corrupt data.
    - question: Why can DNS-based failover take several minutes to shift all users?
      options:
        - Because DNS servers only update once per week
        - Because DNS only works over HTTP/3
        - >-
          Because ISPs, resolvers, and browsers cache DNS records until their
          TTL expires (and some ignore very short TTLs)
        - Because DNS records must be approved manually by ICANN
      answer: 2
      explanation: >-
        Even with a 60-second TTL, some client runtimes and recursive resolvers
        cache IP addresses longer, delaying full traffic shift.
  intermediate:
    - question: 'What is ''flapping'' in automated failover, and why is it dangerous?'
      options:
        - Sharding a table by timestamp
        - Compressing network packets too aggressively
        - Running two read replicas in the same availability zone
        - >-
          Repeatedly switching leadership or traffic back and forth between
          nodes due to overly sensitive health checks, causing repeated
          connection drops and cache coldness
      answer: 3
      explanation: >-
        If health checks trip on brief jitter and immediately fail back when the
        old node responds once, the system spends all its time re-electing
        leaders and dropping in-flight transactions.
    - question: What is 'fencing' (or STONITH) in stateful failover?
      options:
        - >-
          Explicitly isolating or powering down the old leader so it cannot
          write stale data after a new leader is promoted
        - Placing a firewall around the load balancer
        - Limiting API requests per user
        - Encrypting traffic between availability zones
      answer: 0
      explanation: >-
        Fencing guarantees the deposed primary can no longer accept writes
        (e.g., via revoking leases, network isolation, or fencing tokens),
        preventing split-brain.
    - question: Why is 'cold standby' failover risky under peak production load?
      options:
        - Cold standbys cannot run Linux
        - >-
          The standby's caches are empty and connection pools are uninitialized,
          so shifting 100% of traffic at once can immediately overload it
        - Cold standbys always have higher disk IOPS than primaries
        - Cold standbys reject TLS connections
      answer: 1
      explanation: >-
        Without warm caches and pre-scaled compute, a sudden 100% traffic shift
        triggers cache-miss stampedes and slow cold starts on the newly promoted
        target.
scenario:
  prompt: >
    During a brief 8-second network blip between `us-east-1a` and `us-east-1b`,
    your automated database failover promotes the standby in `1b` to primary.

    Meanwhile, the original primary in `1a` never actually crashed—it just
    couldn't reach the witness node—and continues accepting writes from local
    app pods for 20 seconds.

    When the network recovers, you discover divergent rows in `orders`.


    Explain what failed and what mechanisms prevent this scenario.
  hints:
    - Think about quorum/consensus and fencing the old leader.
    - Consider how health-check thresholds affect premature failover.
  answer: >
    - **What happened:** A classic **split-brain** triggered by an aggressive
    failover timeout without fencing. The old primary was partitioned from the
    witness, not dead, and local pods kept writing to it while the new primary
    accepted writes in `1b`.


    **How to prevent it**

    1. **Require quorum for writes (or use consensus-based leadership like
    Raft/Paxos):** A partitioned minority primary must step down and reject
    writes if it cannot renew its lease with a majority of peers.

    2. **Implement fencing:** Revoke the old primary's network/storage access or
    use monotonic **fencing tokens** so storage rejects writes from a stale
    term.

    3. **Tune health-check hysteresis:** Require multiple consecutive failures
    over a realistic window (e.g., 3 failures x 5s = 15s) before triggering
    stateful failover, avoiding hair-trigger flips on transient blips.

    4. **Enable automatic client-side read-only/retry-to-leader checks:** App
    connection pools should verify `NOT pg_is_in_recovery()` and close
    connections to demoted primaries immediately.
---

## Beginner

**Failover** is the process of automatically or manually shifting traffic, compute, or database leadership from a failed component (instance, availability zone, or region) to a healthy standby.

**Analogy:** Think of a co-pilot on an airplane. If the pilot becomes incapacitated, the co-pilot immediately takes the controls—but both pilots must agree on who is flying so they do not pull the yoke in opposite directions.

```mermaid
flowchart TD
  Probe["Health Probe / Witness"] -->|"3 consecutive failures"| Decision{"Quorum confirms failure?"}
  Decision -- "No" --> Keep["Keep current primary"]
  Decision -- "Yes" --> Fence["1. Fence old primary"]
  Fence --> Promote["2. Promote standby to primary"]
  Promote --> Route["3. Update DNS / LB routing"]
```

### Active-passive vs. active-active failover
- **Active-passive:** One primary handles traffic while a standby waits. Simpler data consistency, brief interruption during promotion.
- **Active-active:** Multiple instances or regions serve traffic simultaneously. If one fails, load balancers route around it with minimal disruption, though data synchronization is more complex.

### When failover helps
- **Hardware or zone failure:** A host crashes, a rack loses power, or an availability zone becomes unreachable.
- **Planned maintenance:** Draining and failing over cleanly lets you patch or upgrade the primary with minimal downtime.

## Intermediate

Failover is easy to draw on a whiteboard and notoriously tricky in production because **failure detection is ambiguous**: a slow node or a partitioned network looks identical to a dead node from the outside.

### Trade-offs and failure modes
- **Split-brain:** If the old primary is isolated rather than dead, both old and new primaries can accept writes simultaneously, causing silent data divergence.
- **Failover flapping:** Overly sensitive health checks trigger unnecessary failovers on brief GC pauses or packet loss; each flip drops active connections and flushes caches.
- **Grey failures:** A node passes `/healthz` (returning 200 OK) while failing 80% of database writes due to a full disk or hung thread pool—shallow health checks miss this completely.
- **Thundering herd on the new target:** Shifting 100% of traffic onto a cold standby with empty caches and uninitialized connection pools can knock it over immediately.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Health-check interval | `2s–10s` | Balances detection speed vs. probe overhead |
| Failure threshold | `3–5 consecutive` | Prevents false failovers on single-packet blips |
| DNS TTL | `30s–60s` | Controls how fast DNS-based failover propagates |
| Lease / heartbeat TTL | `10s–30s` | Bounds how long a partitioned leader can act before stepping down |

### Common mistakes
- **Auto-failback without verification:** Automatically switching back the moment the old node comes online causes double disruption and risks losing writes made on the temporary primary.
- **Testing failover only in staging:** Staging rarely has production connection-pool counts, replication lag, or DNS caching behavior.
- **Ignoring downstream dependencies:** Failing over an API tier to Zone B while its database remains in Zone A adds cross-zone latency and can still fail if Zone A is degraded.
