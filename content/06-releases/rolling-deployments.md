---
slug: rolling-deployments
number: 54
title: Rolling Deployments
track: releases
summary: >-
  A rolling deployment gradually replaces old instances with new ones in
  batches.
prerequisites:
  - health-checks
related:
  - canary-releases
  - blue-green-deployment
  - liveness-readiness-probes
quiz:
  beginner:
    - question: How does a rolling deployment update a fleet of servers or pods?
      options:
        - >-
          It shuts down all instances at once, updates them, and restarts them
          together
        - It builds a permanent second cluster at 2x cost
        - >-
          It replaces old instances with new ones incrementally in small batches
          while the rest keep serving traffic
        - It only updates static CSS files
      answer: 2
      explanation: >-
        By updating a few instances at a time and waiting for each batch to
        become healthy, the service stays online with zero downtime.
    - question: >-
        Why must a rolling deployment wait for a new instance's readiness check
        to pass before terminating the next old instance?
      options:
        - To save disk space
        - To reset DNS TTLs
        - To clear browser cookies
        - >-
          To ensure the new instance can actually serve traffic, preventing
          available capacity from dropping to zero if the new build is broken
      answer: 3
      explanation: >-
        If the new version fails to start or crashes on boot, halting the
        rollout at batch 1 keeps the remaining old instances serving users.
    - question: >-
        What is a key cost advantage of rolling deployments compared to
        blue-green deployments?
      options:
        - >-
          Rolling deployments only need a small extra buffer (e.g., 1 extra pod
          or 25% surge) rather than 2x full capacity
        - Rolling deployments require zero servers
        - Rolling deployments never need health checks
        - Rolling deployments are 100x faster to roll back than blue-green
      answer: 0
      explanation: >-
        Instead of doubling the entire fleet, rolling updates reuse capacity
        incrementally.
  intermediate:
    - question: >-
        In Kubernetes, what do `maxUnavailable: 0` and `maxSurge: 25%` mean
        during a rolling update?
      options:
        - Delete 25% of pods immediately before starting new ones
        - >-
          Never drop below 100% of desired healthy pods (`maxUnavailable: 0`),
          and temporarily create up to 25% extra new pods while old ones drain
        - Stop the deployment after 25% completion
        - Disable readiness probes for 25% of pods
      answer: 1
      explanation: >-
        Setting `maxUnavailable: 0` with positive `maxSurge` preserves full
        capacity during peak traffic, at the cost of temporary extra cluster
        headroom.
    - question: >-
        Why can rolling back a rolling deployment take longer than rolling back
        a blue-green deployment?
      options:
        - Rolling deployments cannot be rolled back
        - Load balancers block old versions permanently
        - >-
          Old instances were already terminated as batches progressed, so
          rolling back requires re-provisioning and warming up the old version
          across the fleet
        - Git deletes the previous commit
      answer: 2
      explanation: >-
        Unlike blue-green where the old environment stays warm, a rolling
        rollback is effectively another rolling deployment in reverse.
    - question: >-
        What happens if an old pod is terminated immediately when a new pod
        becomes ready, without graceful connection draining?
      options:
        - Throughput doubles
        - Readiness probes turn green faster
        - DNS automatically retries all POST requests
        - >-
          In-flight HTTP requests and keep-alive connections on the terminating
          pod are reset (`502 Bad Gateway`)
      answer: 3
      explanation: >-
        Load balancers take a moment to stop sending new traffic after endpoint
        removal; pods must stay alive briefly (`preStop` + `SIGTERM` drain) to
        finish in-flight requests.
