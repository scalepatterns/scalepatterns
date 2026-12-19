---
slug: monitoring
number: 58
title: Monitoring
track: observability
summary: >-
  Monitoring watches known health signals and compares system behavior against
  expected bounds.
prerequisites: []
related:
  - metrics
  - alerts
  - slos
quiz:
  beginner:
    - question: Which set of metrics makes up the Four Golden Signals of monitoring?
      options:
        - 'CPU, memory, disk I/O, and network bandwidth'
        - 'Logs, traces, metrics, and profiles'
        - 'Latency, traffic, errors, and saturation'
        - 'Uptime, throughput, cost, and deployment frequency'
      answer: 2
      explanation: >-
        The Four Golden Signals (from Google SRE) are latency, traffic, errors,
        and saturation, which directly reflect user experience and system
        capacity.
    - question: >-
        Why should monitoring distinguish between the latency of successful
        requests and failed requests?
      options:
        - Failed requests cannot be measured in milliseconds
        - Databases only log successful queries
        - Successful requests do not consume server CPU
        - >-
          Fast failures like 500s or connection refusals can drag down overall
          average latency and hide slow successful requests
      answer: 3
      explanation: >-
        If an error returns in 2 ms while successful requests take 1,500 ms,
        mixing them together makes latency look healthier than it actually is
        for users.
    - question: What does the saturation signal measure?
      options:
        - >-
          How full or constrained a critical resource is, such as CPU, memory,
          or connection pool queues
        - Total number of HTTP 200 responses per minute
        - The number of engineers currently on-call
        - The size of compressed log files in object storage
      answer: 0
      explanation: >-
        Saturation measures how close a resource is to its limit (for example,
        thread pool utilization or disk queue depth), warning you before
        requests start failing.
  intermediate:
    - question: >-
        Why is monitoring cause-based metrics (like CPU at 85%) alone
        insufficient for paging on-call engineers?
      options:
        - CPU metrics cannot be scraped by Prometheus
        - >-
          High resource usage does not always impact users, whereas
          symptom-based signals (error rate, tail latency) show actual user harm
        - CPU utilization only updates once per day
        - Cause-based metrics are always higher than 100% on multi-core machines
      answer: 1
      explanation: >-
        A batch job or cache warmup might push CPU to 85% with zero user impact.
        Monitoring symptoms (like 5xx errors or p99 latency) ensures alerts
        reflect real degradation.
    - question: >-
        What is the key difference between black-box monitoring and white-box
        monitoring?
      options:
        - Black-box monitoring requires root SSH access to every host
        - >-
          Black-box monitoring only works for databases; white-box monitoring
          only works for load balancers
        - >-
          Black-box monitoring tests external behavior from a user perspective;
          white-box monitoring inspects internal metrics, logs, and traces
        - White-box monitoring cannot measure HTTP status codes
      answer: 2
      explanation: >-
        Black-box probes (like synthetic HTTP checks from outside the network)
        tell you if users can reach the service right now, while white-box
        telemetry explains why it is failing inside.
    - question: >-
        When monitoring a load-balanced service, why should you track p95 and
        p99 latency instead of only the mean (average) latency?
      options:
        - Mean latency is impossible to compute in time-series databases
        - HTTP clients only care about the fastest 1% of requests
        - p99 latency is always lower than mean latency
        - >-
          Averages hide long-tail slowness experienced by a subset of users,
          such as cache misses or GC pauses
      answer: 3
      explanation: >-
        If 98% of requests take 20 ms and 2% take 3,000 ms, the mean is ~80 ms,
        masking a severe experience problem for thousands of requests.
scenario:
  prompt: >
    You are setting up monitoring for a new payments API (`payments-api`) that
    handles 2,000 RPS at peak and talks to a PostgreSQL database and an external
    card processor.

    Currently, the team only has a single dashboard showing host CPU and memory
    every 5 minutes, and they keep discovering outages from customer support
    tickets.


    Design a monitoring strategy using the Golden Signals and explain what
    black-box and white-box checks you would add.
  hints:
    - >-
      Group your signals by Latency, Traffic, Errors, and Saturation for both
      the API and its dependencies.
    - >-
      Combine external synthetic checks (black-box) with internal application
      and database telemetry (white-box).
  answer: >
    1. **Add Golden Signals white-box dashboards and collection (15–30s scrape
    interval):**
       - **Latency:** Track `p50`, `p95`, and `p99` request duration separately for `2xx` vs `5xx` responses, plus dependency call latency (PostgreSQL queries and card processor HTTP calls).
       - **Traffic:** Requests per second broken down by endpoint (`POST /charges`, `GET /charges/:id`) and HTTP status class.
       - **Errors:** Rate of `5xx` responses, card-processor timeouts, and DB connection errors.
       - **Saturation:** API worker/goroutine pool usage, PostgreSQL connection pool wait queue, DB CPU/IOPS, and disk usage.
    2. **Add black-box synthetic probing:**
       - Run external health probes every 30–60s from multiple regions against a lightweight endpoint (and a periodic sandbox end-to-end test) to catch DNS, TLS, CDN, or ingress failures that internal metrics miss.
    3. **Separate symptom alerts from diagnostic panels:**
       - Page on user-facing symptoms (elevated error rate or p99 latency breaching SLOs) and link directly to dependency and saturation panels for fast root-cause triage.
