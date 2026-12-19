---
slug: case-netflix-chaos-experiment-design
number: 394
title: "Netflix: Chaos Experiment Design"
track: "production-case-studies"
summary: >-
  Designing production fault-injection experiments with steady-state business
  metrics, strict blast-radius caps, and automated abort conditions.
prerequisites:
  - chaos-engineering
  - monitoring
  - circuit-breakers
related:
  - chaos-engineering
  - canary-releases
  - case-cloudflare-postmortems
quiz:
  beginner:
    - question: >-
        What should define the 'steady state' of a Netflix chaos experiment?
      options:
        - >-
          User-facing business and system metrics such as stream-starts per
          second and error rates
        - Total lines of application code deployed that week
        - CPU fan speed across staging servers
        - Number of Slack alerts muted before the test
      answer: 0
      explanation: >-
        Steady state measures normal customer-visible behavior (like stream
        starts or checkout completions) so the experiment proves whether fault
        injection hurt real users.
    - question: >-
        Why does Netflix enforce a strict blast-radius cap before injecting
        production faults?
      options:
        - To make sure every customer experiences the outage equally
        - >-
          To limit impact to a tiny, bounded slice of traffic or instances so an
          unexpected failure cannot trigger a global outage
        - To disable automated rollbacks during the experiment
        - To avoid collecting telemetry metrics
      answer: 1
      explanation: >-
        A small blast radius (such as a single canary shard, zone, or a tiny
        percentage of requests) turns potential outages into safe, reversible
        learning.
    - question: >-
        What is the purpose of an automated abort condition in chaos experiment
        design?
      options:
        - To delete production logs after the experiment ends
        - To restart the experiment forever until it passes
        - >-
          To stop fault injection immediately if error rates, latency, or
          steady-state metrics cross a safety threshold
        - To bypass circuit breakers on downstream services
      answer: 2
      explanation: >-
          Automated abort triggers cut off fault injection in seconds when
          real user impact exceeds an acceptable bound.
  intermediate:
    - question: >-
        Why can injecting 400 ms of artificial latency into a dependency be more
        dangerous than terminating a single instance?
      options:
        - Terminating an instance never triggers load-balancer health checks
        - Latency injection turns off TLS encryption
        - Latency injection clears Redis caches automatically
        - >-
          Slow responses hold threads, sockets, and connection pools open,
          potentially triggering cascading exhaustion and retry storms
      answer: 3
      explanation: >-
        Grey failures keep callers waiting until timeouts expire, exposing
        missing timeouts, unbounded queues, and aggressive retry amplification.
    - question: >-
        Before running a latency-injection experiment on a critical service, what
        must be verified about the observability pipeline?
      options:
        - >-
          Steady-state dashboards and abort telemetry must have low enough
          aggregation delay to trigger halt within seconds
        - Metrics should be batched once every 24 hours
        - Logs should be disabled to save disk space
        - Only staging alerts should remain enabled
      answer: 0
      explanation: >-
          If monitoring lags by 5 minutes, an automated abort cannot stop a
          cascading failure before customer impact spreads.
    - question: >-
        How do you prevent a small-blast-radius fault injection on 1% of
        requests from harming the remaining 99%?
      options:
        - Increase client retries from 3 to 20
        - >-
          Isolate capacity with bulkheads, capped retry budgets, and circuit
          breakers so faulty calls cannot starve shared thread pools
        - Share one synchronous connection pool with no timeouts
        - Disable health checks during the test
      answer: 1
      explanation: >-
        Without bulkheads and bounded retry budgets, slow 1% requests can consume
        shared threads or trigger retries that overload the healthy backend.
scenario:
  prompt: >
    Your team wants to verify that the Playback Metadata service survives a
    total failure of the Personalization Recommendations API by falling back to
    a cached generic catalog. Last month, a developer turned off Recommendations
    in staging and declared the fallback "tested."


    Design a production chaos experiment covering steady-state hypothesis,
    blast radius, fault variants, and automated abort conditions.
  hints:
    - >-
      Measure both user-facing playback starts and fallback hit ratio rather
      than just HTTP 200s from the Recommendations mock.
    - >-
      Test slow degradation (blackhole/timeout) as well as fast HTTP 500s,
      starting at a 0.5–1% traffic slice.
  answer: >
    1. **Steady-state hypothesis:** `playback_start_success_rate >= 99.95%` and
    playback `p99 <= 250 ms` hold while fallback cache serves generic rows.

    2. **Blast radius:** Target `0.5%` of non-VIP requests in a single region/AZ
    canary group for a 10-minute window during business hours with on-call
    present.

    3. **Fault variants:** Run two separate steps—first fast fail (HTTP 503),
    then grey failure (3-second hang / packet drop) to verify timeout and
    circuit-breaker trips.

    4. **Abort conditions:** Immediately halt injection if canary
    `playback_start_success_rate` drops by `> 0.1%`, `p99 > 400 ms` for 30
    seconds, or fallback error rate exceeds `0.5%`.
