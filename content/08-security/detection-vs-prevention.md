---
slug: detection-vs-prevention
number: 340
title: Detection vs Prevention
track: security-engineering
summary: >-
  Combining preventive guardrails that block attacks with detective telemetry
  and SIEM alerts that shrink dwell time.
prerequisites:
  - audit-logs
related:
  - defense-in-depth
  - security-incident-response
  - waf
quiz:
  beginner:
    - question: >-
        How do prevention controls and detection controls differ in a security
        program?
      options:
        - >-
          Prevention stops malicious activity before it succeeds; detection
          identifies suspicious behavior so teams can investigate and respond
        - Detection blocks all network traffic; prevention only writes logs
        - They are identical
        - Prevention replaces the need for incident response
      answer: 0
      explanation: >-
        Prevention reduces successful attacks; detection reduces the time
        attacks go unnoticed (dwell time).
    - question: Which of the following is a preventive control?
      options:
        - A SIEM alert on unusual CloudTrail calls
        - >-
          An IAM policy denying `s3:DeleteBucket`, MFA, or a Kubernetes
          admission controller blocking privileged pods
        - A weekly forensic log review
        - A post-incident postmortem
      answer: 1
      explanation: >-
        Preventive controls enforce rules inline to block unauthorized actions
        before they execute.
    - question: Why does a mature security program require both prevention and detection?
      options:
        - Because detection is required by CSS
        - >-
          Because no preventive control is 100% perfect (stolen credentials,
          zero-days, or misconfigurations can bypass prevention)
        - Because prevention never works
        - Because detection automatically patches code
      answer: 1
      explanation: >-
        When an attacker uses legitimate stolen credentials, preventive IAM
        allows the call—only detective behavioral alerts can catch the misuse.
  intermediate:
    - question: >-
        What is "alert fatigue," and how does it undermine detection
        engineering?
      options:
        - Servers running out of RAM
        - >-
          Noisy, low-signal alerts overwhelm SOC/on-call engineers so real
          attacks are ignored or missed
        - Alerts arriving too fast over HTTPS
        - Blocking too many SQL injection payloads
      answer: 1
      explanation: >-
        High-signal detections must be tuned, enriched with context, and tested
        so every page is actionable.
    - question: >-
        An attacker compromises an engineer's valid IAM session and starts
        enumerating S3 buckets (`ListBuckets`) and secrets. Which control
        catches this?
      options:
        - TLS 1.3
        - >-
          Detective controls: CloudTrail anomaly/SIEM rules flagging unusual
          enumeration or access from an unfamiliar IP/ASN
        - A static code linter
        - CORS headers
      answer: 1
      explanation: >-
        Because the stolen session is legitimately authenticated, preventive
        auth checks pass; behavioral detection spots the unusual activity.
    - question: >-
        How do you validate that a detection rule actually fires when an attack
        occurs?
      options:
        - Write the SQL/Sigma rule and never test it
        - >-
          Run safe purple-team / atomic attack simulations in staging and verify
          the end-to-end alert reaches the SIEM and responder queue
        - Disable the preventive control in production
        - Check that log storage is 0 bytes
      answer: 1
      explanation: >-
        Untested detections silently break when log schemas or API event names
        change.
