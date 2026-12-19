---
slug: security-incident-response
number: 341
title: Security Incident Response
track: security-engineering
summary: >-
  Coordinated detection, analysis, containment, eradication, recovery, and
  post-incident hardening while preserving forensic evidence.
prerequisites:
  - audit-logs
related:
  - detection-vs-prevention
  - blast-radius
  - production-incidents
quiz:
  beginner:
    - question: >-
        What are the standard phases of security incident response (NIST
        lifecycle)?
      options:
        - >-
          Detect/Analyze, Contain, Eradicate, Recover, and Post-Incident
          Improvement
        - Ignore, Patch, Reboot
        - Delete logs, Rotate passwords, Close ticket
        - Backup, Encrypt, Market
      answer: 0
      explanation: >-
        Structured incident response limits impact, preserves evidence, removes
        persistence, restores trusted operations, and prevents recurrence.
    - question: >-
        Why must containment and evidence preservation be coordinated before
        immediately deleting a compromised server or pod?
      options:
        - Deleting a pod is too slow
        - >-
          Destroying the workload immediately can wipe volatile memory, local
          artifacts, and clues about how the attacker got in and whether they
          persisted elsewhere
        - Attackers cannot persist outside a single pod
        - Logs are stored inside the CPU cache only
      answer: 1
      explanation: >-
        Snapshot disks/memory or isolate the pod (quarantine NetworkPolicy)
        before terminating it so you don't blind your own investigation.
    - question: >-
        If an AWS IAM credential is compromised, is revoking that single key
        enough?
      options:
        - Yes, the incident is completely over
        - >-
          No; you must also investigate CloudTrail for any new IAM users, roles,
          backdoors, or deployed resources the attacker created while the key
          was active
        - Yes, AWS automatically deletes attacker-created resources
        - Yes, if you wait 24 hours
      answer: 1
      explanation: >-
        Attackers often establish persistence (new IAM users, access keys,
        modified trust policies, or Lambda backdoors) within minutes of
        compromise.
  intermediate:
    - question: >-
        What is the best way to contain a compromised Kubernetes pod without
        losing forensic state?
      options:
        - Run `kubectl delete pod` immediately with no capture
        - >-
          Apply a quarantine `NetworkPolicy` blocking all ingress/egress, cordon
          the node if needed, capture logs/process/filesystem state, then
          terminate and replace
        - Restart the entire EKS cluster
        - Grant the pod `cluster-admin` to inspect it
      answer: 1
      explanation: >-
        Network quarantine stops active exfiltration/C2 while preserving the
        container filesystem and process state for analysis.
    - question: >-
        Why are tabletop exercises critical for incident response readiness?
      options:
        - They replace SIEM alerts
        - >-
          They expose missing permissions, outdated runbooks, unclear
          escalation paths, and communication gaps before a real breach hits
        - They automatically patch CVEs
        - They eliminate the need for backups
      answer: 1
      explanation: >-
        Testing playbooks under realistic pressure ensures responders know who
        has authority to revoke credentials, isolate networks, and notify
        stakeholders.
    - question: >-
        What is the goal of the Eradication phase?
      options:
        - Blaming the developer who wrote the code
        - >-
          Removing all attacker persistence mechanisms, closing the root-cause
          entry point, and rotating any potentially exposed secrets
        - Turning off monitoring to reduce noise
        - Restoring the unpatched vulnerable image
      answer: 1
      explanation: >-
          If you recover without eradicating the entry point or backdoor, the
          attacker simply walks right back in.
