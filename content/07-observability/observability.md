---
slug: observability
number: 66
title: Observability
track: observability
summary: >-
  Observability is the ability to infer a system's internal behavior from
  emitted signals when investigating novel failures.
prerequisites:
  - monitoring
  - logging
  - distributed-tracing
related:
  - monitoring
  - logging
  - distributed-tracing
quiz:
  beginner:
    - question: How does observability differ from traditional monitoring?
      options:
        - Monitoring only works on Windows servers
        - Observability replaces metrics with manual SSH debugging
        - >-
          Monitoring checks known failure modes against dashboards/thresholds,
          while observability lets you ask arbitrary new questions about unknown
          failures using rich telemetry
        - Monitoring does not use timestamps
      answer: 2
      explanation: >-
        Monitoring answers 'Is the system healthy based on known checks?'
        Observability answers 'Why is this bizarre, never-seen-before failure
        happening right now?'
    - question: Which three signal pillars are commonly combined for observability?
      options:
        - 'CPU, RAM, and swap'
        - 'DNS, TCP, and TLS'
        - 'Git, Docker, and Terraform'
        - 'Metrics, logs, and traces'
      answer: 3
      explanation: >-
        Metrics spot anomalies cheaply, traces pinpoint where time or errors
        happen across services, and structured logs provide deep per-request
        context.
    - question: >-
        Why are high-cardinality dimensions (like tenant_id, build_sha, or
        feature_flag) valuable for observability?
      options:
        - >-
          They allow you to slice failures down to the exact customer, code
          version, or feature flag experiencing a novel bug
        - They reduce JSON file size
        - They make Prometheus use less RAM
        - They automatically fix memory leaks
      answer: 0
      explanation: >-
        Novel failures often affect only one tenant, one region, or one canary
        build. High-cardinality event data lets you isolate that needle in the
        haystack.
  intermediate:
    - question: What is a 'wide event' (canonical log line) in modern observability?
      options:
        - A log line longer than 10 MB
        - >-
          A single structured event emitted per request/unit-of-work containing
          dozens of rich context fields (user_id, tenant_id, build_sha, db_ms,
          error) for arbitrary slicing
        - An unstructured stack trace printed to stderr
        - A Prometheus counter with 50 buckets
      answer: 1
      explanation: >-
        Instead of scattering 20 tiny log lines per request, a wide event
        attaches all relevant context to one structured record, making group-by
        and correlation queries fast and cheap.
    - question: How do exemplars bridge the gap between metrics and distributed tracing?
      options:
        - Exemplars delete old metrics
        - Exemplars convert traces into CPU gauges
        - >-
          An exemplar attaches a sample trace_id to a metric bucket observation
          so you can jump directly from a latency spike on a graph to an actual
          failing trace
        - Exemplars bypass sampling completely
      answer: 2
      explanation: >-
        When you see a p99 spike on a Grafana histogram, clicking the exemplar
        opens the exact trace ID that landed in that slow bucket.
    - question: >-
        Why can't you simply put high-cardinality fields like tenant_id and
        request_id onto every Prometheus metric?
      options:
        - Prometheus labels cannot contain strings
        - Metrics cannot be filtered by tenant
        - High-cardinality labels are illegal under W3C Trace Context
        - >-
          Time-series databases index every unique label combination in memory,
          causing a cardinality explosion; high-cardinality fields belong in
          traces and structured wide events
      answer: 3
      explanation: >-
        Use low-cardinality metrics for fast aggregate dashboards/alerts, and
        use columnar/event stores (traces and wide logs) for high-cardinality
        slicing.
scenario:
  prompt: >
    A small subset of enterprise customers (~0.5% of total traffic) report that
    checkout randomly fails with `500 Internal Server Error`.

    Your aggregate Golden Signals dashboard looks completely green: overall 5xx
    rate is 0.08% (well below the 1% alert), and overall p99 latency is 280 ms.


    Explain how you would use observability practices (wide events,
    high-cardinality slicing, and trace exemplars) to isolate the root cause.
  hints:
    - >-
      Aggregate metrics hide 0.5% localized failures; you need to group by
      high-cardinality dimensions.
    - >-
      Think about fields like `tenant_id`, `plan_tier`, `build_sha`, `region`,
      and `feature_flag`.
  answer: |
    1. **Slice structured wide events / traces by high-cardinality dimensions:**
       - Query `status >= 500` on `route="/checkout"` and group by `tenant_id`, `plan_tier`, `region`, `pod_version`, and `feature_flags`.
       - You might discover 100% of the `500`s come from `plan_tier="enterprise"` with `feature_flag="tax_v2=true"` on `build_sha="a8f31c"`.
    2. **Jump from the isolated cohort to a specific distributed trace:**
       - Pull a `trace_id` from the failing wide event (or a metric exemplar) and inspect the span waterfall to see the exact failing downstream call or exception.
    3. **Prevent recurrence:**
       - Add `plan_tier` (low cardinality!) to your checkout SLI/metric breakdown so enterprise-only regressions cannot hide inside overall traffic averages.
