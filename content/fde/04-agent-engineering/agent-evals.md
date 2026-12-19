---
slug: agent-evals
number: 359
title: Agent Evals
track: fde-agent-engineering
summary: >-
  Evaluating multi-step agent trajectories, tool-selection accuracy, task
  completion rates, and regression gates before shipping to customers.
verifiedAt: "2026-12-04"
sources:
  - title: Langfuse — Agent Evaluation & Tracing Guide
    org: Langfuse
    url: https://langfuse.com/docs/evaluation/overview
    type: official-doc
    verifiedAt: "2026-12-04"
  - title: OpenAI Evals & Grading Guide
    org: OpenAI
    url: https://platform.openai.com/docs/guides/evals
    type: official-doc
    verifiedAt: "2026-12-04"
prerequisites:
  - ai-agents-foundations
  - tool-calling
related:
  - trajectory-evals
  - tool-call-accuracy
  - regression-evals-in-ci
quiz:
  beginner:
    - question: Why is checking only the final text answer insufficient when evaluating an AI agent?
      options:
        - An agent might reach a plausible-sounding answer while calling the wrong tools, wasting 10 unnecessary steps, or mutating wrong records
        - Final text answers cannot be stored in JSON
        - Agents do not produce final text answers
        - Tool calls have zero latency or cost
      answer: 0
      explanation: >-
        Agent evals must inspect both the final outcome and the execution
        trajectory (tool selection, arguments, step count, and side effects).
    - question: What is a "golden dataset" in agent evaluation?
      options:
        - A randomly generated list of strings
        - A curated set of representative tasks, expected tool calls/outcomes, and edge cases used to measure regressions
        - A production database backup
        - A list of API keys
      answer: 1
      explanation: >-
        Golden datasets capture real customer scenarios and known edge cases so
        prompt or model changes can be measured objectively.
    - question: Why should agent evals run in a sandboxed or mocked tool environment?
      options:
        - So evaluation runs do not mutate real customer production systems and remain repeatable
        - Because mocks are faster to write than prompts
        - To disable all assertions
        - To increase token usage
      answer: 0
      explanation: >-
        Deterministic tool stubs/sandboxes prevent test runs from sending real
        emails or charging cards while keeping test outcomes reproducible.
  intermediate:
    - question: What three evaluation layers give the clearest signal for a tool-using agent?
      options:
        - UI color, font size, and CSS bundle size
        - Single-step tool-call accuracy, full trajectory efficiency/safety, and end-state task success
        - Only LLM-as-a-judge on tone
        - Only unit tests on HTTP status codes
      answer: 1
      explanation: >-
        Combining deterministic state/tool assertions with trajectory checks and
        end-state grading pinpoints whether failures stem from tool schemas,
        planning, or final synthesis.
    - question: How should you handle non-determinism (flaky LLM outputs) in CI agent evals?
      options:
        - Ignore all failures
        - Run critical scenarios multiple times (pass@k or pass^k), track pass-rate thresholds, and use temperature=0 where supported
        - Delete the failing test cases
        - Hardcode the expected output string in the prompt
      answer: 1
      explanation: >-
        Measuring pass rates across k trials (e.g., pass@1 and consistency across
        3 runs) distinguishes true regressions from minor sampling variance.
    - question: When a customer reports an agent bug in production, what is the best long-term fix?
      options:
        - Tweak the prompt manually without saving the failing case
        - Add the anonymized failing trace directly into the regression eval suite before fixing the prompt or tool
        - Increase max_steps to 50
        - Turn off logging
      answer: 1
      explanation: >-
        Turning every production failure into a permanent eval case prevents
        regressions as prompts, models, and tools evolve.
scenario:
  prompt: >-
    After upgrading your agent's base model, the final answer tone looks great
    in manual spot checks, but customers report that the agent is now skipping a
    required `verify_permissions` tool call before updating records.
  hints:
    - Manual spot checks miss trajectory regressions.
    - Think about deterministic assertions on the recorded tool-call sequence.
  answer: >-
    Build an automated trajectory eval suite against mocked tools that asserts
    `verify_permissions` is called before any write tool on every privileged
    test case, and gate model/prompt promotions in CI on 100% policy-compliance
    pass rate.
---

## Beginner

Evaluating a standard LLM prompt checks *input -> output*. Evaluating an **AI Agent** is harder because the agent takes multiple steps, chooses tools, passes arguments, and mutates state. **Agent Evals** measure whether the agent actually solved the task reliably, safely, and efficiently before you ship changes to customers.

```mermaid
flowchart LR
  Prod["Production Traces"] -->|Cluster Failures| Golden["Golden Eval Dataset"]
  Golden --> Harness["Sandboxed Tool Stubs"]
  Harness --> Code["Deterministic Assertions"]
  Code --> Judge["LLM-as-a-Judge"]
  Judge -->|Pass / Fail Gate| CI["CI/CD Merge Check"]
```

### What to Measure

- **Task Completion (End-State)**: Did the final database state, ticket status, or structured answer match the expected goal?
- **Tool-Call Accuracy**: Did the agent pick the right tool with valid arguments and types?
- **Trajectory Efficiency**: Did it take 3 clean steps or wander through 14 redundant calls?
- **Policy & Safety Compliance**: Did it respect read/write boundaries, tenant isolation, and human-approval gates before mutating external state?

## Intermediate

### Building a Practical Eval Harness

1. **Sandboxed Tool Stubs**: Run evals against deterministic in-memory fixtures so you can verify exact state mutations (`orders[123].status == "refunded"`) without touching production APIs or triggering real side effects.
2. **Deterministic Checks First, LLM-Judge Second**: Use code assertions for JSON validity, required tool ordering, and final DB state; reserve LLM-as-a-judge for open-ended reasoning, synthesis, or tone quality.
3. **Track Latency & Token Cost**: An agent upgrade that raises accuracy by 1% while tripling token cost or p95 latency may violate customer SLAs and unit-economics targets. Record step counts alongside pass rates.
4. **Handle Non-Determinism**: Run critical scenarios multiple times (`pass@k` and consistency across runs) so flaky sampling variance is separated from real regressions before merging prompt or model changes.
5. **Trace-to-Eval Flywheel**: Export failing production traces from Langfuse or OpenTelemetry directly into your golden dataset so every customer-reported bug becomes a permanent regression gate in CI. Review new failure clusters weekly to keep eval coverage aligned with real user behavior.

## Worked Example

```python
from dataclasses import dataclass


@dataclass
class Trace:
    tool_sequence: list[str]
    final_status: str
    total_tokens: int


def grade_refund_trajectory(trace: Trace) -> tuple[bool, list[str]]:
    failures: list[str] = []
    if "lookup_order" not in trace.tool_sequence:
        failures.append("Missing lookup_order before decision")
    if "issue_refund" in trace.tool_sequence:
        idx_lookup = trace.tool_sequence.index("lookup_order") if "lookup_order" in trace.tool_sequence else 999
        idx_refund = trace.tool_sequence.index("issue_refund")
        if idx_refund < idx_lookup:
            failures.append("Called issue_refund before lookup_order")
    if trace.final_status != "refunded":
        failures.append(f"Expected final_status='refunded', got {trace.final_status!r}")
    if trace.total_tokens > 8000:
        failures.append(f"Token budget exceeded: {trace.total_tokens}")
    return len(failures) == 0, failures
```
