---
slug: production-incidents
number: 109
title: Production Incidents
track: operations
summary: >-
  Incident response establishes severity and command, assesses user impact,
  stops the bleeding, and coordinates parallel roles.
prerequisites:
  - alerts
related:
  - on-call
  - postmortems
  - rollbacks
quiz:
  beginner:
    - question: >-
        What is the top priority during the first few minutes of a major
        production incident?
      options:
        - >-
          Establishing incident command, assessing user impact, and mitigating
          ('stopping the bleeding') as fast as possible
        - Finding out which engineer wrote the buggy line of code
        - Writing a 10-page postmortem before rolling back
        - Waiting 30 minutes to see if the issue fixes itself
      answer: 0
      explanation: >-
        Restore service for users first (e.g., via rollback, feature flag, or
        traffic shift). Deep root-cause forensics and postmortems come after
        stability is restored.
    - question: >-
        In an Incident Command System (ICS), what is the primary responsibility
        of the Incident Commander (IC)?
      options:
        - Writing hotfix code and running database migrations personally
        - >-
          Coordinating the overall response, assigning roles, setting
          priorities, and making final decisions without getting bogged down in
          keyboard debugging
        - Answering every customer support ticket individually
        - Rebooting servers at random
      answer: 1
      explanation: >-
        The IC maintains the big picture, keeps responders aligned, and
        delegates hands-on debugging to Operations/Technical Leads and updates
        to Communications.
    - question: >-
        Why should a dedicated Communications Lead handle stakeholder and
        status-page updates during a SEV-1 outage?
      options:
        - To hide the outage from customers
        - Because engineers are not allowed to use Slack during outages
        - >-
          So technical responders can focus on diagnosing and mitigating the
          outage without constant interruptions from executives or customers
        - Because status pages only accept updates from marketing
      answer: 2
      explanation: >-
        Separating communications from hands-on mitigation prevents status-check
        interruptions from slowing down recovery.
  intermediate:
    - question: >-
        Why is 'mitigate first, root-cause later' a core principle of incident
        response?
      options:
        - Root cause is never needed after an outage
        - Incident Commanders are not permitted to read source code
        - Databases delete logs if you wait too long
        - >-
          Every minute spent investigating a complex bug while production is
          down extends customer harm; rolling back or toggling a flag restores
          service immediately while preserving logs/snapshots for later analysis
      answer: 3
      explanation: >-
        If a recent deploy or flag change correlates with the outage, rolling it
        back cuts MTTR dramatically. You can inspect why it failed afterward in
        a calm environment.
    - question: >-
        When should an Incident Commander hand off command to another trained
        IC?
      options:
        - >-
          During prolonged incidents (e.g., every 4–8 hours) via a structured
          handoff briefing so fatigued responders do not make risky mistakes
        - >-
          Never—the original IC must stay until the end even if the incident
          lasts 24 hours
        - Every 10 minutes
        - Only after the postmortem is published
      answer: 0
      explanation: >-
        Fatigue causes bad decisions (like running a destructive command on the
        wrong cluster). Scheduled handoffs with a written summary keep judgment
        sharp.
    - question: >-
        What is the purpose of declaring explicit severity levels (such as
        SEV-1, SEV-2, SEV-3)?
      options:
        - To rank which team is the worst
        - >-
          To standardize escalation speed, response roles, executive
          notification, and status-page cadence based on actual customer impact
        - To avoid writing postmortems for minor bugs
        - To disable monitoring during SEV-3 issues
      answer: 1
      explanation: >-
        Clear severity definitions remove ambiguity so everyone immediately
        knows whether a problem warrants an all-hands war room (SEV-1) or normal
        business-hours triage (SEV-3).
scenario:
  prompt: >
    At 14:10 UTC on a Tuesday, checkout error rates jump from 0.05% to 35% right
    after a routine deployment.

    Eight engineers pile into the `#general` Slack channel, three people run
    conflicting `kubectl` commands on the same cluster, nobody updates the
    public status page, and the VP of Sales keeps DMing the lead developer for
    ETAs.


    Describe how you would structure this response using Incident Command System
    (ICS) roles and a clear mitigation plan.
  hints:
    - >-
      Assign explicit roles: Incident Commander, Operations/Tech Lead,
      Communications Lead, and Scribe.
    - >-
      Move to a dedicated incident channel and prioritize fast mitigation
      (rollback).
  answer: >
    1. **Declare a SEV-1 and open a dedicated incident channel/bridge** (e.g.,
    `#inc-2026-0412-checkout`) so `#general` stays clear.

    2. **Establish ICS roles immediately:**
       - **Incident Commander (IC):** Takes charge of coordination, halts conflicting ad-hoc changes, and sets a 15-minute check-in cadence.
       - **Operations Lead (OL):** Investigates and executes the fastest safe mitigation—since a deploy just happened, **roll back the release** (or flip the new feature flag off) while preserving logs/metrics.
       - **Communications Lead (CL):** Posts an initial acknowledgment on the status page and sends structured updates to leadership/Sales every 15–30 minutes so the OL is not interrupted.
       - **Scribe:** Captures key timestamps, hypotheses, commands run, and decisions in the incident timeline for the postmortem.
    3. **Verify recovery and close:** Confirm checkout error rates return to `<
    0.1%` for 15+ minutes, update the status page as resolved, and schedule a
    blameless postmortem.
