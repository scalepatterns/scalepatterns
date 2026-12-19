---
slug: alerts
number: 62
title: Alerts
track: observability
summary: >-
  An effective alert prompts a specific action and preferably indicates customer
  impact.
prerequisites:
  - monitoring
related:
  - slos
  - error-budgets
  - on-call
quiz:
  beginner:
    - question: >-
        What is the most important property of a paging alert that wakes up an
        on-call engineer?
      options:
        - It triggers on every single HTTP 404
        - It fires whenever CPU exceeds 50%
        - >-
          It indicates real or imminent customer impact and requires immediate
          human action
        - It has no linked runbook so engineers improvise
      answer: 2
      explanation: >-
        Paging should be reserved for actionable, user-impacting issues;
        non-urgent warnings belong in tickets or Slack summaries.
    - question: What is 'alert fatigue'?
      options:
        - When Prometheus runs out of disk space
        - When an on-call shift lasts less than 24 hours
        - When a dashboard takes more than 5 seconds to load
        - >-
          When frequent noisy or false-positive alerts desensitize engineers so
          they ignore real emergencies
      answer: 3
      explanation: >-
        If 80% of pages resolve on their own or require no action, responders
        stop trusting alerts and miss critical outages.
    - question: Why should every paging alert link to a runbook?
      options:
        - >-
          So the responder has immediate triage steps, dashboards, and safe
          mitigation commands without guessing under pressure
        - Because Kubernetes refuses to schedule pods without a runbook URL
        - To replace the need for postmortems
        - To automatically restart the database
      answer: 0
      explanation: >-
        At 3 a.m., a clear runbook cuts Mean Time to Mitigate (MTTM) by giving
        the responder exact queries, owners, and rollback steps.
  intermediate:
    - question: >-
        Why does multi-window, multi-burn-rate alerting outperform static
        error-rate thresholds (like '5xx > 1% for 5m')?
      options:
        - Static thresholds cannot be written in PromQL
        - >-
          Multi-window burn-rate alerts tie paging directly to error-budget
          consumption, catching fast outages quickly and slow burns before the
          budget runs out, while resisting brief noise
        - Burn-rate alerts never require an SLO
        - 'Static thresholds only work for gauges, not counters'
      answer: 1
      explanation: >-
        Checking both a long window (e.g., 1h) and a short window (e.g., 5m)
        ensures the alert fires quickly during a real outage and clears promptly
        once mitigated, without paging on a 30-second blip.
    - question: >-
        In a multi-window burn-rate rule, what is the role of the short window
        (such as 5m paired with 1h)?
      options:
        - It increases the alert delay by 1 hour
        - It disables error-budget tracking on weekends
        - >-
          It ensures the service is STILL burning budget right now, so the alert
          resolves quickly after a fix instead of staying stuck firing for the
          full 1h window
        - It filters out HTTP 200 responses from metrics
      answer: 2
      explanation: >-
        Without the short window, a 1-hour window stays above threshold long
        after an issue is fixed. Pairing `1h` AND `5m` clears the page within
        minutes of recovery.
    - question: >-
        What should happen to an alert that fires every night at 2 a.m. during a
        scheduled backup and auto-resolves 10 minutes later?
      options:
        - Leave it as a PagerDuty page so the on-call engineer stays awake
        - Decrease the Prometheus scrape interval to 1 second
        - Mute all alerts for the entire company
        - >-
          Tune or eliminate it (e.g., fix the backup impact, adjust the
          symptom-based SLO threshold, or convert to a low-priority ticket) so
          non-actionable noise is removed
      answer: 3
      explanation: >-
        Recurring self-healing pages destroy on-call morale and train engineers
        to ignore pages. Every noisy alert should be fixed, tuned, or deleted.
scenario:
  prompt: >
    Your team's on-call rotation received 45 pages last week:

    - 25 pages were `Pod CPU > 80% for 2m` during normal autoscaling warmups.

    - 12 pages were `5xx > 0.5% for 1m` caused by a single client sending bursts
    of 10 bad requests at low midnight traffic.

    - 8 pages stayed firing for 55 minutes after an outage was already
    mitigated.


    Redesign the alerting strategy to eliminate noise while still catching real
    outages fast.
  hints:
    - >-
      Replace cause-based CPU pages and tiny 1-minute static thresholds with SLO
      burn-rate alerts.
    - >-
      Use multi-window checks (short + long window) and a minimum traffic guard
      or longer window for low-QPS hours.
  answer: >
    1. **Delete or downgrade `Pod CPU > 80%`:** Move CPU saturation to a
    dashboard or low-priority capacity ticket; only page on user-facing symptoms
    (errors or latency).

    2. **Replace `5xx > 0.5% for 1m` with SLO burn-rate alerting:**
       - For a 99.9% monthly SLO (0.1% error budget), page when burn rate exceeds `14.4x` (consumes 2% of the monthly budget in 1 hour) across both `1h` and `5m` windows.
       - For slower burns (`6x` over `6h` and `30m`), send a high-priority ticket/Slack alert rather than waking someone up.
    3. **Fix slow alert resolution with the short window:** Requiring `rate[5m]
    > threshold` alongside `rate[1h] > threshold` guarantees the alert
    auto-resolves within ~5 minutes of mitigation.

    4. **Handle low-QPS midnight noise:** Add a minimum request-rate guard or
    use synthetic probes during off-peak hours so 10 requests cannot trigger a
    page.
