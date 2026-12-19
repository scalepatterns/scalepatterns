---
slug: stop-conditions
number: 199
title: Stop Conditions
track: ai-agents
summary: 'Hard limits on turns, tokens, cost, and time to prevent runaway agent loops.'
prerequisites:
  - the-agent-loop
related:
  - react-pattern
  - fallback-bad-model-output
  - token-budgets
quiz:
  beginner:
    - question: What is the primary purpose of stop conditions in an AI agent?
      options:
        - 'To guarantee the agent terminates within bounded steps, time, and cost'
        - To force the agent to use every available tool at least once
        - To increase the model's temperature after each turn
        - To bypass authentication checks on external APIs
      answer: 0
      explanation: >-
        Because an agent loop is driven by probabilistic model decisions,
        explicit stop conditions ensure it cannot run forever or spend unbounded
        money.
    - question: 'Which of the following is a normal, successful stop condition?'
      options:
        - A 504 Gateway Timeout from the LLM provider
        - The model returns a final answer with no pending tool calls
        - Reaching the hard `max_steps` limit mid-task
        - Hitting a Python `MemoryError`
      answer: 1
      explanation: >-
        A natural completion occurs when the model decides it has enough
        information and returns a final response without requesting more tools.
    - question: Why is relying solely on `max_steps` often insufficient?
      options:
        - '`max_steps` disables JSON Schema validation'
        - '`max_steps` only applies to image generation models'
        - >-
          A single step with huge tool outputs or slow APIs can still exceed
          token budgets or latency SLAs
        - Models ignore `max_steps` unless temperature is 1.0
      answer: 2
      explanation: >-
        Step count does not measure token volume or wall-clock duration.
        Production agents pair `max_steps` with token, cost, and time budgets.
  intermediate:
    - question: >-
        An agent alternates between `tool_a` and `tool_b` with the same inputs
        three times without making progress. Which stop condition catches this?
      options:
        - Removing all tool descriptions
        - Increasing `max_tokens` per completion
        - Enabling HTTP keep-alive on the database pool
        - 'Cycle or stagnation detection over recent `(tool_name, args)` history'
      answer: 3
      explanation: >-
        Detecting repeated tool-call signatures or consecutive errors catches
        stagnation much earlier than waiting for `max_steps` or `max_cost` to
        expire.
    - question: >-
        What should an interactive agent typically do when a soft token or step
        budget is reached before finishing?
      options:
        - >-
          Perform one final `tool_choice="none"` turn to summarize partial
          progress and explain what remains
        - Immediately kill the TCP socket with no response
        - Reset the step counter back to 0 and continue
        - Delete the user's conversation thread
      answer: 0
      explanation: >-
        A graceful wrap-up turn with tools disabled gives the user a helpful
        partial answer and transparency about what could not be completed.
    - question: >-
        In a recursive multi-agent system (orchestrator spawning workers), why
        must budgets be propagated downstream?
      options:
        - So workers can use a different programming language
        - >-
          So each spawned worker cannot start a fresh full budget and multiply
          total cost and latency
        - To disable tracing spans in OpenTelemetry
        - To allow infinite delegation depth
      answer: 1
      explanation: >-
        Without shared remaining-budget propagation (remaining tokens,
        wall-clock deadline, and recursion depth), each sub-agent can multiply
        spend and exceed the parent's SLA.
scenario:
  prompt: >
    Your background research agent has `max_steps = 20` as its only stop
    condition.

    Over the weekend, a job got stuck scraping a paginated API where each page
    returned 12,000 tokens of JSON, and the agent called `fetch_page` 20 times
    in a row.

    The single run cost $4.80 and took 6 minutes.


    List the stop conditions and budget controls you would add to prevent this.
  hints:
    - >-
      Think beyond turn counts to tokens/cost, wall-clock time, consecutive tool
      errors, and repetition.
    - Consider propagating remaining budgets and graceful wrap-up.
  answer: >
    1. **Cumulative token and dollar budgets:** Track `total_input_tokens`,
    `total_output_tokens`, and estimated cost per run; stop when a hard ceiling
    (e.g., 50k tokens or $0.25) is reached.

    2. **Wall-clock deadline:** Enforce an overall run timeout (e.g., 60 s)
    using remaining deadline per LLM and tool call.

    3. **Stagnation / repetition guard:** Cap consecutive calls to the same tool
    (e.g., max 3 `fetch_page` calls) or identical/no-progress calls.

    4. **Graceful wrap-up:** Reserve a small token buffer for one final
    `tool_choice="none"` synthesis turn so the user receives partial findings
    instead of a hard failure.
