---
slug: orchestrator-worker-pattern
number: 219
title: Orchestrator-Worker Pattern
track: ai-agents
summary: A coordinator agent delegates specialized subtasks to isolated worker agents.
prerequisites:
  - planning
  - tool-calling
related:
  - multi-agent-handoffs
  - parallel-steps
  - research-writer-split
quiz:
  beginner:
    - question: In the Orchestrator-Worker pattern, what is the primary job of the orchestrator?
      options:
        - To execute every low-level bash command directly
        - To break down the goal, delegate subtasks to workers, and combine their results
        - To replace the database with an in-memory Python list
        - To train new LoRA weights on every request
      answer: 1
      explanation: >-
        The orchestrator plans and coordinates: it decides which workers to
        invoke, passes scoped inputs, and synthesizes the final response from
        worker outputs.
    - question: Why do workers run in isolated contexts rather than sharing the orchestrator's entire message history?
      options:
        - Workers cannot parse UTF-8 strings
        - Isolation disables all API rate limits
        - Isolated contexts prevent tool noise from polluting the orchestrator and allow parallel execution
        - Isolated contexts automatically cache all embeddings forever
      answer: 2
      explanation: >-
        Each worker only sees the instructions and tools for its specific
        subtask, keeping token usage lower, reducing distraction, and enabling
        concurrent execution.
    - question: Which scenario is a poor fit for the Orchestrator-Worker pattern?
      options:
        - Investigating a production outage across logs, metrics, and recent deploys
        - Answering a simple single-step FAQ lookup
        - Reviewing a large PR across security, performance, and test coverage
        - Generating a multi-chapter report from separate data sources
      answer: 1
      explanation: >-
        A simple FAQ lookup is faster and cheaper with a single prompt or RAG
        call; orchestration overhead is only justified when subtasks are complex
        or parallelizable.
  intermediate:
    - question: >-
        What happens when an orchestrator passes vague, underspecified tasks to
        workers?
      options:
        - Workers automatically infer the missing user session ID
        - Workers duplicate work, miss constraints, or return incompatible output formats
        - Latency drops to zero
        - The orchestrator's context window expands automatically
      answer: 1
      explanation: >-
        Because workers have isolated contexts, they only know what the
        orchestrator explicitly passes. Underspecified briefs lead to misaligned
        or redundant outputs.
    - question: >-
        Why should worker invocations be bounded by per-worker timeouts and a
        total fan-out cap?
      options:
        - To prevent one slow or stuck worker from stalling the entire request or causing runaway cost
        - To force workers to share the same mutable global state
        - To bypass tool-call schema validation
        - To ensure all workers run sequentially
      answer: 0
      explanation: >-
        Fanning out many sub-agents multiplies token spend and exposes the
        overall request to tail-latency spikes if any single worker hangs.
    - question: >-
        How does the Orchestrator-Worker pattern differ from a fixed DAG
        pipeline?
      options:
        - A fixed DAG uses Python while Orchestrator-Worker cannot use Python
        - Orchestrator-Worker never uses tools
        - In Orchestrator-Worker, the LLM dynamically decides which workers and how many subtasks to spawn based on the input
        - Fixed DAGs cannot run steps in parallel
      answer: 2
      explanation: >-
        When subtasks are known upfront, a deterministic workflow or DAG is
        simpler and cheaper. Orchestrator-Worker shines when the number and type
        of subtasks depend on the input.
scenario:
  prompt: |
    You are designing an automated incident-triage agent. When an alert fires,
    the agent needs to inspect Kubernetes pod logs, recent GitHub deploys, and
    Prometheus error-rate metrics, then post a root-cause summary in Slack.

    Explain how you would structure this with the Orchestrator-Worker pattern,
    including context isolation, failure handling, and cost bounds.
  hints:
    - Give each worker a narrow toolset and a typed output schema.
    - Handle partial worker failure gracefully so one timed-out tool does not discard all findings.
  answer: |
    1. **Orchestrator role:** Receives the alert payload, determines which
       investigations are relevant, dispatches workers in parallel with scoped
       time windows and service names, and synthesizes the Slack summary.
    2. **Specialized workers:**
       - `LogsWorker`: only has log-query tools; returns top error signatures and
         timestamps.
       - `DeployWorker`: only has GitHub/deploy tools; returns commits/releases
         in the last 2 hours.
       - `MetricsWorker`: only has Prometheus tools; returns p99/error-rate
         deltas.
    3. **Context isolation & schemas:** Each worker returns a compact JSON
       finding (e.g., `summary`, `evidence_links`, `confidence`) instead of raw
       megabytes of logs.
    4. **Bounds & partial failure:** Enforce a per-worker timeout (e.g., 15 s),
       max turns per worker (e.g., 4), and a max fan-out cap. If `MetricsWorker`
       times out, the orchestrator still posts findings from Logs and Deploys
       with an explicit note that metrics were unavailable.
