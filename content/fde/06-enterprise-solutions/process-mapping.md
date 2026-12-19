---
slug: process-mapping
number: 363
title: Process Mapping
track: fde-enterprise-solutions
summary: >-
  Visualizing current-state and future-state enterprise workflows, handoffs,
  bottlenecks, and automation boundaries.
verifiedAt: "2026-12-04"
sources:
  - title: AWS Well-Architected — Operational Excellence
    org: AWS
    url: https://docs.aws.amazon.com/wellarchitected/latest/operational-excellence-pillar/welcome.html
    type: official-doc
    verifiedAt: "2026-12-04"
  - title: Martin Fowler — Event-Driven & Workflow Patterns
    org: Martin Fowler
    url: https://martinfowler.com/articles/201701-event-driven.html
    type: engineering-guide
    verifiedAt: "2026-12-04"
prerequisites:
  - customer-discovery
related:
  - requirements-engineering
  - solution-architecture
  - human-in-the-loop
quiz:
  beginner:
    - question: Why do FDEs map the "As-Is" (current-state) process before designing the "To-Be" (future-state) AI system?
      options:
        - To identify hidden manual workarounds, approval gates, and data handoffs that automation must preserve or redesign
        - To delay coding
        - Because Mermaid diagrams require two graphs
        - To avoid talking to end users
      answer: 0
      explanation: >-
        Automating a broken or misunderstood process just produces faster
        errors; mapping the As-Is flow exposes bottlenecks and exception paths.
    - question: What does a swimlane diagram highlight that a simple linear flowchart misses?
      options:
        - Exact SQL column types
        - Ownership boundaries and handoffs across teams, roles, and external systems
        - CPU clock speed
        - Unit test coverage
      answer: 1
      explanation: >-
        Swimlanes show which role or system owns each step, making cross-team
        handoff delays and approval bottlenecks obvious.
    - question: What should happen at high-risk decision points in a future-state AI process map?
      options:
        - Remove all logging
        - Insert an explicit confidence threshold or human-in-the-loop approval gate
        - Retry infinitely
        - Skip validation
      answer: 1
      explanation: >-
        Marking human-review gates and fallback paths on the process map aligns
        compliance and operations teams before implementation.
  intermediate:
    - question: In an As-Is workflow, analysts spend 60% of their time copying data between three legacy portals. What does this indicate?
      options:
        - The main bottleneck is integration and data plumbing, not LLM reasoning—solve system integration first
        - They need a more creative system prompt
        - They should switch from Python to C++
        - Caching is the only issue
      answer: 0
      explanation: >-
        Process mapping often reveals that deterministic API/ETL integration
        delivers more ROI than complex AI orchestration.
    - question: Why is annotating each process step with cycle time, error rate, and volume valuable?
      options:
        - It pinpoints the highest-leverage steps to automate first and establishes a baseline for post-launch ROI
        - It is required by HTTP/1.1
        - It replaces load testing
        - It eliminates the need for monitoring
      answer: 0
      explanation: >-
        Quantified step metrics let you target the biggest time/error sink and
        prove before-vs-after improvement.
    - question: How should exception paths (e.g., low-confidence OCR, missing PO number) appear in a To-Be process map?
      options:
        - Ignored until production
        - Routed explicitly to a dead-letter or human triage queue with SLA ownership
        - Silently dropped
        - Retried every 10 ms forever
      answer: 1
      explanation: >-
        Every enterprise workflow has exceptions; explicitly routing them to a
        human triage queue keeps automation safe and auditable.
scenario:
  prompt: >-
    A logistics client wants an AI agent to "auto-approve customs declarations,"
    but during discovery you learn 15% of shipments lack complete HS codes and
    errors trigger heavy customs fines.
  hints:
    - Map the To-Be flow with confidence/completeness gates.
    - Separate straight-through processing from human exception handling.
  answer: >-
    Design a To-Be process map with two paths: shipments with complete,
    high-confidence classifications proceed to automated draft/filing, while
    incomplete or low-confidence shipments route to a human-in-the-loop review
    queue with pre-populated suggestions and audit logging.
---

## Beginner

**Process Mapping** visualizes how work actually flows across people, documents, and software systems—from initial trigger to final business outcome. For a Forward Deployed Engineer, it is the essential bridge between customer discovery interviews and technical architecture. Without a shared map, engineering teams often automate the wrong step or miss critical manual compliance checks.

### As-Is vs To-Be Mapping

- **As-Is Map**: Captures today's reality, including manual spreadsheets, email approvals, copy-paste steps, shadow tools, and wait times between departments. Walk through real tickets with operators so undocumented edge cases appear on the map.
- **To-Be Map**: Shows the redesigned workflow with automated steps, AI inference, confidence thresholds, exception queues, and human-in-the-loop checkpoints that preserve auditability and operational control.

## Intermediate

### Quantifying Bottlenecks & Automation Boundaries

Annotate every box in your map with three operational numbers: **Volume/day**, **Touch time**, and **Error/rework rate**. Steps with high volume and deterministic rules (such as schema validation or ERP lookups) are prime candidates for standard code; steps requiring unstructured text synthesis suit LLMs; steps with high financial or regulatory blast radius require human approval gates.

### Designing Safe Exception Paths

Never draw only the happy path. Explicitly map what happens when a PDF is unreadable, a confidence score falls below threshold, or an upstream API is down:

- **Swimlane Ownership**: Clearly mark which team or system owns each handoff and exception queue so no stalled task falls between departments.
- **SLA & Dead-Letter Routing**: Route low-confidence or malformed items to a human triage queue with pre-filled context, clear SLA timers, and audit logging rather than dropping them silently or retrying indefinitely. Validate the completed To-Be map with both frontline operators and compliance leads before writing production code so edge cases and approval rules are caught on paper first before any engineering sprint begins.

## Worked Example

```mermaid
flowchart LR
  In[Incoming Claim PDF] --> Extract[LLM Structured Extraction]
  Extract --> Check{Confidence >= 0.92 AND Amount <= 5000?}
  Check -- Yes --> Auto[Create ERP Draft + Notify]
  Check -- No --> Human[Route to Adjuster Review Queue]
  Human --> Approve[Adjuster Approves / Edits]
  Approve --> Auto
```
