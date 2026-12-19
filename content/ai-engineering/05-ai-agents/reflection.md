---
slug: reflection
number: 217
title: Reflection
track: ai-agents
summary: Self-critique loops where an agent reviews and refines its output against criteria.
prerequisites:
  - the-agent-loop
  - prompt-engineering
related:
  - planning
  - stop-conditions
  - output-validation
quiz:
  beginner:
    - question: What does the reflection pattern add to an agent workflow?
      options:
        - A separate step that critiques a draft output against criteria before returning it
        - Automatic GPU quantization during inference
        - A vector index for storing chat history
        - A replacement for all external API authentication
      answer: 0
      explanation: >-
        Reflection introduces an explicit critique-and-revise pass so the agent
        can catch missing requirements, logic bugs, or formatting issues before
        the user sees the final answer.
    - question: Why is reflection more reliable when paired with external checks like tests or linters?
      options:
        - Linters eliminate the need for any LLM calls
        - External tools provide objective ground truth rather than relying only on the model's opinion
        - External checks automatically increase the model's context window
        - Linters lower the model temperature to zero
      answer: 1
      explanation: >-
        An LLM critiquing its own text without external feedback can miss
        subtle factual or syntax errors. Compiler errors, unit tests, or schema
        validators give concrete signals to fix.
    - question: What is the main cost of adding reflection loops to every request?
      options:
        - It disables streaming for all other endpoints
        - It deletes short-term conversation memory
        - It multiplies latency and token usage for every critique-and-revise round
        - It requires fine-tuning a new model per user
      answer: 2
      explanation: >-
        Each reflection pass requires at least one critique call and one
        revision call, which increases end-to-end latency and token spend.
  intermediate:
    - question: >-
        What failure mode occurs when a critic model gives vague feedback like
        "make this better" without an explicit rubric?
      options:
        - Prefix cache hits reach 100%
        - The generator ignores the system prompt
        - Tool call arguments become deterministic
        - Output quality oscillates or degrades across revisions without converging
      answer: 3
      explanation: >-
        Without concrete pass/fail criteria or grounded tool feedback, the
        generator often over-edits good parts of the draft or makes cosmetic
        changes that do not fix real defects.
    - question: >-
        Why do production systems often separate the generator prompt from the
        critic prompt (or use a different model)?
      options:
        - >-
          Separating roles reduces confirmation bias and keeps critique criteria
          focused without generator context clutter
        - A single model cannot read JSON schemas
        - Critic prompts do not consume input tokens
        - Separating roles removes the need for a max-iterations cap
      answer: 0
      explanation: >-
        A dedicated critic sees only the task rubric, draft, and tool evidence,
        making it less likely to rationalize the generator's earlier reasoning
        mistakes.
    - question: When should a reflection loop terminate early?
      options:
        - Only when the user closes the browser tab
        - As soon as all objective checks and rubric criteria pass, or when max_revisions is reached
        - After exactly 10 revisions regardless of score
        - Whenever the draft exceeds 100 characters
      answer: 1
      explanation: >-
        Early exit when criteria pass avoids wasted tokens, while a hard cap on
        revisions bounds worst-case latency and cost.
scenario:
  prompt: |
    Your SQL-generation agent converts natural-language analytics questions into
    PostgreSQL queries. About 18% of generated queries fail with syntax errors,
    reference non-existent columns, or omit the required `tenant_id` filter.

    Design a reflection loop that catches and fixes these issues before
    returning or executing the query, without letting latency spiral.
  hints:
    - Combine deterministic validation (EXPLAIN / SQL parser) with LLM reflection.
    - Cap the number of revision cycles and exit early on pass.
  answer: |
    1. **Generate draft SQL:** Produce the initial query from the user question
       and schema context.
    2. **Run deterministic checks first:** Parse the SQL AST to verify the
       `tenant_id` predicate is present and run `EXPLAIN` (or a dry-run prepare)
       against a read-only connection to catch syntax and column errors cheaply.
    3. **Reflect only on failure:** If deterministic checks pass, return
       immediately (zero reflection overhead for the 82% happy path). If they
       fail, pass the exact parser/Postgres error and schema snippet to a
       reflection step to revise the query.
    4. **Bound revisions:** Cap at 2 revision attempts; if it still fails,
       return a clear error asking the user to clarify rather than looping.
