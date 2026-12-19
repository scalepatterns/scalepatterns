---
slug: postmortems
number: 111
title: Postmortems
track: operations
summary: >-
  A blameless postmortem reconstructs what happened, why defenses failed,
  customer impact, and concrete preventive actions.
prerequisites:
  - production-incidents
related:
  - production-incidents
  - on-call
  - error-budgets
quiz:
  beginner:
    - question: What does 'blameless' mean in a blameless postmortem?
      options:
        - >-
          Assuming engineers acted with good intentions and focusing on fixing
          systemic, tooling, and process gaps rather than punishing individuals
        - Ignoring the incident completely and taking no action
        - Never mentioning which service failed
        - Deleting all audit logs after an outage
      answer: 0
      explanation: >-
        If engineers fear punishment, they hide mistakes and skip reporting
        near-misses. Blameless reviews uncover why the system allowed a single
        human slip to cause an outage.
    - question: Which section is essential in every actionable postmortem?
      options:
        - A list of engineers who should be demoted
        - >-
          Customer impact, an objective timeline, contributing causes, and
          concrete action items with owners and due dates
        - Only a screenshot of the Slack channel
        - A marketing press release
      answer: 1
      explanation: >-
        Without owned, prioritized action items, the exact same outage will
        happen again.
    - question: >-
        Why should postmortems document 'what went well' alongside 'what went
        poorly'?
      options:
        - To avoid writing action items
        - To make the document longer
        - >-
          To reinforce effective defenses—like fast canary detection, clear
          runbooks, or smooth ICS handoffs—that kept the outage from being worse
        - Because compliance requires 50% positive sentences
      answer: 2
      explanation: >-
        Recognizing which alerts, runbooks, and rollbacks worked well helps
        teams replicate those strengths across other services.
  intermediate:
    - question: >-
        Why is 'human error' (e.g., 'Alice ran the wrong script') a poor root
        cause in a postmortem?
      options:
        - Alice probably did it on purpose
        - Postmortems are only for hardware failures
        - Human errors cannot be written in Markdown
        - >-
          Stopping at 'human error' misses the systemic question: why did our
          tooling allow a destructive command without confirmation, dry-run, or
          staging validation?
      answer: 3
      explanation: >-
        Humans will always make occasional typos or misclicks. Reliable systems
        use guardrails—automated CI checks, confirmation prompts, least
        privilege, and canarying—so a single slip cannot take down production.
    - question: >-
        What is the biggest reason postmortem action items fail to prevent
        repeat outages?
      options:
        - >-
          Action items are vague ('be more careful'), lack an owner or due date,
          or are never scheduled into actual sprint backlogs
        - Too many engineers read the postmortem
        - Postmortems are published within 48 hours
        - The timeline uses UTC timestamps
      answer: 0
      explanation: >-
        An unowned wish list in a wiki does nothing. Preventive fixes (like
        adding a circuit breaker or CI migration check) must be tracked in the
        team's issue tracker with priority and owners.
    - question: When should a postmortem draft typically be written and reviewed?
      options:
        - Six months later during annual reviews
        - >-
          Within 24–72 hours of incident resolution, while memory, graphs, and
          logs are still fresh
        - Before the incident is mitigated
        - Only if a customer threatens to cancel
      answer: 1
      explanation: >-
        Writing the draft promptly preserves accurate context, and reviewing it
        openly with peers turns one team's painful outage into a company-wide
        learning moment.
scenario:
  prompt: >
    During a database maintenance window, an engineer accidentally ran `DROP
    TABLE sessions` on the production cluster instead of staging because both
    terminals had identical prompts and the same credentials.

    The draft postmortem says: *"Root cause: Bob forgot to check his terminal
    tab. Action item: Bob will be more careful next time."*


    Rewrite the root-cause analysis and action items to be genuinely blameless
    and systemically preventive.
  hints:
    - >-
      Ask *why* production credentials were available in the same shell and why
      no confirmation/backup guardrail stopped it.
    - >-
      Replace 'be more careful' with concrete technical and process fixes with
      owners.
  answer: >
    1. **Blameless reframing:** Bob acted in good faith during routine
    maintenance, but the system lacked basic safety guardrails separating
    staging from production.

    2. **Systemic contributing factors:**
       - Identical shell prompts and shared long-lived DB credentials made environments indistinguishable.
       - Direct destructive SQL execution was permitted without peer review, dry-run, or automated CI/migration pipelines.
       - Recovery took longer than needed if point-in-time recovery (PITR) was not recently tested.
    3. **Concrete, owned action items:**
       - **Eliminate direct prod DB shell access for routine changes**; route schema/table changes through reviewed migration pipelines (Owner: Platform Team, Due: 2 weeks).
       - **Enforce short-lived, read-only default credentials** with explicit break-glass elevation and distinct `[PROD]` shell/UI banners (Owner: Security/Infra, Due: 1 week).
       - **Automate weekly PITR restore drills** to verify RTO/RPO targets (Owner: DB Reliability, Due: 3 weeks).
