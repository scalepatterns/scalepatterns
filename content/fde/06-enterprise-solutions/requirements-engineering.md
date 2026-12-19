---
slug: requirements-engineering
number: 362
title: Requirements Engineering
track: fde-enterprise-solutions
summary: >-
  Eliciting, specifying, and validating functional and non-functional
  requirements with clear acceptance criteria and traceability.
verifiedAt: "2026-12-04"
sources:
  - title: NIST SP 800-160 Vol. 1 — Systems Security Engineering (Requirements)
    org: NIST
    url: https://csrc.nist.gov/publications/detail/sp/800-160/vol-1-rev-1/final
    type: standard
    verifiedAt: "2026-12-04"
  - title: Google SRE — Service Level Objectives
    org: Google SRE
    url: https://sre.google/sre-book/service-level-objectives/
    type: engineering-guide
    verifiedAt: "2026-12-04"
prerequisites:
  - customer-discovery
related:
  - process-mapping
  - solution-architecture
  - technical-documentation
quiz:
  beginner:
    - question: What is the difference between functional and non-functional requirements (NFRs)?
      options:
        - Functional requirements describe what the system must do; NFRs specify how well it must perform (latency, availability, security, compliance)
        - NFRs are optional nice-to-haves
        - Functional requirements only apply to UI colors
        - NFRs are only written after launch
      answer: 0
      explanation: >-
        Functional requirements define features and behaviors, while NFRs
        govern quality attributes such as p95 latency, uptime, data residency,
        and auditability.
    - question: Why must every requirement have testable acceptance criteria?
      options:
        - So engineering and the customer agree objectively on when a feature is complete
        - To make documents longer
        - To avoid writing automated tests
        - Because JSON requires boolean fields
      answer: 0
      explanation: >-
        Measurable acceptance criteria prevent ambiguity ("make search fast" vs
        "p95 search latency <= 500 ms at 50 RPS").
    - question: Which requirement is an example of a Non-Functional Requirement?
      options:
        - Export invoices as CSV
        - All customer PII must remain within the eu-central-1 AWS region and be encrypted at rest
        - Support filtering tickets by status
        - Send a Slack notification on escalation
      answer: 1
      explanation: >-
        Data residency and encryption at rest constrain how the system operates
        across all features rather than describing a single user action.
  intermediate:
    - question: Why do enterprise AI deployments most often stall at go-live despite a working prototype?
      options:
        - Missing non-functional requirements discovered late (SSO/SAML, audit logging, data retention, VPC peering, InfoSec sign-off)
        - Python runs too slowly
        - Git branches had merge conflicts
        - CSS frameworks changed
      answer: 0
      explanation: >-
        Surfacing security, compliance, latency, and integration NFRs during
        requirements engineering prevents late-stage architecture rewrites.
    - question: How should an FDE handle conflicting requirements from two stakeholder teams?
      options:
        - Implement both silently in separate branches
        - Document the trade-off (cost, timeline, risk) and facilitate an explicit prioritization decision with the project sponsor
        - Pick the easiest one without telling anyone
        - Delay the project indefinitely
      answer: 1
      explanation: >-
        Making trade-offs visible with concrete cost/timeline impacts enables
        timely sponsor alignment.
    - question: What does MoSCoW prioritization stand for?
      options:
        - Must-have, Should-have, Could-have, Won't-have (this release)
        - Model, Schema, Code, Workflow
        - Monitor, Scale, Cache, Write
        - Manual, Semi-auto, Cloud, Web
      answer: 0
      explanation: >-
        MoSCoW separates non-negotiable launch blockers from deferrable
        enhancements to protect delivery dates.
scenario:
  prompt: >-
    Two weeks before launch, a bank's compliance team blocks deployment because
    prompts and LLM responses are not logged for 7-year audit retention and data
    crosses into a US region.
  hints:
    - Those are non-functional requirements (compliance, auditability, data residency).
    - Think about how to capture them early and revise the architecture cleanly.
  answer: >-
    Establish an NFR checklist during requirements engineering covering data
    residency, retention, encryption, and SSO; for the immediate blocker, route
    LLM calls to an in-region endpoint (e.g., EU Bedrock/Vertex), add an
    immutable audit log sink with 7-year S3 Object Lock retention, and update
    acceptance criteria before re-submitting for sign-off.
---

## Beginner

**Requirements Engineering** turns qualitative customer discovery notes into precise, testable engineering specifications. For Forward Deployed Engineers, missing a single compliance or latency requirement can delay an enterprise launch by months.

### Functional vs Non-Functional Requirements

- **Functional Requirements**: What the system does (e.g., "Ingest PDF contracts from SharePoint and extract renewal dates into Salesforce").
- **Non-Functional Requirements (NFRs)**: How the system must behave under real-world constraints:
  - **Performance**: p95 latency <= 1.5 s, throughput >= 50 RPS, and bounded token cost per request.
  - **Availability & DR**: 99.9% uptime, RPO <= 1 hour, RTO <= 4 hours, and graceful fallback when external APIs degrade.
  - **Security & Compliance**: SAML SSO, RBAC, immutable SOC 2 audit logs, encryption in transit/at rest, and regional data residency.

## Intermediate

### Writing High-Signal Specifications

1. **Quantify Everything**: Replace vague adjectives like "fast" or "accurate" with testable thresholds such as `p95 <= 800 ms` and `extraction F1 >= 0.94 on n=200 golden docs`.
2. **Prioritize with MoSCoW**: Clearly label **Must-Have** (launch blockers), **Should-Have**, **Could-Have**, and **Won't-Have** (explicitly deferred) so scope stays protected during 90-day delivery.
3. **Surface NFRs Early**: Walk through identity (SSO/SCIM), network isolation (VPC/PrivateLink), retention, and audit logging in week one—discovering these two weeks before launch forces expensive re-architecture.
4. **Traceability & Sign-Off**: Link every requirement ID (`REQ-01`, `NFR-SEC-01`) to its architecture component, automated test or eval case, and customer stakeholder sign-off criterion. This gives both engineering and customer sponsors a clear, auditable checklist at launch.
5. **Manage Change Control**: When stakeholders request new capabilities mid-sprint, document the timeline, resource, and cost impact explicitly before swapping scope, and confirm which lower-priority items move out of the current milestone so delivery dates remain predictable and transparent.

## Worked Example

```yaml
requirement_id: NFR-SEC-01
category: Security & Data Residency
statement: All customer documents and LLM inference payloads must stay within eu-west-1.
acceptance_criteria:
  - S3 bucket, RDS instance, and ECS tasks provisioned in eu-west-1 only.
  - Bedrock/Vertex inference endpoint pinned to EU region with zero data retention.
  - Automated CI check fails if any Terraform resource specifies a non-EU region.
priority: Must-Have
```
