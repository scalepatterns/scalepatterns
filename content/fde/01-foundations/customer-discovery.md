---
slug: customer-discovery
number: 353
title: Customer Discovery
track: fde-foundations
summary: >-
  Structured stakeholder interviews, workflow shadowing, pain-point
  quantification, and translating ambiguous business problems into technical scope.
verifiedAt: "2026-12-04"
sources:
  - title: Working Backwards and Customer Obsession Principles
    org: AWS
    url: https://aws.amazon.com/executive-insights/content/how-amazon-defines-and-operationalizes-a-day-1-culture/
    type: engineering-guide
    verifiedAt: "2026-12-04"
  - title: Google SRE — Understanding User Happiness and SLIs
    org: Google SRE
    url: https://sre.google/sre-book/service-level-objectives/
    type: engineering-guide
    verifiedAt: "2026-12-04"
prerequisites: []
related:
  - requirements-engineering
  - process-mapping
  - roi-measurement
quiz:
  beginner:
    - question: What is the primary goal of customer discovery for a Forward Deployed Engineer?
      options:
        - Pitching the largest possible AI architecture on day one
        - Understanding the customer's actual workflow, bottlenecks, and measurable success criteria before building
        - Writing production Terraform before talking to users
        - Replacing all existing customer software immediately
      answer: 1
      explanation: >-
        Discovery uncovers the real operational bottleneck, constraints, and
        target outcomes so engineering effort solves the highest-value problem.
    - question: Why should you shadow end users doing their daily work rather than relying only on executive summaries?
      options:
        - Executives never know the company budget
        - Frontline operators reveal undocumented workarounds, edge cases, and data quality issues
        - Shadowing eliminates the need for security reviews
        - End users write the API documentation
      answer: 1
      explanation: >-
        Actual workflows often differ from documented SOPs; observing operators
        exposes copy-paste steps, shadow spreadsheets, and exception paths.
    - question: Which question best uncovers quantifiable pain during a discovery call?
      options:
        - Would you like an AI chatbot?
        - How many hours per week does this manual step take, and what happens when it is delayed?
        - Which vector database brand do you prefer?
        - Can we deploy to production tomorrow?
      answer: 1
      explanation: >-
        Quantifying frequency, time cost, error rate, and downstream impact
        anchors both technical design and ROI measurement.
  intermediate:
    - question: A stakeholder asks for "an autonomous agent to handle all support tickets." What should an FDE do first?
      options:
        - Deploy an unconstrained agent with write access to billing immediately
        - Segment ticket volume by category, risk, and frequency to identify high-volume, low-risk workflows for phase one
        - Refuse the project as impossible
        - Fine-tune a custom 70B model before inspecting the tickets
      answer: 1
      explanation: >-
        Decomposing the request by volume, complexity, and blast radius lets you
        deliver reliable value quickly while bounding risk.
    - question: What belongs in a concise Business Requirements Document (BRD) after discovery?
      options:
        - Only raw interview transcripts
        - Problem statement, baseline metrics, in-scope vs out-of-scope workflows, constraints, and acceptance criteria
        - Database index definitions and Dockerfiles
        - Employee salary bands
      answer: 1
      explanation: >-
        A BRD aligns business sponsors and engineers on what will be built, what
        is explicitly excluded, and how success will be measured.
    - question: Why is documenting "Out of Scope" items critical in early discovery?
      options:
        - It prevents scope creep and protects the timeline for the first production milestone
        - It allows engineers to skip testing
        - It removes the need for customer demos
        - It hides technical debt from stakeholders
      answer: 0
      explanation: >-
        Explicitly agreeing on out-of-scope items prevents mid-sprint
        expectation drift and keeps the 90-day delivery focused.
scenario:
  prompt: >-
    An enterprise operations VP asks your team to "build an AI copilot for our
    procurement team" within 30 days, but has not specified which systems or
    decisions are involved.
  hints:
    - Think about how to move from a vague solution ("AI copilot") to concrete workflow steps.
    - Consider what baseline metrics and constraints you need before writing code.
  answer: >-
    Conduct 3–5 structured discovery interviews and shadow procurement analysts
    to map the end-to-end process, sample real documents/tickets, quantify time
    spent per step, identify system integrations and compliance constraints, and
    align on a scoped BRD targeting one high-ROI workflow for phase one.
---

## Beginner

Forward Deployed Engineers sit at the intersection of engineering and customer outcomes. Unlike pure internal platform teams, an FDE often starts with an ambiguous business request ("automate our onboarding" or "add AI to our ops team"). **Customer Discovery** is the structured discipline of uncovering the real problem before writing code.

### Core Discovery Principles

- **Focus on the problem, not the buzzword**: Customers often ask for a specific technology ("we need an agent"). Dig beneath the request to find the underlying bottleneck (slow triage, manual data entry, inconsistent policy checks).
- **Talk to both sponsors and operators**: Executives define strategic priority and ROI; frontline operators know the messy spreadsheets, exception cases, and tribal knowledge.
- **Inspect real artifacts**: Ask to see 10–20 real examples of inputs (PDFs, emails, tickets, CSVs) and desired outputs early. Edge cases hide in real data.

## Intermediate

### Structured Discovery Framework

1. **Current-State Workflow**: Walk through the process step-by-step from trigger to completion. Where do handoffs fail?
2. **Volume & Frequency**: How many times per day/week does this happen? What is the peak load?
3. **Cost & Error Impact**: How many person-hours are spent, and what is the cost of a mistake (SLA breach, compliance fine, lost deal)?
4. **Systems & Constraints**: Where does the source data live (ERP, CRM, S3, email)? What are the latency, PII, and approval requirements?
5. **Definition of Done**: What measurable threshold makes phase one a clear win?

### Translating Discovery into a BRD

| Section | Purpose | Example |
| :--- | :--- | :--- |
| **Problem & Baseline** | Quantify current pain | 400 invoices/day, 12 min manual review each, 6% error rate |
| **Target Outcome (KPIs)** | Define measurable success | Cut review time by 60% while keeping accuracy >= 98% |
| **In-Scope / Out-of-Scope** | Prevent scope creep | In: PDF extraction + ERP draft; Out: auto-payment execution |
| **Constraints** | Capture NFRs early | PII stays in VPC; human approval required above \$10k |

## Worked Example

```markdown
# Business Requirements Document (Excerpt): Invoice Triage Assistant

## 1. Problem Statement
AP analysts manually extract 14 fields from ~400 vendor PDFs/day and re-key them
into NetSuite, averaging 12 minutes per invoice with a 6% keying error rate.

## 2. Success Metrics
- Reduce median analyst review time from 12 min to <= 4 min.
- Achieve >= 97% field-level extraction accuracy on golden test set (n=100).

## 3. Scope
- **In Scope**: PDF ingestion, structured JSON extraction, confidence scoring,
  human-in-the-loop review queue, NetSuite draft creation.
- **Out of Scope**: Autonomous payment approval or ERP schema changes.

## 4. Constraints
- No customer PII leaves the AWS us-east-1 VPC.
- Invoices > $10,000 require mandatory supervisor sign-off.
```
