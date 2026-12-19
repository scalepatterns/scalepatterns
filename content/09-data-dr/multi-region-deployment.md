---
slug: multi-region-deployment
number: 86
title: Multi-Region Deployment
track: data-dr
summary: >-
  Multi-region systems use active-passive for simpler failover or active-active
  for lower regional latency and higher availability.
prerequisites:
  - replication
  - failover
related:
  - disaster-recovery
  - cap-theorem
  - latency
quiz:
  beginner:
    - question: >-
        What are the two main reasons teams deploy across multiple geographic
        regions?
      options:
        - To eliminate the need for unit tests and CI/CD
        - To reduce cloud egress costs to zero
        - >-
          To lower latency for geographically distributed users and survive a
          full region outage
        - To avoid using HTTPS
      answer: 2
      explanation: >-
        Serving users from a nearby region reduces round-trip network latency,
        and having independent regional stacks protects against regional cloud
        outages.
    - question: 'In an active-passive multi-region setup, where do production writes go?'
      options:
        - Equally to all regions at once
        - To a DNS server
        - To the user's browser only
        - >-
          To a single active primary region, while passive regions stay ready
          for failover
      answer: 3
      explanation: >-
        Active-passive routes all writes to one primary region, avoiding
        multi-writer conflicts at the cost of higher write latency for distant
        users.
    - question: >-
        Why is active-active multi-region harder for stateful databases than for
        stateless APIs?
      options:
        - >-
          Two regions accepting concurrent writes to the same record can
          conflict and require replication or consensus across high-latency WAN
          links
        - Stateless APIs do not use TCP
        - Databases cannot run in Europe or Asia
        - Active-active disables load balancers
      answer: 0
      explanation: >-
        Stateless compute scales effortlessly across regions, whereas stateful
        databases must either coordinate writes across the globe (adding
        latency) or resolve concurrent write conflicts.
  intermediate:
    - question: >-
        If you use synchronous cross-region database replication (e.g., US-East
        to EU-West, ~80 ms RTT) on every write, what happens to your write
        latency and availability?
      options:
        - Write latency drops to 1 ms and availability reaches 100%
        - >-
          Every write pays at least one ~80 ms cross-region round trip, and
          writes stall if the WAN link partitions
        - Only reads are affected; writes remain local
        - Replication lag increases to 24 hours
      answer: 1
      explanation: >-
        Synchronous quorum across distant regions is bounded by the speed of
        light (~80 ms RTT) and trades availability during a WAN partition (CP in
        CAP theorem).
    - question: >-
        What is 'data residency' (data sovereignty), and how does it affect
        multi-region architecture?
      options:
        - A DNS routing algorithm
        - A technique for compressing JSON payloads
        - >-
          A requirement that certain users' data (e.g., EU GDPR) must stay
          physically stored and processed within specific geographic borders
        - A rule that all databases must use SSDs
      answer: 2
      explanation: >-
        Regulatory rules often forbid replicating EU customer PII to US regions,
        requiring region-pinned shards or cell-based architectures.
    - question: >-
        How does a 'cell-based' or 'geo-sharded' active-active architecture
        avoid cross-region write conflicts?
      options:
        - By disabling writes altogether
        - By running a single global SQLite file
        - By using UDP instead of TCP
        - >-
          By pinning each tenant or user's home data to a single primary region
          while routing their requests there via global DNS/edge
      answer: 3
      explanation: >-
        Geo-sharding gives each user a single authoritative home region for
        writes, avoiding multi-master conflicts while still serving local users
        fast.
