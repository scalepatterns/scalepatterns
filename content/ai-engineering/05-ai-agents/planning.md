---
slug: planning
number: 216
title: Planning
track: ai-agents
summary: Decomposing complex goals into explicit sub-tasks before executing tool calls.
prerequisites:
  - the-agent-loop
  - react-pattern
related:
  - orchestrator-worker-pattern
  - stop-conditions
  - reflection
quiz:
  beginner:
    - question: What is the main purpose of an explicit planning step in an AI agent?
      options:
        - To skip all tool calls and answer from pretraining weights
        - To break a multi-step goal into ordered sub-tasks before acting
        - To compress the system prompt into fewer tokens
        - To bypass output schema validation
      answer: 1
      explanation: >-
        Planning turns a broad, ambiguous goal into a structured sequence of
        smaller sub-tasks with dependencies, making execution easier to track,
        bound, and debug.
    - question: When is upfront planning most useful compared to a pure reactive loop?
      options:
        - When answering a single-turn factual greeting
        - When formatting a static JSON payload with fixed keys
        - When a task spans multiple dependencies, tools, or verification steps
        - When the model has no access to any external tools
      answer: 2
      explanation: >-
        Single-step tasks do not need a plan. Multi-step workflows with
        dependencies benefit because the agent maps out required inputs and
        checkpoints before spending tool calls.
    - question: What is a common risk of rigid, static plans in dynamic environments?
      options:
        - The agent cannot adapt if an early tool call returns unexpected results
        - Static plans always double the context window limit
        - Static plans disable JSON mode in the model API
        - Static plans prevent the agent from reading the system prompt
      answer: 0
      explanation: >-
        If step 2 fails or reveals new facts, an agent that blindly follows a
        fixed initial plan without replanning will waste steps or act on stale
        assumptions.
  intermediate:
    - question: >-
        In a Plan-and-Execute architecture, how do you balance planning quality
        against latency and cost?
      options:
        - Run a full frontier reasoning call before every single keystroke
        - >-
          Use a capable model once to draft the plan, and smaller or cheaper
          models to execute well-scoped steps
        - Disable stop conditions so the planner can refine forever
        - Merge all tool outputs into the system prompt before planning
      answer: 1
      explanation: >-
        Planning happens once (or on replan triggers), so spending higher
        reasoning capacity there while delegating bounded execution steps to
        faster models lowers overall cost and latency.
    - question: >-
        Why should each step in a structured agent plan include explicit
        completion criteria or expected outputs?
      options:
        - To allow the executor to skip tool validation
        - To eliminate the need for database checkpoints
        - >-
          To give the executor and verifier an objective signal for when a step
          is done or needs replanning
        - To force the LLM to use temperature 1.0
      answer: 2
      explanation: >-
        Clear step outputs let the loop verify progress deterministically and
        detect blocked steps early instead of drifting into extra turns.
    - question: Which failure mode occurs when an agent continuously revises its plan without executing steps?
      options:
        - KV cache eviction
        - Tokenization mismatch
        - Prefix cache warming
        - Planning thrash (infinite replanning loop)
      answer: 3
      explanation: >-
        Without a cap on replan attempts or a step budget, an overly cautious
        planner can get stuck rewriting its task list instead of making forward
        progress.
scenario:
  prompt: |
    You are building a repository migration agent that upgrades a Python service
    from an old SDK to a new one across 25 files, runs tests, and opens a pull
    request. Currently you use a pure ReAct loop, and the agent repeatedly
    edits files in the wrong order, forgets which modules it already updated,
    and hits the 20-turn limit halfway through.

    Redesign the workflow using explicit planning while keeping it resilient
    when tests fail.
  hints:
    - Separate plan creation from step-by-step execution using structured state.
    - Include a bounded replanning trigger when a verification step fails.
  answer: |
    1. **Generate a structured plan first:** Have a planner step inspect the
       repo dependency graph and emit a JSON list of ordered tasks (for example:
       update shared client wrapper, migrate callers by module, update tests,
       run pytest).
    2. **Track step state outside the chat transcript:** Store `pending`,
       `in_progress`, `completed`, and `failed` statuses in a typed state object
       so the agent never loses track across turns.
    3. **Execute one bounded step at a time:** Pass only the current step,
       relevant file paths, and prior step summaries to the executor.
    4. **Replan on failure with caps:** If `pytest` fails on a migrated module,
       insert a targeted fix step and cap total replans (e.g., max 2–3) and
       total turns so the agent cannot thrash indefinitely.
---

## Beginner

