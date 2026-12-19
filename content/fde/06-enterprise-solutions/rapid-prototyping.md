---
slug: rapid-prototyping
number: 366
title: Rapid Prototyping
track: fde-enterprise-solutions
summary: >-
  Building high-signal vertical slices in days to de-risk technical assumptions
  and validate customer value early.
verifiedAt: "2026-12-04"
sources:
  - title: Anthropic — Developing Effective AI Workflows & Rapid Iteration
    org: Anthropic
    url: https://docs.anthropic.com/en/docs/build-with-claude/develop-with-claude
    type: engineering-guide
    verifiedAt: "2026-12-04"
  - title: FastAPI — Features & Rapid API Development
    org: FastAPI
    url: https://fastapi.tiangolo.com/features/
    type: official-doc
    verifiedAt: "2026-12-04"
prerequisites:
  - customer-discovery
  - fastapi
related:
  - solution-architecture
  - customer-demos
  - agent-evals
quiz:
  beginner:
    - question: What is a "vertical slice" in rapid prototyping?
      options:
        - Building only the database schema first
        - An end-to-end working path (input -> processing -> output) on real sample data for one core use case
        - A static slide deck with no code
        - Writing a 50-page specification before running any code
      answer: 1
      explanation: >-
        A vertical slice proves real feasibility end-to-end on actual customer
        data in days rather than building horizontal layers in isolation.
    - question: Why should you test a prototype on messy real customer data instead of clean synthetic examples?
      options:
        - Real data exposes OCR noise, missing fields, formatting quirks, and edge cases immediately
        - Synthetic data is illegal
        - Real data requires no parsing
        - Clean data makes prompts slower
      answer: 0
      explanation: >-
        Customer PDFs, emails, and spreadsheets always contain surprises that
        break assumptions formed on toy examples.
    - question: What is the biggest risk of shipping a prototype directly to production without hardening?
      options:
        - Prototypes often lack auth, rate limits, error handling, tests, and observability
        - Prototypes are always too fast
        - Prototypes use too many unit tests
        - Prototypes have too much documentation
      answer: 0
      explanation: >-
        Rapid prototypes are meant to validate value and de-risk unknowns; they
        must be hardened (or rebuilt cleanly) before production traffic.
  intermediate:
    - question: Which assumption should an FDE de-risk FIRST during a 5-day prototype sprint?
      options:
        - Footer font styling
        - The riskiest technical unknown (e.g., whether an LLM + RAG can extract accurate fields from the customer's scanned PDFs)
        - Multi-region active-active failover
        - Custom Kubernetes operators
      answer: 1
      explanation: >-
        Tackling the highest-uncertainty assumption first prevents spending
        weeks on scaffolding for an approach that fails on real data.
    - question: How do you keep rapid prototypes easy to evolve into production code?
      options:
        - Put all logic in a single 2,000-line notebook cell
        - Use clean module boundaries (Pydantic schemas, thin API routes, small eval script) even in week one
        - Avoid version control
        - Hardcode API keys in source files
      answer: 1
      explanation: >-
        Lightweight structure (Pydantic models, env vars, Git, and a 20-case
        eval script) costs minutes and saves days when hardening.
    - question: When a prototype achieves 78% accuracy on customer samples, how should you present it?
      options:
        - Claim it is 100% production-ready
        - Show the 78% baseline honestly, categorize the top failure modes, and propose concrete next steps (e.g., better chunking or HITL) to reach the target SLA
        - Hide the failing examples
        - Blame the customer's data
      answer: 1
      explanation: >-
        Transparently sharing measured accuracy and failure-mode analysis builds
        credibility and focuses the next iteration.
scenario:
  prompt: >-
    A customer wants to know within 1 week if an AI assistant can accurately
    answer questions over 500 complex engineering PDFs containing tables and
    schematics.
  hints:
    - Focus on a narrow vertical slice using 20–30 representative PDFs first.
    - Measure retrieval and answer quality before building a custom frontend.
  answer: >-
    Run a 5-day vertical slice using 25 representative PDFs (including dense
    tables), test document parsing + chunking + RAG in a minimal FastAPI/CLI
    harness, evaluate against 20 stakeholder-written Q&A pairs, and demo the
    measured accuracy and failure modes before committing to full build-out.
---

## Beginner

**Rapid Prototyping** lets a Forward Deployed Engineer test whether a solution actually works on real customer data in days rather than months. The goal is maximum learning per engineering hour, proving feasibility before committing weeks to scaffolding and polish.

### Rules of Effective FDE Prototyping

- **Build a Vertical Slice**: Connect real input -> core AI/backend logic -> real output for one high-value scenario rather than building horizontal layers in isolation.
- **Test the Riskiest Assumption First**: Don't spend 3 days on login screens or dashboards if you haven't proven the parser can read the customer's scanned PDFs.
- **Keep It Honest**: Measure accuracy on 15–30 real customer examples so stakeholders see reality, not cherry-picked toy demos, and document every edge case you observe.

## Intermediate

### Prototype-to-Production Discipline

Even a 3-day prototype should respect basic engineering hygiene so you do not have to throw everything away if the customer greenlights phase one:

1. **Isolate Configuration & Secrets**: Store API keys and connection strings in `.env` (never committed to Git).
2. **Define Typed Boundaries**: Use explicit Pydantic input/output models from day one so schema contracts stay clear.
3. **Create a Mini Eval Set**: Save a small JSONL eval set of 20–30 real examples so every prompt, chunking, or parser tweak produces a measurable score.
4. **Avoid Premature Optimization**: Skip Kubernetes, multi-region replication, and custom UIs during discovery—focus purely on proving core accuracy, feasibility, and latency on representative data before investing in infrastructure polish.
5. **Label Hardening Gaps Explicitly**: Clearly distinguish what is mocked vs production-hardened before any customer demo so stakeholders understand the exact engineering work remaining before launch (auth, rate limits, monitoring, and retries). Having a written hardening checklist turns a successful prototype into a predictable production sprint with clear ownership and realistic timelines.

## Worked Example

```python
from pydantic import BaseModel


class EvalCase(BaseModel):
    doc_id: str
    question: str
    expected_fact: str


def run_quick_eval(cases: list[EvalCase], ask_fn) -> float:
    passed = 0
    for case in cases:
        answer = ask_fn(case.doc_id, case.question)
        if case.expected_fact.lower() in answer.lower():
            passed += 1
    return passed / len(cases) if cases else 0.0
```