scenario:
  prompt: >
    Your SaaS product currently runs in `us-east-1` only.

    European customers complain about 250 ms API latency, and enterprise buyers
    are asking for regional outage resilience.

    Your database is a write-heavy PostgreSQL cluster with strict uniqueness
    constraints (e.g., inventory reservations).


    Compare **active-passive** vs **active-active** vs **geo-sharded
    (home-region)** designs for this workload and recommend one with concrete
    trade-offs.
  hints:
    - >-
      Consider what happens to strict uniqueness constraints (inventory) under
      asynchronous multi-master writes.
    - >-
      Think about whether users in Europe mostly interact with European data or
      global shared inventory.
  answer: >
    - **Active-passive (`us-east-1` primary, `eu-west-1` warm standby):** Simple
    consistency (no write conflicts) and provides regional DR, but **does not
    fix EU write latency** because writes still cross the Atlantic.

    - **True active-active multi-master:** Fixes read/write latency locally if
    async, but **breaks strict inventory uniqueness** (two regions can sell the
    last item simultaneously). Making it synchronous across regions adds ~80–120
    ms per write and hurts availability on WAN blips.

    - **Geo-sharded / Cell-based (Recommended if tenants/inventory are
    regional):** Pin EU tenants to `eu-west-1` as their authoritative write
    region (with DR replica in `eu-central-1` or `us-east-1`), and US tenants to
    `us-east-1`. Global edge routing sends each tenant to their home region. If
    inventory is truly global and contested, keep a single-region or
    consensus-backed owner for inventory writes and deploy read replicas + edge
    caching in EU to cut read latency.
---

## Beginner

A **multi-region deployment** runs your application across two or more geographically separate cloud regions (for example, `us-east-1` and `eu-west-1`) to reduce user latency and survive an entire region going offline.

**Analogy:** A coffee chain with shops in both New York and London serves local customers fast instead of shipping coffee across the ocean. For a shared loyalty points balance, though, both shops need a way to keep the ledger accurate without double-spending.

```mermaid
flowchart TD
  Edge["Global GeoDNS / Anycast Edge"] -->|"US Users"| US["US Region: API + DB"]
  Edge -->|"EU Users"| EU["EU Region: API + DB"]
  US <-->|"Async or Consensus Replication"| EU
```

### Active-passive vs. active-active
- **Active-passive:** One region serves all writes; the second region stays on standby (pilot light or warm standby) for disaster recovery.
- **Active-active:** Both regions actively serve live user traffic simultaneously, routed by proximity or tenant affinity.

### When to go multi-region
- **Global user base:** Physics (speed of light in fiber) adds ~70–150 ms round-trip time across oceans.
- **Strict availability SLAs:** Surviving a full regional cloud outage requires running outside a single region.

## Intermediate

Multi-region architecture is governed by the **speed of light** and **cross-region egress costs**. Every cross-region synchronous hop adds tens of milliseconds, and replicating terabytes across regions incurs significant network charges.

### Trade-offs and failure modes
- **Synchronous vs. asynchronous replication:** Synchronous cross-region writes guarantee zero data loss (`RPO = 0`) but add 50–150 ms to every write and halt writes if the inter-region link partitions. Asynchronous replication keeps writes fast locally but risks data loss on failover and causes **stale reads** across regions.
- **Write conflicts in active-active:** If two regions update the same row concurrently under async replication, you need conflict resolution (Last-Write-Wins, CRDTs, or application-level merge)—which is unsafe for balances or unique reservations.
- **Cross-region chatty services:** Deploying an API in `eu-west-1` that still makes 10 sequential calls back to a database in `us-east-1` makes latency *worse*, not better.
- **Cost multiplication:** Running active-active doubles baseline compute, observability, and cross-region data transfer bills.

### Architecture patterns compared

| Pattern | Read latency | Write latency | Consistency | Operational complexity |
| --- | --- | --- | --- | --- |
| Single-region + CDN | Fast (cached) | Slow for distant users | Strong | Low |
| Active-passive DR | Fast in primary | Fast in primary | Strong | Medium |
| Geo-sharded (home region) | Fast locally | Fast locally | Strong per tenant | Medium–High |
| Global active-active (async) | Fast everywhere | Fast everywhere | Eventual (conflicts) | High |

### Common mistakes
- **Moving compute without moving data:** Putting API pods in Europe while the database stays in Virginia causes 10x worse tail latency due to cross-ocean DB round trips.
- **Ignoring data-residency laws:** Replicating EU user PII into US regions without legal/compliance controls can violate GDPR.
- **Never testing traffic drain:** If you cannot drain 100% of one region's traffic to the other during normal operations, active-active will fail when you actually need it.
