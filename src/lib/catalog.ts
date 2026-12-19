import { AI_TOPICS, AI_TRACKS } from "./ai-catalog";
import { CASE_STUDY_TOPICS, CASE_STUDY_TRACKS } from "./case-studies-catalog";
import { FDE_TOPICS, FDE_TRACKS } from "./fde-catalog";
import {
  AI_PRODUCTION_CASE_TOPICS,
  PRODUCTION_CASE_TOPICS,
  PRODUCTION_CASE_TRACKS,
} from "./production-cases-catalog";
import { SEC_TOPICS, SEC_TRACKS } from "./security-catalog";

export type StreamId = "system-design" | "ai-engineering" | "security-engineering" | "fde";

export interface StreamDef {
  id: StreamId;
  title: string;
  shortTitle: string;
  description: string;
  badge: string;
}

export const STREAMS: StreamDef[] = [
  {
    id: "system-design",
    title: "System Design & SRE",
    shortTitle: "SRE",
    description:
      "Distributed systems, traffic infrastructure, databases, observability, security, production case studies, and incident operations.",
    badge: "14 Tracks · 143 Topics · 10 Simulators",
  },
  {
    id: "ai-engineering",
    title: "AI Engineering",
    shortTitle: "AI",
    description:
      "LLMs, RAG, AI system design, agents & memory, evals, AI security, production AI case studies, and MLOps — cross-linked with shared SRE foundations.",
    badge: "10 Tracks · 219+ Topics · 3 AI Simulators",
  },
  {
    id: "security-engineering",
    title: "Security Engineering",
    shortTitle: "SEC",
    description:
      "Threat modeling, IAM, cryptography, AppSec, supply chain, Zero Trust, security observability, containers, and the R-C-V-T framework.",
    badge: "1 Track · 48 Topics · Shared Foundations",
  },
  {
    id: "fde",
    title: "Forward Deployed Engineering",
    shortTitle: "FDE",
    description:
      "90-day Forward Deployed Engineer roadmap: software foundations, backend APIs, LLM & RAG systems, AI agents, cloud production, and enterprise solution delivery.",
    badge: "90 Days · 6 Modules · 59 Topics · 12 Deliverables",
  },
];

export type SimulatorId =
  | "retry-timeline"
  | "request-flow"
  | "rate-limiter"
  | "cache"
  | "queue"
  | "saga"
  | "concurrency"
  | "latency"
  | "deployment"
  | "replication"
  | "token-budget"
  | "rag-pipeline"
  | "eval-gate";

export interface TrackDeliverable {
  title: string;
  description: string;
}

export interface Track {
  number: number;
  slug: string;
  stream: StreamId;
  title: string;
  folder: string;
  description: string;
  duration?: string;
  sharedTopics?: string[];
  deliverables?: TrackDeliverable[];
}

export interface CatalogTopic {
  number: number;
  slug: string;
  title: string;
  track: string;
  summary: string;
  simulator?: SimulatorId;
}

export const SRE_TRACKS: Array<Omit<Track, "stream">> = [
  {
    number: 1,
    slug: "traffic",
    title: "Traffic & Application Infrastructure",
    folder: "01-traffic",
    description: "Ingress controls, caching, load balancing, containers, orchestration, and service discovery.",
  },
  {
    number: 2,
    slug: "resilience",
    title: "Resilience & Fault Tolerance",
    folder: "02-resilience",
    description: "Circuit breakers, timeouts, retries, backoff with jitter, and idempotency.",
  },
  {
    number: 3,
    slug: "messaging",
    title: "Messaging & Event-Driven Systems",
    folder: "03-messaging",
    description: "Queues, pub/sub, event-driven architecture, sagas, DLQs, and real-time transports.",
  },
  {
    number: 4,
    slug: "databases",
    title: "Databases & Distributed Systems",
    folder: "04-databases",
    description: "Indexing, query plans, pooling, replication, sharding, consensus, and concurrency control.",
  },
  {
    number: 5,
    slug: "runtime-caching",
    title: "Runtime, Scaling & Caching",
    folder: "05-runtime-caching",
    description: "Memory management, thread safety, backpressure, autoscaling, CDNs, and cache invalidation.",
  },
  {
    number: 6,
    slug: "releases",
    title: "Releases & Deployment Safety",
    folder: "06-releases",
    description: "Feature flags, blue-green, canary, rolling deployments, rollbacks, and health probes.",
  },
  {
    number: 7,
    slug: "observability",
    title: "Observability & SRE",
    folder: "07-observability",
    description: "Monitoring, structured logging, distributed tracing, metrics, alerts, SLIs, SLOs, and error budgets.",
  },
  {
    number: 8,
    slug: "security",
    title: "Security, Identity & Application Defense",
    folder: "08-security",
    description: "Secrets, IAM, OAuth, JWTs, TLS, encryption, WAF, DDoS, and web vulnerability defenses.",
  },
  {
    number: 9,
    slug: "data-dr",
    title: "Data Change & Disaster Recovery",
    folder: "09-data-dr",
    description: "Backward-compatible migrations, schema evolution, backups, failover, multi-region, and chaos.",
  },
  {
    number: 10,
    slug: "performance-networking",
    title: "Cost, Performance & Networking",
    folder: "10-performance-networking",
    description: "Cost engineering, cold starts, tail latency, network partitions, clock skew, DNS, TCP/UDP, and gRPC.",
  },
  {
    number: 11,
    slug: "apis-iac",
    title: "APIs, IaC & Build Engineering",
    folder: "11-apis-iac",
    description: "Webhooks, API/semantic versioning, Terraform, Helm, build caching, and dependency management.",
  },
  {
    number: 12,
    slug: "operations",
    title: "Production Operations & Incident Leadership",
    folder: "12-operations",
    description: "Incident command, sustainable on-call rotations, runbooks, and blameless postmortems.",
  },
];

