---
slug: autoscaling
number: 45
title: Autoscaling
track: runtime-caching
summary: >-
  Autoscaling dynamically adjusts compute capacity based on observed demand or
  queue depth.
prerequisites:
  - horizontal-scaling
related:
  - vertical-scaling
  - backpressure
  - load-balancing
quiz:
  beginner:
    - question: What is the primary goal of autoscaling?
      options:
        - >-
          To match running compute capacity to current demand, maintaining
          performance during peaks and saving cost during troughs
        - To eliminate the need for load balancers
        - To encrypt traffic between pods
        - To replace database backups
      answer: 0
      explanation: >-
        Autoscaling adds capacity when load rises so latency stays within SLO,
        and removes idle capacity when traffic drops to control cost.
    - question: >-
        Which metric is usually best for autoscaling a background worker pool
        reading from a message queue?
      options:
        - Disk space used by logs
        - Queue depth or consumer lag per worker
        - Number of lines of code in the repository
        - TLS certificate expiration days
      answer: 1
      explanation: >-
        Queue depth or lag directly reflects unserved work waiting for workers,
        whereas CPU alone can stay low if workers are I/O-bound.
    - question: >-
        Why should autoscaling rules include a minimum and maximum replica
        count?
      options:
        - To disable health checks
        - To force all requests onto a single node
        - >-
          To guarantee baseline availability (min) and cap runaway cost or
          downstream overload (max)
        - To prevent DNS caching
      answer: 2
      explanation: >-
        A minimum count ensures high availability across zones, while a maximum
        cap prevents a traffic spike or bug from exhausting budgets or
        overwhelming the database.
  intermediate:
    - question: What causes autoscaling thrashing (oscillation)?
      options:
        - Using HTTP/2 instead of HTTP/1.1
        - Using horizontal scaling instead of vertical scaling
        - Setting readiness probes on pods
        - >-
          Scaling down too aggressively without a stabilization window or
          hysteresis, causing immediate scale-up again
      answer: 3
      explanation: >-
        Without a cooldown/stabilization window, removing instances raises
        per-instance utilization above the scale-up threshold, creating a
        continuous scale-up/scale-down loop.
    - question: >-
        Why can reactive CPU-based autoscaling fail during a sudden 10x flash
        sale spike?
      options:
        - >-
          Metric collection, pod scheduling, image pull, and application warm-up
          take minutes—longer than the spike takes to overload existing
          instances
        - CPUs cannot run above 50% utilization
        - Load balancers block newly scaled pods permanently
        - Kubernetes deletes all old pods before starting new ones
      answer: 0
      explanation: >-
        Reactive scaling has an actuation lag (often 2–5 minutes); pre-warming
        via scheduled scaling or maintaining headroom is needed for instant
        spikes.
    - question: >-
        What happens if an API tier autoscales from 10 to 100 pods, each opening
        a pool of 20 connections to a single primary database?
      options:
        - Database throughput increases 10x automatically
        - >-
          The database is hit with 2,000 connections, potentially exhausting its
          max_connections and crashing
        - The CDN absorbs all database writes
        - Latency drops to 0 ms
      answer: 1
      explanation: >-
        Scaling stateless app tiers without bounding or pooling downstream
        database connections shifts the bottleneck directly onto the database.
