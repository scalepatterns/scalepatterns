---
slug: exponential-backoff
number: 13
title: Exponential Backoff
track: resilience
summary: >-
  With exponential backoff, retry delay grows after each failure, typically
  capped and randomized with jitter.
prerequisites:
  - retries
related:
  - timeouts
  - circuit-breakers
  - webhooks
quiz:
  beginner:
    - question: >-
        How does exponential backoff space out retry attempts compared to a
        fixed delay?
      options:
        - >-
          It doubles (or multiplies) the wait time after each consecutive
          failure, such as 1 s, 2 s, 4 s, 8 s
        - It retries faster after every failure
        - It waits the exact same 100 ms every time
        - It only retries once per day
      answer: 0
      explanation: >-
        Doubling the delay after each failure quickly reduces pressure on a
        struggling service while still recovering fast from brief blips.
    - question: Why do we add random jitter to exponential backoff?
      options:
        - To make the delay longer than the server timeout
        - >-
          To spread out retry attempts so thousands of clients that failed
          together do not wake up at the exact same millisecond
        - To disable TLS encryption
        - To guarantee zero packet loss
      answer: 1
      explanation: >-
        Without jitter, clients that failed at the same instant retry in
        synchronized waves (a thundering herd); jitter smooths those spikes into
        steady load.
    - question: >-
        Why is exponential backoff usually capped at a maximum delay (e.g., 30
        seconds)?
      options:
        - To force immediate retries
        - Because computers cannot multiply numbers larger than 30
        - So delays do not grow to hours or days after several failures
        - To bypass rate limits
      answer: 2
      explanation: >-
        Uncapped exponential growth quickly reaches absurd wait times (e.g.,
        2^15 seconds = 9 hours); a cap keeps recovery timely.
  intermediate:
    - question: >-
        In 'Full Jitter' backoff (sleep = random(0, min(cap, base *
        2^attempt))), why does it often outperform fixed backoff with small ±10%
        jitter?
      options:
        - It never waits at all
        - It retries 10x more often
        - It disables the cap
        - >-
          It spreads retries uniformly across the entire interval from 0 to the
          exponential ceiling, minimizing peak collision waves
      answer: 3
      explanation: >-
        Full jitter maximally decorrelates clients across the full [0, backoff]
        window, drastically lowering peak concurrent retries on the server.
    - question: >-
        When is long exponential backoff (e.g., up to 60 seconds) appropriate
        vs. inappropriate?
      options:
        - >-
          Appropriate for background jobs/webhooks; inappropriate for
          interactive user HTTP requests where a 30-second wait exceeds the
          user's timeout
        - >-
          Appropriate for interactive login forms; inappropriate for background
          workers
        - Always inappropriate in distributed systems
        - Only appropriate for DNS queries
      answer: 0
      explanation: >-
        Interactive requests have tight latency budgets (1–3 s total), so only
        short bounded retries fit; background jobs and webhook deliveries can
        back off for seconds or minutes.
    - question: >-
        If a server returns HTTP 429 or 503 with a Retry-After: 12 header, how
        should backoff interact with it?
      options:
        - Ignore Retry-After and use 100 ms backoff
        - >-
          Honor at least the server's Retry-After duration (plus small positive
          jitter) rather than retrying earlier
        - Subtract 12 seconds from the backoff
        - Close the application
      answer: 1
      explanation: >-
        Retry-After is explicit server backpressure; retrying earlier wastes
        requests and can get the client banned.