---

## Beginner

The **Orchestrator-Worker pattern** uses a central coordinator LLM (the **orchestrator**) to break a complex request into subtasks, delegate each subtask to specialized **worker** agents, and assemble their results into a final answer. Each worker runs in its own isolated context with only the tools and instructions it needs.

**Analogy:** Think of a general contractor managing a home build. The contractor does not personally wire the outlets and lay the pipes. Instead, they brief the electrician and the plumber separately with exact specs, let them work in parallel, inspect their completed work, and deliver the finished house.

```mermaid
flowchart TD
  User["User Request"] --> Orch["Orchestrator Agent"]
  Orch --> W1["Worker 1: Logs"]
  Orch --> W2["Worker 2: Deploys"]
  Orch --> W3["Worker 3: Metrics"]
  W1 --> Join["Orchestrator collects typed results"]
  W2 --> Join
  W3 --> Join
  Join --> Final["Synthesized Response"]
```

### When to use Orchestrator-Worker
- **Dynamic subtask count:** You do not know ahead of time how many files, services, or topics need investigation until the orchestrator inspects the request.
- **Tool-scope isolation:** Different subtasks need different tools (e.g., SQL vs. web search vs. code execution), and stuffing 40 tools into one prompt degrades tool selection.
- **Parallelizable work:** Independent subtasks can run concurrently to cut wall-clock latency.

### When not to use Orchestrator-Worker
- **Fixed, predictable workflows:** If every request runs the exact same 3 steps, a deterministic pipeline (`async` functions in code) is faster, cheaper, and easier to test.
- **Tightly coupled sequential edits:** When every step depends on the exact intermediate state of the previous step, a single agent with clean state management often works better.

## Intermediate

Orchestrator-Worker trades **coordination overhead and extra LLM calls** for **clean context boundaries, modular toolsets, and horizontal parallelism**. In production, the hardest problems are task-brief quality, fan-out control, and partial failures.

### Trade-offs and failure modes
- **Fan-out cost explosion:** An unconstrained orchestrator might spawn 20 workers for a broad question, multiplying token spend and hitting provider rate limits (`provider-rate-limits`).
- **Telephone-game context loss:** If the orchestrator omits key constraints (such as date ranges, tenant IDs, or output units) when briefing workers, workers return irrelevant or incompatible results.
- **Straggler tail latency:** When running workers in parallel, overall latency equals the slowest worker unless you enforce per-worker timeouts and allow partial results.
- **Duplicate work:** Overlapping worker responsibilities cause two workers to call the same expensive APIs.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Max concurrent workers | `3–8` | Balances latency speedup against provider RPM/TPM limits |
| Max turns per worker | `3–6` | Prevents a single worker from looping indefinitely |
| Per-worker timeout | `10–30 s` | Bounds tail latency and triggers graceful degradation |
| Worker output budget | `300–1,000` tokens | Keeps orchestrator synthesis context compact |

### Common mistakes
- **Sharing one mutable message list across all workers:** Defeats context isolation and causes race conditions during parallel execution.
- **Returning raw tool dumps to the orchestrator:** Have workers return concise, typed JSON summaries with source references.
- **Using an LLM orchestrator for a static 2-step flow:** Always ask whether plain Python control flow (`skip-the-llm-when-you-can`) can replace the orchestrator.

## Worked Example

This example shows a typed orchestrator dispatching specialized async workers with `asyncio.gather`, per-worker timeouts, and graceful handling of partial failures.

```python
import asyncio
from pydantic import BaseModel


class WorkerFinding(BaseModel):
    worker: str
    summary: str
    ok: bool = True


async def run_worker_safe(name: str, task: str, timeout_s: float = 15.0) -> WorkerFinding:
    try:
        summary = await asyncio.wait_for(
            worker_registry[name].run(task), timeout=timeout_s
        )
        return WorkerFinding(worker=name, summary=summary, ok=True)
    except asyncio.TimeoutError:
        return WorkerFinding(worker=name, summary="Timed out", ok=False)


async def orchestrate_incident(alert_text: str) -> str:
    # 1. Orchestrator selects up to 4 scoped subtasks
    subtasks = await orchestrator_llm.plan_subtasks(alert_text, max_tasks=4)

    # 2. Fan out in parallel with per-worker timeouts
    findings = await asyncio.gather(
        *(run_worker_safe(t.worker, t.instruction) for t in subtasks)
    )

    # 3. Synthesize even if one worker timed out
    return await orchestrator_llm.synthesize(alert=alert_text, findings=findings)
```
