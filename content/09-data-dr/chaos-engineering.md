---
slug: chaos-engineering
number: 87
title: Chaos Engineering
track: data-dr
summary: >-
  Chaos engineering validates resilience hypotheses through controlled failures
  such as instance loss or latency injection.
prerequisites:
  - monitoring
  - circuit-breakers
related:
  - failover
  - disaster-recovery
  - postmortems
quiz:
  beginner:
    - question: What is the core purpose of chaos engineering?
      options:
        - >-
          To run controlled experiments that verify a system handles real-world
          failures gracefully
        - To randomly break production systems without warning or monitoring
        - To replace automated unit and integration tests
        - To eliminate the need for on-call engineers
      answer: 0
      explanation: >-
        Chaos engineering is disciplined experimentation: you form a hypothesis
        about steady-state behavior, inject a controlled fault, and verify your
        defenses work.
    - question: What is the 'blast radius' of a chaos experiment?
      options:
        - The total number of lines of code in a repository
        - >-
          The maximum scope of users, traffic, or infrastructure affected if the
          experiment goes wrong
        - The CPU temperature of a server
        - The time it takes to compile a Docker image
      answer: 1
      explanation: >-
        Limiting the blast radius (e.g., targeting 1% of canary traffic or a
        single non-critical pod) ensures you learn safely without causing a
        customer-wide outage.
    - question: What must be true BEFORE you run a chaos experiment in production?
      options:
        - All alerts must be muted
        - All engineers must be on vacation
        - >-
          You must have observability on steady-state metrics and an immediate
          abort/kill switch
        - Backups must be disabled
      answer: 2
      explanation: >-
        Without observability to measure steady state and a fast abort
        mechanism, you cannot tell whether the system survived or stop a runaway
        impact.
  intermediate:
    - question: 'In chaos engineering, what is a ''steady-state hypothesis''?'
      options:
        - A guess about how much money the company will make next quarter
        - A static YAML configuration file
        - A guarantee that hardware will never fail
        - >-
          A measurable baseline of healthy system behavior (e.g., checkout
          success rate >= 99.9%, p99 < 300 ms) expected to hold during fault
          injection
      answer: 3
      explanation: >-
        Defining steady state in terms of user-facing SLIs lets you objectively
        prove whether a fault was absorbed or degraded customer experience.
    - question: >-
        Why is injecting 400 ms of network latency often more revealing than
        killing a pod outright?
      options:
        - >-
          Because slow dependencies keep connections open, exhaust thread pools,
          and trigger cascading timeouts or retry storms that clean crashes do
          not
        - Because killing a pod never happens in real life
        - Because latency injection uses less CPU
        - Because Kubernetes restarts slow pods automatically
      answer: 0
      explanation: >-
        Grey failures (slowness, packet drops) are far more insidious than clean
        crashes because callers wait until timeouts expire, piling up threads
        and memory.
    - question: What is a 'Game Day' in SRE practice?
      options:
        - A company-wide holiday with no deployments
        - >-
          A scheduled, team-wide exercise where engineers simulate realistic
          failures to test systems, runbooks, alerting, and incident response
        - A competition to write the fastest SQL query
        - A retrospective held only after a major outage
      answer: 1
      explanation: >-
        Game Days combine technical fault injection with human incident-response
        drills, uncovering missing dashboards, stale runbooks, and unclear
        ownership.
scenario:
  prompt: >
    Your team added a circuit breaker and fallback cache for the Recommendations
    Service so that if Recommendations fails, the Product Page still loads with
    generic popular items.

    However, nobody has ever verified this behavior under realistic failure
    conditions.


    Design a safe chaos engineering experiment to test this resilience claim in
    staging first and then in production.
  hints:
    - >-
      Define your steady-state hypothesis using user-facing metrics (Product
      Page 200 rate, p99 latency).
    - >-
      Test both hard failures (HTTP 500/connection refused) and slow failures
      (2-second latency) with a small blast radius and an abort button.
  answer: >
    1. **Steady-state hypothesis:** When Recommendations fails or stalls,
    Product Page HTTP 200 rate remains >= 99.9% and p99 latency stays <= 400 ms
    (falling back to cached popular items).

    2. **Preconditions & abort criteria:** Verify dashboards/alerts are live,
    fallback cache is populated, and define an instant kill switch (remove
    fault-injection rule immediately if Product Page 5xx > 0.5% or p99 > 800
    ms).

    3. **Run in staging first:** Inject two fault modes against Recommendations:
    (a) 100% HTTP 503 / connection reset, and (b) 2,000 ms latency. Fix any
    missing timeouts, thread-pool exhaustion, or unguarded null pointers
    discovered.

    4. **Production experiment (small blast radius):** Enable fault injection
    for 1% of requests (or one canary pod) during low-risk business hours with
    the on-call engineer watching.

    5. **Verify & document:** Confirm the circuit breaker opens, fallback items
    render, alerts fire as expected, and record any follow-up fixes.
