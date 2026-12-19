---
slug: disaster-recovery
number: 83
title: Disaster Recovery
track: data-dr
summary: "Disaster recovery restores critical services within RPO and RTO targets after major regional or data-loss events."
prerequisites:
  - backups
  - failover
related:
  - multi-region-deployment
  - chaos-engineering
  - production-incidents
quiz:
  beginner:
    - question: "What does RPO (Recovery Point Objective) measure?"
      options:
        - "The maximum acceptable time it takes to restore service"
        - "The maximum acceptable amount of data loss measured in time (e.g., last 5 minutes of writes)"
        - "The number of engineers required on call"
        - "The cost per gigabyte of cloud storage"
      answer: 1
      explanation: "RPO defines how much recent data you can afford to lose in a disaster—for example, an RPO of 5 minutes means backups or replication must lag by at most 5 minutes."
    - question: "What does RTO (Recovery Time Objective) measure?"
      options:
        - "The maximum acceptable duration of downtime before service is restored"
        - "The age of the oldest backup in cold storage"
        - "The CPU utilization of a standby database"
        - "The time between scheduled maintenance windows"
      answer: 0
      explanation: "RTO is the target maximum time from incident declaration to full service recovery."
    - question: "Which disaster recovery strategy has the lowest RTO (fastest recovery) but the highest ongoing infrastructure cost?"
      options:
        - "Backup and restore from cold object storage"
        - "Pilot light (core data replicated, compute scaled up on demand)"
        - "Warm standby (scaled-down copy running continuously)"
        - "Multi-region active-active"
      answer: 3
      explanation: "Active-active runs full production capacity in multiple regions simultaneously, offering near-zero RTO at the cost of running duplicate infrastructure and handling cross-region data replication."
  intermediate:
    - question: "Your database replicates asynchronously to a DR region with a typical lag of 15 seconds, and DNS failover takes 3 minutes. What are your realistic RPO and RTO?"
      options:
        - "RPO = 3 minutes, RTO = 15 seconds"
        - "RPO = ~15 seconds (under normal lag), RTO >= 3 minutes plus promotion and verification time"
        - "RPO = 0, RTO = 0"
        - "RPO = 24 hours, RTO = 24 hours"
      answer: 1
      explanation: "RPO is bounded by replication lag (~15 seconds of unshipped writes), while RTO includes detection, DB promotion, DNS TTL propagation, and smoke testing (>3 minutes)."
    - question: "Why can an untested disaster recovery plan fail even when database backups are running every hour?"
      options:
        - "Because backups expire before they are written"
        - "Because missing IAM permissions, stale secrets, undocumented manual steps, or corrupted snapshots are only discovered during a real restore"
        - "Because DNS records automatically delete themselves during an outage"
        - "Because RTO is always equal to RPO"
      answer: 1
      explanation: "DR plans rot as infrastructure changes; without regular game days and automated restore drills, teams hit broken Terraform scripts, missing KMS keys, or capacity limits during a crisis."
    - question: "What is the primary risk of 'pilot light' DR during a major regional cloud outage?"
      options:
        - "It costs more than active-active"
        - "Other customers also fail over simultaneously, causing instance-capacity exhaustion when you try to scale up compute"
        - "It deletes primary region data automatically"
        - "It cannot use encrypted volumes"
      answer: 1
      explanation: "In a large regional outage, thousands of tenants try to launch instances in the healthy secondary region at once, which can exhaust on-demand capacity unless you hold reservations or warm standby."
scenario:
  prompt: |
    An e-commerce company has a single-region PostgreSQL primary and stateless API cluster in `us-east-1`.
    Leadership sets a target of **RPO <= 5 minutes** and **RTO <= 30 minutes** for a full region loss.
    Currently, they only take daily snapshots at 02:00 UTC and copy them to `us-west-2` at 03:00 UTC.

    Identify the gaps against the RPO/RTO targets and design a concrete DR architecture and runbook to meet them.
  hints:
    - "Compare a 24-hour snapshot interval against a 5-minute RPO."
    - "Account for database promotion, compute startup, DNS failover, and verification inside the 30-minute RTO."
  answer: |
    - **Gaps:** Daily snapshots give an RPO of up to 24 hours (missing the 5-minute target by 288x), and restoring a snapshot from scratch plus provisioning compute typically exceeds 30 minutes.

    **DR architecture & runbook changes**
    1. **Meet RPO <= 5m:** Enable continuous WAL archiving / cross-region asynchronous read replica in `us-west-2` with alerting if replication lag exceeds 60 seconds.
    2. **Meet RTO <= 30m:** Use a **warm standby** in `us-west-2` (minimal API pods running + pre-warmed DB replica, IaC ready to autoscale) and health-checked DNS/global load balancer failover with a 60s TTL.
    3. **Decouple dependencies:** Replicate secrets, container images, and Terraform state to `us-west-2` so DR does not depend on `us-east-1` control planes.
    4. **Run quarterly DR game days:** Time the end-to-end promotion, traffic cutover, and synthetic checkout verification to prove RTO stays under 30 minutes.
