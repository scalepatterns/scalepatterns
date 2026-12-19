---
slug: circuit-breakers
number: 10
title: Circuit Breakers
track: resilience
summary: >-
  A circuit breaker stops calls to a failing dependency when errors cross a
  threshold, failing fast to prevent cascading outages.
prerequisites:
  - timeouts
related:
  - retries
  - exponential-backoff
  - backpressure
quiz:
  beginner:
    - question: What are the three classic states of a circuit breaker?
      options:
        - 'Start, Run, Stop'
        - 'Read, Write, Delete'
        - 'Closed, Open, Half-Open'
        - 'Pending, Active, Archived'
      answer: 2
      explanation: >-
        Normal traffic flows in Closed state; Open fails fast without calling
        the dependency; Half-Open lets a few probe requests test recovery.
    - question: What does a circuit breaker do when it is in the Open state?
      options:
        - Retries every request 10 times
        - Restarts the client application
        - Increases the database connection pool size
        - >-
          Fails fast immediately (or returns a fallback) without calling the
          struggling dependency
      answer: 3
      explanation: >-
        Failing fast frees caller threads/connections immediately and gives the
        downstream dependency breathing room to recover.
    - question: How does a circuit breaker transition from Open back to Closed?
      options:
        - >-
          After a cooldown timer, it enters Half-Open and closes again if probe
          requests succeed
        - It stays Open forever until a human restarts the server
        - 'It switches to Closed after 1,000 more failures'
        - It waits for a DNS TTL expiration
      answer: 0
      explanation: >-
        The Half-Open state safely tests whether the dependency has recovered
        using a limited number of trial requests.
  intermediate:
    - question: >-
        Why should a circuit breaker generally trip on 5xx errors and timeouts,
        but NOT on 4xx client errors like 400 or 404?
      options:
        - 4xx responses do not use TCP
        - >-
          4xx errors reflect invalid client input, not dependency health;
          tripping on them would let bad user requests take down the whole
          service
        - Circuit breakers cannot read HTTP status codes
        - 4xx errors always succeed on retry
      answer: 1
      explanation: >-
        If a buggy client sends 100 invalid 400 requests, the dependency is
        healthy; counting 4xx as breaker failures would falsely open the circuit
        for all users.
    - question: >-
        Why is a minimum request volume threshold important alongside a
        failure-rate threshold (e.g., 50% error rate)?
      options:
        - To bypass timeouts
        - To double the error rate
        - >-
          To prevent a single failed request during low traffic (1 out of 1 =
          100%) from tripping the breaker
        - To disable Half-Open probing
      answer: 2
      explanation: >-
        Without a minimum sample size (e.g., at least 20 requests in the sliding
        window), 1 or 2 isolated errors at night would trip the breaker.
    - question: >-
        What happens if an upstream service uses a single global circuit breaker
        for a multi-tenant dependency where only one tenant's shard is failing?
      options:
        - Only the broken tenant is affected
        - Latency drops for every tenant
        - The broken shard automatically heals
        - >-
          The global breaker opens and unnecessarily blocks healthy traffic for
          all other tenants
      answer: 3
      explanation: >-
        Scoping breakers per downstream dependency, endpoint, or shard/tenant
        prevents an isolated failure from causing a global blast radius.
scenario:
  prompt: >
    Your Checkout Service calls a third-party Fraud Check API with a 5-second
    timeout.

    When the Fraud API hangs, Checkout's worker threads pile up waiting 5
    seconds each, exhausting the connection pool and crashing the entire
    Checkout Service—including routes that do not even need fraud checks.

    You add a circuit breaker set to trip at "50% failures," but at 3 AM when
    traffic is 1 request per minute, a single transient timeout trips the
    breaker for everyone.


    Explain how to configure the circuit breaker (and fallback) properly to
    solve both problems.
  hints:
    - Look at why 1 failure at 3 AM tripped a 50% threshold.
    - >-
      Consider isolating pools (bulkheads) and what fallback Checkout should
      take when the breaker is Open.
  answer: >
    1. **Add a minimum request volume threshold:** Require at least e.g. 20
    requests in a 10–30 second sliding window before evaluating the 50% failure
    rate so low-traffic blips do not trip the breaker.

    2. **Configure cooldown + Half-Open probes:** Keep the breaker Open for
    ~15–30 seconds, then allow 3–5 probe requests in Half-Open before closing.

    3. **Count only dependency faults (5xx / timeouts):** Exclude `4xx` client
    validation errors.

    4. **Define a graceful fallback & bulkhead:** When the Fraud breaker is
    Open, fail fast (e.g., allow low-value orders or queue for async review,
    depending on business risk) and isolate Fraud HTTP client pools so other
    Checkout routes never starve.
---

## Beginner

A **circuit breaker** wraps calls to a remote dependency and monitors for failures or timeouts. When failures exceed a threshold, the breaker **trips open** and immediately rejects subsequent calls for a cooldown period, protecting both the caller's resources and the struggling dependency.

**Analogy:** An electrical circuit breaker in your home: when an appliance short-circuits, the breaker trips to cut power immediately rather than letting the wires overheat and burn down the whole house.

```mermaid
stateDiagram-v2
  [*] --> Closed
  Closed --> Open: Failure rate exceeds threshold
  Open --> HalfOpen: Cooldown timer expires
  HalfOpen --> Closed: Probe requests succeed
  HalfOpen --> Open: Probe request fails
```

### When to use circuit breakers
- **Synchronous external or internal RPCs:** Prevent a slow or down dependency from exhausting your thread pool, event loop, or connection pool.
- **High-traffic call paths with fallbacks:** Return cached data, degraded results, or a fast `503` instead of hanging for 30 seconds.

### When circuit breakers are less useful
- **Async queue consumers:** If a worker pulls from a message queue, pausing or backing off the consumer is often cleaner than dropping messages with an open breaker.

## Intermediate

Circuit breakers work alongside **timeouts** and **retries**: timeouts bound how long each call can hang, retries handle isolated blips, and the circuit breaker stops retries altogether when a dependency is clearly unhealthy.

### Trade-offs and failure modes
- **Fail-fast vs. false positives:** Tripping too aggressively cuts off healthy traffic; tripping too slowly lets thread pools saturate first. Always pair a **failure-rate threshold** (or consecutive slow-call threshold) with a **minimum request count** in the evaluation window.
- **Slow calls vs. hard errors:** A dependency that takes 4.9 seconds before a 5-second timeout can exhaust threads even if it eventually returns `200 OK`. Modern breakers also trip on **slow-call duration percentage**.
- **Per-instance vs. distributed state:** Most circuit breakers live in-process per client instance, avoiding extra network hops. Keep in mind that with 50 client pods, each pod probes independently during Half-Open.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Sliding window size | `10–60 s` or `20–100` calls | Measures recent error/slow-call rate |
| Minimum calls | `10–30` calls | Prevents low-traffic false trips |
| Failure threshold | `40%–60%` | Trips breaker when dependency is broadly failing |
| Open cooldown | `15–60 s` | Gives dependency time to recover before probing |
| Half-Open probes | `3–5` requests | Tests recovery without sending a full traffic flood |

### Common mistakes
- **Tripping on `4xx` errors:** Counting bad user input (`400`, `404`) as dependency failures lets a single buggy client open the circuit for everyone.
- **No fallback or bulkhead:** A circuit breaker stops calling the broken dependency, but without a fallback plan or isolated thread pool, callers may still see unexpected `500`s.
- **Mixing circuit breakers with blind retries:** Retrying inside a broken call before the breaker checks status multiplies load; place the retry loop *outside* or integrate it so open-breaker rejections are not retried.