**Planning** is the pattern where an AI agent decomposes a complex user goal into an explicit list of smaller sub-tasks—often with ordering and dependencies—before invoking tools. Instead of deciding only one action at a time from raw instinct, the agent maps out a route first and then works through each step.

**Analogy:** Imagine renovating a kitchen. If you start hammering walls before listing the work, you might tile the floor before running the plumbing. Writing a checklist first—demolition, rough plumbing, wiring, drywall, tiling—keeps every step in the right order and makes progress easy to measure.

```mermaid
flowchart TD
  Goal["User Goal"] --> Plan["Planner creates ordered steps"]
  Plan --> Next["Pick next pending step"]
  Next --> Exec["Execute step with tools"]
  Exec --> Check{"Step succeeded?"}
  Check -- "Yes" --> More{"More steps left?"}
  More -- "Yes" --> Next
  More -- "No" --> Done["Synthesize final answer"]
  Check -- "No" --> Replan{"Replan budget left?"}
  Replan -- "Yes" --> Plan
  Replan -- "No" --> Fail["Stop and report blocker"]
```

### When to use planning
- **Multi-step dependencies:** Tasks where step B needs the output of step A, such as researching three sources before drafting a comparison.
- **Long-running workflows:** Coding, data migration, or multi-document analysis where losing track of completed work is likely.
- **User visibility:** Workflows where showing the user a checklist before executing builds trust or allows upfront approval.

### When not to use planning
- **Simple, single-turn queries:** A lookup that takes one tool call does not need an extra LLM round trip to write a one-item plan.
- **Purely deterministic pipelines:** If the steps are always identical (fetch, parse, store), hardcode the workflow in application code rather than asking an LLM to reinvent the sequence every run.

## Intermediate

Planning trades **an upfront latency and token cost** for **higher completion reliability on multi-step tasks**. In production systems, naive planning fails when plans are either too rigid to survive real-world errors or too unconstrained to stay within budgets.

### Trade-offs and failure modes
- **Static plan brittleness:** Generating a plan once and never updating it fails whenever a tool returns missing data, a permission error, or an unexpected schema. Adaptive **plan-and-execute** loops re-evaluate the remaining plan after failures.
- **Planning thrash:** Allowing unlimited replanning can cause the agent to repeatedly rewrite its checklist when a tool fails, burning tokens without making progress.
- **Context bloat from stale plans:** Keeping every superseded plan revision in the prompt distracts the model. Replace or compact the active plan state rather than appending full plan drafts each turn.
- **Over-decomposition:** Splitting a simple task into 15 micro-steps multiplies LLM round trips and increases the chance of compounding errors.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Max plan steps | `3–10` | Prevents over-decomposition and keeps execution bounded |
| Max replan attempts | `1–3` | Allows recovery from surprises without infinite replanning |
| Planner model tier | Frontier / reasoning | Concentrates reasoning cost on task decomposition |
| Executor model tier | Mid-tier / fast | Runs well-scoped individual steps cheaply |

### Common mistakes
- **Storing the plan only in prose:** Free-form markdown checklists are hard for code to track. Emit a structured schema (`id`, `description`, `depends_on`, `status`) so the harness enforces step transitions.
- **Passing the entire plan history on every step:** Keep only the active step, completed step summaries, and remaining items in working context.
- **Skipping stop conditions:** Always pair planning with a hard turn and token budget (`stop-conditions`) so a blocked step terminates cleanly.

## Worked Example

Below is a minimal Plan-and-Execute loop using structured outputs in Python. The planner emits typed steps, the harness updates state deterministically, and replanning is capped.

```python
from typing import Literal
from pydantic import BaseModel, Field


class PlanStep(BaseModel):
    id: int
    task: str
    status: Literal["pending", "done", "failed"] = "pending"
    result_summary: str = ""


class Plan(BaseModel):
    steps: list[PlanStep] = Field(max_length=8)


def run_planned_agent(goal: str, max_replans: int = 2) -> str:
    plan: Plan = planner_llm.generate_structured(goal, schema=Plan)
    replans = 0

    while any(s.status == "pending" for s in plan.steps):
        step = next(s for s in plan.steps if s.status == "pending")
        outcome = executor_llm.run_step(
            goal=goal,
            current_step=step.task,
            completed=[s.result_summary for s in plan.steps if s.status == "done"],
        )

        if outcome.ok:
            step.status = "done"
            step.result_summary = outcome.summary
            continue

        step.status = "failed"
        if replans >= max_replans:
            return f"Stopped at step {step.id}: {outcome.error}"

        replans += 1
        plan = planner_llm.replan(goal=goal, prior_plan=plan, error=outcome.error)

    return synthesizer_llm.summarize(goal=goal, steps=plan.steps)
```
