---
slug: threat-modeling
number: 320
title: Threat Modeling
track: security-engineering
summary: >-
  Structured analysis of assets, data flows, trust boundaries, and STRIDE
  threats to prioritize mitigations and residual risk.
prerequisites: []
related:
  - attack-surface
  - trust-boundaries
  - defense-in-depth
quiz:
  beginner:
    - question: What is the primary goal of threat modeling?
      options:
        - >-
          To systematically identify what can go wrong in a system, how
          attackers could exploit it, and what controls reduce that risk
        - To replace all automated security testing in CI/CD
        - To generate compliance paperwork after a breach
        - To encrypt every database column with a single key
      answer: 0
      explanation: >-
        Threat modeling helps teams discover architectural weaknesses early by
        mapping assets, data flows, trust boundaries, and prioritized
        mitigations.
    - question: What does the "S" in STRIDE stand for?
      options:
        - Sandboxing
        - Spoofing
        - Serialization
        - Segmentation
      answer: 1
      explanation: >-
        STRIDE stands for Spoofing, Tampering, Repudiation, Information
        Disclosure, Denial of Service, and Elevation of Privilege.
    - question: When should a threat model be updated?
      options:
        - Only once before the company's initial launch
        - Only after a confirmed security incident
        - >-
          Continuously whenever architecture, dependencies, threat landscape, or
          business requirements change
        - Every five years during hardware refresh
      answer: 2
      explanation: >-
        Threat modeling is a continuous engineering activity; architectural or
        dependency changes introduce new entry points and trust boundaries.
  intermediate:
    - question: >-
        How should a security engineer prioritize threats identified during a
        STRIDE review?
      options:
        - Fix threats in alphabetical order by component name
        - >-
          Estimate likelihood (exposure, exploitability, privileges) and impact
          (CIA, privacy, regulatory, operational) using consistent scoring
        - Rely solely on raw CVSS scores without architectural context
        - Only mitigate Denial of Service threats first
      answer: 1
      explanation: >-
        Risk-based prioritization combines likelihood and business impact so
        engineering effort targets the scenarios that could cause severe harm to
        critical assets.
    - question: >-
        Which STRIDE category addresses an attacker performing sensitive actions
        without leaving verifiable evidence?
      options:
        - Spoofing
        - Tampering
        - Repudiation
        - Elevation of Privilege
      answer: 2
      explanation: >-
        Repudiation threats occur when users or attackers can deny performing
        an action because audit logging, signatures, or non-repudiation controls
        are missing.
    - question: How do you validate a threat model in production engineering?
      options:
        - Assume the architecture diagram matches production code
        - >-
          Verify implementation matches assumptions via code review, automated
          security checks, pentesting, attack-path analysis, and tabletop
          exercises
        - Lock the document in a read-only wiki folder
        - Disable alerts that fire on low-severity findings
      answer: 1
      explanation: >-
        A threat model is only accurate if verified against actual code, cloud
        configurations, and operational response through testing and reviews.
scenario:
  prompt: >
    Your team is launching a new payment-processing microservice on AWS EKS that
    accepts webhooks from a third-party PSP, stores transaction records in
    Amazon RDS, and calls an internal ledger service.

    Walk through how you would threat-model this service using STRIDE,
    prioritize risks, and validate the resulting controls.
  hints:
    - >-
      Start by mapping assets, entry points, data flows, and trust boundaries
      (internet -> ALB/Ingress -> EKS pod -> RDS / internal ledger).
    - >-
      Apply STRIDE to each boundary crossing, then explain how you score
      likelihood vs impact and verify controls in CI and runtime.
  answer: >
    1. **Scope & Data Flow:** Map external webhook ingress (ALB + Ingress),
    EKS application pods, IAM roles (IRSA/Pod Identity), RDS database, and
    internal ledger calls. Identify trust boundaries at the internet edge,
    pod-to-RDS, and pod-to-ledger.

    2. **STRIDE Analysis:**
       - *Spoofing:* Forged PSP webhooks -> verify HMAC signatures and timestamps.
       - *Tampering:* Modified payload or SQL injection -> TLS, parameterized queries, input validation.
       - *Repudiation:* Missing audit trail for ledger writes -> immutable structured audit logs with request IDs.
       - *Information Disclosure:* Over-privileged IAM role or unencrypted RDS -> least-privilege IRSA, KMS encryption, TLS.
       - *Denial of Service:* Webhook flood -> WAF, rate limiting, HPA/resource limits.
       - *Elevation of Privilege:* Compromised pod escaping or pivoting -> non-root PSS, NetworkPolicies, scoped RBAC.

    3. **Prioritize & Validate:** Rank by likelihood and financial/regulatory
    impact. Validate via PR security reviews, IaC/policy-as-code checks,
    container/dependency scans, webhook signature unit tests, and tabletop
    exercises. Track residual risk with explicit owners.
