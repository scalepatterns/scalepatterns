---
slug: health-checks
number: 56
title: Health Checks
track: releases
summary: >-
  Health checks tell automation whether a service is functioning, testing an
  appropriate depth of health.
prerequisites:
  - load-balancing
related:
  - liveness-readiness-probes
  - rolling-deployments
  - circuit-breakers
quiz:
  beginner:
    - question: 'What is the purpose of a health check endpoint (e.g., `GET /healthz`)?'
      options:
        - To serve static CSS files to browsers
        - To encrypt database passwords
        - >-
          To let load balancers and orchestrators automatically detect unhealthy
          instances and stop routing traffic to them
        - To compress HTTP responses
      answer: 2
      explanation: >-
        Health checks automate failure detection so traffic is routed away from
        crashed or wedged instances within seconds.
    - question: >-
        What is the difference between a shallow health check and a deep health
        check?
      options:
        - There is no difference
        - Shallow checks use UDP and deep checks use TCP
        - Shallow checks run once a year
        - >-
          Shallow checks only verify the HTTP server responds (200 OK); deep
          checks also verify critical dependencies like the database or local
          cache
      answer: 3
      explanation: >-
        Shallow checks confirm the process is alive; deep checks confirm it can
        actually fulfill requests—though checking too many dependencies can
        cause cascading failures.
    - question: >-
        What happens if a health check endpoint always returns `200 OK` even
        when the service's worker pool is deadlocked or DB connection is broken?
      options:
        - >-
          The load balancer keeps sending user traffic to a broken instance,
          causing user-facing errors
        - The load balancer fixes the deadlock automatically
        - The service automatically scales up
        - TLS certificates are renewed
      answer: 0
      explanation: >-
        A health check that ignores critical local readiness failures tricks the
        load balancer into black-holing requests.
  intermediate:
    - question: >-
        Why is putting a deep check of a shared downstream database inside EVERY
        pod's load-balancer health check dangerous?
      options:
        - Databases do not support `SELECT 1`
        - >-
          If the database has a 3-second blip, every pod fails health checks
          simultaneously and the load balancer removes the entire fleet from
          service
        - It makes SQL queries faster
        - It disables TLS
      answer: 1
      explanation: >-
        Coupling instance health to a shared external dependency turns a brief
        dependency hiccup into a full-fleet outage (cascading health-check
        failure).
    - question: >-
        Why should health check endpoints have short timeouts and avoid heavy
        work?
      options:
        - Because health checks only run on Mondays
        - Because HTTP 200 cannot carry JSON
        - >-
          Because load balancers poll them every few seconds; heavy queries on
          `/health` can overload the service or DB
        - Because browsers block slow health checks
      answer: 2
      explanation: >-
        If 50 load balancers/probes hit `/health` every 5 seconds and each runs
        a complex DB query, health checks themselves become a significant load
        source.
    - question: >-
        What is 'fail-open' vs. 'fail-closed' behavior when ALL instances fail a
        load balancer health check?
      options:
        - They are identical
        - Fail-open deletes the load balancer
        - Fail-closed restarts the database
        - >-
          Fail-open routes traffic anyway (hoping some requests succeed) instead
          of returning 503 for 100% of traffic; fail-closed stops all routing
      answer: 3
      explanation: >-
        Many load balancers enter a panic/fail-open mode if >50% of targets fail
        health checks, avoiding a total self-inflicted blackout from a bad
        check.