scenario:
  prompt: >
    During a rolling deployment of a 20-pod API service (`maxUnavailable: 25%`,
    `maxSurge: 0`), users experience 502 Bad Gateway errors and elevated latency
    for 4 minutes every time you deploy.

    Investigation shows:

    1. Kubernetes immediately terminates 5 old pods as soon as the deploy
    starts, dropping capacity by 25% during peak traffic.

    2. The app exits immediately on `SIGTERM` without waiting for load balancer
    endpoint removal or finishing in-flight requests.


    How do you reconfigure the rolling deployment and pod lifecycle for
    zero-downtime releases?
  hints:
    - Look at `maxUnavailable` vs. `maxSurge` when capacity is tight.
    - >-
      What happens between Kubernetes sending `SIGTERM` and the load balancer
      removing the pod IP?
  answer: >
    1. **Preserve full capacity:** Set `maxUnavailable: 0` and `maxSurge: 25%`
    (or `2–4` pods) so new pods must pass readiness checks *before* any old pods
    are terminated.

    2. **Add graceful shutdown & drain delay:**
       - Add a `preStop` hook (e.g., `sleep 5–10s`) so the pod stays alive while the load balancer / kube-proxy propagates endpoint removal.
       - Handle `SIGTERM` in the application: stop accepting new connections, finish in-flight requests (within `terminationGracePeriodSeconds`, e.g., 30–60s), then close DB pools and exit.
    3. **Verify readiness + `minReadySeconds`:** Set `minReadySeconds: 10–30` so
    a pod that passes initial readiness only to crash 5 seconds later pauses the
    rollout early.
---

## Beginner

A **rolling deployment** updates an application by replacing old instances with new ones incrementally in small batches—for example, updating 2 out of 10 servers at a time—while the remaining instances continue serving live traffic. Once a new batch passes its health checks, the orchestrator moves on to the next batch until the entire fleet runs the new version.

**Analogy:** Imagine replacing the tires on a fleet of delivery vans one van at a time: most vans stay on the road making deliveries while one or two pull into the garage for new tires.

```mermaid
flowchart TD
  Start["10 Pods on v1.0"] --> Batch1["Start 2 v1.1 pods and check readiness"]
  Batch1 -->|"Healthy"| Drain1["Drain and stop 2 v1.0 pods"]
  Drain1 --> More{"More v1.0 pods left?"}
  More -- "Yes" --> Batch1
  More -- "No" --> Done["10 Pods on v1.1"]
```

### When to use rolling deployments
- **Standard stateless services:** Default strategy in Kubernetes, ECS, and cloud instance groups because it requires minimal extra capacity.
- **Zero-downtime routine releases:** When paired with proper readiness probes and graceful shutdown.

### When rolling deployments need care
- **Strict capacity or instant-rollback needs:** Because old instances are terminated as batches progress, rolling back takes minutes rather than seconds.

## Intermediate

Rolling deployments are the workhorse of continuous delivery, but **capacity math, mixed-version windows, and graceful draining** determine whether they are truly invisible to users.

### Trade-offs and failure modes
- **Mixed-version coexistence:** During a rolling update, `v1` and `v2` run side by side behind the same load balancer. Database schemas, serialized cache entries, and internal APIs must be **backward- and forward-compatible** across adjacent versions.
- **`maxUnavailable` vs. `maxSurge`:** Allowing `maxUnavailable > 0` saves cluster resources by killing old pods first, but shrinks capacity during the deploy. Setting `maxUnavailable: 0` and `maxSurge: 25%` guarantees 100% capacity throughout, provided the cluster has headroom to schedule surge pods.
- **Connection reset (`502`) race:** In Kubernetes and cloud load balancers, endpoint removal happens asynchronously with `SIGTERM`. If a process exits immediately upon receiving `SIGTERM`, requests already routed to it fail with `502 Bad Gateway`.

### Tunable knobs

| Knob | Typical value | Purpose |
| --- | --- | --- |
| `maxUnavailable` | `0` (for strict SLA) or `10%–25%` | Bounds capacity loss during rollout |
| `maxSurge` | `10%–25%` | Controls extra pods created per batch |
| `minReadySeconds` | `10–30 s` | Waits to catch quick post-startup crashes |
| `terminationGracePeriodSeconds` | `30–60 s` | Gives in-flight requests time to finish |

### Common mistakes
- **No `preStop` / drain delay:** Exiting immediately on `SIGTERM` drops in-flight traffic while load balancers still hold the pod IP.
- **Setting `maxSurge: 0` and `maxUnavailable: 0`:** This deadlocks the rollout because no pod can be added or removed.
- **Assuming batch 1 passing readiness means the release is safe:** Readiness only proves the pod started; pair rolling deploys with error-rate monitoring or `progressDeadlineSeconds` to catch runtime bugs.