---

## Beginner

**Threat modeling** is a structured engineering process for identifying what can go wrong in a system, how an attacker might exploit it, and what controls reduce that risk before or after deployment. Rather than bolting on security tools at the end, threat modeling forces you to reason about **assets**, **data flows**, **entry points**, **trust boundaries**, and **security objectives** for every component.

```mermaid
flowchart LR
  Map["1. Map Assets & Boundaries"] --> Identify["2. Identify Threats (STRIDE)"]
  Identify --> Assess["3. Score Likelihood & Impact"]
  Assess --> Mitigate["4. Select Controls & Residual Risk"]
  Mitigate --> Validate["5. Validate in Code & Runtime"]
  Validate -. "Architecture changes" .-> Map
```

In interviews, a strong structure is:
1. **What are we building?** Diagram components, data flows, entry points, and trust boundaries.
2. **What can go wrong?** Apply **STRIDE** at every entry point and boundary:
   - **S**poofing: pretending to be another user or service.
   - **T**ampering: modifying data in transit or at rest.
   - **R**epudiation: denying an action occurred due to missing audit trails.
   - **I**nformation Disclosure: exposing sensitive data to unauthorized parties.
   - **D**enial of Service: exhausting availability or compute/storage quotas.
   - **E**levation of Privilege: gaining higher permissions than intended.
3. **What are we going to do about it?** Choose preventive, detective, and corrective controls.
4. **Did we do a good job?** Validate that implemented controls match the model.

## Intermediate

Threat modeling fails when treated as a one-time checkbox diagram that drifts from reality. Production threat modeling considers not only application code, but also **compromised dependencies**, **misconfigured cloud services**, **stolen credentials**, **insider threats**, and **failures in monitoring or recovery**.

### Risk Scoring & Prioritization

| Factor | Questions to Ask |
| --- | --- |
| **Likelihood** | How exposed is the entry point? What privileges are required? Is there a known exploit or active threat intelligence? How effective are existing controls? |
| **Impact** | What happens to confidentiality, integrity, availability, privacy, regulatory compliance, revenue, and operations? |
| **Control Selection** | Does the control address the root cause? Does it add defense in depth? What are the usability, latency, and cost trade-offs? |
| **Residual Risk** | What risk remains after controls? Who owns it, and what is the acceptance criteria? |

### Common Mistakes
- **Modeling only the happy path:** Attackers target error handlers, webhook callbacks, admin endpoints, and CI/CD pipelines.
- **Ignoring non-application surfaces:** Cloud IAM trust policies, S3 bucket policies, and third-party SaaS integrations are frequent breach paths.
- **Never validating assumptions:** An architecture diagram claiming "internal traffic uses mTLS" means nothing if a misconfigured Ingress or permissive `NetworkPolicy` bypasses it.

## Worked Example

For an application running on **AWS EKS**, a threat model maps the internet-facing Application Load Balancer, Ingress controller, application pods, RDS database, IAM roles, and external integrations:

```yaml
# Example threat model register entry tracked alongside the service repo
threat_id: TM-EKS-04
boundary: "EKS Application Pod -> AWS Secrets Manager / RDS"
stride_category: "Elevation of Privilege / Information Disclosure"
scenario: "Compromised pod reads IMDSv1 or uses overly broad IAM role to access other tenants' S3 buckets."
controls:
  preventive:
    - "Enforce IMDSv2 with hop limit 1 on EKS worker nodes"
    - "Use EKS Pod Identity / IRSA scoped to specific secret ARN and KMS key"
    - "Apply Kubernetes NetworkPolicy denying pod egress to 169.254.169.254/32"
  detective:
    - "Alert on CloudTrail GetSecretValue anomalies from unexpected pod/IP"
validation:
  - "Run kubectl auth can-i and AWS IAM Access Analyzer in CI"
  - "Test IMDSv1 block from a debug pod during staging verification"
residual_risk: "Low; accepted by Platform Security Lead"
```