export const SRE_TOPICS: CatalogTopic[] = [
  // 01 · TRAFFIC & APPLICATION INFRASTRUCTURE
  {
    number: 1,
    slug: "rate-limiting",
    title: "Rate Limiting",
    track: "traffic",
    summary: "Rate limiting protects capacity and enforces fair usage across clients.",
    simulator: "rate-limiter",
  },
  {
    number: 2,
    slug: "caching",
    title: "Caching",
    track: "traffic",
    summary: "Caching lowers latency and backend load by reusing previously computed or fetched data.",
    simulator: "cache",
  },
  {
    number: 3,
    slug: "load-balancing",
    title: "Load Balancing",
    track: "traffic",
    summary: "Load balancing distributes traffic across healthy instances and helps absorb failure.",
    simulator: "request-flow",
  },
  {
    number: 4,
    slug: "reverse-proxies",
    title: "Reverse Proxies",
    track: "traffic",
    summary: "A reverse proxy sits in front of upstream services to terminate TLS, route requests, cache responses, and enforce controls.",
    simulator: "cache",
  },
  {
    number: 5,
    slug: "api-gateways",
    title: "API Gateways",
    track: "traffic",
    summary: "An API gateway centralizes ingress concerns such as authentication, routing, quotas, and observability.",
    simulator: "rate-limiter",
  },
  {
    number: 6,
    slug: "ci-cd",
    title: "CI/CD",
    track: "traffic",
    summary: "Continuous integration validates changes through builds, tests, and scanning; continuous delivery promotes tested artifacts safely.",
  },
  {
    number: 7,
    slug: "docker",
    title: "Docker",
    track: "traffic",
    summary: "Docker packages an application and its dependencies in a portable container image.",
  },
  {
    number: 8,
    slug: "kubernetes",
    title: "Kubernetes",
    track: "traffic",
    summary: "Kubernetes continuously reconciles declared desired state with actual cluster state.",
  },
  {
    number: 9,
    slug: "service-discovery",
    title: "Service Discovery",
    track: "traffic",
    summary: "Service discovery lets clients find changing service instances without hard-coding IPs.",
    simulator: "request-flow",
  },

  // 02 · RESILIENCE & FAULT TOLERANCE
  {
    number: 10,
    slug: "circuit-breakers",
    title: "Circuit Breakers",
    track: "resilience",
    summary: "A circuit breaker stops calls to a dependency when failures cross a threshold.",
    simulator: "retry-timeline",
  },
  {
    number: 11,
    slug: "timeouts",
    title: "Timeouts",
    track: "resilience",
    summary: "A timeout puts an upper bound on waiting for a dependency so resources do not pile up.",
    simulator: "retry-timeline",
  },
  {
    number: 12,
    slug: "retries",
    title: "Retries",
    track: "resilience",
    summary: "Retries help recover from transient failures but can multiply load during outages.",
    simulator: "retry-timeline",
  },
  {
    number: 13,
    slug: "exponential-backoff",
    title: "Exponential Backoff",
    track: "resilience",
    summary: "With exponential backoff, retry delay grows after each failure, typically capped and randomized with jitter.",
    simulator: "retry-timeline",
  },
  {
    number: 14,
    slug: "idempotency",
    title: "Idempotency",
    track: "resilience",
    summary: "An operation is idempotent when repeating it has the same intended effect as doing it once.",
    simulator: "saga",
  },

  // 03 · MESSAGING & EVENT-DRIVEN SYSTEMS
  {
    number: 15,
    slug: "message-queues",
    title: "Message Queues",
    track: "messaging",
    summary: "A message queue decouples producers and consumers and smooths traffic spikes.",
    simulator: "queue",
  },
  {
    number: 16,
    slug: "pub-sub",
    title: "Pub/Sub",
    track: "messaging",
    summary: "Publish/subscribe delivers events from publishers to interested subscribers, often enabling fan-out.",
    simulator: "queue",
  },
  {
    number: 17,
    slug: "event-driven-architecture",
    title: "Event-Driven Architecture",
    track: "messaging",
    summary: "Event-driven services react to domain facts such as OrderCreated rather than relying only on synchronous calls.",
    simulator: "queue",
  },
  {
    number: 18,
    slug: "distributed-transactions",
    title: "Distributed Transactions",
    track: "messaging",
    summary: "A distributed transaction coordinates state changes that span independently managed systems.",
    simulator: "saga",
  },
  {
    number: 19,
    slug: "saga-pattern",
    title: "Saga Pattern",
    track: "messaging",
    summary: "A saga models a long-running business transaction as local transactions with compensating steps.",
    simulator: "saga",
  },
  {
    number: 20,
    slug: "dead-letter-queues",
    title: "Dead Letter Queues",
    track: "messaging",
    summary: "A DLQ stores messages that repeatedly fail processing so poison events do not block normal throughput.",
    simulator: "queue",
  },
  {
    number: 21,
    slug: "cron-jobs",
    title: "Cron Jobs",
    track: "messaging",
    summary: "Cron jobs run scheduled tasks such as cleanup, batch reporting, or reconciliation.",
  },
  {
    number: 22,
    slug: "websockets",
    title: "WebSockets",
    track: "messaging",
    summary: "WebSockets provide long-lived, bidirectional communication after an HTTP upgrade, useful for live collaboration or chat.",
  },
  {
    number: 23,
    slug: "long-polling",
    title: "Long Polling",
    track: "messaging",
    summary: "With long polling, the client makes a request that the server holds until an event arrives or a timeout expires.",
  },
  {
    number: 24,
    slug: "server-sent-events",
    title: "Server-Sent Events",
    track: "messaging",
    summary: "SSE sends one-way server-to-browser updates over an HTTP text/event-stream connection.",
  },

  // 04 · DATABASES & DISTRIBUTED SYSTEMS
  {
    number: 25,
    slug: "database-indexing",
    title: "Database Indexing",
    track: "databases",
    summary: "Indexes speed selective lookups and joins, often using B-trees, at the cost of additional storage and write overhead.",
  },
  {
    number: 26,
    slug: "query-optimization",
    title: "Query Optimization",
    track: "databases",
    summary: "Query optimization starts with a slow query's execution plan, row estimates, scans, joins, locks, and I/O.",
  },
  {
    number: 27,
    slug: "n-plus-1-queries",
    title: "N+1 Queries",
    track: "databases",
    summary: "An N+1 query pattern issues one parent query and another query for each returned item, producing excessive database round trips.",
  },
  {
    number: 28,
    slug: "connection-pooling",
    title: "Connection Pooling",
    track: "databases",
    summary: "A connection pool reuses database connections, avoiding expensive handshakes and bounding concurrent work.",
    simulator: "queue",
  },
  {
    number: 29,
    slug: "read-replicas",
    title: "Read Replicas",
    track: "databases",
    summary: "Read replicas offload read traffic and can improve availability, though asynchronous replication introduces lag.",
    simulator: "replication",
  },
  {
    number: 30,
    slug: "sharding",
    title: "Sharding",
    track: "databases",
    summary: "Sharding distributes data across separate database nodes using a shard key, increasing write and storage capacity.",
    simulator: "replication",
  },
  {
    number: 31,
    slug: "partitioning",
    title: "Partitioning",
    track: "databases",
    summary: "Partitioning splits a table or dataset into logical sections, often by date, tenant, or range.",
  },
  {
    number: 32,
    slug: "replication",
    title: "Replication",
    track: "databases",
    summary: "Replication copies data to other nodes for availability, read scale, or geographic locality.",
    simulator: "replication",
  },
  {
    number: 33,
    slug: "leader-election",
    title: "Leader Election",
    track: "databases",
    summary: "Leader election selects one node to coordinate a task or own writes.",
    simulator: "replication",
  },
  {
    number: 34,
    slug: "cap-theorem",
    title: "CAP Theorem",
    track: "databases",
    summary: "During a network partition, a distributed data system cannot guarantee both linearizable consistency and availability for every request.",
    simulator: "replication",
  },
  {
    number: 35,
    slug: "eventual-consistency",
    title: "Eventual Consistency",
    track: "databases",
    summary: "Eventual consistency means replicas converge if updates stop and communication recovers, without requiring immediate freshness.",
    simulator: "replication",
  },
  {
    number: 36,
    slug: "optimistic-locking",
    title: "Optimistic Locking",
    track: "databases",
    summary: "Optimistic locking assumes collisions are uncommon and checks a version or timestamp at commit time.",
    simulator: "concurrency",
  },
  {
    number: 37,
    slug: "pessimistic-locking",
    title: "Pessimistic Locking",
    track: "databases",
    summary: "Pessimistic locking reserves a row or resource before modification to prevent conflicting work.",
    simulator: "concurrency",
  },
  {
    number: 38,
    slug: "distributed-locks",
    title: "Distributed Locks",
    track: "databases",
    summary: "A distributed lock coordinates exclusive access across processes, often using a lease and fencing tokens.",
    simulator: "concurrency",
  },
  {
    number: 39,
    slug: "race-conditions",
    title: "Race Conditions",
    track: "databases",
    summary: "A race condition occurs when correctness depends on unpredictable interleaving of concurrent operations.",
    simulator: "concurrency",
  },
  {
    number: 40,
    slug: "deadlocks",
    title: "Deadlocks",
    track: "databases",
    summary: "A deadlock occurs when tasks wait on each other in a cycle and none can proceed.",
    simulator: "concurrency",
  },

  // 05 · RUNTIME, SCALING & CACHING
  {
    number: 41,
    slug: "memory-leaks",
    title: "Memory Leaks",
    track: "runtime-caching",
    summary: "A memory leak is memory retained or allocated longer than intended, causing rising usage, GC pressure, or OOM kills.",
  },
  {
    number: 42,
    slug: "garbage-collection",
    title: "Garbage Collection",
    track: "runtime-caching",
    summary: "Garbage collection reclaims unreachable managed memory, reducing manual memory errors at the cost of CPU and occasional pauses.",
  },
  {
    number: 43,
    slug: "thread-safety",
    title: "Thread Safety",
    track: "runtime-caching",
    summary: "Thread-safe code behaves correctly under concurrent execution without data corruption or race conditions.",
    simulator: "concurrency",
  },
  {
    number: 44,
    slug: "backpressure",
    title: "Backpressure",
    track: "runtime-caching",
    summary: "Backpressure prevents fast producers from overwhelming slower consumers.",
    simulator: "queue",
  },
  {
    number: 45,
    slug: "autoscaling",
    title: "Autoscaling",
    track: "runtime-caching",
    summary: "Autoscaling dynamically adjusts compute capacity based on observed demand or queue depth.",
    simulator: "request-flow",
  },
  {
    number: 46,
    slug: "horizontal-scaling",
    title: "Horizontal Scaling",
    track: "runtime-caching",
    summary: "Horizontal scaling adds more instances behind a load balancer or partitioner to handle higher load.",
    simulator: "request-flow",
  },
  {
    number: 47,
    slug: "vertical-scaling",
    title: "Vertical Scaling",
    track: "runtime-caching",
    summary: "Vertical scaling increases the CPU, RAM, or I/O resources of a single instance.",
    simulator: "request-flow",
  },
  {
    number: 48,
    slug: "cdn",
    title: "CDN",
    track: "runtime-caching",
    summary: "A CDN serves content from globally distributed edge points, reducing latency, bandwidth, and origin load.",
    simulator: "cache",
  },
  {
    number: 49,
    slug: "edge-caching",
    title: "Edge Caching",
    track: "runtime-caching",
    summary: "Edge caching keeps eligible responses near users at PoPs while balancing freshness and cache-control headers.",
    simulator: "cache",
  },
  {
    number: 50,
    slug: "cache-invalidation",
    title: "Cache Invalidation",
    track: "runtime-caching",
    summary: "Cache invalidation keeps cached results compatible with underlying data changes via TTLs, deletes, or write-through.",
    simulator: "cache",
  },

  // 06 · RELEASES & DEPLOYMENT SAFETY
  {
    number: 51,
    slug: "feature-flags",
    title: "Feature Flags",
    track: "releases",
    summary: "Feature flags separate code deployment from feature exposure, enabling gradual rollouts and instant kill switches.",
    simulator: "deployment",
  },
  {
    number: 52,
    slug: "blue-green-deployment",
    title: "Blue-Green Deployment",
    track: "releases",
    summary: "Blue-green maintains two production-capable environments and switches traffic from the old to the new after verification.",
    simulator: "deployment",
  },
  {
    number: 53,
    slug: "canary-releases",
    title: "Canary Releases",
    track: "releases",
    summary: "A canary release exposes a small portion of production traffic to a new version before wider rollout.",
    simulator: "deployment",
  },
  {
    number: 54,
    slug: "rolling-deployments",
    title: "Rolling Deployments",
    track: "releases",
    summary: "A rolling deployment gradually replaces old instances with new ones in batches.",
    simulator: "deployment",
  },
  {
    number: 55,
    slug: "rollbacks",
    title: "Rollbacks",
    track: "releases",
    summary: "Rollback returns a service to a known-good state when a release degrades reliability.",
    simulator: "deployment",
  },
  {
    number: 56,
    slug: "health-checks",
    title: "Health Checks",
    track: "releases",
    summary: "Health checks tell automation whether a service is functioning, testing an appropriate depth of health.",
    simulator: "request-flow",
  },
  {
    number: 57,
    slug: "liveness-readiness-probes",
    title: "Liveness & Readiness Probes",
    track: "releases",
    summary: "Liveness determines when Kubernetes should restart a container; readiness determines whether a pod receives Service traffic.",
    simulator: "request-flow",
  },

  // 07 · OBSERVABILITY & SRE
  {
    number: 58,
    slug: "monitoring",
    title: "Monitoring",
    track: "observability",
    summary: "Monitoring watches known health signals and compares system behavior against expected bounds.",
  },
  {
    number: 59,
    slug: "logging",
    title: "Logging",
    track: "observability",
    summary: "Structured logs capture discrete events and diagnostic context for debugging and auditing.",
  },
  {
    number: 60,
    slug: "distributed-tracing",
    title: "Distributed Tracing",
    track: "observability",
    summary: "Tracing follows a request across service boundaries using propagated trace and span context.",
  },
  {
    number: 61,
    slug: "metrics",
    title: "Metrics",
    track: "observability",
    summary: "Metrics are numerical time series: counters track cumulative events, gauges track current values, and histograms capture distributions.",
    simulator: "latency",
  },
  {
    number: 62,
    slug: "alerts",
    title: "Alerts",
    track: "observability",
    summary: "An effective alert prompts a specific action and preferably indicates customer impact.",
  },
  {
    number: 63,
    slug: "slos",
    title: "SLOs",
    track: "observability",
    summary: "An SLO sets a reliability target for a specific user-visible service behavior, such as 99.9% good requests over 30 days.",
    simulator: "latency",
  },
  {
    number: 64,
    slug: "slis",
    title: "SLIs",
    track: "observability",
    summary: "An SLI is the measured service behavior underlying an SLO, such as good requests divided by eligible requests.",
    simulator: "latency",
  },
  {
    number: 65,
    slug: "error-budgets",
    title: "Error Budgets",
    track: "observability",
    summary: "An error budget is the unreliability allowed by an SLO, balancing feature velocity against reliability work.",
    simulator: "latency",
  },
  {
    number: 66,
    slug: "observability",
    title: "Observability",
    track: "observability",
    summary: "Observability is the ability to infer a system's internal behavior from emitted signals when investigating novel failures.",
  },

  // 08 · SECURITY, IDENTITY & APPLICATION DEFENSE
  {
    number: 67,
    slug: "secrets-management",
    title: "Secrets Management",
    track: "security",
    summary: "Secrets should live in a controlled vault or secret manager with rotation and audit logs, never in source code or images.",
  },
  {
    number: 68,
    slug: "iam",
    title: "IAM",
    track: "security",
    summary: "Identity and access management defines who or what can perform specific actions on resources under least privilege.",
  },
  {
    number: 69,
    slug: "oauth",
    title: "OAuth",
    track: "security",
    summary: "OAuth 2.x delegates authorization, allowing clients to access scoped resources with tokens without sharing user passwords.",
  },
  {
    number: 70,
    slug: "jwt-rotation",
    title: "JWT Rotation",
    track: "security",
    summary: "JWT security relies on short-lived access tokens and safe signing-key rotation via JWKS.",
  },
  {
    number: 71,
    slug: "tls",
    title: "TLS",
    track: "security",
    summary: "TLS authenticates the server and encrypts traffic in transit; mutual TLS also authenticates clients.",
  },
  {
    number: 72,
    slug: "encryption-at-rest",
    title: "Encryption at Rest",
    track: "security",
    summary: "Encryption at rest protects stored data on disks, volumes, databases, and backups from unauthorized physical or snapshot access.",
  },
  {
    number: 73,
    slug: "encryption-in-transit",
    title: "Encryption in Transit",
    track: "security",
    summary: "Encryption in transit protects data between clients and services against interception and tampering, typically with TLS.",
  },
  {
    number: 74,
    slug: "waf",
    title: "WAF",
    track: "security",
    summary: "A web application firewall applies HTTP-layer rules to block or challenge common malicious patterns such as SQLi, XSS, and bots.",
  },
  {
    number: 75,
    slug: "ddos-protection",
    title: "DDoS Protection",
    track: "security",
    summary: "DDoS defenses absorb or filter malicious traffic using edge capacity, anycast, network controls, and L7 rate limiting.",
    simulator: "rate-limiter",
  },
  {
    number: 76,
    slug: "cors",
    title: "CORS",
    track: "security",
    summary: "Cross-Origin Resource Sharing is a browser mechanism controlling which origins can read cross-origin responses.",
  },
  {
    number: 77,
    slug: "csrf",
    title: "CSRF",
    track: "security",
    summary: "Cross-site request forgery tricks a browser into sending an authenticated state-changing request when cookies are sent automatically.",
  },
  {
    number: 78,
    slug: "sql-injection",
    title: "SQL Injection",
    track: "security",
    summary: "SQL injection happens when untrusted input alters query structure instead of being bound as parameters.",
  },
  {
    number: 79,
    slug: "xss",
    title: "XSS",
    track: "security",
    summary: "Cross-site scripting executes attacker-controlled script in another user's browser due to missing output encoding or sanitization.",
  },
  {
    number: 80,
    slug: "ssrf",
    title: "SSRF",
    track: "security",
    summary: "Server-side request forgery exploits a server's ability to fetch attacker-influenced URLs, potentially reaching internal metadata or services.",
  },

  // 09 · DATA CHANGE & DISASTER RECOVERY
  {
    number: 81,
    slug: "database-migrations",
    title: "Database Migrations",
    track: "data-dr",
    summary: "Production database migrations should be backward compatible with both old and new application versions.",
  },
  {
    number: 82,
    slug: "schema-versioning",
    title: "Schema Versioning",
    track: "data-dr",
    summary: "Schema versioning tracks data contract changes so producers and consumers can evolve independently.",
  },
  {
    number: 83,
    slug: "disaster-recovery",
    title: "Disaster Recovery",
    track: "data-dr",
    summary: "Disaster recovery restores critical services within RPO and RTO targets after major regional or data-loss events.",
  },
  {
    number: 84,
    slug: "backups",
    title: "Backups",
    track: "data-dr",
    summary: "Backups preserve recoverable data independently of the live system and must be regularly restore-tested.",
  },
  {
    number: 85,
    slug: "failover",
    title: "Failover",
    track: "data-dr",
    summary: "Failover moves traffic or leadership from a failed instance or site to a healthy one.",
    simulator: "request-flow",
  },
  {
    number: 86,
    slug: "multi-region-deployment",
    title: "Multi-Region Deployment",
    track: "data-dr",
    summary: "Multi-region systems use active-passive for simpler failover or active-active for lower regional latency and higher availability.",
    simulator: "replication",
  },
  {
    number: 87,
    slug: "chaos-engineering",
    title: "Chaos Engineering",
    track: "data-dr",
    summary: "Chaos engineering validates resilience hypotheses through controlled failures such as instance loss or latency injection.",
    simulator: "request-flow",
  },

  // 10 · COST, PERFORMANCE & NETWORKING
  {
    number: 88,
    slug: "cost-optimization",
    title: "Cost Optimization",
    track: "performance-networking",
    summary: "Cost optimization treats spend as an engineering constraint alongside latency and reliability.",
  },
  {
    number: 89,
    slug: "cold-starts",
    title: "Cold Starts",
    track: "performance-networking",
    summary: "A cold start is extra latency when an on-demand runtime, container, or function initializes before serving work.",
    simulator: "latency",
  },
  {
    number: 90,
    slug: "serverless-limits",
    title: "Serverless Limits",
    track: "performance-networking",
    summary: "Serverless platforms impose execution duration, memory/CPU, payload, concurrency, and networking limits.",
  },
  {
    number: 91,
    slug: "latency",
    title: "Latency",
    track: "performance-networking",
    summary: "Latency is the time taken by an operation, measured end-to-end or broken down by component.",
    simulator: "latency",
  },
  {
    number: 92,
    slug: "throughput",
    title: "Throughput",
    track: "performance-networking",
    summary: "Throughput measures completed work per unit time, such as requests or messages per second.",
    simulator: "queue",
  },
  {
    number: 93,
    slug: "p99-latency",
    title: "P99 Latency",
    track: "performance-networking",
    summary: "P99 latency is the value at or below which 99% of measured operations complete; the slowest 1% take longer.",
    simulator: "latency",
  },
  {
    number: 94,
    slug: "tail-latency",
    title: "Tail Latency",
    track: "performance-networking",
    summary: "Tail latency refers to the slow end of the response-time distribution, such as p95, p99, and p99.9, amplified by fan-out.",
    simulator: "latency",
  },
  {
    number: 95,
    slug: "network-partitions",
    title: "Network Partitions",
    track: "performance-networking",
    summary: "A network partition prevents some nodes from communicating even while they remain healthy.",
    simulator: "replication",
  },
  {
    number: 96,
    slug: "clock-skew",
    title: "Clock Skew",
    track: "performance-networking",
    summary: "Clock skew is disagreement between machine clocks caused by drift or synchronization delays.",
  },
  {
    number: 97,
    slug: "dns",
    title: "DNS",
    track: "performance-networking",
    summary: "DNS maps names to records through hierarchical recursive resolution and TTL-based caching.",
  },
  {
    number: 98,
    slug: "tcp-vs-udp",
    title: "TCP vs UDP",
    track: "performance-networking",
    summary: "TCP provides an ordered, reliable byte stream with congestion and flow control; UDP trades reliability for low overhead.",
  },
  {
    number: 99,
    slug: "http2-http3",
    title: "HTTP/2 & HTTP/3",
    track: "performance-networking",
    summary: "HTTP/2 multiplexes streams over TCP with header compression; HTTP/3 runs over QUIC to eliminate TCP head-of-line blocking.",
  },
  {
    number: 100,
    slug: "grpc",
    title: "gRPC",
    track: "performance-networking",
    summary: "gRPC is an RPC framework commonly using Protocol Buffers over HTTP/2, supporting unary and streaming calls.",
  },

  // 11 · APIS, IaC & BUILD ENGINEERING
  {
    number: 101,
    slug: "webhooks",
    title: "Webhooks",
    track: "apis-iac",
    summary: "Webhooks push events to subscriber endpoints via HTTP, requiring retries, signatures, and idempotency.",
    simulator: "retry-timeline",
  },
  {
    number: 102,
    slug: "api-versioning",
    title: "API Versioning",
    track: "apis-iac",
    summary: "API versioning lets clients evolve without immediate breakage during breaking contract changes.",
  },
  {
    number: 103,
    slug: "semantic-versioning",
    title: "Semantic Versioning",
    track: "apis-iac",
    summary: "Semantic Versioning uses MAJOR.MINOR.PATCH for incompatible changes, backward-compatible features, and bug fixes.",
  },
  {
    number: 104,
    slug: "infrastructure-as-code",
    title: "Infrastructure as Code",
    track: "apis-iac",
    summary: "IaC defines infrastructure declaratively or programmatically in version control, enabling reviews, repeatability, and drift detection.",
  },
  {
    number: 105,
    slug: "terraform",
    title: "Terraform",
    track: "apis-iac",
    summary: "Terraform uses providers and modules to define resources, calculates an execution plan, and tracks managed infrastructure in state.",
  },
  {
    number: 106,
    slug: "helm-charts",
    title: "Helm Charts",
    track: "apis-iac",
    summary: "Helm packages Kubernetes manifests as templates with configurable values and release history.",
  },
  {
    number: 107,
    slug: "build-caching",
    title: "Build Caching",
    track: "apis-iac",
    summary: "Build caching reuses unchanged dependency or compilation layers to speed CI pipelines.",
  },
  {
    number: 108,
    slug: "dependency-hell",
    title: "Dependency Hell",
    track: "apis-iac",
    summary: "Dependency hell arises from incompatible transitive versions, unstable APIs, and conflicting runtime constraints.",
  },

  // 12 · PRODUCTION OPERATIONS & INCIDENT LEADERSHIP
  {
    number: 109,
    slug: "production-incidents",
    title: "Production Incidents",
    track: "operations",
    summary: "Incident response establishes severity and command, assesses user impact, stops the bleeding, and coordinates parallel roles.",
  },
  {
    number: 110,
    slug: "on-call",
    title: "On-Call",
    track: "operations",
    summary: "Effective on-call means actionable paging, documented ownership, runbooks, safe access, escalation paths, and healthy rotations.",
  },
  {
    number: 111,
    slug: "postmortems",
    title: "Postmortems",
    track: "operations",
    summary: "A blameless postmortem reconstructs what happened, why defenses failed, customer impact, and concrete preventive actions.",
  },
];