scenario:
  prompt: >
    At 2:00 AM, GuardDuty and your SIEM alert that an AWS IAM role used by a
    staging EKS service is calling `secretsmanager:GetSecretValue` and
    `ec2:CreateKeyPair` from an unfamiliar external IP address.

    Walk through your 6-step incident response plan from detection to
    post-incident improvement.
  hints:
    - >-
      Follow Detect -> Analyze -> Contain (revoke STS sessions + isolate pod) ->
      Eradicate (remove persistence + fix entry point) -> Recover -> Improve.
  answer: >
    1. **Detect & Triage:** Confirm the alert in SIEM/CloudTrail; declare a
    security incident and assign an Incident Commander.

    2. **Analyze:** Query CloudTrail for all actions by that role ARN and
    source IP, determine when compromise began, what secrets were read, and
    which EKS pod/node issued the token.

    3. **Contain:** Attach a `aws:TokenIssueTime` revocation policy to
    invalidate active STS sessions immediately; quarantine the suspect EKS pod
    via a deny-all `NetworkPolicy` (capturing logs/filesystem snapshot before
    termination).

    4. **Eradicate:** Check for attacker persistence (new IAM users, key pairs,
    modified trust policies, rogue pods/cronjobs) and delete them. Rotate all
    secrets the role could access, and patch the entry point (e.g., SSRF/RCE).

    5. **Recover:** Redeploy clean, signed container images from a verified CI
    build and confirm normal service health.

    6. **Improve:** Conduct a blameless post-incident review, update runbooks,
    add missing detections/preventive guardrails (e.g., IMDSv2 / VPC endpoints),
    and run a follow-up tabletop drill.
---

## Beginner

**Security incident response** is the coordinated process of identifying, investigating, containing, eradicating, and recovering from security incidents. The objective is to **limit impact**, **preserve evidence**, **restore trusted operations**, and **learn from the incident** to prevent recurrence.

```mermaid
flowchart LR
  Detect["1. Detect"] --> Analyze["2. Analyze Scope"]
  Analyze --> Contain["3. Contain & Preserve Evidence"]
  Contain --> Eradicate["4. Eradicate Persistence & Root Cause"]
  Eradicate --> Recover["5. Recover Trusted Ops"]
  Recover --> Improve["6. Post-Incident Hardening"]
```

A critical security rule: **do not confuse revoking a credential with ending the incident.** Attackers routinely create persistence mechanisms (new IAM users, secondary SSH keys, scheduled jobs, modified trust policies, or rogue containers) within minutes of initial access. Furthermore, **containment and evidence preservation must be coordinated**: deleting a compromised pod or VM immediately can destroy volatile memory, active process trees, open network sockets, and local forensic artifacts needed to understand the entry point and reconstruct the full incident timeline accurately.

## Intermediate

Effective incident response requires clear **roles** (Incident Commander, Security Analyst, Infrastructure Lead, Communications), pre-authorized **containment runbooks**, and **immutable telemetry** ready before a breach occurs.

### Incident Response Playbook Priorities

| Phase | Key Actions | Common Pitfall |
| --- | --- | --- |
| **1. Detect** | Triage alert, assign Incident Commander, start timeline | Ignoring off-hours low-confidence signals |
| **2. Analyze** | Trace actor, timeline, affected assets, data accessed | Guessing scope without checking CloudTrail/IdP logs |
| **3. Contain** | Revoke active sessions, quarantine hosts/pods, preserve snapshots | Deleting pods/VMs before capturing forensic evidence |
| **4. Eradicate** | Remove backdoors/persistence, rotate exposed secrets, fix entry point | Missing secondary persistence (new IAM keys, CronJobs) |
| **5. Recover** | Rebuild from trusted CI/CD artifacts, monitor closely | Restoring from an infected backup or unpatched image |
| **6. Improve** | Blameless postmortem, new detections, tabletop exercises | Writing action items that never get prioritized |

### Common Mistakes and Validation
- **Waiting until a breach to test permissions:** Responders must already have break-glass access to isolate networks, snapshot EBS volumes, and revoke STS sessions.
- **Validation:** Conduct quarterly tabletop exercises and live game days (e.g., simulated compromised IAM role) to measure time-to-contain and verify runbooks work end to end.

## Worked Example

When an AWS IAM role's temporary STS credentials are compromised, you can immediately invalidate all currently active sessions using an `aws:TokenIssueTime` condition before investigating persistence:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "RevokeOlderSTSSessions",
      "Effect": "Deny",
      "Action": "*",
      "Resource": "*",
      "Condition": {
        "DateLessThan": {
          "aws:TokenIssueTime": "2026-12-02T01:20:00Z"
        }
      }
    }
  ]
}
```

At the same time, query CloudTrail for any `CreateUser`, `CreateAccessKey`, `PutRolePolicy`, or `UpdateAssumeRolePolicy` calls made by the compromised identity so persistence is completely eradicated.