---

## Beginner

**Alerts** are automated notifications triggered when a monitored signal crosses a defined condition, routing an issue to a ticketing queue, chat channel, or on-call engineer's pager. Good alerts catch real user-facing problems early; bad alerts flood engineers with noise until real emergencies get ignored.

**Analogy:** A smoke detector that goes off every time you toast bread teaches everyone in the house to take the batteries out. A well-calibrated detector stays silent during normal cooking and only blares when there is an actual fire.

```mermaid
flowchart TD
  Eval["Alert Rule Evaluated"] --> Cond{"Breaches SLO burn or impact?"}
  Cond -- "No" --> OK["Stay silent"]
  Cond -- "Yes, slow burn" --> Ticket["Create ticket or Slack alert"]
  Cond -- "Yes, fast burn" --> Page["Page on-call with runbook"]
  Page --> Mitigate["Engineer mitigates via runbook"]
```

### When to page a human immediately
- **Active customer impact:** User-facing error rates or tail latency are burning through the service's error budget rapidly.
- **Imminent hard failure:** Disk space on a stateful database is about to hit 100% within hours.

### When to send a ticket or chat message instead
- **Slow degradation or capacity warnings:** A non-urgent issue that can wait until business hours without hurting users right now.
- **Redundant replica loss:** One of three replicas restarted cleanly and traffic is unaffected.

## Intermediate

Alerting design is a balance between **detection speed (Time to Detect)** and **signal-to-noise ratio (Precision)**. Overly sensitive rules page on harmless blips; overly slow rules let outages linger.

### Trade-offs and failure modes
- **Static thresholds vs. burn-rate alerts:** A static `5xx > 1%` rule is either too noisy at low traffic (1 failed request out of 50 = 2%) or too slow at massive scale (0.5% of 100k RPS = 500 failed requests/sec). **SLO burn-rate alerts** scale naturally with your reliability target.
- **Single-window hysteresis:** Alerting on a single `1h` rolling window detects sustained problems, but keeps firing for up to an hour *after* you roll back a bad deploy. Pairing a **long window** (`1h`) with a **short window** (`5m`) ensures fast recovery.
- **Alert storms on shared dependencies:** If a core database goes down, 30 downstream microservices may all page simultaneously. Grouping, inhibition rules, and clear ownership prevent 30 engineers from being woken up for one root cause.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Fast-burn page threshold | `14.4x` burn (`1h` + `5m`) | Catches 2% monthly budget loss in 1 hour |
| Medium-burn page threshold | `6x` burn (`6h` + `30m`) | Catches 5% monthly budget loss in 6 hours |
| Slow-burn ticket threshold | `1x–3x` burn (`1d–3d`) | Flags chronic reliability drift during work hours |
| `for` / pending duration | `2m–5m` | Filters transient single-scrape spikes |

### Common mistakes
- **Paging on causes instead of symptoms:** High CPU, high GC time, or pod restarts are diagnostic clues, not user outages.
- **Shipping alerts without runbooks or owners:** Every paging rule should have an owning team, severity label, and runbook link.
- **Never auditing alert history:** Review pages weekly; any alert that required zero human action should be tuned or deleted.

## Worked Example

Below is a Prometheus multi-window, multi-burn-rate alerting rule for a service with a **99.9% availability SLO** (error budget = `0.001` or `0.1%`):

```yaml
groups:
  - name: checkout-slo-alerts
    rules:
      # Fast burn: 14.4x budget consumption (1.44% error rate for 99.9% SLO)
      # Consumes 2% of the 30-day error budget in 1 hour -> Page immediately
      - alert: CheckoutHighErrorBurnRatePage
        expr: |
          (
            sum(rate(http_requests_total{service="checkout",status=~"5.."}[1h]))
            / sum(rate(http_requests_total{service="checkout"}[1h]))
          ) > (14.4 * 0.001)
          and
          (
            sum(rate(http_requests_total{service="checkout",status=~"5.."}[5m]))
            / sum(rate(http_requests_total{service="checkout"}[5m]))
          ) > (14.4 * 0.001)
          and
          sum(rate(http_requests_total{service="checkout"}[5m])) > 5
        for: 2m
        labels:
          severity: page
          team: checkout
        annotations:
          summary: "Checkout is burning 99.9% SLO error budget at >14.4x rate"
          runbook_url: "https://runbooks.internal/checkout/high-error-rate"
```

Notice the three guards: the `1h` window prevents paging on brief blips, the `5m` window ensures the alert clears within minutes of a fix, and `> 5` RPS avoids false pages during near-zero midnight traffic.