---

## Beginner

**Disaster recovery (DR)** is the set of architectures, processes, and runbooks used to restore critical services after a catastrophic event—such as a full cloud region outage, accidental data deletion, or ransomware attack.

DR is defined by two core metrics:
- **RPO (Recovery Point Objective):** Maximum acceptable data loss measured in time (e.g., "at most 5 minutes of transactions").
- **RTO (Recovery Time Objective):** Maximum acceptable downtime before the service is operational again (e.g., "back online within 30 minutes").

**Analogy:** If your house floods, RPO is how many recent family photos were not yet backed up to the cloud, and RTO is how many hours it takes to move into temporary housing and get daily life running again.

```mermaid
flowchart LR
  Outage["Disaster strikes"] -->|"Time = RPO"| LastSync["Last replicated write / backup"]
  Outage -->|"Detection + Failover + Verify"| Restored["Service restored"]
  Restored -->|"Total downtime <= RTO"| SLA["Business continuity"]
```

### Common DR tiers
- **Backup & Restore:** Cold backups in another region. Lowest cost, highest RTO (hours).
- **Pilot Light:** Data replicates continuously; compute stays off until needed. Low cost, moderate RTO (tens of minutes).
- **Warm Standby:** Scaled-down copy runs continuously and scales up on failover. Higher cost, low RTO (minutes).
- **Multi-Region Active-Active:** Full capacity serves traffic in multiple regions. Highest cost, near-zero RTO.

## Intermediate

Designing DR is an exercise in **eliminating hidden single points of failure** while balancing infrastructure cost against business risk.

### Trade-offs and failure modes
- **Control-plane coupling:** Your DR runbook fails if it relies on a CI/CD runner, container registry, KMS key, or secrets manager that only lives in the failed primary region.
- **Logical corruption vs. infrastructure loss:** Asynchronous replication copies `DROP TABLE` or bad writes to the DR replica within seconds. Replication protects against hardware/region loss, while **immutable point-in-time backups** protect against human error and ransomware.
- **Capacity starvation during regional outages:** Scaling a pilot-light environment from 0 to 100 instances during a major cloud outage can fail if neighboring tenants exhaust regional EC2/VM capacity.
- **Data gravity and split-brain:** Promoting a secondary database without fencing the old primary can cause divergent writes when the primary recovers.

### DR strategy comparison

| Strategy | Typical RPO | Typical RTO | Relative cost | Best for |
| --- | --- | --- | --- | --- |
| Backup & Restore | Hours | Hours | Low | Internal tools, non-critical batch |
| Pilot Light | Seconds–minutes | `15–60 min` | Low–medium | Cost-sensitive production apps |
| Warm Standby | Seconds–minutes | `5–15 min` | Medium–high | Customer-facing SaaS |
| Active-Active | `0–seconds` | `< 1 min` | High | Tier-0 payments, auth, edge APIs |

### Common mistakes
- **Never testing the DR runbook:** Untested DR plans almost always fail on expired credentials, missing IAM roles, or outdated DNS records.
- **Forgetting failback:** Moving to DR is only half the job; you also need a documented procedure to resynchronize data and return to the primary region safely.
- **Setting RPO = 0 without understanding the latency cost:** Synchronous cross-region writes add 50–150 ms to every transaction and halt writes if the WAN link drops.

## Worked Example

Below is a concise DR failover runbook targeting **RPO <= 5 minutes** and **RTO <= 30 minutes** for a warm-standby setup (`us-east-1` primary -> `us-west-2` DR).

```markdown
# DR Runbook: Promote us-west-2 Standby

## 0. Preconditions & Guardrails
- Confirm primary `us-east-1` outage via external synthetic checks + cloud status (avoid false failover on local ISP blip).
- Incident Commander approves failover in #incident-command.

## 1. Fence Primary & Measure RPO (Target: T+5 min)
- Revoke/disable primary DB writer credentials or update primary security group to block app writes (prevents split-brain).
- Record last replicated LSN/timestamp on `us-west-2` replica:
  `psql "$DR_REPLICA_URL" -c "SELECT now() - pg_last_xact_replay_timestamp() AS lag;"`

## 2. Promote Standby Database (Target: T+10 min)
- Promote `us-west-2` read replica to standalone primary:
  `aws rds promote-read-replica --region us-west-2 --db-instance-identifier orders-db-dr`
- Wait for `available` status and verify read/write health.

## 3. Scale Compute & Switch Traffic (Target: T+20 min)
- Scale `us-west-2` API deployment to full production capacity:
  `kubectl --context us-west-2 scale deploy/orders-api --replicas=24`
- Flip global DNS / Route53 weighted record to 100% `us-west-2` (TTL 60s).

## 4. Verify & Monitor (Target: T+30 min)
- Run synthetic checkout smoke test against `https://api.example.com/health/deep`.
- Confirm error rate < 0.1% and p99 latency within SLO.
- Log actual RPO/RTO timestamps in the incident timeline for postmortem review.
```
