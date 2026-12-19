---
slug: slos
number: 63
title: SLOs
track: observability
summary: >-
  An SLO sets a reliability target for a specific user-visible service behavior,
  such as 99.9% good requests over 30 days.
prerequisites:
  - slis
related:
  - slis
  - error-budgets
  - alerts
quiz:
  beginner:
    - question: What are the three essential components of a well-defined SLO?
      options:
        - >-
          An SLI (what is measured), a target percentage (e.g., 99.9%), and a
          time window (e.g., rolling 30 days)
        - 'Server CPU, RAM, and disk size'
        - 'A list of microservices, programming languages, and cloud regions'
        - 'An on-call schedule, a Slack channel, and a Git repo'
      answer: 0
      explanation: >-
        An SLO binds an SLI to a numerical target over a specific compliance
        window, such as '99.9% of valid HTTP requests complete under 300 ms over
        a rolling 30-day window'.
    - question: Why is a 100% reliability SLO almost never the right engineering goal?
      options:
        - Monitoring tools cannot display 100%
        - >-
          Achieving 100% leaves zero room for deployments, maintenance, or
          hardware failures, and costs exponentially more than users actually
          need
        - TCP/IP drops 1% of packets by design
        - Customers prefer services that are down 5% of the time
      answer: 1
      explanation: >-
        Every extra 'nine' of reliability multiplies cost and slows feature
        velocity. If users' own Wi-Fi is 99% reliable, paying for 99.999%
        backend uptime brings little perceived benefit.
    - question: How does an SLO differ from an SLA (Service Level Agreement)?
      options:
        - 'SLOs only apply to databases, while SLAs apply to APIs'
        - An SLA is always stricter than an SLO
        - >-
          An SLO is an internal engineering target; an SLA is an external legal
          contract with financial or credit penalties if breached
        - There is no difference; the terms are identical
      answer: 2
      explanation: >-
        Teams set internal SLOs tighter than external SLAs so they detect and
        fix reliability issues before ever breaching a customer contract.
  intermediate:
    - question: >-
        If a service has a 99.9% availability SLO over a 30-day window (43,200
        minutes), how much total downtime/unavailability does that allow?
      options:
        - 4.32 minutes
        - 14.4 hours
        - 7.2 hours
        - 43.2 minutes
      answer: 3
      explanation: >-
        0.1% of 43,200 minutes is 43.2 minutes of equivalent 100% outage (or
        e.g. 86.4 minutes at 50% error rate).
    - question: >-
        When designing a composite user journey (Login -> Search -> Checkout),
        why can't each downstream dependency simply have a looser SLO than the
        user-facing API?
      options:
        - >-
          Because dependencies multiply unreliability: if Checkout depends
          serially on 3 services each at 99.9%, combined availability drops
          toward ~99.7%
        - Because downstream services cannot emit metrics
        - Because SLOs only apply to frontend JavaScript
        - Because load balancers ignore downstream SLOs
      answer: 0
      explanation: >-
        Serial critical dependencies compound failure rates. Either dependencies
        need stricter SLOs (e.g., 99.95%–99.99%) or the caller must degrade
        gracefully with caches/fallbacks.
    - question: >-
        What is the advantage of a rolling 28-day or 30-day SLO window over a
        calendar-month window?
      options:
        - Calendar months are harder for humans to read
        - >-
          A rolling window avoids artificial 'budget resets' on the 1st of the
          month and reflects recent reliability consistently
        - Rolling windows double the error budget
        - Calendar windows cannot be queried in SQL
      answer: 1
      explanation: >-
        With a calendar month, an outage on the 30th is instantly forgotten on
        the 1st. A rolling 28-day window (4 full weeks, identical
        weekday/weekend mix) keeps reliability pressure steady.
