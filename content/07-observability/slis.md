---
slug: slis
number: 64
title: SLIs
track: observability
summary: >-
  An SLI is the measured service behavior underlying an SLO, such as good
  requests divided by eligible requests.
prerequisites:
  - metrics
related:
  - slos
  - error-budgets
  - monitoring
quiz:
  beginner:
    - question: >-
        What is the standard formula for a request-based Service Level Indicator
        (SLI)?
      options:
        - Total CPU cores divided by active pods
        - Total errors multiplied by uptime minutes
        - (Good events / Valid events) x 100%
        - Average latency minus minimum latency
      answer: 2
      explanation: >-
        Expressing SLIs as the proportion of good events out of all valid events
        (for example, non-5xx requests under 300 ms divided by total valid
        requests) keeps them bounded between 0% and 100%.
    - question: >-
        Why should invalid client requests (such as HTTP 400 Bad Request or 401
        Unauthorized) usually be excluded from an availability SLI?
      options:
        - HTTP 400 responses do not have status codes
        - 4xx responses always take 0 milliseconds
        - Load balancers drop all 4xx metrics automatically
        - >-
          A client sending malformed JSON or a wrong password is not a server
          reliability failure
      answer: 3
      explanation: >-
        Including client-caused 4xx errors in your availability numerator would
        let a buggy client or credential-stuffing bot burn your server's error
        budget.
    - question: Where is the best place to measure a user-facing HTTP SLI?
      options:
        - >-
          As close to the user as possible—such as the API gateway or load
          balancer—while still capturing service-level context
        - Inside a background cron job
        - Only on the database primary's disk I/O
        - In unit tests during CI
      answer: 0
      explanation: >-
        Measuring at the edge/load balancer captures network, TLS, and ingress
        failures that internal application metrics might never see.
  intermediate:
    - question: >-
        What is a major risk of defining a latency SLI as 'average response time
        < 200 ms'?
      options:
        - Averages cannot be computed over 30 days
        - >-
          Averages hide tail latency (p95/p99) and can look healthy even while
          10% of users experience 5-second timeouts
        - Histograms do not support averages
        - Average latency is always higher than p99 latency
      answer: 1
      explanation: >-
        Instead of averaging, count the ratio of requests faster than the
        latency threshold (e.g., `http_request_duration_seconds_bucket{le="0.3"}
        / total`), which directly measures how many users had a fast experience.
    - question: >-
        Why does the '(Good events / Valid events)' ratio formula make
        multi-window SLO math much cleaner than '1 - (bad / total)'?
      options:
        - Wait times are ignored in ratios
        - Percentages cannot be stored in Prometheus
        - >-
          Using histogram buckets or status counts for 'good' and 'valid' events
          lets you aggregate across regions, endpoints, and time windows
          accurately without averaging percentages
        - Good events are always integers while bad events are floats
      answer: 2
      explanation: >-
        Ratios of summed counters (`sum(good) / sum(valid)`) aggregate cleanly
        across any dimension, whereas averaging pre-computed percentages weights
        low-traffic regions equally with high-traffic ones.
    - question: >-
        For an asynchronous message-processing pipeline, which SLI best reflects
        user-visible reliability?
      options:
        - Pod memory utilization
        - Total lines of consumer code
        - Number of Kafka partitions
        - >-
          Freshness / end-to-end processing time: percentage of valid events
          processed within N seconds of enqueueing without dead-lettering
      answer: 3
      explanation: >-
        Queue consumers do not return HTTP status codes to end users; users care
        whether their notification, invoice, or webhook arrived accurately and
        on time.