export const EXTRA_CORE_TOPICS: CatalogTopic[] = [
  {
    number: 382,
    slug: "bulkheads",
    title: "Bulkhead Pattern",
    track: "resilience",
    summary:
      "Isolating connection pools, threads, queues, and compute partitions so one failing dependency or noisy tenant cannot sink unrelated traffic.",
    simulator: "request-flow",
  },
  {
    number: 383,
    slug: "consistent-hashing",
    title: "Consistent Hashing",
    track: "databases",
    summary:
      "Distributing keys across dynamic nodes using a hash ring and virtual nodes so adding or removing servers minimizes key movement.",
    simulator: "replication",
  },
  {
    number: 384,
    slug: "bloom-filters",
    title: "Bloom Filters & Probabilistic Structures",
    track: "runtime-caching",
    summary:
      "Space-efficient probabilistic set membership (Bloom filters) and cardinality estimation (HyperLogLog) for stopping cache penetration and speeding lookups.",
  },
  {
    number: 385,
    slug: "redis-use-cases",
    title: "Redis Patterns & Use Cases",
    track: "runtime-caching",
    summary:
      "Leveraging Redis data structures beyond key-value caching: distributed rate limiting, atomic locks, leaderboards, sessions, and pub/sub streams.",
    simulator: "cache",
  },
  {
    number: 386,
    slug: "event-sourcing-and-cqrs",
    title: "Event Sourcing & CQRS",
    track: "messaging",
    summary:
      "Separating write models from read projections (CQRS) and storing state as an append-only sequence of immutable domain events (Event Sourcing).",
    simulator: "queue",
  },
  {
    number: 387,
    slug: "stream-processing",
    title: "Stream Processing",
    track: "messaging",
    summary:
      "Continuous processing of unbounded event streams using partitioned logs, tumbling/sliding windows, watermarks for late data, and stateful checkpoints.",
    simulator: "queue",
  },
  {
    number: 388,
    slug: "modular-monolith-vs-microservices",
    title: "Monolith, Modular Monolith & Microservices",
    track: "apis-iac",
    summary:
      "Choosing deployment and process boundaries intentionally—when to stay a monolith, enforce domain modules in-process, or extract distributed services.",
  },
  {
    number: 389,
    slug: "graphql",
    title: "GraphQL vs REST vs gRPC",
    track: "apis-iac",
    summary:
      "Comparing query-flexible GraphQL against resource-oriented REST and high-throughput binary gRPC, including GraphQL N+1, caching, and depth limits.",
  },
  {
    number: 390,
    slug: "gitops",
    title: "GitOps",
    track: "traffic",
    summary:
      "Managing declarative infrastructure and Kubernetes deployments through Git as the single source of truth with automated pull-based reconciliation loops.",
    simulator: "deployment",
  },
  {
    number: 391,
    slug: "strangler-fig",
    title: "Strangler Fig Pattern",
    track: "data-dr",
    summary:
      "Gradually migrating a legacy system to a new architecture by intercepting routes at an edge proxy and shifting slices of traffic incrementally.",
    simulator: "deployment",
  },
  {
    number: 392,
    slug: "mcp-gateway-identity",
    title: "MCP Gateways & Identity Propagation",
    track: "ai-agents",
    summary:
      "Centralizing Model Context Protocol tool discovery, OAuth On-Behalf-Of token exchange, scope intersection, and audit logging across microservices.",
  },
  {
    number: 393,
    slug: "api-gateway-vs-lb-vs-reverse-proxy",
    title: "API Gateway vs Load Balancer vs Reverse Proxy",
    track: "traffic",
    summary:
      "Distinguishing Layer 4/7 load balancers, reverse proxies, and API gateways so each ingress tier handles the right responsibilities without duplication.",
  },
];