scenario:
  prompt: >
    Your 30-pod API service sits behind an Application Load Balancer polling
    `GET /health` every 5 seconds.

    Yesterday, the primary PostgreSQL database had a 4-second failover pause.

    Because `/health` ran `SELECT 1` against PostgreSQL, all 30 pods failed 2
    consecutive health checks and were marked unhealthy by the ALB.

    Even after PostgreSQL recovered 4 seconds later, the site stayed down for 90
    seconds while pods slowly passed consecutive healthy thresholds—and during
    that time, ALB returned 503s to all users.


    How do you redesign `/health` to prevent this cascading outage while still
    catching truly broken pods?
  hints:
    - >-
      Should a shared external dependency like PostgreSQL take down all 30 pods'
      load-balancer health?
    - >-
      Think about separating process/local health from shared dependency health,
      or using cached/bounded checks.
  answer: >
    1. **Remove shared external DB checks from the traffic-routing health check
    (or make them soft/degraded):** Keep the ALB `/health` check focused on
    whether *this specific pod* is ready to accept HTTP traffic (process alive,
    local config loaded, not shutting down).

    2. **Use passive health checks + circuit breakers for DB blips:** Let
    requests return `503` with a circuit breaker during the 4-second DB failover
    so the instant PostgreSQL recovers, all 30 pods recover immediately without
    waiting 90 seconds for ALB re-registration.

    3. **Expose a separate `/health/deps` diagnostic endpoint** (for
    observability/dashboards, not LB removal) that reports DB/Redis status with
    a short timeout and cached result (e.g., 2–5s).

    4. **Tune ALB thresholds:** Enable panic/fail-open threshold if supported,
    and use sensible intervals/thresholds so transient blips don't yank healthy
    pods.
---

## Beginner

A **health check** is a lightweight endpoint or probe (such as `GET /healthz` or a TCP port check) that tells load balancers and orchestrators whether a service instance is working properly. If an instance fails its health check, traffic is automatically routed to healthy peers.

**Analogy:** Think of a restaurant host checking whether each server's station is staffed and ready before seating new guests there—if a station is closed or overwhelmed, guests go to open tables instead.

```mermaid
flowchart LR
  LB["Load Balancer"] -->|"GET /healthz every 5s"| A["Instance A: 200 OK"]
  LB -->|"GET /healthz every 5s"| B["Instance B: 503 / Timeout"]
  LB -->|"Route user traffic"| A
  LB -.->|"Remove from pool"| B
```

### Shallow vs. deep health checks
- **Shallow checks:** Verify that the process is running, listening on its port, and able to respond `200 OK` (plus basic local state like config loaded).
- **Deep checks:** Verify connectivity to downstream dependencies (database, cache, message broker). Useful for diagnostics and startup checks, but risky if used naively for load-balancer routing.

## Intermediate

Designing health checks is a balancing act: **too shallow** and broken pods receive traffic; **too deep** and a brief hiccup in a shared dependency takes down your entire fleet at once.

### Trade-offs and failure modes
- **Cascading health-check failures:** If `/health` queries a shared database and the database pauses for 3 seconds, *every* pod fails `/health` simultaneously. The load balancer ejects the entire fleet, turning a 3-second blip into a minute-long outage while instances wait to pass consecutive healthy thresholds.
- **Health-check amplification:** Polling `/health` every 2 seconds from multiple load balancers and probes adds up; any expensive query or uncached check on `/health` wastes CPU and DB connections.
- **Graceful shutdown coordination:** When an instance receives `SIGTERM`, it should immediately start returning `503` on its readiness/LB health check (or fail it after a short drain) so the load balancer stops sending new requests while in-flight requests finish.

### Typical health-check knobs

| Knob | Typical value | Purpose |
| --- | --- | --- |
| Check interval | `5–10 s` | Balances fast detection vs. probe overhead |
| Timeout | `1–3 s` | Detects hung/deadlocked event loops quickly |
| Unhealthy threshold | `2–3` failures | Avoids flapping on a single packet drop |
| Healthy threshold | `2` successes | Confirms stability before re-adding to pool |

### Common mistakes
- **Putting shared dependencies in the LB/readiness probe:** Only check dependencies that are *local to that pod* (e.g., local disk, local warm-up cache), not shared databases that affect all pods equally.
- **Returning `200 OK` during `SIGTERM` drain:** Keeping `/health` green while shutting down causes the load balancer to keep sending new requests to a dying process.
- **Leaving `/health` unauthenticated with sensitive debug info:** Expose only simple status (`ok`/`degraded`) publicly; keep detailed dependency diagnostics internal.
