---
slug: error-budgets
number: 65
title: Error Budgets
track: observability
summary: >-
  An error budget is the unreliability allowed by an SLO, balancing feature
  velocity against reliability work.
prerequisites:
  - slos
related:
  - slos
  - alerts
  - canary-releases
quiz:
  beginner:
    - question: 'If a service has a 99.9% availability SLO, what is its error budget?'
      options:
        - 0.1% (100% - 99.9%)
        - 99.9%
        - 1.0%
        - 0.01%
      answer: 0
      explanation: >-
        The error budget is simply 100% minus the SLO target. A 99.9% SLO allows
        0.1% of valid requests (or time) to fail within the window.
    - question: What is the main organizational purpose of an error budget?
      options:
        - To punish developers with pay cuts when outages happen
        - >-
          To align product and engineering teams on when to ship features fast
          versus when to pause and invest in reliability
        - To eliminate the need for monitoring
        - To guarantee zero bugs in production
      answer: 1
      explanation: >-
        Error budgets replace subjective arguments between 'ship faster' and
        'freeze everything' with an objective, agreed-upon policy.
    - question: >-
        What should a team typically do when its error budget is completely
        exhausted?
      options:
        - Delete the SLO and pick an easier number immediately
        - Disable all alerting for the rest of the month
        - >-
          Shift focus to reliability work (fixing bugs, improving tests, adding
          circuit breakers) and pause risky feature releases until the budget
          recovers
        - Scale down all production servers to save money
      answer: 2
      explanation: >-
        An exhausted error budget triggers pre-agreed guardrails—such as
        focusing sprints on reliability, requiring extra release checks, or
        halting non-urgent launches.
  intermediate:
    - question: What does a 'burn rate' of 10x mean?
      options:
        - CPU temperature is 10x higher than normal
        - 10 engineers are currently on-call
        - 10% of all requests are succeeding
        - >-
          The service is consuming its error budget 10 times faster than the
          sustainable pace, meaning a 30-day budget would be exhausted in 3 days
      answer: 3
      explanation: >-
        A burn rate of 1x consumes 100% of the error budget over the full SLO
        window (e.g., 30 days). A 10x burn rate consumes it in 30 / 10 = 3 days.
    - question: >-
        Why is having 100% of your error budget remaining at the end of every
        month not necessarily a good thing?
      options:
        - >-
          It may indicate the team is moving too slowly, over-investing in
          redundant infrastructure, or not taking enough healthy product risks
        - It means Prometheus stopped scraping
        - Error budgets expire and cost extra cloud fees
        - Users prefer at least 1% errors
      answer: 0
      explanation: >-
        An error budget is meant to be *spent* responsibly—on deployments,
        experiments, and controlled chaos tests—to deliver value quickly without
        hurting users.
    - question: >-
        Which mechanism helps prevent a single bad deployment from consuming an
        entire month's error budget in minutes?
      options:
        - Increasing the SLO from 99.9% to 99.99%
        - >-
          Canary releases with automated rollback triggered by fast error-budget
          burn
        - Removing unit tests from CI
        - Using a 1-year SLO window
      answer: 1
      explanation: >-
        Exposing a new release to 1%–5% of traffic first and rolling back
        automatically if error rates spike limits the blast radius and preserves
        the error budget.
