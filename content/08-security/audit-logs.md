---
slug: audit-logs
number: 339
title: Audit Logs
track: security-engineering
summary: >-
  Centralized, tamper-resistant records of who did what, on which resource,
  when, from where, and with what outcome.
prerequisites: []
related:
  - detection-vs-prevention
  - security-incident-response
  - authentication-vs-authorization
quiz:
  beginner:
    - question: What core questions should every useful security audit log answer?
      options:
        - >-
          Who performed what action, on which resource, when, from where, and
          with what result
        - Only the server CPU temperature
        - Only the HTTP status code without user IDs
        - The user's plaintext password and credit card number
      answer: 0
      explanation: >-
        Complete actor, action, target resource, timestamp, source IP/identity,
        and outcome (allow/deny) fields allow incident responders to
        reconstruct attacks.
    - question: >-
        Which log sources are essential in an AWS + Kubernetes production
        environment?
      options:
        - Only frontend `console.log` statements
        - >-
          AWS CloudTrail, Kubernetes API audit logs, IdP auth events,
          application authz failures, secrets access, and infra config changes
        - Only Nginx 200 OK access logs
        - Only printer logs
      answer: 1
      explanation: >-
        Combining cloud control plane, Kubernetes API, identity provider, and
        application audit events gives end-to-end visibility.
    - question: Why must audit logs be shipped to a centralized, access-restricted store?
      options:
        - To make pods use more disk space
        - >-
          So an attacker who compromises a host or account cannot tamper with
          or delete local logs to cover their tracks
        - To allow any developer to edit log timestamps
        - To avoid paying for backups
      answer: 1
      explanation: >-
        Immutable, cross-account/centralized log storage preserves forensic
        evidence even if the source workload or account is compromised.
  intermediate:
    - question: >-
        What should NEVER be written into security audit logs?
      options:
        - Correlation/request IDs
        - >-
          Plaintext passwords, session tokens, API keys, private keys, or
          unmasked sensitive PII/payment data
        - Actor user ID and IAM role ARN
        - Timestamp in UTC
      answer: 1
      explanation: >-
        Logging secrets or raw tokens turns your centralized SIEM into a
        high-value credential leak if anyone with log-read access is compromised.
    - question: >-
        Why should audit logging capture failed authorization attempts (`403`)
        and denied IAM calls, not just successful ones?
      options:
        - Failed calls are easier to compress
        - >-
          Spikes in `403`/`AccessDenied` events are early indicators of
          reconnaissance, BOLA/IDOR enumeration, or compromised credentials
          probing permissions
        - Successful logins never matter
        - CloudTrail only records failures
      answer: 1
      explanation: >-
          Attackers frequently probe permissions after stealing a token; denied
          calls trigger high-signal detections before they find an allowed path.
    - question: >-
        How do you validate that audit logging is actually working before an
        incident?
      options:
        - Assume CloudTrail is on by default in all regions
        - >-
          Verify log delivery pipelines, test schema completeness (actor,
          resource, outcome), confirm tamper protection/retention, and run
          periodic detection/tabletop drills
        - Delete old logs every 24 hours
        - Turn off log indexing to save cost
      answer: 1
      explanation: >-
        Broken log pipelines or missing fields are often discovered only during
        a breach unless tested proactively.
scenario:
  prompt: >
    During a security incident, responders discover an attacker used a
    compromised IAM role to read secrets and exec into a Kubernetes pod.
    However, CloudTrail was only enabled in one region, Kubernetes API audit
    logs were disabled, and application logs were stored only on ephemeral pod
    disks that were terminated.

    Design a production audit logging architecture for AWS + EKS that preserves
    evidence and prevents tampering.
  hints:
    - >-
      Include multi-region CloudTrail + S3 Object Lock, EKS control-plane audit
      logs, IdP + secrets access logs, centralized SIEM (Splunk/OpenSearch),
      and PII/secret redaction.
  answer: >
    1. **Comprehensive Collection:**
       - Enable **organization-wide, multi-region AWS CloudTrail** (including
         data events for sensitive S3 buckets and Secrets Manager).
       - Enable **EKS control-plane audit logging** (`api`, `audit`,
         `authenticator`) with an explicit audit policy covering `secrets`,
         `pods/exec`, and RBAC changes.
       - Collect corporate IdP auth/MFA logs and application authn/authz/admin
         events.

    2. **Centralized & Tamper-Resistant Storage:** Ship all logs immediately to
    a dedicated, locked-down **Security Log Archive AWS account** with S3
    Object Lock (WORM), KMS encryption, and no delete permissions for workload
    accounts. Forward streams to a centralized SIEM (Splunk/OpenSearch).

    3. **Hygiene & Validation:** Enforce structured JSON schemas (who, what,
    which resource, when, where, outcome) with automated secret/PII redaction.
    Alert on CloudTrail/log-pipeline tampering and test end-to-end log arrival
    during quarterly tabletop drills.