---

## Beginner

A **postmortem** (also called an incident review) is a structured, **blameless** document created after a significant outage or near-miss. Its goal is not to punish whoever triggered the failure, but to understand *how* the system allowed the failure to happen, quantify customer impact, and ship concrete fixes so it cannot recur.

**Analogy:** Commercial aviation investigates every near-miss and crash without blaming the pilot who made an honest mistake under pressure. Instead, investigators redesign cockpit checklists, instrument alerts, and physical switches so any future pilot is protected from the same trap.

```mermaid
flowchart LR
  Resolve["Incident Mitigated"] --> Draft["Draft Timeline and Impact (24-72h)"]
  Draft --> Review["Blameless Group Review"]
  Review --> Actions["Create Owned Action Items in Backlog"]
  Actions --> Ship["Verify Fixes and Share Learnings"]
```

### When to write a postmortem
- **Major outages (`SEV-1` / `SEV-2`):** Any event with significant customer downtime, data loss, or error-budget burn.
- **High-risk near-misses:** A bug caught just in time by a canary or alert that *would* have caused a major outage if traffic had been higher.

### What makes a postmortem blameless
- **Focus on systems, not individuals:** Replace *"Jane broke prod"* with *"Our deploy pipeline allowed an untested config to reach 100% of prod traffic without a canary check."*

## Intermediate

The hardest part of postmortems is not writing them—it is **turning insights into completed engineering work**. A library of beautifully written postmortems that never change production code is wasted effort.

### Trade-offs and failure modes
- **Depth vs. turnaround time:** Waiting 3 weeks for a "perfect" 15-page report means everyone forgets the details and moves on. Aim for a crisp draft within **24–72 hours** and hold the review meeting within a week.
- **"Stop at human error" fallacy:** Every complex outage involves human decisions, but labeling "human error" as the root cause ends the investigation prematurely. Always ask: *What made that action look reasonable at the time, and why didn't our tooling stop or catch it?*
- **Action-item graveyard:** Creating 15 low-priority tickets guarantees none get done. Pick **3–5 high-leverage preventive actions**, assign clear owners and due dates, and track completion rate as an engineering health metric.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Draft turnaround | `24–72 hours` | Captures context while logs and memory are fresh |
| Action items per review | `3–5 prioritized` | Keeps follow-up focused on high-leverage fixes |
| P0/P1 action SLA | `2–4 weeks` | Ensures critical guardrails actually ship |
| Trigger threshold | `> 10–20% budget burn` | Defines objective criteria for mandatory reviews |

### Common mistakes
- **Shaming or finger-pointing:** Drives problems underground and destroys psychological safety.
- **Writing vague action items:** "Improve monitoring" or "be more careful" are not actionable; specify *which* alert, *which* circuit breaker, and *who* owns it.
- **Keeping postmortems private to one team:** Share summaries widely so other teams adopt the same guardrails before they hit the same failure mode.

## Worked Example

Below is a concise, blameless postmortem template ready for an engineering team's incident repository:

```markdown
# Postmortem: INC-2048 — Checkout 502 Outage
- **Date:** 2026-04-12 | **Severity:** SEV-1 | **Duration:** 11 minutes (14:10–14:21 UTC)
- **Authors:** @maya, @alex | **Status:** Reviewed

## 1. Customer Impact
- ~35% of checkout requests returned `HTTP 502` for 11 minutes (~14,200 failed orders).
- Consumed 18% of the monthly 99.9% checkout error budget.

## 2. What Happened & Contributing Factors
- Release `v2.41.0` introduced a null-pointer crash when `promo_code` was omitted.
- **Why defenses missed it:** Unit tests always passed a mock `promo_code`, and the deploy pipeline rolled out to 100% of pods at once without a 5% canary gate.

## 3. What Went Well
- Multi-window burn-rate alert paged within 3 minutes of deploy.
- ICS roles kept communication clean and rollback finished in 5 minutes.

## 4. Action Items
| Priority | Action | Owner | Due | Ticket |
| --- | --- | --- | --- | --- |
| P1 | Add regression test for null `promo_code` in checkout suite | @alex | 2026-04-16 | `CHK-812` |
| P1 | Enable 5% canary step with auto-rollback on `5xx > 1%` | @maya | 2026-04-23 | `REL-304` |
| P2 | Update deploy checklist to verify empty-field contract tests | @sam | 2026-04-30 | `CHK-819` |
```

This template keeps the focus on measurable impact, why existing defenses missed the bug, what worked well, and concrete, owned fixes.
