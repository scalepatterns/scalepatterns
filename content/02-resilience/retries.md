---
slug: retries
number: 12
title: Retries
track: resilience
summary: >-
  Retries help recover from transient failures but can multiply load during
  outages.
prerequisites:
  - timeouts
related:
  - exponential-backoff
  - circuit-breakers
  - idempotency
quiz:
  beginner:
    - question: Which type of failure is most appropriate to retry?
      options:
        - HTTP 400 Bad Request due to a missing required field
        - HTTP 401 Unauthorized caused by a revoked API key
        - A brief network reset or HTTP 503 Service Unavailable
        - A database unique-constraint violation on insert
      answer: 2
      explanation: >-
        Transient errors like connection resets or temporary 503 overload can
        succeed on a subsequent attempt, whereas 4xx validation/auth errors or
        constraint violations will fail identically unless the request itself
        changes.
    - question: >-
        What is the primary danger of retrying immediately without delay or
        limits during a dependency outage?
      options:
        - It bypasses TLS certificate verification
        - It prevents DNS TTL caching from expiring
        - It permanently deletes messages from the dead letter queue
        - It multiplies traffic against an already overloaded dependency
      answer: 3
      explanation: >-
        If a dependency is already failing due to overload, immediate retries
        double or triple incoming request volume, turning a brief blip into a
        sustained outage.
    - question: >-
        Why should a non-idempotent POST payment request avoid blind automatic
        retries?
      options:
        - >-
          The first attempt may have succeeded before the response timed out,
          causing a duplicate charge
        - POST requests cannot carry HTTP headers
        - 'Retries only work over UDP, not TCP'
        - Browsers block all retried POST requests with CORS
      answer: 0
      explanation: >-
        If the server processed the charge and the response was lost in transit,
        a blind retry can execute the payment a second time unless an
        idempotency key protects the operation.
  intermediate:
    - question: >-
        In a 3-hop synchronous call chain (Edge -> Service A -> Service B -> DB)
        where each hop retries up to 3 times (4 total attempts), what is the
        worst-case amplification at the DB for one user request?
      options:
        - 12 requests
        - 64 requests
        - 16 requests
        - 256 requests
      answer: 1
      explanation: >-
        With 4 total attempts at each of the 3 hops, worst-case amplification
        multiplies across layers: 4 x 4 x 4 = 64 DB calls for a single client
        request.
    - question: >-
        Which mechanism prevents a client from spending all of its retry budget
        on a single failing downstream dependency?
      options:
        - Disabling connection pooling
        - Increasing the TCP listen backlog
        - >-
          Per-client token-bucket retry budgets capped at a small percentage of
          normal traffic
        - Switching from JSON to XML payloads
      answer: 2
      explanation: >-
        A retry budget (typically allowing retries up to ~10-20% of total
        requests) ensures that during a widespread outage, retries are throttled
        instead of amplifying load.
    - question: >-
        When a downstream service returns HTTP 429 with a Retry-After header,
        how should a well-behaved client respond?
      options:
        - Ignore the header and retry immediately in a tight loop
        - Open a new TCP connection for each retry attempt
        - Convert the request to a DELETE and retry
        - >-
          Honor the Retry-After delay (plus small jitter) before attempting
          again
      answer: 3
      explanation: >-
        Honoring Retry-After respects the server's explicit backpressure signal;
        adding small jitter avoids synchronized waves when many clients wake up
        at the exact same second.
scenario:
  prompt: >
    During a minor database CPU spike, your checkout API latency jumps from 40
    ms to 900 ms.

    Suddenly, database QPS climbs 8x even though user traffic at the edge only
    rose 10%.

    You inspect the architecture:

    - Edge Gateway retries failed requests 2 times with a 500 ms timeout.

    - Checkout Service retries Payment Service 3 times with no backoff.

    - Payment Service retries Ledger DB 3 times on timeout.


    Diagnose what is happening and list the exact changes you would make to stop
    the amplification.
  hints:
    - >-
      Multiply the total attempts (1 initial + N retries) across all three
      layers.
    - >-
      Consider what happens when a 500 ms gateway timeout fires while inner
      layers are still retrying.
  answer: >
    - **Retry amplification.** Each layer multiplies attempts: 3 attempts at the
    Edge x 4 at Checkout x 4 at Payment = up to 48 DB attempts per user request,
    compounded by the 500 ms Edge timeout firing early and causing the user/edge
    to retry while inner calls are still in flight.


    **What to change**

    1. **Retry at one layer only** (typically the outermost caller that owns the
    user-facing SLA, or only the immediate hop for idempotent reads), and
    disable automatic retries at intermediate hops.

    2. **Add exponential backoff with full jitter** and bound total attempts
    (e.g., max 2 retries) so failed calls do not hammer a recovering DB.

    3. **Enforce a retry budget** (e.g., cap retries at 10% of outgoing traffic)
    and pair with a **circuit breaker** to fail fast during sustained overload.

    4. **Require idempotency keys** for any retried write operation and
    propagate deadlines (`context`/request deadline) so inner hops stop work
    once the outer caller times out.
