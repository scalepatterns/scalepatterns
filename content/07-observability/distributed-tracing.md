---
slug: distributed-tracing
number: 60
title: Distributed Tracing
track: observability
summary: >-
  Tracing follows a request across service boundaries using propagated trace and
  span context.
prerequisites:
  - logging
related:
  - observability
  - monitoring
  - tail-latency
quiz:
  beginner:
    - question: >-
        In distributed tracing, what is the difference between a trace and a
        span?
      options:
        - A trace is for databases and a span is for frontends
        - A span is always 1 millisecond long
        - >-
          A trace represents the entire end-to-end request journey; a span
          represents a single timed operation within that trace
        - 'Traces only work for synchronous HTTP calls, never queues'
      answer: 2
      explanation: >-
        A trace is a tree (DAG) of spans sharing the same trace_id, where each
        span records one step such as an HTTP handler, RPC call, or SQL query.
    - question: How do downstream microservices know which trace a request belongs to?
      options:
        - They guess based on the client IP address
        - They read it from local browser cookies
        - The database assigns a trace ID after the query finishes
        - >-
          The caller propagates trace context (such as the W3C traceparent
          header) across process boundaries
      answer: 3
      explanation: >-
        Context propagation passes trace_id and parent span_id in request
        headers (or message metadata) so every hop links its spans to the same
        trace.
    - question: Which problem is distributed tracing uniquely suited to solve?
      options:
        - >-
          Pinpointing which downstream service or serial call chain caused high
          end-to-end latency
        - Counting total disk bytes used by a server
        - Replacing unit tests in CI
        - Encrypting database backups
      answer: 0
      explanation: >-
        Trace waterfalls visualize parent-child timing, showing whether slowness
        comes from one slow DB query, serial N+1 calls, or queueing.
  intermediate:
    - question: >-
        What is the main advantage of tail-based sampling over head-based
        sampling?
      options:
        - Tail-based sampling requires zero memory in the collector
        - >-
          Tail-based sampling decides whether to keep a trace after it
          completes, ensuring 100% of errors and slow tail-latency traces are
          captured
        - Tail-based sampling eliminates the need for traceparent headers
        - Head-based sampling cannot sample HTTP 200 requests
      answer: 1
      explanation: >-
        Head-based sampling decides at the first hop before knowing if the
        request will fail or be slow. Tail-based sampling buffers spans briefly
        so it can keep all errors and high-latency outliers.
    - question: >-
        What happens to a trace waterfall if one intermediate service drops the
        incoming traceparent header?
      options:
        - The trace is automatically repaired by NTP
        - The service returns HTTP 400
        - >-
          The trace breaks into disconnected fragments, losing the link between
          upstream callers and downstream dependencies
        - The spans are converted into Prometheus gauges
      answer: 2
      explanation: >-
        Without header propagation, the downstream service starts a brand-new
        root trace ID, making it impossible to connect the frontend request to
        the backend failure.
    - question: >-
        Why do high-throughput systems sample traces instead of storing 100% of
        spans?
      options:
        - Spans cannot be serialized over HTTP
        - W3C traceparent only supports 1% of requests
        - Sampling makes spans execute faster in the database
        - >-
          Collecting and storing every span for tens of thousands of RPS creates
          prohibitive network, CPU, and storage costs
      answer: 3
      explanation: >-
        A single request can generate 20–100 spans across microservices.
        Sampling (for example, 1%–5% baseline plus errors) keeps telemetry
        affordable.
scenario:
  prompt: >
    Checkout p99 latency jumped from 250 ms to 2.4 s after a recent release,
    even though each individual microservice reports normal average latency.

    You have OpenTelemetry enabled, but `orders-svc` calls `inventory-svc` via
    an async message queue and `pricing-svc` over HTTP, and the trace for
    `orders-svc` looks incomplete.


    Explain how you would fix trace propagation and use the trace waterfall to
    diagnose the 2.4 s p99.
  hints:
    - >-
      Think about context propagation over both HTTP headers and async queue
      message attributes.
    - Look for serial loops (waterfall steps) or slow child spans in the trace.
  answer: >
    1. **Fix context propagation across both transports:**
       - Ensure HTTP clients/servers inject and extract the W3C `traceparent` header on calls to `pricing-svc`.
       - For the async queue to `inventory-svc`, inject `traceparent` into the message headers/attributes on publish and extract it in the consumer, creating a child span (or span link) with `queue_wait_ms`.
    2. **Enable tail-based sampling (or temporary 100% error/slow-trace
    capture):**
       - Configure the OpenTelemetry Collector to keep 100% of traces with `duration > 1s` or `status = ERROR` so p99 outliers are never missed.
    3. **Inspect the trace waterfall:**
       - Check for **serial N+1 calls** (for example, `orders-svc` calling `pricing-svc` sequentially for each cart item instead of batching), **queue backlog** (large gap between producer send and consumer start), or a **single slow leaf span** (such as an unindexed DB query).