scenario:
  prompt: >
    At 10:00:00 AM, your notification service restarts for 4 seconds.

    5,000 connected mobile clients lose their connection at the exact same
    second.

    All 5,000 clients use deterministic exponential backoff (`1s, 2s, 4s, 8s`)
    with NO jitter.

    At 10:00:05 AM, the notification service is back up, but it immediately
    crashes again under a massive spike, and this crash-loop repeats at
    10:00:07, 10:00:11, and 10:00:19.


    Explain why deterministic exponential backoff still caused a crash loop and
    how to fix it.
  hints:
    - 'Calculate when all 5,000 clients wake up if they all failed at 10:00:00.'
    - Think about Full Jitter or Decorrelated Jitter.
  answer: >
    - **Synchronized thundering herd:** Because all 5,000 clients failed
    together at `10:00:00` and used identical deterministic delays (`1s, 2s, 4s,
    8s`), they all reconnected in lockstep waves, hammering the newly restarted
    service simultaneously.


    **How to fix it**

    1. **Add Full Jitter:** Compute `delay = random(0, min(cap, base *
    2^attempt))` so the 5,000 reconnects spread evenly across the window instead
    of arriving in a single millisecond spike.

    2. **Cap max attempts and pair with server-side rate limiting / shedding:**
    If the server is still overloaded, return `503` with `Retry-After` + jitter
    so clients spread out further.
---

## Beginner

**Exponential backoff** is a retry strategy where the wait time between attempts grows exponentially after each failure (for example, `100 ms`, `200 ms`, `400 ms`, `800 ms`) up to a maximum cap. Adding **jitter** (randomness) to each wait time prevents many failing clients from retrying at the exact same instant.

**Analogy:** If a popular website goes down and everyone hits Refresh at the exact same second, it stays down. If each person waits a slightly different, growing amount of time before trying again, traffic trickles back smoothly and the site recovers.

```mermaid
flowchart TD
  Fail["Attempt fails"] --> Calc["Compute min(cap, base * 2^attempt)"]
  Calc --> Jitter["Apply random jitter (0 to delay)"]
  Jitter --> Wait["Sleep for jittered delay"]
  Wait --> Retry["Next attempt"]
```

### When to use exponential backoff with jitter
- **Background jobs and webhooks:** Delivery workers can safely back off over seconds, minutes, or hours when a partner endpoint is down.
- **Client reconnects:** Mobile apps, WebSocket clients, and SDKs reconnecting after a server restart or network drop.

### When long backoff does not fit
- **Interactive user requests:** A user waiting on a web page will not wait 16 seconds for retries; keep interactive retry budgets under a second or two, or fail fast with a circuit breaker.

## Intermediate

Exponential backoff without jitter only shifts a traffic spike in time—it does not flatten it. Combining **bounded exponential growth** with **jitter** is essential for system stability.

### Jitter strategies and trade-offs
- **Full Jitter:** `sleep = random(0, min(cap, base * 2^attempt))`. Provides the flattest load distribution and lowest total server work during contention.
- **Equal Jitter:** `temp = min(cap, base * 2^attempt); sleep = temp/2 + random(0, temp/2)`. Guarantees at least half the backoff delay while still spreading clients.
- **Decorrelated Jitter:** `sleep = min(cap, random(base, prev_sleep * 3))`. Avoids synchronized waves even when clients start with identical state.

### Failure modes
- **Thread/worker starvation:** Sleeping synchronously inside an HTTP request handler ties up a thread or event-loop slot during the backoff delay. For long backoffs (seconds+), **re-enqueue to a delayed queue** instead of sleeping in-process.
- **Ignoring `Retry-After`:** Overriding a server's `Retry-After: 30` with a `200 ms` local backoff wastes bandwidth and prolongs outages.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Base delay | `50–200 ms` (RPC) / `1–5 s` (jobs) | Initial wait after first failure |
| Multiplier | `2` | Controls how fast retry rate drops |
| Max delay cap | `2 s` (RPC) / `5–60 min` (jobs) | Prevents unbounded wait times |
| Jitter | `Full jitter (0–100%)` | Breaks synchronization across clients |

### Common mistakes
- **Using exponential backoff *without* jitter:** All clients that failed during the same outage spike together on every retry wave.
- **Forgetting a max delay cap:** After 20 failures, `1 s * 2^20` is over 12 days.
- **Sleeping inside sync web workers:** Holding open HTTP connections while backing off for 10 seconds exhausts server worker pools.
