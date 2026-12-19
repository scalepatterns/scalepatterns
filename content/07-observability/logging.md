---
slug: logging
number: 59
title: Logging
track: observability
summary: >-
  Structured logs capture discrete events and diagnostic context for debugging
  and auditing.
prerequisites: []
related:
  - distributed-tracing
  - observability
  - monitoring
quiz:
  beginner:
    - question: >-
        Why are structured JSON logs preferred over unstructured plain-text logs
        in production services?
      options:
        - >-
          Fields like user_id, status, and duration can be indexed, filtered,
          and aggregated reliably without fragile regexes
        - JSON logs use zero disk space
        - Plain-text logs cannot be written to stdout
        - JSON logs automatically encrypt passwords
      answer: 0
      explanation: >-
        Structured key-value logs allow log aggregators to query exact fields
        (such as request_id or status >= 500) quickly and reliably.
    - question: >-
        What is the primary purpose of including a correlation ID (or trace ID)
        in every log line for a request?
      options:
        - To compress log lines faster
        - >-
          To link all log entries for a single user request across threads and
          microservices
        - To replace TLS authentication between services
        - To ensure logs are never rotated
      answer: 1
      explanation: >-
        A shared correlation ID lets engineers filter across dozens of services
        and thousands of concurrent requests to reconstruct one failing flow.
    - question: Which data should NEVER be written to application logs?
      options:
        - HTTP method and route template
        - Latency in milliseconds
        - 'Passwords, API keys, session tokens, and raw payment card numbers'
        - Service version and deployment environment
      answer: 2
      explanation: >-
        Logs are widely replicated and readable by engineers and support tools;
        logging secrets or sensitive PII creates a severe security and
        compliance breach.
  intermediate:
    - question: >-
        What happens when a service logs synchronously to a slow disk or network
        socket on the request thread under high traffic?
      options:
        - Throughput increases because the CPU rests
        - Log lines are deduplicated into metrics
        - The kernel automatically switches the logs to DEBUG level
        - >-
          Logging I/O blocks request threads, causing tail latency spikes and
          potential cascading timeouts
      answer: 3
      explanation: >-
        Synchronous blocking log writes couple application latency to disk or
        log-collector backpressure. Production apps should write asynchronously
        to stdout/stderr or a bounded non-blocking buffer.
    - question: >-
        Why is logging at DEBUG level in production across all traffic usually
        an anti-pattern?
      options:
        - >-
          It explodes ingestion/storage costs, saturates disk and network I/O,
          and obscures important errors
        - DEBUG logs cannot include timestamps
        - JSON parsers reject DEBUG log levels
        - DEBUG logs bypass correlation IDs
      answer: 0
      explanation: >-
        High-volume DEBUG logging can cost more than the compute running the
        service itself. Use INFO/WARN/ERROR by default, with dynamic sampling or
        per-request debug flags when needed.
    - question: >-
        When a high-traffic service experiences a sudden log flood during an
        outage, what is the safest behavior for a bounded async log buffer?
      options:
        - >-
          Block all incoming HTTP requests indefinitely until the log buffer
          drains
        - >-
          Drop or rate-limit excess low-severity logs and increment a
          dropped-logs metric so the service stays available
        - Restart the container on every dropped log line
        - Write logs into the primary transactional database
      answer: 1
      explanation: >-
        Observability should not take down production. Dropping excess logs
        while counting drops preserves request availability during a storm.
scenario:
  prompt: >
    Your order-processing service writes plain-text logs like:

    `2026-04-12 14:02:11 ERROR Failed order for user alice@example.com card
    4111-xxxx-1111: timeout`

    During a flash sale, CPU spikes and requests stall because the app writes
    synchronously to a local NFS mount, and engineers cannot trace an order
    across `api-gateway`, `orders-svc`, and `payments-svc`.


    List the concrete changes needed to make logging safe, searchable, and fast.
  hints:
    - >-
      Address format, correlation across services, PII/secret redaction, and I/O
      decoupling.
  answer: >
    1. **Switch to structured JSON logs** with consistent field names
    (`timestamp`, `level`, `service`, `event`, `duration_ms`, `error_code`).

    2. **Propagate a correlation ID (`trace_id` / `X-Request-Id`)** from
    `api-gateway` through `orders-svc` and `payments-svc` and attach it to every
    log event.

    3. **Redact PII and secrets** at the logger boundary: remove email addresses
    and card numbers, logging only opaque identifiers like `user_id` or
    `order_id`.

    4. **Decouple log I/O from request threads:** Write to `stdout` (or a
    bounded non-blocking async ring buffer) and let a node agent (such as Fluent
    Bit or Vector) ship logs off-box, avoiding synchronous NFS writes.

    5. **Rate-limit repetitive error logs** during outages and emit a metric for
    dropped/rate-limited lines.
