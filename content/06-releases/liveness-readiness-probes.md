---
slug: liveness-readiness-probes
number: 57
title: Liveness & Readiness Probes
track: releases
summary: >-
  Liveness determines when Kubernetes should restart a container; readiness
  determines whether a pod receives Service traffic.
prerequisites:
  - health-checks
  - kubernetes
related:
  - rolling-deployments
  - autoscaling
  - rollbacks
quiz:
  beginner:
    - question: What does Kubernetes do when a pod's readiness probe fails?
      options:
        - >-
          It removes the pod's IP from Service endpoints so it stops receiving
          traffic, without restarting the container
        - It immediately kills and restarts the container
        - It deletes the entire Deployment
        - It scales the cluster down to zero
      answer: 0
      explanation: >-
        Readiness controls traffic routing: a pod that is still warming up or
        temporarily overloaded is taken out of rotation without losing its
        process.
    - question: What does Kubernetes do when a pod's liveness probe fails repeatedly?
      options:
        - It only removes the pod from DNS
        - It restarts the container (`CrashLoopBackOff` if it keeps failing)
        - It upgrades the container image
        - It ignores the failure permanently
      answer: 1
      explanation: >-
        Liveness probes exist to recover from deadlocked or wedged processes by
        restarting the container.
    - question: What is a startup probe used for?
      options:
        - To speed up container image downloads
        - To encrypt Kubernetes Secrets
        - >-
          To protect slow-starting containers so liveness probes don't kill them
          before initialization finishes
        - To replace horizontal pod autoscaling
      answer: 2
      explanation: >-
        While a startup probe is running, liveness and readiness probes are
        paused, giving slow apps (like legacy JVMs) time to boot without raising
        liveness timeouts.
  intermediate:
    - question: >-
        Why is checking a shared database inside a **liveness** probe almost
        always an anti-pattern?
      options:
        - Kubernetes does not allow HTTP probes for liveness
        - Readiness probes already restart containers
        - Liveness probes cannot return HTTP 500
        - >-
          If the database goes down, restarting all pods in a loop will not fix
          the database and can create a thundering herd of reconnects when the
          DB returns
      answer: 3
      explanation: >-
        Restarting a container only fixes bugs *inside that container* (like a
        deadlock); restarting pods during an external DB outage wastes CPU and
        prevents graceful recovery.
    - question: >-
        What happens if a liveness probe has `timeoutSeconds: 1` and
        `failureThreshold: 1` on a service that occasionally experiences
        1.2-second GC pauses or CPU spikes?
      options:
        - >-
          Healthy but momentarily busy pods get killed and restarted right
          during traffic spikes, worsening overload
        - Nothing happens
        - The pod is marked ready faster
        - The cluster adds more nodes
      answer: 0
      explanation: >-
        Overly aggressive liveness probes turn temporary CPU saturation into
        cascading pod restarts.
    - question: >-
        Why should a pod's readiness probe fail while it is warming up a large
        local cache or loading ML models?
      options:
        - So Kubernetes restarts it immediately
        - >-
          So Kubernetes holds off sending user traffic until the pod is
          genuinely ready to serve within latency SLOs
        - So the pod uses less disk space
        - So liveness probes run faster
      answer: 1
      explanation: >-
        Readiness keeps cold pods out of the Service load balancer until
        initialization is complete.
scenario:
  prompt: >
    A Java microservice in Kubernetes takes 55 seconds to boot and load its
    in-memory pricing table.

    Currently, its Deployment has:

    - `livenessProbe`: `GET /health`, `initialDelaySeconds: 20`, `periodSeconds:
    5`, `failureThreshold: 3`

    - No `startupProbe` and no `readinessProbe`

    - `/health` also runs `SELECT 1` on PostgreSQL.


    Two problems keep happening:

    1. Pods frequently get killed mid-startup and enter `CrashLoopBackOff`.

    2. During a brief PostgreSQL restart, every pod restarts simultaneously,
    causing a 3-minute outage.


    Fix the probe configuration to eliminate both problems.
  hints:
    - 'Compare 55s boot time against `initialDelaySeconds: 20 + (5 * 3) = 35s`.'
    - 'Separate startup, liveness, and readiness responsibilities.'
  answer: >
    1. **Add a `startupProbe` for the 55s boot:** Configure `startupProbe` on
    `/health/ready` (or `/health/startup`) with `periodSeconds: 5` and
    `failureThreshold: 20` (allowing up to 100s to boot). Liveness and readiness
    stay paused until startup succeeds.

    2. **Fix `livenessProbe` to be lightweight and local-only:** Point
    `livenessProbe` to `/health/live` which *only* checks that the JVM/HTTP
    thread pool is responsive (no PostgreSQL `SELECT 1`), with `periodSeconds:
    10`, `timeoutSeconds: 3`, `failureThreshold: 3`. Now a DB restart will never
    trigger pod restarts.

    3. **Add a `readinessProbe`:** Point `readinessProbe` to `/health/ready`
    (verifying the pricing table is loaded and the pod is not shutting down on
    `SIGTERM`), with `periodSeconds: 5`, `failureThreshold: 2`.
