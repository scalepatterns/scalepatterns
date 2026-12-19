---
slug: metrics
number: 61
title: Metrics
track: observability
summary: >-
  Metrics are numerical time series: counters track cumulative events, gauges
  track current values, and histograms capture distributions.
prerequisites:
  - monitoring
related:
  - slis
  - alerts
  - monitoring
quiz:
  beginner:
    - question: >-
        Which metric type should you use to track the total number of HTTP
        requests served since a process started?
      options:
        - Counter
        - Gauge
        - Histogram
        - Summary
      answer: 0
      explanation: >-
        A counter only increases (or resets to zero on restart), making it ideal
        for cumulative totals whose rate of change is computed with rate().
    - question: >-
        Which metric type is appropriate for tracking current memory usage or
        active database connections?
      options:
        - Counter
        - Gauge
        - Histogram
        - Trace span
      answer: 1
      explanation: >-
        A gauge represents a point-in-time value that can go both up and down,
        such as active connections, queue depth, or temperature.
    - question: >-
        Why is a histogram preferred over a simple average for measuring API
        response times?
      options:
        - 'Averages only work for integer counts, not floats'
        - Histograms store every raw request payload
        - >-
          Histograms can be aggregated across multiple server instances to
          compute accurate p95 and p99 percentiles
        - Histograms automatically delete old time series
      answer: 2
      explanation: >-
        Histograms bucket observations into predefined latency ranges, allowing
        you to sum buckets across pods and compute fleet-wide percentiles.
  intermediate:
    - question: What causes a 'cardinality explosion' in a time-series database?
      options:
        - Scraping metrics every 15 seconds instead of 10 seconds
        - Restarting pods during a rolling deployment
        - Using counters instead of gauges for error counts
        - >-
          Adding unbounded label values (such as user_id, request_id, or raw URL
          with IDs) to metric dimensions
      answer: 3
      explanation: >-
        Each unique combination of label values creates a separate time series
        in memory and disk. Unbounded labels like user_id can create millions of
        series and crash the TSDB.
    - question: >-
        Why should you compute rates with rate(http_requests_total[5m]) instead
        of plotting raw counter values directly?
      options:
        - >-
          Raw counters grow monotonically until a pod restarts; rate() converts
          them into per-second throughput and handles counter resets cleanly
        - Raw counters cannot be graphed in Grafana
        - rate() automatically removes high-cardinality labels
        - Raw counters only update once per hour
      answer: 0
      explanation: >-
        A raw counter just climbs upward over time. Computing rate() over a
        window gives requests per second and handles process restarts without
        negative spikes.
    - question: >-
        What is a key limitation of client-side Summaries compared to
        server-side Histograms?
      options:
        - Summaries cannot calculate p99 on a single instance
        - >-
          Pre-calculated quantiles in a Summary cannot be accurately averaged or
          aggregated across multiple instances
        - Histograms require no bucket configuration
        - Summaries use more network bandwidth than logs
      answer: 1
      explanation: >-
        You cannot average two p99 values from two pods to get the fleet p99.
        Histograms emit bucket counts that can be summed across all pods before
        calculating quantiles.
scenario:
  prompt: >
    Your Prometheus server is OOM-crashing every 4 hours after a developer
    deployed a new metric:

    `http_request_duration_seconds{path="/users/12345", user_id="u_98123",
    status="200"}`

    Meanwhile, the dashboard for `http_request_duration_seconds` only has 3
    coarse buckets (`0.1s`, `1s`, `10s`), so p99 always reports `9.8s` even when
    the app feels fast.


    Identify both problems and explain how to fix them cleanly.
  hints:
    - Check the label cardinality of `path` and `user_id`.
    - >-
      Look at how histogram bucket boundaries affect `histogram_quantile`
      interpolation.
  answer: |
    1. **Fix the cardinality explosion:**
       - Remove `user_id` from metric labels completely (high-cardinality IDs belong in structured logs or traces, not metrics).
       - Replace raw URLs like `/users/12345` with the matched **route template** (such as `/users/:id`) so `path` stays bounded to a few dozen routes.
    2. **Fix the histogram bucket resolution:**
       - `histogram_quantile` linearly interpolates inside a bucket. With only `0.1s`, `1s`, and `10s`, any p99 slightly above `1s` interpolates across the huge `1s–10s` bucket and looks like `9.8s`.
       - Define tighter buckets around your SLO target (for example: `0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0`), or use native/exponential histograms if supported.
---

## Beginner

**Metrics** are compact numerical measurements recorded over time as **time series**. Unlike logs (which record individual events) or traces (which follow one request), metrics aggregate counts, levels, and distributions into lightweight numbers that are fast to store, graph, and alert on.

**Analogy:** Metrics are like a car's odometer, fuel gauge, and speed distribution chart. The odometer is a **counter** (total miles driven, only goes up), the fuel gauge is a **gauge** (current level, goes up and down), and a speed-range tally is a **histogram** (how many minutes you spent at 0–30, 30–60, or 60+ mph).

```mermaid
flowchart TD
  Obs["App Observation"] --> Type{"What are you measuring?"}
  Type -- "Cumulative total" --> Counter["Counter (requests, errors)"]
  Type -- "Current level" --> Gauge["Gauge (active conns, RAM)"]
  Type -- "Distribution" --> Hist["Histogram (latency buckets)"]
  Counter --> TSDB["Time-Series Database"]
  Gauge --> TSDB
  Hist --> TSDB
```

### When to use each metric type
- **Counters:** Request totals, error counts, jobs completed, bytes sent. Always query with `rate()` or `increase()`.
- **Gauges:** Active worker threads, queue depth, cache size in bytes, CPU temperature.
- **Histograms:** Request latency, payload sizes, database query durations—anything where percentiles (`p50`, `p95`, `p99`) matter.

## Intermediate

Time-series databases (TSDBs) store each unique combination of metric name and label key-value pairs as a separate **time series**. Understanding cardinality and bucket math is essential to keep metrics accurate and affordable.

### Trade-offs and failure modes
- **Cardinality explosion:** Every distinct label combination creates a new series in RAM and on disk. Adding unbounded labels like `user_id`, `ip_address`, or unnormalized URLs (`/orders/99123`) can multiply series from thousands to tens of millions and OOM-kill your metrics backend.
- **Histogram bucket accuracy vs. cost:** Each histogram bucket is stored as its own counter series. Too few buckets produce inaccurate `histogram_quantile` interpolation; too many buckets multiply series count across every label combination.
- **Scrape window vs. `rate()` alignment:** Calling `rate(metric[1m])` when the scrape interval is `30s` leaves only 2 samples per window, making graphs brittle if a single scrape is delayed. Always set the rate window to at least `4x` the scrape interval.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Histogram buckets | `8–15 buckets` | Balances quantile accuracy against series count |
| Rate window | `4x–8x scrape interval` | Prevents missing-sample gaps in `rate()` |
| Max label cardinality | `< 100 values per label` | Protects TSDB memory from unbounded growth |
| Metric retention | `15–90 days` (raw) | Controls disk footprint before downsampling |

### Common mistakes
- **Putting IDs or raw errors in labels:** Keep `user_id`, `order_id`, and raw exception strings in logs and traces, not metric labels.
- **Averaging pre-computed averages or percentiles:** Never average `p99` gauges across pods; sum histogram buckets first and compute the quantile once.
- **Using raw counters in alerts:** A pod restart resets a counter to zero, which can confuse naive difference checks if `rate()` is not used.
