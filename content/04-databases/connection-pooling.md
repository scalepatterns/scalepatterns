---
slug: connection-pooling
number: 28
title: Connection Pooling
track: databases
summary: >-
  A connection pool reuses database connections, avoiding expensive handshakes
  and bounding concurrent work.
prerequisites: []
related:
  - timeouts
  - backpressure
  - read-replicas
quiz:
  beginner:
    - question: >-
        Why is opening a brand-new database connection for every HTTP request
        expensive?
      options:
        - >-
          Each new connection requires a TCP handshake, TLS negotiation,
          authentication, and server process/thread allocation
        - Databases delete all cached indexes whenever a client disconnects
        - SQL queries cannot run over reused connections
        - TLS only works on the first 10 connections
      answer: 0
      explanation: >-
        Establishing a connection takes milliseconds of network and CPU overhead
        (TCP + TLS + auth) and consumes megabytes of DB RAM per backend process.
    - question: What are the two main jobs of a database connection pool?
      options:
        - Encrypting disk volumes and running backups
        - >-
          Reusing open connections across requests and capping maximum
          concurrent DB connections
        - Sharding tables automatically and electing leaders
        - Converting SQL queries into GraphQL
      answer: 1
      explanation: >-
        A pool eliminates repeated handshake latency by keeping warm connections
        ready and protects the database from connection exhaustion by queuing or
        rejecting excess callers.
    - question: >-
        What happens when all connections in a pool are busy and a new request
        arrives?
      options:
        - The request bypasses the pool and runs without authentication
        - The database automatically drops the oldest table
        - >-
          The request waits in a bounded queue until a connection is returned or
          a pool checkout timeout expires
        - The pool doubles its size infinitely with no limit
      answer: 2
      explanation: >-
        Well-configured pools queue callers briefly and fail fast with a
        checkout timeout if no connection frees up, preventing unbounded memory
        growth.
  intermediate:
    - question: >-
        You have 40 app pods, each configured with a local pool of max_size=25,
        connected to a PostgreSQL server with max_connections=500. What is the
        main risk?
      options:
        - Read replicas will fall behind by 24 hours
        - PostgreSQL will run out of disk space
        - Pods will stop using TLS
        - >-
          40 x 25 = 1,000 potential connections exceed PostgreSQL's
          max_connections=500, causing connection rejections during traffic
          spikes
      answer: 3
      explanation: >-
        Per-pod pools multiply by pod count (especially during autoscaling). An
        external transaction pooler like PgBouncer or smaller per-pod pools keep
        total DB connections bounded.
    - question: >-
        Why does setting a database pool size to 500 on an 8-core database
        server often reduce throughput compared to a pool size of ~20–40?
      options:
        - >-
          Too many active connections cause CPU context-switching, lock
          contention, and cache thrashing
        - Databases can only parse 20 SQL queries per second
        - TCP ports are limited to 40 per server
        - Connection pools disable B-tree indexes above 50 connections
      answer: 0
      explanation: >-
        A database has finite CPU cores and I/O channels; beyond a modest
        concurrency sweet spot, extra active backends contend on CPU, locks, and
        memory.
    - question: >-
        What is the key caveat of 'transaction pooling' mode (e.g., in
        PgBouncer) compared to 'session pooling'?
      options:
        - Transaction pooling cannot be used with PostgreSQL
        - >-
          Session-level state like SET variables, temporary tables, or advisory
          locks leaks or breaks across different clients
        - Transaction pooling disables ACID guarantees
        - Session pooling is faster for serverless functions
      answer: 1
      explanation: >-
        In transaction pooling, a server connection is returned to the pool as
        soon as COMMIT/ROLLBACK finishes, so session-scoped state (SET, temp
        tables, prepared statements without protocol support) does not persist
        safely.
scenario:
  prompt: >
    During a traffic spike, your Kubernetes deployment autoscales from 10 to 80
    API pods.

    Each pod uses an ORM pool with `max_connections = 20`.

    Suddenly, PostgreSQL rejects new connections with `FATAL: remaining
    connection slots are reserved`, and existing pods experience 15-second
    timeouts.

    Database CPU was only 45% before the spike, and average query time is 4 ms.


    Diagnose why the outage happened and design a fix that scales to 100+ pods.
  hints:
    - Multiply 80 pods by 20 connections per pod.
    - >-
      Consider how an external pooler (e.g., PgBouncer) and pool checkout
      timeouts change the math.
  answer: >
    1. **Connection math explosion:** 80 pods x 20 connections = 1,600
    connections, exceeding PostgreSQL's `max_connections` (typically 100–500)
    even though queries only take 4 ms and DB CPU is low.

    2. **Immediate & architectural fixes:**
       - Deploy a **centralized transaction pooler** (e.g., PgBouncer in transaction mode) in front of PostgreSQL, multiplexing thousands of app connections onto ~30–60 actual DB server connections.
       - Reduce per-pod pool `max_size` (e.g., `5–10`) and set a short **pool acquire timeout** (e.g., `500 ms–1 s`) so pods fail fast instead of hanging for 15 seconds.
       - Add **idle connection reaping** and `statement_timeout` so slow/leaked queries cannot hold connections indefinitely.