scenario:
  prompt: >
    Your team runs an image-upload and thumbnail-generation service:

    1. Users `POST /images` to an API gateway, which validates the file and
    returns `202 Accepted`.

    2. A background worker picks up the job from a queue and generates
    thumbnails.


    Currently, the team's only SLI is `pod_uptime_seconds > 0`, which stays at
    100% even when thumbnail generation is backed up by 45 minutes or `/images`
    returns `503`.

    Define concrete, user-centric SLIs for both the synchronous upload endpoint
    and the asynchronous worker pipeline.
  hints:
    - >-
      Use the `good / valid` structure for both availability and
      latency/freshness.
    - >-
      Decide what counts as 'valid' (for example, exclude `400`/`413` oversized
      user uploads) and where to measure.
  answer: >
    1. **Upload API Availability SLI (measured at API gateway):**
       - `Valid events`: All `POST /images` requests excluding client errors (`400`, `401`, `413 Payload Too Large`).
       - `Good events`: Valid requests returning `2xx` (`202 Accepted`).
    2. **Upload API Latency SLI (measured at API gateway):**
       - `Valid events`: Successful `POST /images` requests (`202`).
       - `Good events`: Requests completing in `<= 500 ms`.
    3. **Thumbnail Pipeline Freshness & Correctness SLI (measured at worker
    completion):**
       - `Valid events`: All enqueued image jobs from valid uploads.
       - `Good events`: Jobs where thumbnails are generated and stored within `<= 30 seconds` of enqueue timestamp without moving to the DLQ.
---

## Beginner

A **Service Level Indicator (SLI)** is a carefully defined quantitative measurement of some aspect of the service level you provide to users—such as request success rate, response latency, or data freshness. If an **SLO** is the target (*"99.9%"*), the **SLI** is the exact ruler (*"percentage of valid HTTP requests that return non-5xx"*).

**Analogy:** If a speed limit is your target (SLO), the car's speedometer reading is your indicator (SLI). You need an accurate speedometer before you can tell whether you are obeying the speed limit.

```mermaid
flowchart LR
  Total["All Incoming Requests"] --> Filter{"Valid Event? (Exclude 4xx/healthchecks)"}
  Filter -- "No" --> Ignore["Exclude from SLI"]
  Filter -- "Yes" --> Check{"Good? (Non-5xx and < 300ms)"}
  Check -- "Yes" --> Good["Increment Good Counter"]
  Check -- "No" --> Bad["Increment Bad Counter"]
  Good --> Ratio["SLI = Good / Valid"]
  Bad --> Ratio
```

### Common SLI categories
- **Availability:** Proportion of valid requests that succeed (e.g., non-`5xx` responses).
- **Latency:** Proportion of valid requests served faster than a threshold (e.g., `< 300 ms`).
- **Freshness / Throughput (async pipelines):** Proportion of jobs or messages processed within `N` seconds of arrival.
- **Durability:** Proportion of stored objects or records that can be successfully read back without corruption.

## Intermediate

Designing a good SLI requires precision about **what counts as valid**, **where you measure**, and **how you aggregate**. A poorly defined SLI either hides real outages or pages engineers for harmless client behavior.

### Trade-offs and failure modes
- **Measurement vantage point:** Measuring inside the application misses DNS failures, TLS handshake errors, and load-balancer `502`s. Measuring only with synthetic probes misses real user traffic patterns. Best practice is **load-balancer/gateway metrics** paired with **synthetic external probes**.
- **Filtering `4xx` vs. `5xx`:** Excluding `400` and `404` keeps client bugs out of your availability SLI, but be careful with `401`/`403` and `429`—a broken auth service returning `401` to valid users *is* an outage on your side.
- **Simpson's paradox from aggregation:** Averaging SLI percentages across regions or endpoints weights small endpoints equally with massive ones. Always sum raw `good` and `valid` counters first, then divide.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Latency threshold (`le`) | `100ms–1,000ms` | Defines what counts as a "fast" good request |
| Health-check exclusion | Filter `/healthz`, `/readyz` | Prevents probe traffic from inflating success rate |
| Async freshness bound | `5s–300s` | Measures queue lag as a user-visible SLI |
| Measurement point | Edge / API Gateway | Captures ingress, TLS, and backend failures together |

### Common mistakes
- **Using infrastructure uptime as an SLI:** "Pod is running" does not mean requests are succeeding.
- **Using mean latency instead of thresholded buckets:** Mean latency masks terrible tail performance.
- **Letting bots or invalid payloads count as valid events:** Cleanly separate client validation errors from server failures.
