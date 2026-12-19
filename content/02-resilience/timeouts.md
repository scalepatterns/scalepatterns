---
slug: timeouts
number: 11
title: Timeouts
track: resilience
summary: >-
  A timeout puts an upper bound on waiting for a dependency so resources do not
  pile up indefinitely.
prerequisites: []
related:
  - retries
  - circuit-breakers
  - tail-latency
quiz:
  beginner:
    - question: >-
        What happens if an HTTP client makes a request to a hung server with no
        timeout configured?
      options:
        - >-
          The client waits indefinitely, tying up threads, memory, and sockets
          until the OS or process crashes
        - The client automatically retries after 100 ms
        - The server immediately returns 200 OK
        - DNS automatically routes around the server
      answer: 0
      explanation: >-
        Without a timeout, a half-open or stalled TCP connection can block a
        worker thread or socket for minutes or forever, exhausting client
        capacity.
    - question: >-
        What is the difference between a connect timeout and a request/read
        timeout?
      options:
        - Connect timeout only applies to UDP
        - >-
          Connect timeout bounds establishing the TCP/TLS handshake; read
          timeout bounds waiting for the response data after connecting
        - Read timeout is always shorter than connect timeout
        - There is no difference
      answer: 1
      explanation: >-
        TCP connection establishment should succeed in milliseconds-to-seconds,
        whereas reading a response depends on server processing time.
    - question: Why are default library timeouts often dangerous in production?
      options:
        - Default timeouts disable HTTPS
        - Default timeouts are always 1 millisecond
        - >-
          Many HTTP and database clients default to infinite (no timeout) or
          very long timeouts like 60–120 seconds
        - Default timeouts delete local cache files
      answer: 2
      explanation: >-
        A 60-second or infinite default timeout means a single slow dependency
        can tie up every worker in seconds.
  intermediate:
    - question: What is deadline propagation across a multi-hop service call chain?
      options:
        - Doubling the timeout at each downstream service
        - Disabling timeouts on internal services
        - Storing timeouts in a relational database
        - >-
          Passing the remaining caller budget (e.g., via gRPC-Timeout or context
          deadline) so downstream services abort work once the upstream caller
          has already timed out
      answer: 3
      explanation: >-
        Without deadline propagation, Service B and the DB keep burning CPU on a
        query whose upstream caller already gave up and returned 504.
    - question: >-
        How should an outer service's total timeout relate to an inner call's
        per-attempt timeout and retry count?
      options:
        - >-
          Outer timeout must exceed (attempts x per-attempt timeout + backoff),
          or the outer caller will time out mid-retry and cause duplicate work
        - Outer timeout should be shorter than a single inner attempt
        - They should all be set to 0
        - Inner timeout should be 10x longer than outer timeout
      answer: 0
      explanation: >-
        If the outer gateway times out at 1s while the inner service retries 3
        times at 500ms each, the gateway gives up while inner retries are still
        running.
    - question: >-
        How should you choose a timeout value for a healthy service whose p99
        latency is 120 ms?
      options:
        - Set the timeout to 50 ms to cut tail latency
        - >-
          Set it comfortably above normal p99/p99.9 (e.g., 500 ms–1 s) so
          healthy slow requests succeed while truly hung calls fail fast
        - Set it to 300 seconds to be safe
        - Disable timeouts entirely
      answer: 1
      explanation: >-
        Setting a timeout below p99 drops legitimate requests and triggers
        unnecessary retries; setting it just above acceptable tail latency
        bounds failure.