---

## Beginner

**Connection pooling** keeps a cache of open, authenticated database connections that application threads reuse across requests instead of opening and closing a new connection every time.

**Analogy:** Instead of building a new highway lane every time a car wants to cross a bridge and tearing it down afterward, a connection pool maintains a fixed number of open lanes that cars share one after another.

```mermaid
flowchart LR
  R1["Request 1"] --> Pool["Connection Pool (max 20)"]
  R2["Request 2"] --> Pool
  R3["Request 3"] --> Pool
  Pool -- "Reuse warm conn" --> DB["Database (20 active conns)"]
  Pool -- "Queue if all busy" --> Wait["Wait up to acquireTimeout"]
```

### When to use connection pooling
- **Almost every backend service:** Web APIs, workers, and microservices talking to relational databases benefit immediately from reusing TCP/TLS sessions.
- **Serverless or autoscaling workloads:** Short-lived functions need an external proxy/pooler so thousands of invocations do not overwhelm database connection limits.

### When a local pool alone isn't enough
- **Many horizontally scaled pods:** 100 pods each holding 20 idle connections still equals 2,000 connections on the database server.
- **Multi-tenant or spiky workloads:** A central pooler (like PgBouncer or RDS Proxy) is needed to multiplex many client connections onto fewer database backends.

## Intermediate

Connection pooling balances **low checkout latency** against **database concurrency limits**. More connections do not mean more throughput; once active queries exceed available CPU cores and I/O bandwidth, adding connections increases context-switching and lock contention.

### Trade-offs and failure modes
- **Pool sizing (`connections` vs. CPU cores):** For OLTP workloads, a small number of active database connections (often roughly $2\times$ to $4\times$ CPU cores, plus a modest buffer for I/O wait) outperforms hundreds of concurrent connections.
- **Session vs. transaction pooling:**
  - *Session pooling:* Assigns a DB connection for the entire client session. Safe for `SET` parameters, temp tables, and session advisory locks, but scales poorly with many idle clients.
  - *Transaction pooling:* Assigns a DB connection only for the duration of a single transaction. Multiplexes thousands of app clients onto dozens of DB connections, but breaks session-scoped state.
- **Connection leaks:** If application code checks out a connection (or starts a transaction) and forgets to release it on an exception path, the pool slowly drains until all requests time out.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Max pool size | `5–20` per pod (or `20–80` total at DB) | Bounds concurrent queries to avoid DB thrashing |
| Acquire / checkout timeout | `250 ms–2 s` | Fails fast under saturation instead of piling up threads |
| Idle timeout | `1 min–10 min` | Closes unused connections during low traffic |
| Max lifetime | `30 min–1 hr` (with jitter) | Rotates connections cleanly across DB failovers and DNS updates |

### Common mistakes
- **Setting `max_pool_size` without checking `pod_count * max_pool_size`:** Autoscaling pods from 5 to 50 can silently exceed the database's `max_connections`.
- **Infinite or huge acquire timeouts:** Waiting 30 seconds for a pool slot causes request queues to back up and triggers upstream retry storms.
- **Skipping health checks / `maxLifetime`:** Stale connections after a database failover or NAT timeout cause sudden bursts of errors on first use.

## Worked Example

Suppose an API runs `25` Kubernetes pods, each with `max_pool_size = 10`, talking to a PostgreSQL primary with `8` vCPUs and `max_connections = 200`. Direct connections (`25 * 10 = 250`) would exhaust `max_connections` and cause heavy context switching. Placing **PgBouncer in transaction pooling mode** in front of PostgreSQL decouples pod count from DB backends:

```ini
[pgbouncer]
pool_mode = transaction
max_client_conn = 1000
default_pool_size = 32      ; ~4x DB vCPUs active at once
reserve_pool_size = 8
reserve_pool_timeout = 2
server_idle_timeout = 300
server_lifetime = 1800
```

Application pods can then keep small local pools (`max_pool_size = 10`) with `acquireTimeout = 1000ms` and **disable prepared-statement / session-level `SET` assumptions** that break across pooled transactions.
