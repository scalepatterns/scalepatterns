---
slug: p99-latency
number: 93
title: P99 Latency
track: performance-networking
summary: "P99 latency is the value at or below which 99% of measured operations complete; the slowest 1% take longer."
prerequisites:
  - latency
  - metrics
related:
  - tail-latency
  - slos
  - cold-starts
  - garbage-collection
quiz:
  beginner:
    - question: "If a service reports a p99 latency of 450 ms, what does that mean?"
      options:
        - "Every request takes exactly 450 ms"
        - "99% of requests finished in 450 ms or less, and the slowest 1% took longer than 450 ms"
        - "Only 99 requests succeeded today"
        - "The average latency is 450 ms"
      answer: 1
      explanation: "The 99th percentile marks the threshold below which 99% of observations fall; 1 in 100 requests is slower than this value."
    - question: "Why do SRE teams monitor p99 latency in addition to p50 (median)?"
      options:
        - "p99 is always smaller than p50"
        - "p50 hides rare but severe stalls like GC pauses, cold starts, or cache misses that hurt real users"
        - "p99 is easier to calculate than an average"
        - "p50 only measures failed requests"
      answer: 1
      explanation: "A service can have a 15 ms median while 1% of requests stall for 4 seconds; p99 surfaces those stalls."
    - question: "In a service handling 10,000 requests per second, how many requests per second are slower than the p99 latency?"
      options:
        - "1 request per second"
        - "10 requests per second"
        - "100 requests per second"
        - "1,000 requests per second"
      answer: 2
      explanation: "1% of 10,000 requests/sec is 100 slow requests every single second."
  intermediate:
    - question: "Why is it mathematically invalid to average p99 values across 10 application pods to get the fleet-wide p99?"
      options:
        - "Percentiles are non-additive; pods with different traffic volumes or skewed distributions cannot be averaged into a true global percentile"
        - "Prometheus deletes p99 metrics after 60 seconds"
        - "Averaging percentiles always undercounts by 50%"
        - "Pods cannot share the same clock"
      answer: 0
      explanation: "You must aggregate raw latency histograms (such as HDR histograms or Prometheus histogram buckets) across all pods before computing the fleet-wide percentile."
    - question: "What happens to a p99 metric when you have low traffic (e.g., 20 requests in a 1-minute window)?"
      options:
        - "It becomes noisier because a single slow request shifts p99 dramatically"
        - "It automatically equals p50"
        - "It becomes immune to outliers"
        - "It stops recording errors"
      answer: 0
      explanation: "With 20 samples, the 99th percentile is effectively the single slowest request (p100), causing spiky graphs unless aggregated over a larger window."
    - question: "Which Prometheus/OpenTelemetry histogram configuration mistake produces inaccurate p99 estimates?"
      options:
        - "Using counters for request totals"
        - "Defining too few or poorly spaced bucket boundaries around the actual SLO threshold"
        - "Recording latency in seconds instead of minutes"
        - "Scraping metrics every 15 seconds"
      answer: 1
      explanation: "Cumulative histograms interpolate linearly within a bucket; if your p99 falls inside a wide bucket like [100ms, 1000ms], the estimated p99 can be off by hundreds of milliseconds."