export const TRACKS: Track[] = [
  ...SRE_TRACKS.map((t) => ({ ...t, stream: "system-design" as const })),
  ...AI_TRACKS,
  ...SEC_TRACKS,
  ...FDE_TRACKS,
  ...CASE_STUDY_TRACKS,
  ...PRODUCTION_CASE_TRACKS,
];

export const TOPICS: CatalogTopic[] = [
  ...SRE_TOPICS,
  ...AI_TOPICS,
  ...SEC_TOPICS,
  ...FDE_TOPICS,
  ...CASE_STUDY_TOPICS,
  ...EXTRA_CORE_TOPICS,
  ...PRODUCTION_CASE_TOPICS,
  ...AI_PRODUCTION_CASE_TOPICS,
];

export const STREAM_BY_ID = new Map(STREAMS.map((s) => [s.id, s]));
export const TRACK_BY_SLUG = new Map(TRACKS.map((t) => [t.slug, t]));
export const TOPIC_BY_SLUG = new Map(TOPICS.map((t) => [t.slug, t]));

export function getStreamById(id: string): StreamDef | undefined {
  return STREAM_BY_ID.get(id as StreamId);
}

export function getTrackBySlug(slug: string): Track | undefined {
  return TRACK_BY_SLUG.get(slug);
}

export function getTopicBySlug(slug: string): CatalogTopic | undefined {
  return TOPIC_BY_SLUG.get(slug);
}

export function getTracksByStream(stream: StreamId): Track[] {
  return TRACKS.filter((t) => t.stream === stream).sort((a, b) => a.number - b.number);
}

export function getTopicsByStream(stream: StreamId): CatalogTopic[] {
  const trackSlugs = new Set(getTracksByStream(stream).map((t) => t.slug));
  return TOPICS.filter((t) => trackSlugs.has(t.track)).sort((a, b) => a.number - b.number);
}

export function getTopicsByTrack(trackSlug: string, includeShared = false): CatalogTopic[] {
  const direct = TOPICS.filter((t) => t.track === trackSlug).sort((a, b) => a.number - b.number);
  if (!includeShared) return direct;
  const track = TRACK_BY_SLUG.get(trackSlug);
  const shared = (track?.sharedTopics ?? [])
    .map((s) => TOPIC_BY_SLUG.get(s))
    .filter((t): t is CatalogTopic => Boolean(t));
  return [...direct, ...shared];
}