---

## Beginner

**Logging** records discrete, timestamped events emitted by an application or infrastructure component—such as an incoming HTTP request, a failed database query, or an authentication denial. While metrics tell you *how much* or *how fast*, logs capture the detailed context of *what happened* on a specific request.

**Analogy:** If metrics are a hospital's heart-rate monitor, logs are the flight data recorder (black box) that writes down each individual action and warning message so investigators can reconstruct exactly what occurred.

```mermaid
flowchart LR
  Req["Incoming Request"] --> App["App emits JSON to stdout"]
  App --> Agent["Node Log Agent"]
  Agent --> Redact["Redaction and Parsing"]
  Redact --> Store["Central Log Store"]
  Store --> Search["Query by trace_id or error"]
```

### When to log at INFO, WARN, or ERROR
- **INFO:** Key lifecycle milestones and canonical request summaries (one structured summary line per request with route, status, and duration).
- **WARN:** Unexpected but handled conditions, such as a fallback to cache or a retry succeeding on the second attempt.
- **ERROR:** Unhandled failures or user-impacting errors that require investigation, always paired with an error code and correlation ID.

### When to avoid logging
- **Tight inner loops:** Logging inside a loop processing thousands of items per request floods storage and slows execution.
- **Sensitive payloads:** Never log passwords, bearer tokens, API keys, or unmasked PII.

## Intermediate

At scale, logging is both a **debugging lifeline** and a **major cost and reliability risk**. Poorly managed logging pipelines can consume more CPU and network bandwidth than the business logic itself.

### Trade-offs and failure modes
- **Log volume vs. ingestion cost:** Logging 5 verbose lines per request at 10,000 RPS generates 50,000 events/sec (~4.3 billion/day). Emitting a single **canonical log line** (wide event) per request dramatically cuts volume while keeping full context.
- **Synchronous I/O blocking:** Writing directly to disk or over TCP on the request path stalls application threads whenever the log collector slows down.
- **Log storms during outages:** When a database goes down, every failing request logs a 30-line stack trace, saturating the log pipeline right when operators need to search it.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Default production level | `INFO` or `WARN` | Balances visibility with ingestion cost |
| Hot retention | `7–30 days` | Keeps recent logs fast to search before archiving |
| Async buffer size | `1,000–10,000 lines` | Absorbs short collector hiccups without blocking |
| Max log line size | `16 KB–64 KB` | Prevents huge payloads from breaking parsers |

### Common mistakes
- **Unstructured string concatenation:** Parsing `"User 42 failed in 120ms"` with regexes breaks whenever message wording changes.
- **Missing correlation IDs:** Without a `trace_id` or `request_id`, logs from concurrent requests interleave into an unreadable stream.
- **Logging secrets in headers or bodies:** Dumping full HTTP headers accidentally leaks `Authorization` tokens or cookies.

## Worked Example

Below is a structured JSON log sequence across two services (`api-gateway` and `payments-svc`) sharing a `trace_id` correlation field:

```json
{
  "timestamp": "2026-04-12T14:02:11.104Z",
  "level": "INFO",
  "service": "api-gateway",
  "trace_id": "4bf92f3577b34da6a3ce929d0e0e4736",
  "request_id": "req_98a12f",
  "method": "POST",
  "route": "/v1/charges",
  "status": 504,
  "duration_ms": 2004,
  "upstream": "payments-svc",
  "msg": "upstream request timed out"
}
```

```json
{
  "timestamp": "2026-04-12T14:02:11.101Z",
  "level": "ERROR",
  "service": "payments-svc",
  "trace_id": "4bf92f3577b34da6a3ce929d0e0e4736",
  "order_id": "ord_7721",
  "user_id": "usr_4410",
  "dependency": "card-processor",
  "error_code": "ETIMEDOUT",
  "attempt": 2,
  "duration_ms": 1998,
  "msg": "card processor call exceeded 2000ms deadline"
}
```

Filtering by `trace_id="4bf92f3577b34da6a3ce929d0e0e4736"` immediately links the gateway's `504` response to `payments-svc` timing out on `card-processor` for `ord_7721`—with zero PII or card numbers exposed.
