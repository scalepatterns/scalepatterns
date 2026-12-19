---
slug: canary-releases
number: 53
title: Canary Releases
track: releases
summary: >-
  A canary release exposes a small portion of production traffic to a new
  version before wider rollout.
prerequisites:
  - load-balancing
related:
  - blue-green-deployment
  - rolling-deployments
  - rollbacks
quiz:
  beginner:
    - question: What is the main purpose of a canary release?
      options:
        - >-
          To limit the blast radius of a bad release by routing a small
          percentage of live traffic (e.g., 1–5%) to the new version first
        - To deploy directly to 100% of users as fast as possible
        - To replace automated unit tests
        - To compress container images
      answer: 0
      explanation: >-
        A canary release tests the new version under real production traffic
        while exposing only a tiny fraction of users if something goes wrong.
    - question: Where does the term 'canary release' come from?
      options:
        - A type of network cable
        - >-
          Canary birds used in coal mines to detect toxic gas early before
          miners were harmed
        - A database indexing algorithm
        - A Linux kernel scheduler
      answer: 1
      explanation: >-
        Just as a canary warned miners of danger early, a canary deployment
        reveals errors or latency regressions before the whole fleet is
        affected.
    - question: >-
        What should happen if the canary's error rate or latency spikes above
        threshold?
      options:
        - Increase canary traffic to 100%
        - Delete the monitoring dashboards
        - Halt the rollout and shift traffic back to the baseline version
        - Restart the database
      answer: 2
      explanation: >-
        Automated or manual canary analysis aborts the rollout and routes 100%
        of traffic back to the healthy baseline.
  intermediate:
    - question: >-
        Why should you compare canary metrics against a similarly sized baseline
        instance rather than the entire old fleet?
      options:
        - The entire old fleet is always slower
        - Baseline pods do not serve real traffic
        - Load balancers cannot export metrics for more than 2 pods
        - >-
          A small canary (e.g., 1 pod) has different cache warmth, JVM/JIT
          warmup, and sample size than 99 warm pods; comparing against a fresh
          1-pod baseline avoids false alarms
      answer: 3
      explanation: >-
        Automated canary analysis (ACA) compares a newly started canary pod
        against a newly started baseline pod of the old version so startup
        effects match.
    - question: >-
        What happens if a canary receives only 1% of traffic on a low-QPS
        endpoint (say, 2 req/min total)?
      options:
        - >-
          The canary receives too few requests to detect a 5% error-rate
          regression quickly, delaying detection or causing false negatives
        - Statistical confidence is high within 10 seconds
        - The load balancer crashes
        - The database automatically rolls back
      answer: 0
      explanation: >-
        Low-traffic services need either a longer soak window, higher canary
        percentage, or synthetic/shadow traffic to reach statistical
        significance.
    - question: >-
        What is 'traffic shadowing' (dark launching) and how does it differ from
        a canary release?
      options:
        - Shadowing blocks all user requests
        - >-
          Shadowing asynchronously mirrors a copy of live read traffic to the
          new version without returning its responses to users
        - Shadowing only works on DNS
        - Shadowing deletes production data
      answer: 1
      explanation: >-
        Shadowing tests performance and error rates on real payloads with zero
        user impact, though it must avoid duplicating non-idempotent writes.
