---
slug: read-replicas
number: 29
title: Read Replicas
track: databases
summary: >-
  Read replicas offload read traffic and can improve availability, though
  asynchronous replication introduces lag.
prerequisites:
  - replication
related:
  - eventual-consistency
  - caching
  - connection-pooling
quiz:
  beginner:
    - question: What is the primary reason teams add read replicas to a database?
      options:
        - To double write throughput for INSERT statements
        - To eliminate the need for database indexes
        - >-
          To scale read-heavy workloads by routing SELECT queries away from the
          primary
        - To store backups without copying data
      answer: 2
      explanation: >-
        Read replicas receive a copy of changes from the primary and serve
        read-only queries, freeing primary CPU and I/O for writes and critical
        reads.
    - question: >-
        Why might a user not immediately see their newly created profile post if
        the app reads from an asynchronous read replica?
      options:
        - Read replicas only sync once per week
        - HTTP GET requests cannot reach read replicas
        - Read replicas delete INSERTed rows after 5 seconds
        - >-
          Replication lag means the replica has not yet applied the latest write
          from the primary
      answer: 3
      explanation: >-
        With asynchronous replication, the primary commits and returns success
        before the replica finishes replaying the WAL/binlog, creating a brief
        stale-read window.
    - question: >-
        What happens if an application accidentally sends an INSERT or UPDATE to
        a read replica?
      options:
        - The replica rejects the write because it is in read-only mode
        - The replica silently drops the write and returns 200 OK
        - The replica promotes itself to primary automatically
        - The write is queued for 24 hours
      answer: 0
      explanation: >-
        Read replicas enforce read-only mode to prevent split-brain divergence;
        writes must always go to the primary.
  intermediate:
    - question: >-
        How can an application guarantee 'read-your-own-writes' consistency
        while still using read replicas for most traffic?
      options:
        - Disable all indexes on the primary
        - >-
          Route a user's reads to the primary (or wait for the replica's
          LSN/GTID to catch up) for a short window after they perform a write
        - Add more read replicas until lag hits zero
        - Use UDP instead of TCP for SQL queries
      answer: 1
      explanation: >-
        Session pinning (routing reads to the primary briefly after a write) or
        LSN/GTID wait-for-position ensures users see their own mutations without
        sacrificing replica offload for everyone else.
    - question: >-
        If a read replica is lagging by 30 seconds and your health check removes
        it from the read pool, what failure mode can happen next?
      options:
        - All existing data on the lagging replica is erased
        - The primary stops accepting writes
        - >-
          The remaining replicas and the primary receive the shifted read load,
          potentially overloading them in a cascade
        - Connection pools automatically switch to sharding
      answer: 2
      explanation: >-
        Ejecting a lagging replica shifts its traffic onto the remaining nodes;
        if they were already near capacity, lag and CPU spike across the whole
        fleet.
    - question: >-
        Why can long-running analytical queries on a PostgreSQL read replica
        cause either query cancellation or replication lag?
      options:
        - PostgreSQL forbids SELECT queries longer than 100 ms on replicas
        - Read replicas cannot run JOINs
        - Analytic queries encrypt the WAL stream
        - >-
          Hot standby conflicts: vacuum on the primary removes row versions
          still needed by the replica's long query, forcing a pause or
          cancellation
      answer: 3
      explanation: >-
        Hot standby conflicts occur when WAL replay needs to remove dead tuples
        that a long-running replica query is still reading; tuning
        max_standby_streaming_delay trades query cancellation against
        replication lag.
