---
slug: case-discord-live-migrations
number: 398
title: "Discord: Trillion-Message Migrations & Coalescing"
track: "production-case-studies"
summary: >-
  Evolving live message storage from MongoDB to Cassandra to ScyllaDB without
  write downtime, plus Rust request coalescing for hot partitions.
prerequisites:
  - database-migrations
  - partitioning
  - sharding
related:
  - database-migrations
  - single-flight-locks
  - case-figma-postgres-sharding
quiz:
  beginner:
    - question: >-
        Why did Discord partition chat messages by (channel_id, time_bucket)
        instead of just channel_id?
      options:
        - Time buckets enable SQL JOINs across servers
        - >-
          To prevent active multi-year channels from growing into massive,
          unbounded partitions that choke single storage nodes
        - To delete all messages after 10 seconds
        - To store images inside DNS records
      answer: 1
      explanation: >-
        Bounding each partition to a fixed time window (e.g., 10 days) keeps
        partition sizes predictable and makes fetching recent messages a fast
        sequential read.
    - question: >-
        What problem pushed Discord to migrate from Apache Cassandra to
        ScyllaDB?
      options:
        - Cassandra only runs on Windows servers
        - Cassandra does not support replication
        - >-
          JVM garbage-collection pauses, heavy compaction toil, and hot
          partition latency spikes across 177 nodes
        - ScyllaDB replaces TCP with SMTP
      answer: 2
      explanation: >-
        C++-based ScyllaDB eliminated stop-the-world JVM GC pauses and improved
        tail latency while cutting the cluster footprint from 177 to 72 nodes.
    - question: >-
        What does 'request coalescing' in Discord's Rust data services do during
        a viral channel spike?
      options:
        - Drops every message containing mentions
        - >-
          Collapses hundreds of identical concurrent read queries for the same
          hot message partition into one database query and fans out the result
        - Reboots the database node to clear RAM
        - Disables authentication checks
      answer: 1
      explanation: >-
        When thousands of users click an `@everyone` ping simultaneously,
        single-flight coalescing ensures the database executes the read once.
  intermediate:
    - question: >-
        During a live zero-downtime migration from an old cluster to a new
        cluster, what is the safest sequence of traffic steps?
      options:
        - Turn off the old cluster, copy files overnight, turn on the new cluster
        - Switch writes immediately without backfilling historical data
        - >-
          Dual-write to both clusters, backfill historical rows, shadow-read and
          verify parity, shift reads, then stop writing to the old cluster
        - Only migrate 50% of columns permanently
      answer: 2
      explanation: >-
        Dual-writing plus historical backfill and shadow reads lets you verify
        exact data consistency before trusting the new cluster with live reads.
    - question: >-
        Why did moving from Cassandra to ScyllaDB alone NOT solve viral
        `@everyone` read storms?
      options:
        - ScyllaDB cannot store strings
        - >-
          Even a fast C++ database node has finite I/O and CPU per partition;
          application-tier coalescing is needed to absorb extreme read skew
        - Rust services blocked TCP ports
        - Time buckets doubled write amplification
      answer: 1
      explanation: >-
        Storage engines scale horizontally by partitioning, so extreme skew on a
        single hot key still concentrates traffic onto one replica set unless
        coalesced upstream.
    - question: >-
        During a dual-write migration, a write succeeds on the old DB but fails
        on the new DB. How should you prevent silent divergence?
      options:
        - Ignore the failure because users will refresh
        - >-
          Log/enqueue failed secondary writes to a reconciliation/repair stream
          and verify row checksums before cutover
        - Roll back the old DB write after returning 200 OK
        - Stop all reads globally
      answer: 1
      explanation: >-
        Tracking failed dual-writes in an async repair queue (combined with
        continuous parity checks) ensures no gaps remain during cutover.
scenario:
  prompt: >
    Your messaging platform runs a 90-node JVM wide-column database storing 400B
    messages. Stop-the-world GC pauses spike p99 reads past 1.5s, and viral
    broadcast channels overwhelm single partitions. You need to migrate to a
    new storage cluster without taking writes down.


    Outline the live migration phases and the hot-partition protection layer.
  hints:
    - >-
      Use dual-write + throttled backfill + shadow read parity before read
      cutover.
    - >-
      Pair `(channel_id, time_bucket)` keys with upstream `singleflight`
      request coalescing.
  answer: >
    1. **Deploy data-service proxy + coalescing:** Route reads/writes through a
    stateless data-service tier that implements `singleflight` request
    coalescing keyed by `(channel_id, bucket)` so hot bursts hit the DB once.

    2. **Dual-write + repair queue:** Write to Old DB (source of truth) and
    asynchronously/safely mirror to New DB, enqueueing any New DB write failures
    to a reconciliation worker.

    3. **Throttled backfill + shadow reads:** Stream historical partitions to
    New DB at bounded IOPS, run shadow reads comparing checksums/counts, then
    shift live reads gradually (`1% -> 100%`) before retiring Old DB writes.