---

## Beginner

**Reflection** is a pattern where an agent evaluates its own draft output against explicit criteria—and optionally external tool feedback—and revises it before delivering the final result. Instead of accepting the first generated response, the workflow asks: "Does this actually satisfy every requirement, and what is wrong with it?"

**Analogy:** Think of writing an important email. You draft it quickly, then step back and reread it as the recipient to check for missing attachments, unclear asks, or typos before hitting send.

```mermaid
flowchart TD
  Task["Input Task"] --> Gen["Generator produces draft"]
  Gen --> Check["Deterministic checks + Critic review"]
  Check --> Pass{"Criteria met?"}
  Pass -- "Yes" --> Out["Return final output"]
  Pass -- "No" --> Cap{"Revisions left?"}
  Cap -- "Yes" --> Gen
  Cap -- "No" --> Fallback["Return best draft or error"]
```

### When to use reflection
- **High-stakes or structured deliverables:** Code generation, SQL queries, legal/compliance summaries, or complex reports where errors are costly.
- **Verifiable outputs:** Tasks where unit tests, compilers, linters, or schema validators can supply concrete error messages for the model to fix.

### When not to use reflection
- **Latency-sensitive chat:** Real-time conversational turns where doubling or tripling response time hurts user experience.
- **Subjective tasks without clear rubrics:** Asking an LLM to "polish" a simple answer with no objective criteria often adds cost without measurable improvement.

## Intermediate

Reflection trades **extra inference rounds and latency** for **fewer defects and higher constraint adherence**. Its effectiveness depends heavily on whether the critique is grounded in objective signals.

### Trade-offs and failure modes
- **Self-confirmation bias (blind reflection):** When an LLM critiques its own text with no external tool feedback (tests, `EXPLAIN`, schema checks) and no strict rubric, it frequently rubber-stamps flawed reasoning or hallucinates fixes.
- **Critique drift and over-editing:** Without clear pass/fail criteria, each revision can introduce new bugs while tweaking wording that was already correct.
- **Latency amplification:** Every critique-and-revise cycle adds at least one to two full model calls. Running reflection unconditionally on easy queries wastes budget on the majority happy path.
- **Infinite polish loops:** Without an explicit `max_revisions` cap and an early-exit condition, the loop can stall on minor stylistic nitpicks.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Max revisions | `1–3` | Bounds tail latency and token spend |
| Trigger condition | On check failure or low score | Skips reflection overhead on clean first drafts |
| Grounding tools | Linter, test runner, `EXPLAIN` | Supplies objective error signals to the critic |
| Critic temperature | `0.0–0.2` | Keeps defect detection consistent and deterministic |

### Common mistakes
- **Skipping deterministic checks before LLM critique:** Always run fast, free checks (JSON schema validation, SQL `EXPLAIN`, unit tests) first. Often you do not even need a separate critic LLM if the tool error itself tells the generator what to fix.
- **Re-sending full prior drafts without diffing or summarizing:** Keep only the latest draft and the specific failed check so the model focuses on the remaining defect.
- **Using reflection to mask bad prompts:** If 70% of drafts fail the same rule, fix the system prompt or tool schema instead of paying for 2x tokens on every request.

## Worked Example

This Python example pairs a deterministic validator (checking required sections and banned patterns) with an LLM critic, exiting early as soon as checks pass and capping revisions at `2`.

```python
from pydantic import BaseModel


class Critique(BaseModel):
    passed: bool
    issues: list[str]


def generate_with_reflection(task: str, max_revisions: int = 2) -> str:
    draft = generator_llm.generate(task)

    for _ in range(max_revisions):
        # 1. Fast, deterministic checks first
        rule_errors = run_deterministic_checks(draft)
        if rule_errors:
            draft = generator_llm.revise(task=task, draft=draft, feedback=rule_errors)
            continue

        # 2. Rubric-based LLM critique
        critique: Critique = critic_llm.evaluate(
            task=task,
            draft=draft,
            rubric="Check completeness, accuracy against sources, and tone.",
            schema=Critique,
        )
        if critique.passed:
            return draft

        draft = generator_llm.revise(
            task=task, draft=draft, feedback=critique.issues
        )

    return draft
```