---

## Beginner

**Observability** is the ability to understand what is happening inside a complex system purely by examining the outputs it emits—without needing to deploy new code or SSH into servers to guess. While **monitoring** watches for *known* problems (like high error rates), **observability** equips you to investigate *unknown, never-seen-before* failures.

**Analogy:** Monitoring is like a check-engine light that turns on when coolant gets too hot. Observability is like an onboard diagnostic port that records hundreds of sensor readings per second so a mechanic can figure out a weird rattle that only happens when turning left in the rain.

```mermaid
flowchart LR
  Metric["Metrics (Spot anomaly)"] --> Exemplar["Trace Exemplar or trace_id"]
  Exemplar --> Trace["Trace Waterfall (Find slow or failing hop)"]
  Trace --> Event["Wide Structured Event (Slice by tenant, build, flag)"]
  Event --> Root["Isolate Root Cause"]
```

### When observability matters most
- **Partial or localized failures:** A bug only hits 0.5% of users on a specific mobile version, region, or enterprise plan, leaving aggregate dashboards green.
- **Emergent distributed bugs:** Interactions between retries, caches, and feature flags create failure modes nobody predicted in advance.

### When simple monitoring is enough
- **Well-understood thresholds:** Disk space, certificate expiry, and basic up/down checks only need straightforward monitoring and alerts.

## Intermediate

True observability depends on **correlating signals** across metrics, traces, and structured logs, and supporting **high-cardinality, high-dimensionality** queries without blowing up your telemetry budget.

### Trade-offs and failure modes
- **Cardinality vs. storage engine:** Time-series databases (metrics) excel at fast math over low-cardinality labels (`status`, `route`, `region`), while columnar event/trace stores excel at high-cardinality dimensions (`user_id`, `tenant_id`, `build_sha`, `request_id`). Mixing them up either breaks TSDB memory or makes aggregate dashboards slow.
- **Signal silos:** Having Prometheus in one tool, raw text logs in another, and traces in a third with no shared `trace_id` or exemplars forces engineers to copy-paste timestamps manually during an outage.
- **Telemetry cost creep:** Emitting un-sampled wide events and 100% traces at 50,000 RPS can rival your compute bill. Smart **tail-based** or **dynamic sampling** (keep 100% of errors/slow requests, sample 1%–5% of fast `200`s) preserves investigative power at a fraction of the cost.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Wide event fields per request | `20–60 fields` | Captures enough context to debug novel issues |
| Baseline trace/event sample rate | `1%–5%` | Controls cost on healthy traffic |
| Error / slow-request capture | `100%` | Guarantees every failure is diagnosable |
| Metric exemplar retention | `Linked to trace TTL` | Enables one-click jump from graph spike to trace |

### Common mistakes
- **Assuming "3 pillars installed" equals observability:** Installing tools without consistent `trace_id` propagation and structured context still leaves you blind.
- **Only looking at averages:** Always slice by tenant, version, availability zone, and feature flag when investigating subtle bugs.
- **Debugging in production by deploying print statements:** Rich wide events should already contain the context you need on the first try.

## Worked Example

Suppose aggregate checkout metrics look fine (`0.1%` errors), yet VIP customers report failures. Using a wide-event / trace query, you slice `status >= 500` by high-cardinality dimensions:

```sql
-- Query against structured wide events (last 30 minutes)
SELECT
  tenant_id,
  build_sha,
  feature_tax_v2,
  error_code,
  count(*) AS failures
FROM http_wide_events
WHERE route = '/v1/checkout'
  AND status >= 500
  AND timestamp > now() - INTERVAL '30 minutes'
GROUP BY tenant_id, build_sha, feature_tax_v2, error_code
ORDER BY failures DESC
LIMIT 5;
```

Query result:

```text
tenant_id   | build_sha | feature_tax_v2 | error_code      | failures
------------+-----------+----------------+-----------------+---------
ent_acme    | c91e4b2   | true           | TAX_TIMEOUT     | 412
ent_globex  | c91e4b2   | true           | TAX_TIMEOUT     | 189
```

In one query, you see the outage is 100% isolated to `feature_tax_v2=true` on canary build `c91e4b2` hitting `TAX_TIMEOUT` for enterprise tenants—allowing an instant feature-flag rollback in seconds.