tradeoff:
  constraint: >-
    Distributed microservices fail in emergent ways—retry storms, thread-pool
    exhaustion, stale fallbacks—that staging environments rarely reproduce.
  decision: >-
    Run automated fault-injection experiments in production using business
    steady-state metrics, strict blast-radius caps, and hard abort triggers.
  tradeoffAccepted: >-
    Controlled risk to a small slice of live traffic plus ongoing engineering
    cost to build fault-injection hooks, fast telemetry, and circuit breakers.
  flipCondition: >-
    Without sub-minute observability, automated rollback, and bulkheads, run
    structured Game Days in isolated staging environments before touching prod.
---

## Beginner

Chaos engineering is often misunderstood as randomly breaking servers in production. In practice—as pioneered by Netflix—**experiment design** is disciplined scientific testing: you define what healthy looks like, break one specific dependency in a tightly controlled slice of traffic, and prove your defenses absorb the failure automatically.

**Analogy:** Pilots do not wait for an engine to catch fire on a passenger flight to find out whether the backup instruments work. They test single failure modes in controlled drills with strict safety boundaries and an instant instructor abort switch.

```mermaid
flowchart LR
  Steady["1. Measure Steady State"] --> Inject["2. Inject Fault (Small Blast Radius)"]
  Inject --> Check{"3. Steady State Holds?"}
  Check -- "Yes" --> Expand["4. Expand Scope or Graduate Defense"]
  Check -- "No" --> Abort["Immediate Automated Abort & Fix"]
```

### The four pillars of experiment design
1. **Steady-state hypothesis:** Measure customer outcome (such as stream starts per second or checkout completion), not just CPU usage.
2. **Blast radius:** Start tiny—one canary pod, one availability zone, or a fraction of a percent of synthetic/live requests.
3. **Realistic fault modes:** Test both clean crashes (instance kill, HTTP 500) and slow "grey" failures (added latency, dropped packets).
4. **Abort conditions:** Define automated stop thresholds *before* starting so the experiment halts in seconds if customer metrics dip.

## Intermediate

Staging tests fail to catch real production resilience bugs because staging lacks production concurrency, caches, realistic fan-out, and background traffic. Netflix's experiment design closes that gap without turning into reckless breakage.

### Designing safe production experiments

| Design Dimension | Weak Experiment | Production-Grade Experiment |
| :--- | :--- | :--- |
| **Metric** | "Pod CPU stayed below 80%" | Business SLI (`stream_starts / active_sessions`) + `p99` latency |
| **Blast radius** | Entire region on Friday evening | `0.5%` of traffic in one AZ during staffed hours |
| **Fault type** | Only `kill -9` on stateless pod | Latency injection, dependency blackhole, DNS failure, expired TLS |
| **Abort rule** | Human notices Slack complaints | Automated kill switch triggered within 15–30s of SLI breach |

### Why grey failures beat clean crashes
When a pod dies cleanly, TCP resets immediately and load balancers evict it within seconds. When a dependency stalls for 3 seconds per request, callers hold threads, sockets, and database connections open until timeouts expire—causing upstream thread-pool exhaustion and cascading retries across healthy services.

### What you measure *after* the experiment
- **Did the fallback trigger cleanly?** Verify fallback hit rate and confirm the circuit breaker opened and closed without flapping.
- **Did retries amplify load?** Check downstream RPS during the fault; a 3× retry multiplier during an outage turns a minor hiccup into a full meltdown.
- **Did steady state recover immediately after abort?** Confirm no leaked connections, stuck caches, or lingering queue backlogs remained.

## Worked Example

An illustrative declarative chaos experiment specification enforcing steady-state checks, blast radius, and automated abort thresholds:

```yaml
experiment:
  name: recommendations-latency-fallback
  target:
    service: recommendations-api
    environment: prod-us-east-1
    blastRadiusPercent: 1.0
    maxDurationSeconds: 600
  fault:
    type: http-delay
    delayMs: 2500
    httpStatusFallbackCheck: true
  steadyState:
    metric: playback_start_success_ratio
    baselineMin: 0.9995
    p99LatencyMaxMs: 280
  abortConditions:
    - metric: playback_start_success_ratio
      operator: lt
      threshold: 0.9985
      windowSeconds: 30
    - metric: recommendations_retry_amplification
      operator: gt
      threshold: 1.25
      windowSeconds: 15
```