---

## Beginner

**Distributed tracing** tracks a single request as it travels across multiple services, caches, message queues, and databases. Each hop records a **span**—a timed unit of work with a start time, duration, attributes, and a reference to its parent span—and all spans for that request share a common **trace ID**.

**Analogy:** Distributed tracing is like a package tracking number. Even though a parcel passes through sorting hubs, trucks, and local couriers, scanning the same tracking barcode at every stop lets you see the complete timeline and spot where it got stuck.

```mermaid
sequenceDiagram
  participant GW as API Gateway
  participant Ord as Orders Service
  participant Pay as Payments Service
  participant DB as Ledger DB
  GW->>Ord: POST /orders (traceparent)
  Ord->>Pay: POST /charge (traceparent)
  Pay->>DB: INSERT ledger (child span)
  DB-->>Pay: 18ms
  Pay-->>Ord: 201 Created (45ms)
  Ord-->>GW: 201 Created (62ms)
```

### When to use distributed tracing
- **Multi-service latency debugging:** Find out whether a 1.5-second page load is caused by one slow SQL query or 20 sequential RPC calls.
- **Dependency mapping:** Automatically discover which services talk to which databases and third-party APIs in production.

### When tracing is less helpful
- **Aggregate trend analysis:** Metrics are far cheaper and better suited for tracking overall RPS, error rates, and long-term SLOs.

## Intermediate

Distributed tracing introduces **context propagation**, **sampling**, and **collector buffering** trade-offs that directly affect both cost and diagnostic completeness.

### Trade-offs and failure modes
- **Head-based vs. tail-based sampling:** Head-based sampling decides at the edge (for example, keep 1% of traces). It is cheap and stateless, but drops 99% of rare errors. Tail-based sampling buffers spans in a collector until the trace finishes, keeping 100% of errors and slow traces at the cost of higher collector memory and routing affinity (all spans of a trace must hit the same collector).
- **Broken propagation:** If a single proxy, worker, or thread pool drops the `traceparent` header or loses async context across callbacks, the trace splits into orphan fragments.
- **High-span-count overhead:** Instrumenting every internal function call creates huge traces that overwhelm collectors and slow down serialization.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Head sample rate | `1%–5%` | Bounds baseline ingestion volume at high RPS |
| Tail slow-trace threshold | `500ms–2,000ms` | Captures tail-latency outliers automatically |
| Tail decision wait | `5s–30s` | Buffers spans long enough for slow traces to finish |
| Max spans per trace | `500–2,000` | Prevents runaway loops from crashing collectors |

### Common mistakes
- **Forgetting async boundaries:** Passing `traceparent` over HTTP works out of the box in most frameworks, but message queues and background goroutines/promises often drop context unless explicitly instrumented.
- **Sampling only 1% at the head and wondering why errors disappear:** Pair low baseline sampling with tail-based rules for errors and slow requests.
- **Creating spans for trivial in-memory loops:** Trace I/O boundaries (HTTP, gRPC, DB, queue, cache), not every helper function.

## Worked Example

Here is how W3C Trace Context (`traceparent`) propagates across services and maps to a trace waterfall:

```text
# Header sent by api-gateway -> orders-svc:
traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01
             │  │                                │                └─ flags: 01 (sampled)
             │  │                                └─ parent_span_id (16 hex chars)
             │  └─ trace_id (32 hex chars, shared by entire request)
             └─ version: 00
```

When collected, the spans render as a waterfall:

```text
Trace 4bf92f3577b34da6a3ce929d0e0e4736 (Total: 420 ms)
├─ [api-gateway]   POST /checkout          |========================| 420 ms
│  ├─ [orders-svc] POST /orders            |======================|   405 ms
│  │  ├─ [postgres] SELECT cart_items      |==|                        18 ms
│  │  ├─ [pricing]  GET /quote (item 1)       |====|                   65 ms
│  │  ├─ [pricing]  GET /quote (item 2)           |====|               68 ms
│  │  ├─ [pricing]  GET /quote (item 3)               |====|           64 ms
│  │  └─ [payments] POST /charge                          |=======|   175 ms
```

The waterfall immediately reveals the root cause: `orders-svc` is calling `pricing` sequentially in a loop (`65 + 68 + 64 = 197 ms`), which can be fixed by batching or running those three calls in parallel.