---

## Beginner

**Stop conditions** are the rules that tell an AI agent loop when to finish. An agent can stop naturally when the model decides it has enough information to answer the user, or it can be stopped defensively by hard safety limits on steps, tokens, cost, time, or repeated errors.

**Analogy:** A taxi meter and shift limit work together. Normally, the ride ends when you reach your destination (natural completion). If traffic is gridlocked forever, your budget cap or the driver's shift limit ensures the meter does not run indefinitely.

```mermaid
flowchart TD
  Turn["Complete agent turn"] --> Natural{"No tool_calls?"}
  Natural -- "Yes" --> Done["Stop: Natural completion"]
  Natural -- "No" --> Hard{"Steps, tokens, or time exceeded?"}
  Hard -- "Yes" --> Wrap["Stop: Graceful wrap-up"]
  Hard -- "No" --> Stuck{"Repeated calls or consecutive errors?"}
  Stuck -- "Yes" --> Wrap
  Stuck -- "No" --> Continue["Execute tools & continue"]
```

### When stop conditions are critical
- **Every autonomous loop:** Any agent that can decide to call tools more than once must have explicit upper bounds.
- **Background or multi-agent jobs:** Unattended workflows can burn significant API spend before anyone notices.

### When a single check is enough
- **Fixed one-step tool calls:** If your code executes one predetermined lookup and then one final LLM call, there is no loop to bound.

## Intermediate

Production agents use **layered stop conditions** because no single metric captures all runaway failure modes. A loop can burn through its cost budget in 3 steps if tool outputs are huge, or stall for 5 minutes in 2 steps if an external API hangs.

### Trade-offs and failure modes
- **Tight vs. generous limits:** Low `max_steps` (`4–6`) keeps interactive latency predictable and caps worst-case spend, but complex debugging or multi-hop research may terminate prematurely.
- **Hard abort vs. graceful wrap-up:** Raising an exception on budget exhaustion wastes all gathered context; reserving ~1,000–2,000 tokens for a final `tool_choice="none"` synthesis turn produces a usable partial response.
- **Sub-agent budget multiplication:** If an orchestrator with `max_steps=10` delegates to 5 workers that each get `max_steps=10`, effective depth and cost explode unless remaining time, cost, and recursion depth are passed down.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| `max_steps` | `5–12` (interactive), `15–30` (async) | Bounds total LLM reasoning round-trips |
| `max_tokens` / cost cap | `20k–80k` tokens or `$0.10–$0.50` | Prevents huge tool outputs from spiking spend |
| Wall-clock deadline | `15–60 s` (chat), `2–10 min` (async) | Protects user-facing latency SLAs |
| Consecutive error limit | `2–3` failures | Stops spinning when a downstream dependency is down |
| Max same-tool calls | `3–5` per run | Prevents pagination or search loops from dominating |

### Common mistakes
- **Checking only `step < max_steps`:** Leaves you exposed to giant context blowups and slow external APIs.
- **No consecutive-error breaker:** Letting an agent retry a broken `503` tool 10 times wastes both time and tokens.
- **Forgetting to reserve tokens for the final answer:** Hitting the exact context limit leaves no room for the synthesis turn.

## Worked Example

A reusable `RunBudget` dataclass in Python that enforces step, token, deadline, and consecutive-error stop conditions before every turn.

```python
import time
from dataclasses import dataclass

@dataclass
class RunBudget:
    max_steps: int = 8
    max_total_tokens: int = 40_000
    max_wall_seconds: float = 45.0
    max_consecutive_errors: int = 3

    steps: int = 0
    total_tokens: int = 0
    consecutive_errors: int = 0
    started_at: float = 0.0

    def __post_init__(self) -> None:
        self.started_at = time.monotonic()

    def stop_reason(self) -> str | None:
        if self.steps >= self.max_steps:
            return "max_steps_reached"
        if self.total_tokens >= self.max_total_tokens:
            return "token_budget_reached"
        if (time.monotonic() - self.started_at) >= self.max_wall_seconds:
            return "wall_deadline_reached"
        if self.consecutive_errors >= self.max_consecutive_errors:
            return "consecutive_tool_errors"
        return None

    def remaining_seconds(self) -> float:
        return max(0.1, self.max_wall_seconds - (time.monotonic() - self.started_at))
```

At the top of each loop iteration, check `reason = budget.stop_reason()`. If non-null, log `reason` for observability and run one final `tool_choice="none"` turn (if time remains) to return a clean summary.