scenario:
  prompt: >
    Every weekday at 09:00 UTC, your e-learning platform receives a sharp 6x
    login spike over 90 seconds.

    Your Kubernetes HPA scales the auth service from 4 pods to 24 pods based on
    70% CPU utilization.

    However, between 09:00 and 09:04, users see 504 timeouts:

    - Each new pod takes 75 seconds to pull its 1.2 GB image, start the JVM, and
    pass readiness probes.

    - Existing 4 pods hit 100% CPU and crash-loop from failed liveness probes
    before new pods become ready.


    How do you fix both the 09:00 cold-spike outage and the crash-looping?
  hints:
    - >-
      Think about actuation lag (75s startup + metric delay) vs. a predictable
      09:00 spike.
    - Why are existing overloaded pods failing liveness probes?
  answer: >
    - **Root cause:** Reactive CPU scaling is too slow for a 90-second 6x spike
    (75s startup + HPA scrape/evaluation delay), and aggressive liveness probes
    kill overloaded pods that are still alive, shrinking capacity further.


    **Fixes**

    1. **Add scheduled / predictive scaling:** Pre-scale the auth deployment to
    20–24 pods at 08:50 UTC before the 09:00 rush, then let HPA manage daytime
    variance.

    2. **Speed up pod startup:** Shrink the container image, pre-pull images on
    nodes, and tune readiness/startup probes so new pods join within 15–20
    seconds.

    3. **Separate liveness from load-sensitive checks:** Make liveness probes
    lightweight (process alive) so CPU saturation doesn't trigger restarts, and
    rely on readiness probes + load shedding (`503`) to protect overloaded pods.

    4. **Lower scale-up target / add headroom:** Scale at ~50–60% CPU or request
    concurrency with a fast scale-up policy and a 5-minute scale-down
    stabilization window to prevent thrashing.
---

## Beginner

**Autoscaling** automatically increases or decreases compute capacity—such as virtual machines, containers, or serverless concurrency—in response to real-time demand or scheduled patterns. It keeps applications responsive during traffic peaks without paying for idle servers overnight.

**Analogy:** Think of a grocery store opening extra checkout lanes as lines grow longer, and closing lanes late at night when only a few shoppers are in the store.

```mermaid
flowchart TD
  Metrics["Collect metrics: CPU, RPS, or queue depth"] --> Eval{"Above target threshold?"}
  Eval -- "Yes" --> Up["Scale out: add instances up to max"]
  Eval -- "No, and below min threshold" --> Down["Wait cooldown then scale in"]
  Up --> Ready["Wait for readiness probe"]
  Ready --> LB["Load balancer routes traffic"]
```

### When autoscaling shines
- **Predictable daily or weekly cycles:** Traffic peaks during business hours and drops overnight.
- **Gradual organic growth or queue backlogs:** Workloads where demand rises over minutes rather than milliseconds.

### When autoscaling is not enough on its own
- **Instantaneous flash spikes:** Launching containers or VMs takes tens of seconds to minutes; sudden bursts still require baseline headroom, rate limiting, or scheduled pre-scaling.
- **Downstream bottlenecks:** Scaling stateless API pods will not help if a single unsharded database is already at 100% CPU.

## Intermediate

Effective autoscaling balances **responsiveness** (scaling out fast enough to protect SLOs) against **stability** (avoiding thrashing and downstream stampedes).

### Trade-offs and failure modes
- **Metric selection:** CPU utilization works well for compute-bound APIs, but I/O-bound services often saturate thread pools or connection pools while CPU sits at 30%. Request-per-second (RPS), active concurrency, or queue depth are often better signals.
- **Actuation lag:** Total scale-out time equals `metric scrape interval + evaluation window + node/pod startup + readiness probe + cache warm-up`. If this sum exceeds the ramp time of your traffic spike, reactive scaling will always arrive late.
- **Scale-in thrashing and connection drain:** Scaling down too quickly causes oscillation and drops in-flight requests unless instances drain gracefully (`SIGTERM` + preStop hook) and a stabilization window delays scale-in.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Target utilization (CPU / concurrency) | `50%–70%` | Leaves burst headroom for actuation lag |
| Scale-up stabilization | `0–30 s` | Reacts quickly to rising demand |
| Scale-down stabilization | `300–600 s` | Prevents oscillation during brief dips |
| Min / Max replicas | `>= 2` min; bounded max | Preserves AZ redundancy and caps blast radius |

### Common mistakes
- **Scaling on a metric that lags behind user pain:** Waiting for 90% CPU means tail latency is already broken before scaling even starts.
- **Forgetting downstream limits:** Setting `maxReplicas: 200` when the database `max_connections` is 500 turns autoscaling into a self-inflicted DDoS.
- **Coupling liveness probes to overload:** Killing slow pods during a spike removes capacity right when the autoscaler is trying to add it.
