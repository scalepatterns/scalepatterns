---
slug: on-call
number: 110
title: On-Call
track: operations
summary: >-
  Effective on-call means actionable paging, documented ownership, runbooks,
  safe access, escalation paths, and healthy rotations.
prerequisites:
  - alerts
related:
  - production-incidents
  - postmortems
  - alerts
quiz:
  beginner:
    - question: What is the primary purpose of an on-call runbook?
      options:
        - To replace automated monitoring
        - To track employee vacation days
        - >-
          To give the responder step-by-step verification, diagnostic queries,
          safe mitigation commands, and escalation contacts during an alert
        - To store production database passwords in plain text
      answer: 2
      explanation: >-
        A runbook eliminates guesswork at 3 a.m. by linking an alert directly to
        its likely causes, dashboards, and proven remediation steps.
    - question: >-
        Why should every on-call rotation have a secondary (backup) responder
        and clear escalation policy?
      options:
        - To double the number of alerts sent
        - So two people always wake up for every minor alert
        - Because PagerDuty requires 10 people per shift
        - >-
          In case the primary responder misses a page (dead phone, poor signal)
          or needs extra help during a major outage
      answer: 3
      explanation: >-
        If the primary engineer does not acknowledge within 5–10 minutes,
        automatic escalation to a secondary ensures no customer-impacting outage
        goes unhandled.
    - question: >-
        What makes an on-call rotation sustainable for engineers over the long
        term?
      options:
        - >-
          Low alert noise (actionable pages only), enough engineers in the
          rotation (ideally 5+), fair compensation/time off, and dedicated time
          to fix noisy alerts
        - Having 1–2 engineers on call 24/7 all year
        - Disabling all alerts at night
        - Never writing runbooks so engineers learn by trial and error
      answer: 0
      explanation: >-
        Sustainable on-call protects both system reliability and engineer health
        by keeping rotations wide enough and relentlessly eliminating
        false-positive pages.
  intermediate:
    - question: >-
        Why is a 'follow-the-sun' on-call model effective for globally
        distributed teams?
      options:
        - It eliminates the need for runbooks
        - >-
          Each region handles daytime shifts in its own time zone, dramatically
          reducing middle-of-the-night wakeups
        - It reduces cloud compute costs by 50%
        - It guarantees zero deployments
      answer: 1
      explanation: >-
        With teams in US, EMEA, and APAC handing off at local end-of-day,
        engineers respond while awake and alert rather than exhausted at 3 a.m.
    - question: >-
        What should happen during an on-call handoff meeting (or async handoff)
        at the end of a shift?
      options:
        - Delete all tickets from the previous week
        - Rotate all TLS certificates manually
        - >-
          Review active incidents, noisy/flaky alerts, ongoing mitigations, and
          upcoming risky deploys with the incoming engineer
        - Disable secondary escalation
      answer: 2
      explanation: >-
        A structured handoff transfers operational context—such as a temporary
        feature-flag bypass or a flaky database replica—so the incoming
        responder is never blindsided.
    - question: >-
        Why should teams track 'pages per shift' and 'sleep interruptions' as
        operational health metrics?
      options:
        - To rank engineers by how fast they click Acknowledge
        - To replace SLOs
        - To calculate cloud egress bills
        - >-
          To detect alert fatigue and operational toil early before burnout
          causes attrition and missed outages
      answer: 3
      explanation: >-
        If an on-call engineer is paged 15 times a week, the system—not the
        engineer—is broken. Tracking page volume drives engineering investment
        in root-cause fixes.
scenario:
  prompt: >
    A 3-person backend team runs a 24/7 on-call rotation for a critical API.

    Last month, the primary engineer averaged 18 pages per week (mostly
    transient timeouts and disk warnings), had no runbooks, and lacked
    production database read access—forcing them to wake up the tech lead
    manually for every issue. Two engineers are threatening to quit.


    Propose a concrete plan to fix the rotation, access, and operational load.
  hints:
    - >-
      Address rotation size/sustainability, alert noise reduction, runbooks, and
      least-privilege break-glass access.
  answer: >
    1. **Fix alert noise immediately:** Audit the 18 weekly pages. Delete or
    move non-actionable disk warnings and transient blips to Slack/tickets; keep
    only symptom-based SLO burn-rate pages.

    2. **Create runbooks & safe access:** Write a concise runbook for every
    remaining paging alert and grant all on-call engineers pre-approved, audited
    **read-only** telemetry/DB access plus **break-glass** mitigation
    permissions (rollback, scale, feature-flag toggle) so they do not depend on
    one tech lead.

    3. **Expand the rotation & add escalation:** Widen the rotation (e.g., to
    5–6+ engineers via cross-training or shared service ownership) so each
    person is on-call at most ~1 week every 5–6 weeks, with automatic 5–10m
    escalation to a secondary.

    4. **Protect recovery & toil budgets:** Give engineers comp time after rough
    nights and allocate 20%+ sprint capacity to fix recurring operational toil
    surfaced during handoffs.