scenario:
  prompt: >
    Your security team enabled strict AWS IAM policies and Kubernetes Pod
    Security Standards (prevention), so leadership asks if they can skip
    building SIEM detection rules and runtime container alerts to save budget.

    Explain why prevention alone is insufficient, and propose 4 high-signal
    detective controls for AWS + EKS.
  hints:
    - >-
      Explain the "legitimate-but-malicious" gap (stolen credentials, insider
      threat, app-level zero-days) and propose concrete CloudTrail, K8s audit,
      and runtime alerts.
  answer: >
    1. **Why Prevention Alone Fails:** Preventive controls cannot stop an
    attacker who steals valid credentials (e.g., a developer's session or an
    application pod's valid IAM role) or exploits a newly disclosed zero-day in
    an allowed path. Detection shrinks **dwell time** from months to minutes.

    2. **High-Signal Detections for AWS + EKS:**
       - *CloudTrail:* Alert on `CreateAccessKey`, `PutRolePolicy` /
         `AttachRolePolicy` outside CI/CD, root account usage, or CloudTrail
         logging disabled.
       - *Kubernetes Audit:* Alert on `pods/exec` in production, `ClusterRoleBinding`
         creation, or reading `secrets` from unexpected ServiceAccounts.
       - *Runtime (e.g., Falco/GuardDuty):* Alert on unexpected shells (`/bin/sh`),
         outbound connections to crypto-mining/C2 IPs, or reading `/etc/shadow`
         inside a container.
       - *Identity:* Alert on impossible travel, MFA fatigue spikes, or new MFA
         device enrollment.

    3. **Validation:** Test each rule with benign purple-team simulations (e.g.,
    simulated `kubectl exec` in staging) to confirm alert fidelity and routing.
---

## Beginner

Security controls fall into two primary operational categories:
- **Prevention controls** attempt to block malicious or unauthorized activity *before* it succeeds (IAM policies, WAF rules, network segmentation, admission controllers, MFA).
- **Detection controls** identify suspicious or malicious behavior *as it happens or shortly after* so the organization can investigate and respond (SIEM correlation rules, runtime container alerts, CloudTrail anomaly detection).

```mermaid
flowchart LR
  Attack["Attack Attempt"] --> Prev{"Preventive Control (IAM / WAF / PSS)"}
  Prev -- "Blocked" --> Log1["Log Denied Attempt (Recon Signal)"]
  Prev -- "Bypassed (e.g., Stolen Creds / 0-Day)" --> Det["Detective Control (SIEM / Runtime Alert)"]
  Det --> Resp["Incident Response & Containment"]
```

**Core principle:**
- **Prevention** reduces *successful* attacks by enforcing rules inline (IAM policies, WAF, NetworkPolicies, MFA).
- **Detection** reduces *dwell time* (how long an attack goes unnoticed) by surfacing anomalies in logs and runtime telemetry.
- **Response** determines how effectively detected threats are contained, investigated, and eradicated before sensitive data is exfiltrated, credentials are abused, or critical production systems are disrupted or degraded.

## Intermediate

A mature security program always invests in **both** because no preventive control is perfect. Even the strictest IAM policy allows a workload or engineer to use their *legitimate* permissions—if those credentials are stolen, or if an insider abuses access, preventive controls allow the call and only behavioral detection can spot the misuse.

### Prevention vs. Detection Across the Stack

| Layer | Preventive Control | Detective Control |
| --- | --- | --- |
| **Cloud IAM** | SCPs, least-privilege IAM policies, MFA | CloudTrail alerts on policy changes, unusual `GetSecretValue` |
| **Kubernetes** | Pod Security Standards, Kyverno signed-image policy | K8s audit alerts on `pods/exec`, runtime Falco/eBPF shell alerts |
| **Web / API** | WAF, rate limiting, parameterized SQL, BOLA checks | SIEM alerts on `403`/`404` enumeration spikes, anomaly scoring |

### Common Mistakes and Validation
- **Relying on prevention alone:** Leaves you blind when an attacker uses valid credentials or exploits a newly disclosed zero-day.
- **Alerting on everything without tuning:** Low-signal alerts cause alert fatigue, leading on-call responders to ignore real incidents.
- **Validation:** Run safe purple-team / atomic simulations (such as a test `pods/exec` in staging) to verify detection rules trigger actionable alerts in your SIEM.

## Worked Example

A high-signal detection rule (conceptual Sigma/SIEM query) that catches interactive shell execution inside production Kubernetes pods—something preventive RBAC might allow for break-glass debugging, but which should always trigger immediate review:

```yaml
title: Production Kubernetes Pod Exec Detected
logsource:
  product: kubernetes
  service: audit
detection:
  selection:
    verb: "create"
    objectRef.resource: "pods"
    objectRef.subresource: "exec"
    objectRef.namespace|startswith: "prod-"
  filter_automation:
    user.username: "system:serviceaccount:ops:approved-diagnostic-bot"
  condition: selection and not filter_automation
level: high
```