scenario:
  prompt: >
    A product manager asks for a "100% uptime SLO" for a new internal analytics
    dashboard API, while the infrastructure team currently runs it on a single
    database instance with weekly schema migrations.

    Meanwhile, the external customer SLA for the core platform is 99.9%.


    Explain how you would push back on 100%, propose realistic SLOs for the
    analytics API, and align them with engineering operations.
  hints:
    - >-
      Contrast 100% vs. 99.5% or 99.9% in terms of error budget, cost, and
      deployment speed.
    - >-
      Remember to include both availability and latency targets over a rolling
      window.
  answer: >
    1. **Explain why 100% is counterproductive:** 100% leaves zero error budget
    for deployments, restarts, or single-DB failovers, forcing change freezes
    and expensive active-active redundancy that an internal analytics dashboard
    does not need.

    2. **Propose realistic tiered SLOs:**
       - **Availability SLO:** `99.5%` (or `99.9%` if business-critical) of valid HTTP requests succeed (`non-5xx`) over a rolling 28-day window. At `99.5%`, the team gets ~3.6 hours of error budget per 30 days for safe migrations and releases.
       - **Latency SLO:** `95%` of `GET /reports` requests complete in `< 800 ms` over a rolling 28-day window.
    3. **Keep internal SLOs tighter than external SLAs:** For the core platform
    with a `99.9%` external SLA, set the internal SLO to `99.95%` so alerts fire
    well before customer credits are triggered.
---

## Beginner

A **Service Level Objective (SLO)** is a concrete reliability target for a user-facing behavior over a specific period of time—for example, *"99.9% of valid checkout requests succeed over a rolling 30-day window."* SLOs give product, engineering, and operations teams a shared, measurable definition of "reliable enough."

**Analogy:** An SLO is like an airline's on-time goal: *"95% of flights depart within 15 minutes of schedule each month."* It is not 100% (which would require grounding flights for minor weather), and it tells both passengers and crew what good service looks like.

```mermaid
flowchart LR
  SLI["SLI Measurement"] --> Compare{"Meets SLO Target?"}
  Compare -- "Yes" --> Budget["Error Budget Healthy"]
  Budget --> Ship["Ship Features Normally"]
  Compare -- "Burning fast" --> Alert["Trigger Burn-Rate Alert"]
  Alert --> Fix["Stabilize and Protect Reliability"]
```

### When to define an SLO
- **Critical user journeys:** Login, search, checkout, payment processing, and public APIs should each have clear availability and latency SLOs.
- **Platform dependencies:** Shared databases, auth services, and internal queues need SLOs so downstream teams know what reliability to expect.

### When to tighten or loosen an SLO
- **Tighten:** Users are complaining or churning even though the current SLO is green.
- **Loosen:** You are consistently exceeding the target with zero complaints, and maintaining extra "nines" is slowing down product delivery.

## Intermediate

Choosing an SLO is a **business and engineering trade-off** between user happiness, infrastructure cost, and feature velocity. Setting an unnecessarily strict target wastes engineering time; setting one too loose erodes user trust.

### Trade-offs and failure modes
- **The cost of extra nines:** Moving from `99.9%` (43.2 min/month downtime) to `99.99%` (4.32 min/month) typically requires multi-AZ active-active failover, automated canary rollbacks, and stricter change gates. Moving to `99.999%` (26 sec/month) often requires multi-region active-active architecture.
- **Dependency math:** If a user request synchronously calls 4 independent services that each have a `99.9%` SLO, the combined worst-case availability is roughly $0.999^4 \approx 99.6\%$. Critical dependencies must either be more reliable than the caller or be isolated behind caches, queues, or fallbacks.
- **Unmeasurable or unowned SLOs:** An SLO with no dashboard, no burn-rate alert, and no error-budget policy is just a number in a slide deck.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Availability target | `99.5%–99.99%` | Balances user expectations against cost and velocity |
| Latency target | `p95 < 300ms` or `p99 < 1s` | Protects responsiveness for the vast majority of users |
| Compliance window | `28–30 days` rolling | Smooths weekday/weekend traffic without month-end resets |
| Internal SLO vs. SLA | `2x–5x` tighter error budget | Creates a safety buffer before contractual SLA penalties |

### Common mistakes
- **Setting SLOs at 100%:** Zero error budget means any deployment or hardware blip violates the objective.
- **Measuring infrastructure instead of users:** An SLO on "pod CPU < 70%" does not reflect whether customers can actually check out.
- **Copying someone else's 99.99% target:** Base SLOs on actual user tolerance and historical baseline performance, not vanity numbers.
