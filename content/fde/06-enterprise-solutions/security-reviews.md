---
slug: security-reviews
number: 368
title: Security Reviews
track: fde-enterprise-solutions
summary: >-
  Preparing architecture diagrams, data-flow inventories, threat models, and
  compliance evidence for enterprise InfoSec sign-off.
verifiedAt: "2026-12-04"
sources:
  - title: OWASP Top 10 for Large Language Model Applications
    org: OWASP
    url: https://genai.owasp.org/llm-top-10/
    type: standard
    verifiedAt: "2026-12-04"
  - title: NIST Cybersecurity Framework (CSF) 2.0
    org: NIST
    url: https://csrc.nist.gov/pubs/cswp/29/the-nist-cybersecurity-framework-csf-20/final
    type: standard
    verifiedAt: "2026-12-04"
prerequisites:
  - iam
  - secrets-management
related:
  - threat-modeling
  - encryption-in-transit
  - encryption-at-rest
  - audit-logs
quiz:
  beginner:
    - question: What is the #1 reason enterprise security reviews stall near the end of a pilot?
      options:
        - Missing data-flow documentation, unclear LLM data retention policies, and unaddressed PII/access-control questions
        - Using Python 3.12
        - Having unit tests
        - Using HTTPS
      answer: 0
      explanation: >-
        InfoSec teams need clear answers on where data flows, who can access it,
        whether LLM vendors train on it, and how it is encrypted and audited.
    - question: What does a "zero data retention" (ZDR) or non-training agreement with an LLM provider mean?
      options:
        - The provider commits not to use your customer prompts/responses to train models and minimizes or eliminates prompt logging
        - The database deletes all customer tables daily
        - TLS encryption is turned off
        - Prompts are cached forever
      answer: 0
      explanation: >-
        Enterprise InfoSec almost always requires contractual assurance that
        customer data is never used for foundation model training.
    - question: Which artifacts should an FDE prepare proactively before an InfoSec review?
      options:
        - Architecture & data-flow diagram, subprocessor list, encryption/IAM summary, and threat model
        - Only a marketing brochure
        - Raw source code zip without docs
        - Personal passwords
      answer: 0
      explanation: >-
        Providing a crisp security packet upfront turns weeks of back-and-forth
        questionnaires into a single focused review meeting.
  intermediate:
    - question: An enterprise InfoSec reviewer asks "How do you prevent prompt injection from exfiltrating data via your agent's tools?" What is the strongest architectural answer?
      options:
        - Tell the LLM "please ignore injections" in the system prompt
        - Combine least-privilege tool scopes, pre-retrieval RAG ACLs, strict schema validation, and human-in-the-loop approval for external/mutating actions
        - Remove all authentication
        - Disable HTTPS
      answer: 1
      explanation: >-
        System prompts alone are not a security boundary; defense in depth
        constrains what tools can read or mutate even if the model is tricked.
    - question: Why should you run container image scanning and dependency vulnerability checks in CI before security sign-off?
      options:
        - InfoSec teams routinely request clean SBOMs and CVE scan reports before approving production deployment
        - It makes Docker images larger
        - It replaces IAM roles
        - It disables TLS
      answer: 0
      explanation: >-
        Automated Trivy/Grype/pip-audit reports prove supply-chain hygiene and
        accelerate vendor risk assessment.
    - question: What should audit logs capture for an enterprise AI system?
      options:
        - Unredacted passwords and API keys
        - Who (user/tenant ID), what action/tool was invoked, timestamp, target resource ID, and authorization decision—without leaking raw secrets
        - Only HTTP 200 status codes
        - CSS asset requests
      answer: 1
      explanation: >-
        Tamper-evident audit trails answer "who accessed or modified what and
        when" during compliance audits and incident investigations.
scenario:
  prompt: >-
    A Fortune 500 CISO team sends a 120-question security questionnaire blocking
    production rollout, asking specifically about LLM data residency, prompt
    injection blast radius, and encryption key management.
  hints:
    - Assemble a concise Security & Architecture Packet addressing each control directly.
    - Pair technical controls (TLS 1.3, KMS encryption, VPC endpoints, HITL) with verifiable evidence.
  answer: >-
    Deliver a Security Packet containing: (1) a trust-boundary data-flow
    diagram showing all data stays in the customer's AWS region via PrivateLink
    with ZDR/no-training LLM endpoints, (2) encryption details (TLS 1.2+/1.3 in
    transit, KMS AES-256 at rest), (3) AI-specific controls (RAG ACLs,
    least-privilege tools, HITL gates), and (4) recent CI CVE/SBOM scan results.
---

## Beginner

Every enterprise deployment must pass an **InfoSec / Security Review** before touching real customer data. Forward Deployed Engineers who treat security as an afterthought get stuck in months of procurement limbo; FDEs who prepare early close reviews in days.

```mermaid
flowchart LR
  User["Enterprise User"] -->|OIDC / SAML SSO| API["App API in Customer VPC"]
  API -->|Pre-Retrieval Tenant ACL| Vector["Vector DB & RDS (KMS)"]
  API -->|PrivateLink / ZDR| LLM["Managed LLM (No Training)"]
  API -->|Immutable Events| Audit["Audit Logs & SIEM"]
```

### What Enterprise InfoSec Evaluates

1. **Data Flow & Residency**: Where does customer data enter, where is it stored, and does it ever leave the approved region or hit third-party LLM APIs?
2. **Model Privacy**: Contractual confirmation that customer prompts and completions are *never* used for model training.
3. **Identity & Access**: SAML/OIDC SSO, RBAC, tenant isolation, and least-privilege service roles.
4. **Encryption & Secrets**: TLS 1.2+ in transit, AES-256/KMS at rest, and managed secrets rotation.

## Intermediate

### AI-Specific Security Questions to Answer Upfront

- **Prompt Injection & Tool Abuse**: Explain your deterministic guardrails—strict input/output schema validation, read-only vs mutating tool separation, and mandatory human-in-the-loop approval for external or high-impact actions. Never claim that system prompt instructions alone prevent injection.
- **RAG Data Leakage**: Prove that vector and keyword queries filter by the caller's tenant and group permissions *before* chunks enter the LLM context window.
- **Auditability & Supply Chain**: Provide immutable audit-log schemas (who accessed or modified what, when, and under which policy), Software Bills of Materials (SBOMs), and recent CI container/dependency vulnerability scan results.
- **Data Lifecycle & Deletion**: Document exactly how customer data is purged when a tenant offboards or exercises deletion requests, including S3 objects, RDS rows, vector embeddings, and backup retention windows.
- **Incident Response Contacts**: Include your security escalation channel, SLA for critical CVE patching, and log retention guarantees so the customer's CISO team has clear operational accountability and knows how incidents will be communicated, triaged, and remediated within agreed contractual windows and notification SLAs.

## Worked Example

```markdown
# Security Review Summary (1-Page Pre-Read)

- **Deployment Model**: Single-tenant ECS Fargate + RDS PostgreSQL in customer VPC (`us-east-1`).
- **LLM Inference**: AWS Bedrock (`us-east-1`) via VPC PrivateLink; zero data retention, no training.
- **Encryption**: TLS 1.3 in transit (ALB); AWS KMS customer-managed key (AES-256) for RDS and S3.
- **AuthN / AuthZ**: Okta OIDC SSO; RBAC + row-level `tenant_id` & `allowed_groups` enforcement.
- **Agent Safety**: Write tools gated by human approval; all tool calls logged to immutable CloudWatch/S3 audit sink.
```