verifiedAt: "2026-12-02"
sources:
  - title: "RFC 9110: HTTP Semantics (Idempotent Methods & Retry-After)"
    org: "IETF"
    url: "https://www.rfc-editor.org/info/rfc9110"
    type: "standard"
    verifiedAt: "2026-12-02"
  - title: "Timeouts, retries, and backoff with jitter"
    org: "AWS Builders' Library"
    url: "https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/"
    type: "engineering-guide"
    verifiedAt: "2026-12-02"
  - title: "Site Reliability Engineering — Chapter 22: Addressing Cascading Failures"
    org: "Google SRE"
    url: "https://sre.google/sre-book/addressing-cascading-failures/"
    type: "engineering-guide"
    verifiedAt: "2026-12-02"
---

## Beginner

A **retry** automatically re-sends a failed request in hopes that a temporary glitch—such as a brief packet drop, a rolling pod restart, or momentary overload—has cleared. While retries improve success rates during isolated hiccups, retrying indiscriminately can turn a small slowdown into a full outage.

**Analogy:** Imagine calling a busy restaurant whose phone line occasionally drops. Calling back once or twice after waiting a few seconds makes sense. Calling back every millisecond from ten phones at once guarantees nobody gets through.

```mermaid
flowchart TD
  Client["Client sends request"] --> Call["Call dependency"]
  Call --> Check{"Transient failure?"}
  Check -- "No: 200 OK or 4xx" --> Done["Return response"]
  Check -- "Yes: 503 or timeout" --> Budget{"Retries left?"}
  Budget -- "Yes" --> Wait["Wait with backoff + jitter"]
  Wait --> Call
  Budget -- "No" --> Fail["Return error to caller"]
```

### When to retry
- **Transient network errors:** Connection resets, DNS lookup timeouts, or TLS handshake blips.
- **Explicitly temporary server errors:** `429 Too Many Requests`, `502 Bad Gateway`, `503 Service Unavailable`, or `504 Gateway Timeout`.
- **Safe or idempotent operations:** `GET`, `HEAD`, `PUT`, `DELETE`, or `POST` requests protected by an idempotency key.

### When not to retry
- **Permanent client errors (`4xx` except `408`/`429`):** Validation failures (`400`), auth failures (`401`/`403`), or missing resources (`404`) will fail the exact same way every time.
- **Non-idempotent writes without keys:** Retrying a `POST /charge` after a response timeout can charge a customer twice.

## Intermediate

Retries trade **higher latency and extra load** for **higher single-request reliability**. In distributed call graphs, uncoordinated retries across multiple layers cause **retry amplification** (also called a retry storm).

### Trade-offs and failure modes
- **Retry amplification across layers:** If Service A retries 3 times (4 attempts), Service B retries 3 times (4 attempts), and Service C retries 3 times (4 attempts), one failing user request generates $4 \times 4 \times 4 = 64$ calls at the leaf database.
- **Retry + timeout mismatch:** If an upstream caller times out at 500 ms and retries, while the downstream service takes 800 ms across its own retries, the upstream spawns duplicate concurrent work before the first attempt even finishes.
- **Thundering herds:** Fixed retry intervals cause thousands of clients that failed together to retry at the exact same millisecond, creating repeating traffic spikes.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Max retries | `1–3` | Bounds per-request amplification and tail latency |
| Retry budget | `10%–20%` of traffic | Caps aggregate retry volume during widespread outages |
| Per-attempt timeout | `< total deadline / attempts` | Ensures retries fit inside the caller's overall SLA |
| Retryable status codes | `408, 429, 502, 503, 504` | Avoids wasting load on permanent `4xx` errors |

### Common mistakes
- **Retrying at every hop:** Always pick one layer to own retries and propagate request deadlines downstream so abandoned work is canceled.
- **Retrying without jitter or a circuit breaker:** Exponential backoff spreads retries out, and a circuit breaker stops sending traffic altogether when a dependency is clearly down.
- **Ignoring `Retry-After` headers:** When a dependency explicitly tells you when to come back, immediate retries waste both your threads and its CPU.
