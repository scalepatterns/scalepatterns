---
slug: solution-architecture
number: 364
title: Solution Architecture
track: fde-enterprise-solutions
summary: >-
  Translating business constraints, compliance rules, and existing enterprise IT
  landscapes into cohesive technical architectures.
verifiedAt: "2026-12-04"
sources:
  - title: AWS Well-Architected Framework — Reliability & Security Pillars
    org: AWS
    url: https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html
    type: official-doc
    verifiedAt: "2026-12-04"
  - title: Google Cloud Architecture Framework
    org: Google Cloud
    url: https://cloud.google.com/architecture/framework
    type: official-doc
    verifiedAt: "2026-12-04"
prerequisites:
  - requirements-engineering
  - aws-cloud-foundations
related:
  - system-design-fundamentals
  - enterprise-integrations
  - security-reviews
quiz:
  beginner:
    - question: What is the primary role of Solution Architecture in an enterprise engagement?
      options:
        - Writing every CSS rule by hand
        - Selecting and connecting components (compute, data, AI, auth, integrations) that satisfy both business goals and enterprise constraints
        - Replacing the customer's entire IT department
        - Avoiding trade-off discussions
      answer: 1
      explanation: >-
        Solution architecture aligns technical choices with customer budgets,
        existing identity/network standards, compliance, and operational capacity.
    - question: Why should a Solution Architecture diagram explicitly show trust boundaries and data flows?
      options:
        - To help InfoSec and engineering teams verify where auth, encryption, and PII controls are enforced
        - Because Mermaid requires colors
        - To hide external dependencies
        - To increase latency
      answer: 0
      explanation: >-
        Clear data-flow and trust-boundary diagrams accelerate security reviews
        and surface integration risks early.
    - question: What is an Architecture Decision Record (ADR)?
      options:
        - A short document capturing the context, options considered, decision made, and trade-offs accepted
        - A database backup file
        - A Kubernetes pod spec
        - A billing invoice
      answer: 0
      explanation: >-
        ADRs preserve the "why" behind architectural choices so future engineers
        and customer teams understand constraints and trade-offs.
  intermediate:
    - question: A customer's internal team only knows PostgreSQL and AWS ECS, while your prototype used a niche graph database. What should the Solution Architecture favor?
      options:
        - Force the niche graph database anyway
        - Evaluate whether PostgreSQL (with pgvector/recursive CTEs) meets requirements to minimize operational burden for customer handoff
        - Deploy both without telling the customer
        - Rewrite the backend in Rust
      answer: 1
      explanation: >-
        Boring, familiar technology that the customer's SRE/platform team can
        operate after handoff usually beats marginal theoretical gains.
    - question: How should you decouple slow LLM/document processing from synchronous customer API calls?
      options:
        - Increase HTTP gateway timeout to 10 minutes
        - Accept the job with 202 Accepted, enqueue it (SQS/Redis), process asynchronously, and notify via webhook or polling/SSE
        - Run everything inside the database trigger
        - Drop requests over 2 seconds
      answer: 1
      explanation: >-
        Asynchronous job queues protect API threads, enable retries/DLQs, and
        keep user-facing responses snappy.
    - question: What makes a "Buy vs Build" decision smart in enterprise solution architecture?
      options:
        - Always build everything from scratch
        - Build only the differentiating domain logic; reuse managed services (RDS, Cognito/Okta, S3, CloudWatch) for undifferentiated heavy lifting
        - Always buy 10 different SaaS tools
        - Never use open-source libraries
      answer: 1
      explanation: >-
        Leveraging managed cloud and identity primitives lets FDEs deliver
        production-ready customer value in weeks instead of months.
scenario:
  prompt: >-
    A healthcare enterprise wants your document-extraction platform deployed in
    their AWS account. They require Okta SAML SSO, zero internet egress from
    compute nodes, and handoff to their 3-person ops team after 90 days.
  hints:
    - Consider managed AWS services, VPC endpoints, and OIDC/SAML integration.
    - Consider operational simplicity for the 3-person ops team.
  answer: >-
    Propose a VPC-isolated ECS Fargate + RDS PostgreSQL (with pgvector) + S3
    architecture using AWS PrivateLink/VPC endpoints (for S3, Secrets Manager,
    and Bedrock) so no traffic leaves the private network, integrate Okta via
    OIDC/SAML at the ALB/API layer, and ship Terraform + runbooks for simple
    handoff.
---

## Beginner

**Solution Architecture** is the blueprint that connects customer business requirements to concrete, operable technology choices. Unlike abstract greenfield design, enterprise solution architecture always operates inside real-world constraints: existing identity providers (Okta, Entra ID), cloud standards (AWS, Azure, GCP), compliance boundaries, and the customer team's operational skills.

### Key Views in a Solution Blueprint

1. **Context & Integration View**: External systems (CRM, ERP, identity provider, LLM endpoint) and their protocols, rate limits, and ownership boundaries.
2. **Container / Component View**: APIs, async workers, databases, caches, and message queues, showing how data flows between synchronous and background paths.
3. **Network & Security View**: VPCs, private subnets, TLS termination, IAM roles, secret stores, and regional data-residency boundaries.

## Intermediate

### Principles for FDE Solution Design

- **Design for Handoff**: Choose managed services (RDS, ECS, CloudWatch) and standard patterns over bespoke infrastructure the customer's platform team cannot maintain after the 90-day engagement. Every extra moving part increases on-call burden after handoff.
- **Separate Sync from Async**: Keep user-facing APIs fast (`< 500 ms`); push multi-document ingestion, embeddings generation, and long agent runs to durable queues (SQS/Redis) with Dead Letter Queues (DLQs) and idempotent retries so transient upstream failures never lose customer work.
- **Buy vs Build Discipline**: Build only the differentiating domain and workflow logic; reuse managed cloud, identity (OIDC/SAML), and observability primitives for undifferentiated heavy lifting so your team ships reliable production systems within weeks.
- **Record Trade-Offs (ADRs)**: Document *why* you chose `pgvector` over a standalone vector DB, or Bedrock over a public API, so security reviewers and future maintainers understand the exact constraints, cost implications, operational trade-offs, security boundaries, and alternatives considered before production deployment. Always pair the architecture blueprint with an explicit responsibility matrix (RACI) so both your team and the customer know who owns infrastructure, secrets rotation, and incident response.

## Worked Example

```mermaid
flowchart TB
  User[Enterprise User] -->|Okta OIDC / HTTPS| ALB[Internal ALB]
  ALB --> API[FastAPI Service - ECS Private Subnet]
  API --> RDS[(RDS PostgreSQL + pgvector)]
  API --> Queue[SQS Ingestion Queue]
  Queue --> Worker[Async Worker - ECS]
  Worker -->|VPC Endpoint| S3[(S3 Encrypted Bucket)]
  Worker -->|PrivateLink| LLM[In-Region Managed LLM]
```