tradeoff:
  constraint: >-
    Trillions of messages outgrew MongoDB RAM, then hit JVM GC pauses, heavy
    compaction I/O, and hot-partition read storms across 177 Cassandra nodes.
  decision: >-
    Migrate live workloads to C++ ScyllaDB (cutting to 72 nodes without GC
    pauses) behind Rust data services performing single-flight request
    coalescing and consistent-hash routing.
  tradeoffAccepted: >-
    High engineering complexity running multi-stage zero-downtime migrations,
    maintaining a custom Rust middleware tier, and giving up ad-hoc SQL joins.
  flipCondition: >-
    Without extreme `@everyone` hot-partition skew, standard cache-aside with
    sharded storage is simpler than operating custom coalescing middleware.
---

## Beginner

Changing a database engine or schema while serving millions of live writes per second is like changing the tires on a moving bus. Discord's evolution—**MongoDB → Cassandra → ScyllaDB + Rust Data Services**—demonstrates both **how to migrate without write downtime** and **how to protect hot partitions**.

**Analogy:** If 5,000 fans knock on a store window at the exact same second asking "What's the score?", a smart clerk answers once into a megaphone instead of walking back to the scoreboard 5,000 times. That megaphone is **request coalescing**.

```mermaid
flowchart LR
  API["API Monolith"] --> Rust["Rust Data Services (Request Coalescing + Routing)"]
  Rust -- "1. Dual Write + Backfill" --> OldDB["Legacy Cluster (Source of Truth)"]
  Rust -- "2. Shadow Read & Cutover" --> NewDB["ScyllaDB Cluster (72 Nodes, No GC)"]
```

### Three core lessons from Discord
1. **Bound every partition:** Partitioning by `(channel_id, time_bucket)` stops a 5-year-old busy channel from becoming an infinitely growing single-node bottleneck.
2. **Eliminate stop-the-world pauses:** Moving from JVM-based Cassandra (177 nodes) to C++-based ScyllaDB (72 nodes, thread-per-core) removed unpredictable GC tail-latency spikes.
3. **Coalesce hot reads upstream:** Even the fastest database melts if thousands of concurrent clients read the exact same partition simultaneously.

## Intermediate

### Zero-Downtime Migration Playbook

| Phase | Reads Served By | Writes Sent To | Safety Gate |
| :--- | :--- | :--- | :--- |
| **1. Dual-Write** | Old DB | Old DB (sync) + New DB (mirrored) | Log/queue failed New DB writes for repair |
| **2. Historical Backfill** | Old DB | Both | Rate-limit backfill workers so live IOPS stay safe |
| **3. Shadow Read** | Old DB | Both | Compare New DB shadow responses against Old DB asynchronously |
| **4. Canary Cutover** | 1% → 100% New DB | Both (Old becomes fallback) | Instant rollback flag to Old DB if parity or p99 regresses |
| **5. Decommission** | New DB | New DB only | Keep Old DB snapshot cold during rollback window |

### Request Coalescing (`singleflight`) on Hot Partitions
When a popular server posts a message, thousands of connected clients fetch the same recent bucket within milliseconds. Discord's Rust data services deduplicate in-flight queries for the same `(channel_id, time_bucket)` key: the first caller queries ScyllaDB, while concurrent callers await the same future and share the result.

### Consistent hashing & compaction ergonomics
- **Topology-aware routing:** Rust data services also maintain consistent-hash routing aware of database replica tokens so requests hit coordinator nodes holding local replicas, cutting unnecessary intra-cluster network hops.
- **Bounded compaction & tombstone hygiene:** Keeping time buckets finite avoids massive tombstones from infinite delete sweeps, while C++ Seastar thread-per-core scheduling isolates disk I/O from request handling so compaction never stalls tail latency.

## Worked Example

An illustrative `singleflight` request-coalescing wrapper showing how concurrent hot-partition reads collapse into one database query:

```ts
class SingleFlight<T> {
  private inflight = new Map<string, Promise<T>>();

  async do(key: string, fn: () => Promise<T>): Promise<T> {
    const existing = this.inflight.get(key);
    if (existing) {
      return existing;
    }
    const promise = fn().finally(() => {
      this.inflight.delete(key);
    });
    this.inflight.set(key, promise);
    return promise;
  }
}

const coalescer = new SingleFlight<string[]>();

async function fetchLatestMessages(channelId: string, bucket: number): Promise<string[]> {
  const key = `${channelId}:${bucket}`;
  return coalescer.do(key, async () => {
    // Executed once even if 1,000 callers request this hot bucket concurrently
    return [`msg_1_in_${key}`, `msg_2_in_${key}`];
  });
}

void fetchLatestMessages("chan_general", 202612);
```