scenario:
  prompt: >
    Your social app has 1 primary PostgreSQL instance and 3 read replicas.

    After a marketing campaign, write traffic triples and replica lag climbs
    from 20 ms to 8 seconds.

    Users complain that after editing their bio or posting a comment, refreshing
    the page shows the old version, so they re-submit the form multiple times.

    Meanwhile, a daily analytics export runs for 20 minutes on Replica 3 and
    keeps failing with `canceling statement due to conflict with recovery`.


    Explain both issues and propose concrete fixes.
  hints:
    - >-
      Address read-your-own-writes for interactive users separately from the
      analytics workload.
    - >-
      Look at hot_standby_feedback / max_standby_streaming_delay or isolating
      analytics.
  answer: >
    1. **Stale reads after writes:** Asynchronous replicas lag by 8 seconds
    under heavy write load. Fix this by **routing post-write reads to the
    primary** for a short session window (e.g., 10–15 seconds after a user
    writes, tracked via cookie/session timestamp or LSN) and adding
    idempotency/UI disable-on-submit so users do not double-post.

    2. **Analytics query conflicts:** Replica 3 is hitting hot-standby recovery
    conflicts because primary `VACUUM` removes old row versions while the
    20-minute query is still running.

    3. **Isolating analytics:** Dedicate a separate **analytics replica** with a
    higher `max_standby_streaming_delay` (or `hot_standby_feedback = on`,
    watching primary bloat), or export to a data warehouse, so interactive read
    replicas stay fast and low-lag.
---

## Beginner

**Read replicas** are read-only copies of a primary database that continuously receive changes from the primary and serve `SELECT` queries. They let you scale read capacity horizontally without changing your application's data model.

**Analogy:** A primary database is like a chef writing recipes in a master cookbook. Read replicas are photocopies placed at other counters so dozens of assistants can read ingredients at the same time without crowding the chef.

```mermaid
flowchart LR
  App["Application"] -- "Writes (INSERT/UPDATE)" --> Primary["Primary DB"]
  App -- "Reads (SELECT)" --> LB["Read Balancer"]
  LB --> R1["Read Replica 1"]
  LB --> R2["Read Replica 2"]
  Primary -. "Async WAL / Binlog" .-> R1
  Primary -. "Async WAL / Binlog" .-> R2
```

### When to use read replicas
- **Read-heavy workloads:** Applications where 80%–95% of queries are reads (feeds, product catalogs, dashboards).
- **Workload isolation:** Running heavy reporting or BI queries on a dedicated replica so they do not compete with primary OLTP writes.
- **Geographic read locality:** Placing replicas closer to regional users to cut read latency.

### When not to rely on read replicas
- **Write-heavy bottlenecks:** Read replicas still have to apply every write from the primary, so they do not scale write throughput (consider sharding instead).
- **Strict read-after-write flows:** Financial balances, auth token checks, or inventory deductions right after a write should read from the primary.

## Intermediate

Read replicas trade **freshness (replication lag)** for **read scalability and isolation**. Because replication is usually asynchronous, replicas trail the primary by milliseconds—or seconds to minutes during heavy write bursts or network congestion.

### Trade-offs and failure modes
- **Read-your-own-writes anomaly:** A user updates their profile on the primary and immediately reloads from a lagging replica, seeing stale data. Mitigate by pinning that user's reads to the primary for a short TTL or waiting for the replica's LSN/GTID to catch up.
- **Cascading overload on replica ejection:** If health checks pull a lagging replica out of rotation, its read traffic shifts to the remaining replicas (or the primary), which can push them into lag as well.
- **Replication lag from single-threaded or unindexed apply:** Even if the primary is fine, a replica doing heavy `SELECT` I/O or missing an index (in row-based replication without PKs) can fall far behind.
- **Hot standby conflicts (PostgreSQL):** Long-running `SELECT` queries on a replica can block WAL replay or get canceled when the primary vacuums rows the replica query still needs.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Max lag threshold (router) | `100 ms–2 s` | Stops routing interactive reads to overly stale replicas |
| Read-after-write pin window | `5 s–30 s` | Routes a user's reads to primary right after their write |
| `max_standby_streaming_delay` | `30 s` (OLTP) / `15 min` (BI) | Controls whether long replica queries are canceled or delay WAL apply |
| Replica count | `1–5` per region | Balances read headroom against primary WAL-sending overhead |

### Common mistakes
- **Routing critical auth or payment checks to replicas:** Reading a stale permission or balance after an update causes security or correctness bugs.
- **Using read replicas to "fix" missing indexes:** Unindexed full-table scans will saturate 5 replicas just as easily as 1 primary.
- **Not monitoring replication lag per replica:** Without lag alerts, replicas can silently serve minutes-old data.