---

## Beginner

Kubernetes uses **liveness**, **readiness**, and **startup** probes to manage container lifecycles automatically:

- **Readiness probe:** Answers *"Should this pod receive user traffic right now?"* If it fails, Kubernetes removes the pod from the Service's load-balancer endpoints without restarting it.
- **Liveness probe:** Answers *"Is this container deadlocked or hopelessly wedged?"* If it fails repeatedly, Kubernetes kills and restarts the container.
- **Startup probe:** Answers *"Has this slow-starting container finished booting yet?"* It pauses liveness and readiness checks until startup completes.

**Analogy:** Imagine a chef in a kitchen. **Startup** is unlocking the doors and heating the oven. **Readiness** is putting up the "Open for Orders" sign (temporarily flipping it to "Busy" if the prep station is backed up). **Liveness** is checking if the chef has fainted and needs a replacement.

```mermaid
flowchart TD
  Start["Container Starts"] --> Startup{"Startup Probe passes?"}
  Startup -- "No, within budget" --> Wait["Keep booting, pause other probes"]
  Startup -- "Yes" --> Loop["Run Liveness & Readiness Probes"]
  Loop --> Ready{"Readiness passes?"}
  Ready -- "Yes" --> Traffic["Receive Service Traffic"]
  Ready -- "No" --> Remove["Remove from Service Endpoints"]
  Loop --> Live{"Liveness passes?"}
  Live -- "No" --> Restart["Restart Container"]
```

### When to use each probe
- **Readiness probe:** Every web service or API pod—required for zero-downtime rolling deployments and graceful shutdowns.
- **Liveness probe:** Services that could deadlock or freeze while the process stays running.
- **Startup probe:** Any app with variable or slow boot times (JVM, ML models, large cache warm-ups).

## Intermediate

Misconfigured probes are one of the top causes of **self-inflicted Kubernetes outages**. Understanding the distinct failure semantics of liveness vs. readiness prevents cascading restarts.

### Trade-offs and failure modes
- **External dependencies in liveness probes:** If a liveness probe checks PostgreSQL or Redis, a 30-second database outage causes Kubernetes to restart *every pod in your fleet*. When the database recovers, dozens of pods are mid-boot or in `CrashLoopBackOff`. Keep liveness strictly local to the process.
- **Liveness vs. CPU/GC saturation:** If a pod is busy serving a traffic spike and its liveness probe times out at 1 second, Kubernetes kills a working pod—pushing even more load onto the remaining pods and triggering a cascade.
- **Probe endpoints and `SIGTERM`:** On shutdown, fail the *readiness* probe (or rely on endpoint removal + `preStop` sleep) so traffic drains cleanly, while keeping *liveness* passing during the drain window so Kubernetes doesn't `SIGKILL` it early.

### Recommended probe settings

| Probe | Endpoint check | Typical `period` / `timeout` / `threshold` |
| --- | --- | --- |
| Startup | App initialized & warm | `5s` / `3s` / `12–30` (60–150s max boot) |
| Readiness | Ready to serve; not draining | `5s` / `2s` / `2–3` |
| Liveness | Event loop / process alive (no DB!) | `10–15s` / `3–5s` / `3–5` |

### Common mistakes
- **Pointing liveness and readiness to the exact same deep endpoint:** A temporary dependency hiccup should at most affect readiness (or better, circuit breakers), never trigger liveness restarts.
- **Using `initialDelaySeconds` instead of `startupProbe`:** Hardcoding `initialDelaySeconds: 120` delays readiness for 2 minutes even when a pod boots in 10 seconds; `startupProbe` succeeds as soon as the app is ready.
- **Forgetting `timeoutSeconds`:** The default Kubernetes probe timeout is `1s`, which is often too tight under GC pauses or CPU throttling.