scenario:
  prompt: >
    Your checkout service has a 99.9% availability SLO over a rolling 28-day
    window (serving ~10 million requests per week).

    Two weeks into the window, a bad database migration and a retry storm
    consumed 100% of the 28-day error budget.

    Now the product team wants to launch a major new promotional feature
    tomorrow, while the SRE team wants a complete deployment freeze.


    Calculate the error budget in requests, and propose a concrete, constructive
    error-budget policy to resolve the disagreement.
  hints:
    - Compute 0.1% of 40 million total requests (4 weeks at 10M/week).
    - >-
      Think about risk-based release gates (critical fixes vs. risky features)
      and concrete exit criteria.
  answer: >
    1. **Error budget math:**
       - 4 weeks x 10M requests/week = `40,000,000` valid requests.
       - A `99.9%` SLO allows `0.1%` errors = `40,000` failed requests over 28 days. All `40,000` have been spent.
    2. **Apply an agreed Error Budget Policy (not an arbitrary permanent
    freeze):**
       - **Pause risky feature launches** (like the major promotion) until reliability work brings the rolling budget back above a safe threshold (e.g., `> 20%` remaining).
       - **Allow P0/P1 bug fixes, security patches, and reliability improvements** to deploy normally.
       - **Require postmortem action items** from the migration and retry-storm incidents (e.g., backward-compatible migrations, retry budgets, and automated canary rollbacks) to be prioritized in the current sprint.
       - **Mitigate the promotion's risk** if business-critical: only allow launch behind a feature flag with a 1% canary and instant kill switch once the immediate stability fixes ship.
---

## Beginner

An **error budget** is the maximum amount of unreliability your service is allowed over an SLO window, calculated as `100% - SLO`. For example, a `99.9%` availability SLO gives you a `0.1%` error budget. That budget is not a failure—it is an explicit allowance for deployments, experiments, maintenance, and inevitable hardware glitches.

**Analogy:** An error budget is like a monthly household spending budget. As long as you stay within budget, you can spend freely on upgrades and nights out. If an unexpected repair eats the whole budget mid-month, you pause non-essential spending until the budget recovers.

```mermaid
flowchart TD
  SLO["SLO = 99.9% over 28d"] --> Budget["Error Budget = 0.1%"]
  Budget --> Check{"Remaining Budget?"}
  Check -- "Healthy (> 20%)" --> Fast["Ship features and experiments"]
  Check -- "Low (< 20%)" --> Caution["Canary + extra review"]
  Check -- "Exhausted (0%)" --> Freeze["Focus on reliability fixes"]
```

### When error budgets work best
- **Shared ownership:** Both product managers and engineers agree on the policy *before* an outage happens.
- **Data-driven trade-offs:** Teams use remaining budget to decide whether to launch a risky feature today or pay down tech debt first.

### When error budgets fail
- **No teeth / no policy:** If teams ignore an exhausted budget and ship risky changes anyway, the SLO becomes meaningless.

## Intermediate

Error budgets turn reliability into a **quantitative control loop** for release velocity. Tracking both **remaining budget** and **burn rate** tells you not just where you stand, but how fast you are heading toward trouble.

### Trade-offs and failure modes
- **Burn rate vs. remaining budget:** Remaining budget tells you *how much* room is left; **burn rate** tells you *how fast* you are spending it. A `1x` burn rate uses 100% of the budget over the full 30-day window. A `14.4x` burn rate burns 2% of the entire month's budget in a single hour—requiring immediate paging.
- **Overly punitive freezes:** Blanket "nobody can deploy anything" freezes can backfire by blocking small, safe fixes or encouraging teams to batch huge, riskier releases together for when the freeze lifts. Good policies still allow reliability fixes, security patches, and low-risk config changes.
- **Gaming the budget:** Teams under pressure might exclude real failures from the SLI ("that 500 was a third-party bug, not ours") to make the budget look green. Keep SLIs honest to user experience.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Policy trigger threshold | `0%` or `< 10%` remaining | Defines when reliability work takes priority |
| Canary blast radius | `1%–5%` traffic | Limits budget loss from a bad release |
| Recovery exit criteria | `> 20%` budget or `7d` clean | Defines when normal feature launches resume |
| Single-incident cap | `20%–30%` of budget | Triggers mandatory postmortem if one event burns heavily |

### Common mistakes
- **Hoarding 100% of the budget:** Zero errors often means the team is shipping too slowly or over-spending on infrastructure.
- **Using a 1-year window:** A 1-year budget is too slow to guide weekly sprint decisions; `28` or `30` days is far more actionable.
- **Writing an error budget policy during an outage:** Agree on consequences in calm times, never in the heat of an incident.