scenario:
  prompt: >
    Your API Gateway has a 2-second timeout for `GET /orders`.

    `Order Service` calls `Inventory Service` with a 3-second timeout and up to
    2 retries (3 attempts total).

    During a brief Inventory slowdown (1.5 s per call), `GET /orders` fails with
    `504 Gateway Timeout`, yet Inventory Service still sees 3x normal traffic
    and keeps running queries for requests that users already abandoned.


    Explain both root causes and how to fix them.
  hints:
    - Compare the 2s Gateway timeout with Order Service's 3s x 3 attempts.
    - >-
      Think about what happens to in-flight Inventory work after the Gateway
      gives up.
  answer: >
    1. **Inverted timeout hierarchy:** Order Service's single-attempt timeout (3
    s) and retry budget (up to 9 s total) exceed the Gateway's 2 s timeout, so
    the Gateway always times out while Order Service keeps retrying.

    2. **Missing deadline propagation:** Inventory Service does not know the
    outer request already expired at 2 s, so it wastes CPU finishing abandoned
    queries.


    **What to change**

    - **Align timeouts top-down:** Set per-attempt timeouts smaller than the
    caller's remaining budget (e.g., Gateway 2 s -> Order 1.5 s -> Inventory 500
    ms per attempt, max 1 retry).

    - **Propagate request deadlines** (via `context` / `grpc-timeout` / deadline
    header) so downstream services cancel in-flight DB queries as soon as the
    deadline passes.
---

## Beginner

A **timeout** sets a maximum duration a caller is willing to wait for an operation—such as opening a network connection, reading an HTTP response, or running a database query—before canceling it and returning an error.

**Analogy:** If you call customer support and nobody picks up after 5 minutes, you hang up so you can get on with your day instead of staying glued to the phone for six hours.

```mermaid
flowchart LR
  Caller["Caller (Budget: 1000 ms)"] -->|"Call with 400 ms timeout"| Dep["Slow Dependency"]
  Dep -- "Responds in 80 ms" --> OK["200 OK"]
  Dep -- "Still hanging at 400 ms" --> Cancel["Timeout: Cancel + Free Thread"]
```

### Connect vs. read timeouts
- **Connect timeout:** How long to wait for the initial network handshake to reach the server (usually short, e.g., 1–2 seconds).
- **Read (request) timeout:** How long to wait for the server to finish sending response data once connected.

### When to set timeouts
- **Every network boundary:** HTTP clients, gRPC channels, database queries, Redis calls, and third-party webhooks. Never rely on library defaults, which are often infinite.
- **Lock acquisition:** Bound how long a request waits for a mutex or database row lock so one stuck transaction does not stall the entire pool.

### When timeouts need care
- **Long-running async jobs:** File exports, video encoding, or batch reports should return `202 Accepted` immediately and run in a background queue rather than holding an HTTP connection open for minutes.

## Intermediate

Timeouts are the foundation of resilience: without them, **retries** never fire, **circuit breakers** never trip, and **connection pools** silently drain.

### Trade-offs and failure modes
- **Too short vs. too long:** A timeout shorter than your dependency's normal `p99` latency causes false failures and retry storms. A timeout that is too long lets hanging requests consume all threads and sockets before failing.
- **Connection vs. read vs. total deadline:**
  - **Connect timeout** (`100 ms–2 s`): Fast check that the target host is reachable.
  - **Read / request timeout**: Bounds time waiting for response bytes.
  - **Overall deadline**: Caps the *entire* operation including retries and redirects.
- **Zombie work without cancellation:** Timing out on the client frees the client socket, but the server may keep running an expensive SQL query unless **deadline propagation** or query timeouts cancel the work server-side too.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Connect timeout | `200 ms–2 s` | Fails fast when a host/pod is unreachable |
| Internal RPC timeout | `200 ms–2 s` | Keeps microservice chains responsive |
| External API timeout | `2–10 s` | Tolerates higher internet/third-party variance |
| DB statement timeout | `1–10 s` | Prevents runaway queries from holding locks |

### Common mistakes
- **Leaving default infinite timeouts:** Many HTTP clients and SQL drivers default to `0` (infinite) wait.
- **Inner timeout > outer timeout:** If the edge times out at 2 s while an inner service waits 10 s, the user gets a `504` while the backend keeps burning resources.
- **Timing out without canceling downstream work:** Always pass request `context` / cancellation signals into DB drivers and downstream HTTP calls.
