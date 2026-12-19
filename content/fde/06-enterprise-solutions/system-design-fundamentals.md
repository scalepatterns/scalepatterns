---
slug: system-design-fundamentals
number: 365
title: System Design
track: fde-enterprise-solutions
summary: >-
  Structured end-to-end system design methodology: capacity estimation, data
  modeling, API contracts, scaling, and reliability trade-offs.
verifiedAt: "2026-12-04"
sources:
  - title: Google SRE — Designing Reliable Systems
    org: Google SRE
    url: https://sre.google/sre-book/introduction/
    type: engineering-guide
    verifiedAt: "2026-12-04"
  - title: AWS Builders' Library — Timeouts, Retries, and Backoff with Jitter
    org: AWS
    url: https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/
    type: engineering-guide
    verifiedAt: "2026-12-04"
prerequisites:
  - solution-architecture
  - postgresql
related:
  - load-balancing
  - caching
  - rate-limiting
  - circuit-breakers
quiz:
  beginner:
    - question: What is the first step in a structured system design process?
      options:
        - Pick a NoSQL database immediately
        - Clarify functional requirements, scale/traffic assumptions, and reliability/latency SLOs
        - Write Kubernetes YAML
        - Choose a frontend CSS library
      answer: 1
      explanation: >-
        Requirements and scale constraints (10 RPS vs 100k RPS, read-heavy vs
        write-heavy) drive every subsequent architectural decision.
    - question: Why do stateless application servers make horizontal scaling straightforward?
      options:
        - Any instance behind a load balancer can handle any request because shared state lives in external stores (DB, Redis, S3)
        - Stateless servers need no CPU
        - Stateless servers never call databases
        - They bypass TLS
      answer: 0
      explanation: >-
        Externalizing session and application state allows load balancers to
        distribute traffic freely and autoscale instances up or down.
    - question: What is a single point of failure (SPOF)?
      options:
        - Any component whose failure brings down the entire system because there is no redundancy or failover
        - A fast SQL query
        - A load balancer health check
        - A unit test failure
      answer: 0
      explanation: >-
        Identifying and eliminating SPOFs (single DB node without standby,
        single-AZ deployment) is central to reliable system design.
  intermediate:
    - question: During back-of-the-envelope capacity estimation, a system handles 10M requests/day. Roughly how many requests per second (RPS) is that on average (and at 3x peak)?
      options:
        - ~115 RPS average, ~350 RPS peak
        - ~10,000 RPS average
        - ~1 RPS average
        - ~1,000,000 RPS average
      answer: 0
      explanation: >-
        86,400 seconds/day (~10^5); 10^7 / 86,400 ≈ 116 RPS average, and a 3x
        peak factor gives ~350 RPS.
    - question: When a downstream dependency starts timing out, how do circuit breakers and load shedding protect the caller?
      options:
        - By retrying 100 times per request
        - By failing fast once error thresholds trip and shedding excess load so worker threads and queues do not saturate
        - By disabling health checks
        - By increasing client timeouts to 10 minutes
      answer: 1
      explanation: >-
        Failing fast prevents cascading thread-pool exhaustion across upstream
        services while giving the degraded dependency room to recover.
    - question: Which combination best scales a read-heavy relational workload (95% reads, 5% writes)?
      options:
        - Removing all indexes
        - Read-through caching (Redis/CDN) for hot keys plus PostgreSQL read replicas for cache misses
        - Single-threaded SQLite
        - Synchronous 2PC across 10 shards
      answer: 1
      explanation: >-
        Caching absorbs repetitive reads in sub-millisecond memory, while read
        replicas scale remaining analytical or uncached queries.
scenario:
  prompt: >-
    You are asked to design an enterprise webhook & AI enrichment pipeline that
    must ingest 500 events/sec during bursts, enrich each event via an external
    LLM API (500 ms p95), and guarantee no events are lost if the LLM provider
    has a 5-minute outage.
  hints:
    - Separate fast ingestion from slow enrichment using a durable queue.
    - Include idempotency, backoff, DLQ, and backpressure.
  answer: >-
    Put a stateless ingestion API behind an ALB that validates signatures,
    deduplicates via an idempotency key, persists/enqueues to a durable queue
    (SQS/Kafka), and returns 202 Accepted. Have autoscaled workers consume at a
    rate-limited pace with exponential backoff + jitter and a Dead Letter Queue
    for poison messages, buffering safely during any 5-minute LLM outage.
---

## Beginner

**System Design** is the craft of composing compute, storage, networking, and resilience patterns to meet explicit scale, latency, and reliability goals. For Forward Deployed Engineers, structured system design turns vague customer expectations into concrete capacity plans and failure-resilient architectures.

### The 5-Step System Design Framework

1. **Clarify Scope & Constraints**: Active users, average vs peak RPS, data volume, p95/p99 latency SLOs, consistency needs, and compliance rules.
2. **Capacity Estimation**: Back-of-the-envelope QPS, daily storage growth, network bandwidth, and LLM token budget.
3. **High-Level Architecture**: Clients -> Load Balancer -> Stateless Services -> Caches / Databases / Queues.
4. **Data Model & APIs**: Core entities, composite indexes, partitioning keys, and idempotent contracts.
5. **Bottlenecks & Failure Modes**: Eliminating SPOFs, handling traffic spikes, retries with jitter, circuit breakers, and observability.

## Intermediate

### Core Scaling & Reliability Levers

Every architectural choice trades one resource or complexity for another. Adding a cache slashes database load but introduces invalidation staleness; moving work to a queue absorbs traffic spikes but shifts callers to eventual consistency. Always state the exact failure mode you are mitigating and the operational complexity you are accepting.

| Bottleneck | Primary Remedy | Trade-off |
| :--- | :--- | :--- |
| Hot reads on DB | Redis cache-aside + CDN | Cache invalidation complexity / staleness |
| Write-heavy bursts | Durable queue + async workers | Eventual consistency instead of sync result |
| Slow external APIs | Timeouts, circuit breakers, bulkheads | Partial degradation / fallback UX |
| Large table scans | Composite indexes, partitioning, read replicas | Extra write amplification & storage |

### Resilience Under Partial Failure

In production, external LLM APIs, payment gateways, and legacy ERPs degrade intermittently. Protect your core service by setting strict per-hop timeouts, isolating slow workloads into separate worker pools (bulkheads), deduplicating retried writes with idempotency keys, and routing poison messages to Dead Letter Queues for safe replay without blocking healthy traffic or exhausting shared database connection pools under sustained load.

## Worked Example

```text
Capacity Estimate (Enterprise Document Pipeline):
- 1,000,000 docs/day ≈ 12 docs/sec avg, ~60 docs/sec peak (5x burst)
- Avg doc size: 200 KB -> 200 GB/day raw S3 storage (~73 TB/year)
- Chunks per doc: 20 -> 20M vectors/day
- Architecture: Fast 202 ingestion -> S3 + SQS -> Autoscaled GPU/API workers -> RDS + pgvector
```