---

## Beginner

**Monitoring** is the continuous collection, aggregation, and visualization of known health signals from your applications and infrastructure so you can verify that a system is behaving within expected bounds. Rather than waiting for users to report an outage, monitoring gives operators real-time visibility into system health and capacity.

**Analogy:** Monitoring is like a car's dashboard. The speedometer, fuel gauge, and engine-temperature light watch known vital signs continuously so you notice overheating or low fuel before the car stalls on the highway.

```mermaid
flowchart LR
  App["Service and DB"] --> Collect["Telemetry Collector"]
  Probe["External Probe"] --> Collect
  Collect --> Store["Time-Series Store"]
  Store --> Dash["Golden Signals Dashboard"]
  Store --> Eval["Alert Evaluator"]
  Eval --> Page["On-Call Notification"]
```

### The Four Golden Signals
- **Latency:** How long it takes to serve a request (separating successful `2xx` requests from fast-failing `5xx` errors).
- **Traffic:** How much demand is hitting your system (e.g., requests per second).
- **Errors:** The rate of requests that fail (explicit `5xx` errors, timeouts, or wrong responses).
- **Saturation:** How "full" your system resources are (e.g., CPU, memory, disk, or connection pool utilization)—when saturation nears 100%, latency spikes and errors follow.

### When to rely on black-box monitoring
- **External availability checks:** Verify DNS resolution, TLS certificates, and load balancer routing from outside your cluster.
- **End-to-end smoke tests:** Periodically run a synthetic login or read flow to confirm critical user journeys work.

### When to rely on white-box monitoring
- **Internal bottleneck diagnosis:** Inspect database connection pools, garbage-collection pauses, and queue depths.
- **Per-endpoint and dependency breakdowns:** See which specific route or downstream service is driving errors or latency.

## Intermediate

Effective monitoring balances **signal coverage** against **collection cost and cognitive load**. Tracking every possible system counter creates noisy dashboards that slow down incident triage, while tracking only host CPU misses application-level failures.

### Trade-offs and failure modes
- **Cause-based vs. symptom-based monitoring:** Cause metrics (CPU, disk IOPS, memory) explain *why* something is strained, while symptom metrics (5xx rate, p99 latency) measure *whether users are hurt*. Relying only on causes triggers false alarms during harmless batch spikes.
- **Scrape interval vs. storage cost:** Polling every 5 seconds catches short micro-bursts but multiplies time-series storage and ingestion load compared to 30-second or 60-second intervals.
- **Monitoring blind spots during outages:** If your monitoring collector runs inside the same failing cluster or network partition as the app, it may go dark right when you need it most.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Scrape / collection interval | `15s–60s` | Balances burst visibility against storage and CPU overhead |
| Metric retention (high-res) | `14–30 days` | Keeps recent incident data detailed before downsampling |
| Synthetic probe frequency | `30s–60s` | Detects external ingress or DNS failures quickly |
| Saturation warning threshold | `70%–85%` | Flags approaching resource limits before hard failures |

### Common mistakes
- **Averaging latency across all responses:** Fast `500` errors mask slow `200` responses; always split latency by status class and use percentiles (`p95`, `p99`).
- **Monitoring only infrastructure:** A pod with 10% CPU can still return 100% errors due to a bad config or expired upstream API key.
- **Building write-only dashboards:** Dashboards with 50 unorganized graphs are unusable at 3 a.m.; organize top rows around the Four Golden Signals.

## Worked Example

Below is a practical Golden Signals dashboard and alert specification for an HTTP service (`checkout-api`) using Prometheus metric names:

```yaml
# Golden Signals Dashboard & Threshold Spec (checkout-api)
service: checkout-api
scrape_interval: 15s

panels:
  - title: "1. Traffic (RPS by status)"
    query: 'sum by (status_class) (rate(http_requests_total{service="checkout-api"}[1m]))'

  - title: "2. Errors (% of 5xx responses)"
    query: |
      100 * sum(rate(http_requests_total{service="checkout-api",status=~"5.."}[5m]))
      / sum(rate(http_requests_total{service="checkout-api"}[5m]))
    warning_threshold: "> 0.5%"
    critical_threshold: "> 1.0%"

  - title: "3. Latency (p50 / p95 / p99 for 2xx)"
    query: |
      histogram_quantile(0.99,
        sum by (le) (rate(http_request_duration_seconds_bucket{service="checkout-api",status=~"2.."}[5m]))
      )
    warning_threshold: "> 400ms"
    critical_threshold: "> 800ms"

  - title: "4. Saturation (DB pool utilization)"
    query: 'db_pool_active_connections{service="checkout-api"} / db_pool_max_connections{service="checkout-api"}'
    warning_threshold: "> 0.80"
    critical_threshold: "> 0.95"
```

Notice how each of the four panels maps directly to a Golden Signal: traffic shows load shifts, errors isolate `5xx` failures, latency filters to `2xx` so fast failures do not skew percentiles, and saturation watches the database connection pool before queries start timing out.