---

## Beginner

A **production incident** is an unplanned disruption or significant degradation in service quality affecting users or critical business workflows. Effective incident response relies on calm, structured coordination—not heroics—to assess impact, restore service quickly, and keep stakeholders informed.

**Analogy:** Incident response is like an emergency room trauma team. One lead doctor directs the room (Incident Commander), specialists perform procedures (Operations Lead), someone records every medication and timestamp (Scribe), and a liaison updates the family (Communications Lead). Nobody shouts over each other or performs the same procedure twice.

```mermaid
flowchart TD
  Detect["Alert or User Report"] --> Triage["Assess Impact and Severity"]
  Triage --> Command["Assign IC, Ops, Comms, Scribe"]
  Command --> Mitigate["Mitigate First (Rollback / Failover)"]
  Mitigate --> Verify{"Service Healthy?"}
  Verify -- "No" --> Mitigate
  Verify -- "Yes" --> Resolve["Update Status and Schedule Postmortem"]
```

### Core ICS roles
- **Incident Commander (IC):** Owns the response strategy, assigns roles, prevents duplicate or conflicting actions, and makes go/no-go calls.
- **Operations / Tech Lead:** Executes technical diagnostics, rollbacks, traffic shifts, and mitigation steps.
- **Communications Lead:** Updates the status page, customer support, and leadership on a regular cadence.
- **Scribe:** Logs timestamps, actions taken, and key graphs in real time for postmortem accuracy.

## Intermediate

Without a shared incident framework, large outages devolve into **"too many cooks"**—multiple engineers restarting pods simultaneously, uncoordinated database changes, and lost forensic evidence.

### Trade-offs and failure modes
- **Mitigation speed vs. root-cause preservation:** Rolling back or restarting pods immediately restores users, but can erase heap dumps or thread profiles needed to understand a subtle bug. When safe, capture a quick snapshot/heap dump or leave one canary pod isolated for forensics while rolling back the rest of the fleet.
- **Under-declaring vs. over-declaring severity:** Hesitating to declare a `SEV-1` delays getting database or networking experts into the room. Conversely, calling every minor blip a `SEV-1` causes organizational fatigue. Empower any engineer to declare an incident and downgrade severity later if impact is smaller than feared.
- **Hero culture & fatigue:** Letting one person debug for 14 hours straight increases the risk of catastrophic mistakes (e.g., running a migration against the wrong environment). Enforce structured handoffs every 4–8 hours.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| SEV-1 status update cadence | `15–30 minutes` | Keeps customers and leadership informed predictably |
| IC shift duration | `4–8 hours` | Prevents responder burnout and fatigue errors |
| Time-to-mitigate check | `10–15 minutes` | Prompts IC to switch tactics if current fix stalls |
| Severity levels | `SEV-1 to SEV-3/4` | Maps customer impact to escalation and SLA urgency |

### Common mistakes
- **The IC trying to debug on the keyboard:** Once the IC starts reading stack traces, nobody is coordinating the room or watching the clock.
- **Debugging in scattered DMs:** Keep all decisions and hypotheses in one public incident channel so newcomers can catch up in 30 seconds.
- **Skipping the Scribe role:** Reconstructing exact timestamps days later from memory wastes hours during the postmortem.

## Worked Example

Below is a structured incident log showing ICS roles and a timeline during a `SEV-1` checkout outage:

```markdown
# Incident Record: INC-2048 (Checkout 502 Spike)
- **Severity:** SEV-1 (35% of checkout requests failing)
- **Incident Commander (IC):** @maya
- **Operations Lead (OL):** @alex
- **Communications Lead (CL):** @sam
- **Scribe:** @jordan

## Timeline (UTC)
- **14:10** — `CheckoutHighErrorBurnRatePage` fires; deploy `v2.41.0` completed at 14:07.
- **14:12** — @maya declares SEV-1, opens `#inc-2048`, assigns ICS roles.
- **14:14** — @sam posts "Investigating elevated checkout errors" to public status page.
- **14:16** — @alex confirms 502s come from `v2.41.0` pods crashing on null `promo_code`; initiates rollback to `v2.40.9`.
- **14:21** — Rollback complete; 5xx rate drops from 35% to 0.04%.
- **14:30** — @sam updates status page to "Monitoring"; @jordan exports timeline for postmortem.
- **14:40** — Metrics stable for 20m; @maya closes active response and books postmortem for Thursday.
```

Notice how clear role separation enabled a full rollback in 6 minutes while keeping stakeholders updated and capturing an accurate timeline.
