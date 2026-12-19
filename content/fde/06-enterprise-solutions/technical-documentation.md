---
slug: technical-documentation
number: 370
title: Technical Documentation
track: fde-enterprise-solutions
summary: >-
  Writing ADRs, API references, deployment runbooks, and customer handoff
  guides that keep systems operable after deployment.
verifiedAt: "2026-12-04"
sources:
  - title: Google SRE — Managing Incidents & Runbooks
    org: Google SRE
    url: https://sre.google/sre-book/managing-incidents/
    type: engineering-guide
    verifiedAt: "2026-12-04"
  - title: FastAPI — OpenAPI & Automatic Documentation
    org: FastAPI
    url: https://fastapi.tiangolo.com/features/
    type: official-doc
    verifiedAt: "2026-12-04"
prerequisites:
  - solution-architecture
  - monitoring
related:
  - requirements-engineering
  - on-call
  - postmortems
quiz:
  beginner:
    - question: What is the primary purpose of an operational runbook?
      options:
        - Giving on-call engineers step-by-step diagnosis and recovery actions for common alerts and failures
        - Replacing unit tests
        - Marketing the product to executives
        - Storing plaintext database passwords
      answer: 0
      explanation: >-
        Runbooks turn tribal knowledge into repeatable, low-stress incident
        response steps during production outages.
    - question: Why should API documentation be generated from code/schemas (e.g., FastAPI OpenAPI) wherever possible?
      options:
        - Hand-written API docs drift out of sync with actual endpoints and Pydantic schemas
        - OpenAPI disables authentication
        - Generated docs require no examples
        - Code-first docs are slower to read
      answer: 0
      explanation: >-
        Deriving OpenAPI specs directly from typed routes and Pydantic models
        keeps endpoint contracts accurate automatically.
    - question: Who is the primary audience for a customer handoff guide?
      options:
        - The customer's platform, SRE, and support engineers who will operate and troubleshoot the system after the FDE engagement
        - External competitors
        - Search engine crawlers
        - Only the original author
      answer: 0
      explanation: >-
        Clear handoff docs empower the customer's team to deploy updates, rotate
        secrets, and debug alerts independently.
  intermediate:
    - question: What four sections make an Architecture Decision Record (ADR) genuinely useful 6 months later?
      options:
        - Title, Context (constraints/problem), Decision (what was chosen), and Consequences/Trade-offs
        - Author bio, favorite IDE, date, and font size
        - Full Git commit diff
        - Only the winning diagram
      answer: 0
      explanation: >-
        Capturing context and rejected alternatives prevents future teams from
        accidentally undoing a deliberate constraint-driven decision.
    - question: How do you prevent documentation from rotting as the system evolves?
      options:
        - Store docs in a separate unversioned Word file on someone's laptop
        - Keep Markdown docs/ADRs/runbooks in the same Git repository as the code and require doc updates in PR checklists
        - Write docs only once at project kickoff
        - Delete old docs without replacement
      answer: 1
      explanation: >-
        Docs-as-code in the repo ensures architecture, env vars, and runbooks
        are reviewed alongside the code changes that affect them.
    - question: What should a production deployment & rollback checklist always include?
      options:
        - Exact migration order, health-check verification URLs, feature-flag toggles, and concrete rollback commands
        - Only "git push"
        - A list of team birthdays
        - Unverified third-party blog links
      answer: 0
      explanation: >-
        Explicit pre-flight checks, verification steps, and rollback commands
        make releases safe even under pressure.
scenario:
  prompt: >-
    Your 90-day FDE engagement ends next Friday, and the customer's internal
    platform team will take over on-call for the RAG + FastAPI service—but all
    knowledge of env vars, vector re-indexing, and alert triage currently lives
    in your head.
  hints:
    - Think about the exact operational tasks the customer team will perform in their first 30 days.
    - Organize docs-as-code in the repo (README, ADRs, Runbooks, Handoff Checklist).
  answer: >-
    Create a `docs/` folder in the repository containing: (1) a setup &
    environment variable reference, (2) 3–5 ADRs explaining key choices, (3)
    alert-linked runbooks (e.g., LLM 429 spike, vector index stale, RDS pool
    exhaustion) with exact commands, and (4) a live walkthrough session where the
    customer team executes a staging deploy and rollback using the docs.
---

## Beginner

A system is not "production-ready" when the code works on your laptop—it is production-ready when another engineer can deploy, monitor, and recover it at 2 AM without calling you. **Technical Documentation** is how Forward Deployed Engineers make their work durable and transferable to customer teams.

### The 4 Essential FDE Documents

1. **Repository `README.md`**: Quickstart setup, architecture overview, required environment variables, and local test/eval commands.
2. **Architecture Decision Records (ADRs)**: Why key technical choices, vendor selections, and trade-offs were made under customer constraints.
3. **API Reference**: Auto-generated OpenAPI/Swagger specs derived directly from FastAPI routes and Pydantic schemas.
4. **Operational Runbooks**: Symptom -> Diagnosis -> Mitigation -> Escalation steps for every production alert and external dependency outage.

## Intermediate

### Docs-as-Code Best Practices

- **Live in Git**: Keep Markdown docs, ADRs, and runbooks alongside the codebase so pull requests update documentation whenever config keys, migrations, or endpoints change.
- **Actionable Runbooks**: Every CloudWatch or PagerDuty alert should link directly to a runbook section with copy-pasteable `aws` or `kubectl` diagnostic commands, expected healthy outputs, and safe rollback steps.
- **Capture Context in ADRs**: Record Title, Context, Decision, and Consequences/Alternatives Rejected so future engineers do not accidentally undo a deliberate constraint-driven choice six months later.
- **Test Your Handoff Docs**: Have a customer platform engineer follow the deployment, secret-rotation, and rollback guide from scratch before sign-off; every question they ask reveals a missing line in the documentation.
- **Include Architecture Diagrams**: Maintain up-to-date Mermaid or PNG system diagrams showing VPC boundaries, data stores, IAM trust boundaries, and external integrations so new on-call engineers build accurate mental models in minutes during high-severity incidents without hunting through Terraform modules or deployment scripts. Clear documentation turns a one-off project into a durable, maintainable customer asset.

## Worked Example

```markdown
# Runbook: High LLM 429 Rate-Limit Errors

## Alert Trigger
`llm_rate_limit_errors_total > 20` over 5 minutes.

## Impact
Background document ingestion slows; interactive chat may fall back to secondary model.

## Diagnosis
1. Check CloudWatch dashboard `FDE-Prod-LLM` for `tenant_id` spike.
2. Inspect SQS `ingestion-dlq` depth.

## Mitigation
1. Temporarily lower worker concurrency via `WORKER_MAX_CONCURRENCY=4` in ECS task env.
2. Verify interactive chat fallback route is healthy (`GET /health/llm`).
```