---

## Beginner

**Audit logs** provide an authoritative record of security-relevant activities across your systems so teams can detect suspicious behavior, investigate incidents, and demonstrate accountability.

Every useful audit record answers six questions:
- **Who** performed the action (user ID, IAM role, service account)?
- **What** action was attempted (`GetSecretValue`, `pods/exec`, `DELETE /orders/123`)?
- **Which** resource was targeted?
- **When** did it happen (synchronized UTC timestamp)?
- **From where** did it originate (source IP, user agent, cluster/region)?
- **With what result** (`Allow` or `Deny`, HTTP status)?

```mermaid
flowchart LR
  Sources["CloudTrail + EKS Audit + IdP + App AuthZ"] -->|"Structured JSON (No Secrets)"| Pipeline["Central Log Pipeline"]
  Pipeline --> Archive["Immutable Archive (Dedicated Security Account / S3 Object Lock)"]
  Pipeline --> SIEM["SIEM (Splunk / OpenSearch) -> Alerts & Investigation"]
```

In an AWS and Kubernetes environment, essential audit sources include **AWS CloudTrail**, **Kubernetes API audit events**, **Identity Provider authentication events**, **application authorization failures**, **secrets access**, and **infrastructure configuration changes**. Shipping these records to a centralized SIEM such as Splunk or OpenSearch ensures teams can correlate events across layers.

## Intermediate

Audit logs are useless—or even dangerous—if they are incomplete, easy to delete, or full of leaked credentials. Effective audit logging captures rich context while strictly redacting passwords, session tokens, API keys, and unnecessary PII.

### Production Audit Logging Checklist

| Requirement | Implementation | Why It Matters |
| --- | --- | --- |
| **Tamper Resistance** | Dedicated Security AWS account + S3 Object Lock (WORM) | Compromised prod admins/pods cannot erase tracks |
| **Secret Redaction** | Strip `Authorization`, `Cookie`, `password`, API keys at source/collector | Prevents SIEM from becoming a credential store |
| **Time Sync & Correlation** | UTC ISO-8601 timestamps + `request_id` / `trace_id` | Lets responders stitch IdP -> API -> DB events together |
| **Retention** | Hot SIEM (30–90 days) + cold archive (1–7 years per compliance) | Balances query speed, cost, and forensic needs |

### Common Mistakes and Validation
- **Logging only on local container disks:** Ephemeral pods disappear on crash or scale-down, taking forensic evidence with them.
- **Ignoring control-plane logs:** Application logs alone won't tell you who modified a Security Group, assumed an IAM role, or ran `kubectl exec`.
- **Validation:** Verify log delivery end-to-end in your SIEM, run automated tests ensuring secrets are masked, and confirm S3 Object Lock blocks deletion.

## Worked Example

A structured application security audit event emitted in JSON (with secrets excluded and correlation IDs preserved):

```json
{
  "timestamp": "2026-12-02T01:15:42.193Z",
  "event_type": "authz.denied",
  "request_id": "req_01JEC9X7A2K9",
  "actor": {
    "user_id": "usr_8412",
    "tenant_id": "ten_alpha",
    "auth_method": "oidc_fido2"
  },
  "source": {
    "ip": "203.0.113.45",
    "user_agent": "Mozilla/5.0"
  },
  "action": "invoice.read",
  "resource": {
    "type": "invoice",
    "id": "inv_99201",
    "owner_tenant_id": "ten_beta"
  },
  "outcome": "denied",
  "reason": "cross_tenant_access"
}
```
