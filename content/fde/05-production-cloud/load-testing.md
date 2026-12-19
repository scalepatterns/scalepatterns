---
slug: load-testing
number: 361
title: Load Testing
track: fde-production-cloud
summary: >-
  Validating latency, throughput, and failure modes under synthetic concurrency
  using k6 or Locust before enterprise launch.
verifiedAt: "2026-12-04"
sources:
  - title: Grafana k6 Documentation — Load Testing Concepts
    org: Grafana Labs
    url: https://grafana.com/docs/k6/latest/testing-guides/test-types/
    type: official-doc
    verifiedAt: "2026-12-04"
  - title: Google SRE — Testing for Reliability
    org: Google SRE
    url: https://sre.google/sre-book/testing-reliability/
    type: engineering-guide
    verifiedAt: "2026-12-04"
prerequisites:
  - monitoring
  - p99-latency
related:
  - throughput
  - autoscaling
  - rate-limiting
quiz:
  beginner:
    - question: Why is measuring only average (mean) latency during a load test misleading?
      options:
        - Mean latency hides tail latency (p95/p99) where the slowest requests fail or time out
        - Mean latency cannot be computed for HTTP
        - Average latency is always higher than p99
        - Load testers do not record averages
      answer: 0
      explanation: >-
        A small fraction of slow requests (queueing, GC pauses, DB locks) can
        degrade user experience while the mean still looks healthy.
    - question: What is the difference between a load test and a stress/spike test?
      options:
        - Load tests validate expected peak production traffic; stress/spike tests push past expected limits to find the breaking point and recovery behavior
        - Stress tests only test CSS rendering
        - Load tests run without network requests
        - There is no difference
      answer: 0
      explanation: >-
        Load tests verify SLAs at target traffic, while stress and spike tests
        reveal how the system degrades and recovers under extreme surges.
    - question: Why must load tests run against a production-like staging environment rather than localhost?
      options:
        - Localhost lacks real network hops, DB connection limits, load balancers, and container CPU/memory quotas
        - Localhost does not support HTTPS
        - k6 cannot target 127.0.0.1
        - Staging has unlimited CPU
      answer: 0
      explanation: >-
        Bottlenecks like NAT limits, DB pool exhaustion, and autoscaling lag
        only appear under realistic topology and resource limits.
  intermediate:
    - question: During a 200-VU load test of a RAG endpoint, error rates jump to 18% with 429s from the upstream LLM provider. What did the test uncover?
      options:
        - A CSS bug
        - Upstream LLM TPM/RPM quota saturation and missing rate-limit/fallback handling
        - Too much RAM on the client machine
        - A DNS TTL issue
      answer: 1
      explanation: >-
        Load testing AI systems often surfaces external provider quota ceilings,
        slow TTFT under concurrency, or vector DB connection-pool limits.
    - question: What is "coordinated omission" in load testing?
      options:
        - Forgetting to invite stakeholders
        - Measuring only when the client sends a request after the previous one finishes, hiding queue wait time when the server slows down
        - Skipping TLS verification
        - Testing only GET endpoints
      answer: 1
      explanation: >-
        Closed-loop generators slow down when the server stalls; open-loop
        arrival-rate generators keep sending at the target RPS to expose true
        queueing latency.
    - question: Why should load tests assert explicit thresholds (e.g., p95 < 800 ms, error rate < 1%)?
      options:
        - So CI/CD can automatically pass or fail a release before customer launch
        - To make charts look colorful
        - To disable autoscaling
        - To avoid writing unit tests
      answer: 0
      explanation: >-
        Automated pass/fail thresholds turn load testing into an objective
        release gate rather than a manual graph-reading exercise.
scenario:
  prompt: >-
    Your team is launching an enterprise document-search API expected to serve
    150 concurrent users at peak, but you have only tested single-user requests
    from Postman.
  hints:
    - Design a realistic traffic mix (auth, search, health checks) and ramp profile.
    - Define concrete SLO thresholds (p95, error rate) and monitor DB/LLM bottlenecks.
  answer: >-
    Write a k6 or Locust script modeling realistic user think-time and endpoint
    mix (e.g., 80% search, 20% ingestion), ramp from 10 to 200 virtual users in
    staging, assert p95 latency and <1% error thresholds, and watch DB pool
    utilization, CPU, and upstream LLM 429s to size replicas and quotas before
    launch.
---

## Beginner

A service that feels snappy for one user can collapse under 50 concurrent users due to database connection exhaustion, blocking I/O in an async loop, or upstream LLM rate limits. **Load Testing** validates how your system behaves under realistic concurrency *before* customer launch.

### Common Test Profiles

- **Smoke Test**: 1–5 virtual users (VUs) to verify the script, authentication, and endpoints work cleanly.
- **Load Test**: Target expected peak traffic (e.g., 100 RPS) for 10–15 minutes to verify p95/p99 latency and error-rate SLOs under sustained concurrency.
- **Spike Test**: Sudden 5x–10x jump to verify autoscaling responsiveness, rate limiting, and graceful degradation.
- **Soak Test**: Sustained load for hours to catch memory leaks, file-descriptor exhaustion, or database connection-pool leaks.

## Intermediate

### Designing Realistic AI & Backend Load Tests

1. **Use Realistic Payloads & Think Time**: Don't hammer one cached query in a tight loop—vary query strings, tenant IDs, and document sizes so caches, vector indexes, and database query plans are exercised honestly.
2. **Open-Loop vs Closed-Loop**: Use constant arrival-rate executors (`constant-arrival-rate` in k6) when simulating independent user arrivals so server stalls don't artificially throttle the test generator and hide queueing latency (coordinated omission).
3. **Correlate with Server Metrics**: Watch CPU, memory, DB active connections, queue depth, and upstream LLM `429` counts alongside client-side latency to pinpoint the true bottleneck. Often the database pool or an unawaited blocking call saturates long before CPU reaches 100%.
4. **Automate Release Thresholds**: Encode explicit pass/fail gates (such as `p95 < 800 ms` and `http_req_failed < 1%`) in CI against staging before every major customer rollout, and store baseline reports so latency regressions across releases are caught immediately. Always tear down or reset synthetic test data after runs so staging stays clean and deterministic for the next run.

## Worked Example

```javascript
import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  stages: [
    { duration: "1m", target: 50 },
    { duration: "3m", target: 50 },
    { duration: "1m", target: 0 },
  ],
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<800"],
  },
};

export default function () {
  const res = http.post(
    "https://staging.example.internal/v1/search",
    JSON.stringify({ query: "vacation carryover policy" }),
    { headers: { "Content-Type": "application/json" } }
  );
  check(res, { "status is 200": (r) => r.status === 200 });
  sleep(1);
}
```