scenario:
  prompt: |
    Your team's API has a p50 latency of 18 ms, which looks healthy on the dashboard, but enterprise customers complain of frequent 2-second freezes.
    You inspect the monitoring setup:
    - Each of the 20 Kubernetes pods computes its local p99 and pushes a gauge to monitoring; the dashboard takes `avg(pod_p99)` = 95 ms.
    - When you query raw traces, you discover 1.5% of requests hit a cache miss that triggers an unindexed SQL query taking 2.2 seconds.

    Explain why the dashboard missed the problem and how to fix both the observability and the latency spike.
  hints:
    - "Look at how `avg(pod_p99)` behaves and why averaging percentiles hides localized or low-percentage spikes."
    - "Think about what happens to the 1.5% cache-miss path."
  answer: |
    1. **Fix percentile aggregation:** Replace per-pod precomputed p99 gauges with **histograms** (with fine-grained buckets around 10 ms–3,000 ms, or DDSketch/HDR histograms) and compute `histogram_quantile(0.99, sum by (le) (rate(http_duration_buckets[5m])))` across the whole fleet. Averaging per-pod percentiles is mathematically invalid and masks outliers.
    2. **Fix the 1.5% slow path:** Add the missing database index so cache misses complete in ~10 ms instead of 2.2 s, and add request coalescing (singleflight) or background cache refresh so hot keys never stampede on expiry.
    3. **Set a p99 SLO:** Alert on p99 (and p95) burn rate rather than p50 alone, and separate `2xx` latency from `5xx` fast-fails so error responses do not artificially make latency look better.
---

## Beginner

**P99 latency** (the 99th percentile) is the response-time threshold at or below which 99% of requests complete. Only the slowest 1% of requests take longer than the p99 value.

**Analogy:** If 100 commuters take the same train line to work, 99 of them arrive in 25 minutes or less, while 1 commuter gets stuck behind a stalled train and arrives in 55 minutes. The p99 commute time is 25 minutes—even though the median (p50) might be 18 minutes.

```mermaid
flowchart LR
  S["100 sorted requests"] --> Fast["99 requests <= 180 ms"]
  Fast --> Mark["P99 = 180 ms"]
  Mark --> Slow["Slowest 1 request > 180 ms"]
```

### When to track p99 latency
- **Customer-facing SLOs:** High-volume APIs where 1% of traffic still affects thousands of users per hour.
- **Multi-step workflows:** If a user's session makes 20 API calls, the chance that at least one call hits a p99 stall is $1 - 0.99^{20} \approx 18\%$.

### When p99 can mislead
- **Very low-traffic endpoints:** With only 30 requests per minute, p99 is just the single slowest request (essentially `max`), which fluctuates wildly. Use a longer aggregation window (e.g., 15–60 minutes) or `p90`/`p95`.

## Intermediate

P99 is sensitive to **non-average events**: garbage collection pauses, TCP retransmissions, lock contention, cold starts, and cache misses. Optimizing the common path (`p50`) rarely improves `p99`.

### Trade-offs and failure modes
- **Averaging percentiles across nodes:** Taking `mean(p99)` across 50 pods is mathematically wrong and hides hot shards or uneven load balancing. Always merge **histograms** or sketches first, then compute the quantile.
- **Coordinated omission:** Load-testing tools that wait for a slow request to finish before sending the next one under-measure p99 because they stop generating requests during stalls.
- **Error responses skewing latency down:** Fast-failing `500` or `503` errors (2 ms) mixed into latency histograms can make p99 look artificially fast during an outage. Always filter latency SLIs to successful (`2xx`) requests.

### Tunable knobs

| Knob | Typical setup | Purpose |
| --- | --- | --- |
| Histogram buckets | Exponential (`5ms, 10ms, 25ms, 50ms, 100ms, 250ms, 500ms, 1s, 2.5s`) | Keeps interpolation error low near SLO targets |
| Aggregation window | `5m` (high QPS) to `1h` (low QPS) | Prevents noisy p99 spikes on sparse traffic |
| Sketch accuracy | `1%–2%` relative error (DDSketch/HDR) | Bounds memory while keeping p99 accurate |

### Common mistakes
- **Computing quantiles in the app and exporting gauges:** Breaks aggregation across pods, regions, and routes.
- **Measuring p99 on mixed endpoints:** Combining a 5 ms `/health` check with a 400 ms `/search` endpoint hides `/search` degradation.
- **Ignoring what happens *above* p99:** If p99 is 150 ms but p99.9 is 12 seconds, your slowest 0.1% of users are timing out.