---

## Beginner

**On-call** is the operational practice of rotating responsibility among engineers so someone is always available to respond quickly when production alerts fire. Healthy on-call is not about heroically fighting fires every night—it is about designing systems, alerts, and runbooks so pages are rare, clear, and straightforward to resolve.

**Analogy:** On-call is like being the on-duty firefighter at a well-maintained station. Most of the shift is spent inspecting equipment and doing normal work; when the alarm rings, clear maps, working hoses, and trained backup ensure a fast, safe response.

```mermaid
flowchart LR
  Page["Actionable Page Fires"] --> Ack{"Primary Acks in 5m?"}
  Ack -- "Yes" --> Runbook["Open Linked Runbook"]
  Ack -- "No" --> Escalate["Escalate to Secondary"]
  Escalate --> Runbook
  Runbook --> Mitigate["Mitigate and Verify"]
  Mitigate --> Handoff["Log in Shift Handoff"]
```

### What every on-call engineer needs before their first shift
- **Working access:** Pre-tested VPN, Kubernetes/cloud RBAC, observability dashboards, and break-glass permissions—never discovered broken at 2 a.m.
- **Runbooks:** Every paging alert links directly to triage steps and safe rollback commands.
- **Escalation path:** Clear secondary responder and subject-matter escalation contacts.

## Intermediate

Poorly run on-call rotations are the fastest path to **engineer burnout** and **slow incident recovery**. Treating on-call health as an engineering metric is essential for long-term reliability.

### Trade-offs and failure modes
- **Rotation size vs. context familiarity:** A 2–3 person rotation burns people out quickly. Conversely, a 30-person rotation where someone is on-call once every 7 months leaves responders rusty on how services work. The sweet spot is typically **5–8 engineers** per rotation (or follow-the-sun across regions).
- **Least privilege vs. emergency speed:** Locking down production completely slows MTTR when every rollback requires a manager's approval. Use **time-bound, audited break-glass roles** that grant elevated access during active incidents with full audit logs.
- **Silent toil accumulation:** If on-call engineers manually restart a stuck worker every Tuesday without filing a fix, toil becomes normalized. Weekly **on-call handoff reviews** should convert recurring pages into prioritized engineering tickets.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Target rotation size | `5–8 engineers` | Balances shift frequency against system familiarity |
| Escalation timeout | `5–10 minutes` | Catches missed pages quickly without double-waking |
| Healthy page budget | `< 2–3 pages / shift` | Prevents alert fatigue and sleep deprivation |
| Toil / reliability allocation | `15%–25% of sprint` | Funds fixes for noisy alerts and manual runbook steps |

### Common mistakes
- **Putting junior engineers on-call solo without shadowing:** Always run shadow shifts before primary duty.
- **No comp time or recovery after overnight incidents:** Expecting someone who worked from 1 a.m. to 5 a.m. to attend 9 a.m. standup guarantees exhaustion.
- **Allowing alerts without runbooks:** If nobody can write down what to do when an alert fires, the alert should not wake anyone up.

## Worked Example

Below is a concise, production-ready runbook template linked from an alert's `runbook_url`:

```markdown
# Runbook: CheckoutHighErrorBurnRatePage
- **Owner:** #team-checkout | **Service:** `checkout-api`
- **Dashboard:** https://grafana.internal/d/checkout-golden-signals

## 1. Verify Impact (First 2 minutes)
- Check `5xx` rate and `p99` latency on the Golden Signals dashboard.
- Check if a deployment or feature-flag change occurred in the last 30 minutes.

## 2. Fast Mitigation Options
- **If correlated with a recent deploy:** Roll back immediately:
  `kubectl rollout undo deployment/checkout-api -n prod`
- **If a downstream dependency (e.g., `tax-svc`) is failing:** Disable optional enrichment flag:
  `flagctl set checkout.tax_v2 false --env prod`

## 3. Escalation
- If error rate stays `> 1%` after rollback, declare `SEV-1` in `#incidents` and page `@db-oncall`.
```

Notice how the runbook gives the responder verification steps, exact copy-paste mitigation commands, and a clear escalation trigger in under 30 lines.
