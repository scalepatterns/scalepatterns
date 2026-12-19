---
slug: horizontal-scaling
number: 46
title: Horizontal Scaling
track: runtime-caching
summary: >-
  Horizontal scaling adds more instances behind a load balancer or partitioner
  to handle higher load.
prerequisites:
  - load-balancing
related:
  - vertical-scaling
  - autoscaling
  - sharding
quiz:
  beginner:
    - question: What does horizontal scaling (scaling out) mean?
      options:
        - Upgrading a single server to a faster CPU and more RAM
        - Compressing database tables on disk
        - Adding more independent instances or nodes to share the workload
        - Increasing the font size in monitoring dashboards
      answer: 2
      explanation: >-
        Horizontal scaling increases capacity by running more machines or pods
        in parallel rather than making one machine bigger.
    - question: Why is statelessness so important for horizontally scaled web servers?
      options:
        - Stateless servers do not need network interfaces
        - Stateless servers bypass TLS handshakes
        - Stateless servers never use memory
        - >-
          Any instance can handle any request, allowing a load balancer to
          distribute traffic freely and replace failed nodes
      answer: 3
      explanation: >-
        If user session state is stored in local server memory, requests must
        stick to one node and losing that node drops user sessions.
    - question: >-
        What is a major availability advantage of horizontal scaling over
        vertical scaling?
      options:
        - >-
          If one instance crashes or needs maintenance, other instances keep
          serving traffic
        - Horizontal scaling eliminates all software bugs
        - Horizontal scaling requires zero network communication
        - Horizontal scaling is always free
      answer: 0
      explanation: >-
        Running multiple instances across availability zones removes the single
        point of failure inherent in a single large server.
  intermediate:
    - question: >-
        Which factor most commonly stops a horizontally scaled application from
        scaling linearly?
      options:
        - Too many availability zones
        - >-
          A shared stateful bottleneck such as a single primary database,
          distributed lock, or coordination step
        - Using HTTP/2
        - Running stateless containers
      answer: 1
      explanation: >-
        Per Amdahl's Law, any serialized or shared bottleneck (e.g., a single
        write-master DB or global lock) caps total throughput regardless of app
        instance count.
    - question: >-
        How do you horizontally scale a stateful service like a database or
        in-memory cache?
      options:
        - >-
          Put a round-robin load balancer in front of independent unlinked
          databases
        - Store all data in local browser cookies
        - >-
          Partition (shard) the data by key across nodes and/or use replication
          for reads
        - Disable all indexes
      answer: 2
      explanation: >-
        Stateful nodes must coordinate ownership of data—typically via
        consistent hashing or range sharding for writes and replication for read
        scale.
    - question: Why can sticky sessions (session affinity) hurt horizontal scaling?
      options:
        - They double TLS encryption strength
        - They make DNS TTLs infinite
        - They prevent HTTP GET requests
        - >-
          They cause uneven load distribution across nodes and break user
          sessions when an instance scales in or restarts
      answer: 3
      explanation: >-
        Pinning users to specific instances prevents the load balancer from
        rebalancing load evenly and undermines rolling deployments.
scenario:
  prompt: >
    Your checkout API currently runs on 2 large VMs behind a load balancer,
    storing shopping carts in local in-memory maps with sticky sessions enabled.

    Traffic is growing 4x for an upcoming sale, and you want to scale out
    horizontally to 12 stateless instances across 3 availability zones.


    What architectural changes are required before you can safely scale out to
    12 instances?
  hints:
    - >-
      What happens to a user's shopping cart if sticky sessions are removed or
      an instance restarts?
    - >-
      Check what downstream dependencies (like DB connections and background
      cron jobs) might break when 2 instances become 12.
  answer: >
    1. **Externalize session and cart state:** Move shopping carts out of local
    instance memory into a shared, low-latency store (e.g., Redis cluster or
    database) so any of the 12 instances can serve any request.

    2. **Disable sticky sessions:** Switch the load balancer to
    least-connections or round-robin with health checks so load distributes
    evenly across all 3 AZs.

    3. **Guard singleton background jobs:** If the app runs scheduled tasks
    in-process, move them to a dedicated worker or use leader
    election/distributed locks so 12 instances don't run the same cron 12 times.

    4. **Size downstream connection pools:** Verify total DB connections (`12
    instances x pool_size`) fit within database limits or place a connection
    pooler (e.g., PgBouncer) in front of the DB.
---

## Beginner

**Horizontal scaling** (scaling out) increases system capacity by adding more machines, containers, or nodes to work in parallel, rather than upgrading a single machine. A load balancer or partitioner distributes incoming requests or data across the pool of instances.

**Analogy:** Instead of hiring one superhero barista who can make 10 coffees at once, you open five espresso stations side by side so five baristas serve customers simultaneously—and if one barista takes a break, the other four keep the line moving.

```mermaid
flowchart TD
  Client["Clients"] --> LB["Load Balancer"]
  LB --> N1["Instance 1"]
  LB --> N2["Instance 2"]
  LB --> N3["Instance 3"]
  N1 --> Store["Shared State: Redis or DB"]
  N2 --> Store
  N3 --> Store
```

### When to scale horizontally
- **High availability requirements:** Running at least 2–3 instances across availability zones survives hardware failures and zero-downtime deployments.
- **Stateless web and worker tiers:** Services that externalize state to a database, cache, or object store scale out cleanly.
- **Beyond single-machine limits:** When traffic or dataset size exceeds what the largest available server can hold.

### When horizontal scaling adds friction
- **Small, tightly coupled workloads:** If a single modest server handles 10x your peak load, managing distributed coordination may be unnecessary complexity.

## Intermediate

Horizontal scaling unlocks nearly unbounded capacity for embarrassingly parallel workloads, but **coordination overhead** and **shared bottlenecks** determine how far it actually scales.

### Trade-offs and failure modes
- **Stateless vs. stateful scaling:** Stateless app servers scale out trivially behind a load balancer. Stateful systems (databases, caches, stream processors) require **sharding/partitioning** (consistent hashing or range partitioning) and **replication**, introducing cross-node network hops and consistency trade-offs.
- **Amdahl's Law bottlenecks:** Scaling the API tier from 10 to 100 instances will not increase throughput if all 100 instances contend on the same primary database row, distributed lock, or unpooled connection limit.
- **Operational complexity:** More instances mean distributed logging, service discovery, rolling deployments, and handling partial failures where 2 of 50 nodes misbehave.

### Design checklist & knobs

| Aspect | Typical practice | Purpose |
| --- | --- | --- |
| Minimum instances | `>= 2–3` across AZs | Eliminates single point of failure |
| Session state | Externalized (Redis/DB/JWT) | Allows any node to serve any request |
| DB pool per instance | `max_db_conns / max_instances` | Prevents connection exhaustion at scale |
| Partitioning strategy | Consistent hashing or tenant key | Spreads stateful load evenly |

### Common mistakes
- **Relying on sticky sessions:** Sticky sessions hide local state bugs until a node restarts or traffic skews onto one hot instance.
- **Running in-process cron jobs on every instance:** Scaling from 1 to 10 instances causes every scheduled job to fire 10 times concurrently unless guarded by a lock or moved to a scheduler.
- **Ignoring network and serialization cost:** Splitting a monolith or sharding data turns fast in-memory calls into network RPCs.