scenario:
  prompt: >
    Your team rolls out `checkout-api v3.2` using a 5% canary for 10 minutes.

    Total cluster traffic is 2,000 req/s, so the canary pod handles ~100 req/s.

    After 10 minutes, overall cluster 5xx rate only rose from 0.1% to 0.35%, so
    an engineer assumes the release is safe and promotes `v3.2` to 100%.

    Immediately, total 5xx errors jump to 5.1% and checkout collapses.


    Why did the engineer miss the failure during the canary window, and how do
    you fix your canary gate?
  hints:
    - >-
      Calculate the 5xx rate *inside* the 5% canary cohort vs. the global
      average.
    - How should canary metrics be segmented and gated?
  answer: >
    - **Root cause:** The engineer looked at the *cluster-wide* 5xx average
    (0.35%) instead of the *canary-only* 5xx rate. A 5% error rate on 5% of
    traffic only adds `0.05 x 5% = 0.25%` to the global average—hiding a severe
    50x error spike inside the canary!


    **Fixes**

    1. **Segment metrics by version/pod label:** Compare `canary`
    (`version=v3.2`) directly against `baseline` (`version=v3.1`) for 5xx rate,
    p95/p99 latency, and business conversions—never rely on blended fleet
    averages.

    2. **Automate canary analysis (ACA) gates:** Configure the rollout
    controller (e.g., Argo Rollouts / Flagger) to automatically abort and route
    100% back to baseline if canary 5xx > baseline + 0.5% or p99 latency >
    baseline + 20%.

    3. **Use staged progression:** Step traffic `5% -> 25% -> 50% -> 100%` with
    a soak period at each step, and ensure minimum sample counts before
    promoting.
---

## Beginner

A **canary release** gradually shifts a small percentage of live production traffic—such as 1% or 5%—to a new software version while the remaining traffic stays on the proven baseline. If metrics look healthy, you steadily increase the percentage (`5% -> 25% -> 50% -> 100%`). If errors or latency spike, you abort and route traffic back to the baseline.

**Analogy:** Before serving a new soup recipe to the entire dining room, a chef sends out a few sample bowls to one table to make sure it isn't oversalted.

```mermaid
flowchart TD
  Traffic["100% Production Traffic"] --> Router["Ingress / Service Mesh"]
  Router -->|"95% Traffic"| Base["Baseline Fleet: v1.0"]
  Router -->|"5% Traffic"| Canary["Canary Pod: v1.1"]
  Canary --> Check{"Error rate & p99 healthy?"}
  Check -- "Yes" --> Promote["Ramp up: 25% -> 50% -> 100%"]
  Check -- "No" --> Abort["Abort and route 100% to v1.0"]
```

### When to use canary releases
- **High-risk or high-traffic services:** Where even a 1-minute full outage is costly and you want real production validation with a small blast radius.
- **Performance-sensitive changes:** Validating CPU, memory, and `p99` latency under authentic traffic shapes.

### When canary releases are less effective
- **Very low-traffic services:** If an endpoint only gets 5 requests per hour, a 5% canary won't gather enough data in a reasonable time.

## Intermediate

Canary releases shift validation from synthetic staging tests to **statistical comparison in production**. Getting them right requires clean metric segmentation and compatible state handling.

### Trade-offs and failure modes
- **Blended metric blindness:** Watching global error rate instead of per-version error rate hides canary failures because 5% of traffic failing at 10% only nudges the global average by 0.5%.
- **Baseline vs. fleet bias:** Comparing 1 freshly booted canary pod (cold caches, cold JIT) against 50 warm baseline pods produces false latency alarms. Automated Canary Analysis (ACA) launches 1 fresh baseline pod alongside 1 fresh canary pod for an apples-to-apples comparison.
- **Mixed-version compatibility:** While both versions run simultaneously, database schemas, message formats, and shared caches must remain compatible with both `v1` and `v2`.

### Tunable knobs

| Knob | Typical value | Purpose |
| --- | --- | --- |
| Initial canary weight | `1%–5%` | Bounds blast radius for unknown regressions |
| Progression steps | `5% -> 25% -> 50% -> 100%` | Catches load-dependent bugs as traffic scales |
| Soak time per step | `5–15 minutes` | Gathers enough samples for statistical confidence |
| Auto-abort thresholds | Error rate `+0.5%`, `p99 +20%` | Triggers fast automated rollback |

### Common mistakes
- **No automated rollback criteria:** Requiring a human to stare at dashboards for 30 minutes slows detection and invites confirmation bias.
- **Sticky routing without opt-out:** If a single enterprise tenant is pinned to the canary, they absorb 100% of the risk; distribute canary traffic across random requests or internal dogfood users first.
- **Forgetting non-HTTP workers:** Queue consumers also need canary deployments (e.g., 1 canary consumer pod) with version-tagged metrics.