---

## Beginner

**Chaos engineering** is the discipline of intentionally injecting controlled failures—such as killing instances, adding network latency, or dropping packets—to verify that a system's resilience mechanisms actually work before a real outage tests them for you.

**Analogy:** Fire drills do not wait for a real fire to discover that an exit door is locked. You practice evacuating under controlled conditions so you can fix blocked exits while everyone is calm.

```mermaid
flowchart TD
  Steady["1. Define steady-state metrics"] --> Hyp["2. Form hypothesis: system absorbs fault"]
  Hyp --> Inject["3. Inject fault with small blast radius"]
  Inject --> Observe["4. Observe SLIs and alerts"]
  Observe -->|"Degraded beyond threshold"| Abort["Abort immediately and fix weakness"]
  Observe -->|"Steady state holds"| Expand["5. Document and gradually expand confidence"]
```

### Common fault types
- **Compute loss:** Terminating pods, VMs, or an entire availability zone.
- **Network faults:** Injecting latency, jitter, packet loss, or DNS failures.
- **Resource pressure:** Simulating CPU throttling, memory pressure, or disk full.

### When to start chaos engineering
- **After basic observability and safeguards exist:** Never run chaos on a system without monitoring, timeouts, or backups.
- **To validate critical resilience claims:** Whenever you build a circuit breaker, failover, or graceful fallback, prove it works.

## Intermediate

Chaos engineering is **not** breaking things randomly in production. It is a scientific method designed to expose hidden assumptions—such as missing timeouts, retry storms, or undocumented single points of failure—while keeping customer impact bounded.

### Trade-offs and failure modes
- **Uncapped blast radius:** Injecting a fault globally without traffic scoping can turn a learning exercise into a self-inflicted Sev-1 outage.
- **Testing only clean crashes:** Terminating a process is easy to handle (TCP resets immediately). Injecting **latency or packet blackholes** is much more realistic and exposes thread-pool exhaustion and timeout mismatches.
- **No abort automation:** If a fault causes cascading degradation, relying on a human to SSH in and undo a rule takes too long; automated rollback triggers are essential.
- **Alert fatigue during experiments:** Failing to distinguish planned Game Day faults from real incidents confuses on-call responders unless experiments are announced and tagged.

### Experiment safety checklist

| Control | Typical setting | Purpose |
| --- | --- | --- |
| Initial blast radius | `1%–5%` of traffic or 1 pod | Limits customer impact if a defense fails |
| Experiment duration | `5–15 minutes` | Long enough to trip circuit breakers, short enough to contain risk |
| Auto-abort threshold | `5xx > 1%` or `p99 > 2x SLO` | Stops fault injection automatically on unexpected impact |
| Environment progression | `Staging -> Canary -> Prod` | Catches obvious bugs before touching real users |

### Common mistakes
- **Running chaos when the system is already unhealthy:** Always cancel experiments during active incidents or high-risk traffic peaks.
- **Fixing nothing after discovering a flaw:** The value of chaos engineering comes from remediating the weaknesses it uncovers.
- **Skipping human drills:** Tools test software; **Game Days** test whether your alerts, dashboards, and runbooks actually help humans recover.

## Worked Example

Before running a latency injection against `payments-service` in production, define the **steady-state hypothesis** and **automated abort criteria** in the experiment spec (e.g., Envoy / Istio `VirtualService` fault injection scoped to a single canary header or `2%` slice):

```yaml
apiVersion: networking.istio.io/v1
kind: VirtualService
metadata:
  name: ledger-fault-experiment
spec:
  hosts: [ledger-service]
  http:
    - match:
        - headers:
            x-chaos-cohort:
              exact: "gameday-01"
      fault:
        delay:
          percentage:
            value: 100
          fixedDelay: 1200ms
      route:
        - destination:
            host: ledger-service
    - route:
        - destination:
            host: ledger-service
```

Run for `10 minutes` while watching `5xx` rate and checkout `p99`; if `5xx > 1%` or `p99 > 2x SLO`, the controller immediately removes the fault rule.
