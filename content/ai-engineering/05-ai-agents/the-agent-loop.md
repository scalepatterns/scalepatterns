---
slug: the-agent-loop
number: 197
title: The Agent Loop
track: ai-agents
summary: >-
  Iterative cycle of observe, reason, invoke tool, and check termination
  criteria.
prerequisites:
  - tool-calling
  - tool-execution-workflows
related:
  - react-pattern
  - stop-conditions
  - langgraph
quiz:
  beginner:
    - question: What distinguishes an agent loop from a single LLM completion?
      options:
        - >-
          An agent loop runs the model repeatedly, executing tools and feeding
          observations back until a stop condition is met
        - An agent loop never uses a system prompt
        - An agent loop only runs offline during model training
        - An agent loop disables JSON parsing
      answer: 0
      explanation: >-
        A single completion generates one response and stops. An agent loop
        cycles between model reasoning, tool execution, and new observations
        across multiple turns.
    - question: When does a standard tool-calling agent loop normally exit successfully?
      options:
        - 'After exactly one tool call, regardless of the result'
        - >-
          When the model returns a final text response with no pending tool
          calls
        - When the server runs out of RAM
        - Only when the user clicks a cancel button
      answer: 1
      explanation: >-
        In the standard loop, emitting `tool_calls` continues the cycle, while
        emitting a plain assistant message without tool calls signals that the
        model is ready to answer the user.
    - question: Why must every agent loop include a maximum step or turn limit?
      options:
        - To automatically upgrade the model tier mid-conversation
        - To make the model's temperature equal to zero
        - >-
          To guarantee the loop terminates even if the model keeps calling tools
          repeatedly
        - To clear the database after every turn
      answer: 2
      explanation: >-
        Without an explicit iteration cap, a confused model can repeat failing
        tool calls indefinitely, burning tokens, time, and API budget.
  intermediate:
    - question: >-
        In an agent loop, what happens to the total input token count on step 5
        compared to step 1?
      options:
        - It stays constant because old messages are ignored
        - It only counts the latest tool output
        - It shrinks by half on every iteration
        - >-
          It grows cumulatively because each turn resends prior messages, tool
          calls, and tool outputs
      answer: 3
      explanation: >-
        LLM APIs are stateless. Each iteration of the agent loop sends the
        accumulated conversation history, causing input token usage—and cost—to
        grow super-linearly over long loops unless compacted.
    - question: >-
        An agent calls `search_docs("timeout")` three times in a row with the
        exact same arguments because the results are empty. What loop safeguard
        catches this?
      options:
        - >-
          Detecting repeated identical tool calls (or no-progress cycles) and
          breaking or injecting a guidance message
        - Increasing `max_tokens` on the model response
        - Disabling `tool_choice` on step 1
        - Switching from async to sync execution
      answer: 0
      explanation: >-
        Tracking recent `(tool_name, args_hash)` pairs lets the loop detect
        repetitive no-progress cycles early and either force a final answer or
        abort cleanly.
    - question: >-
        Why do production agent loops often track a wall-clock deadline and
        token budget alongside `max_steps`?
      options:
        - Because `max_steps` is only supported in Python 2
        - >-
          Because a single slow tool or huge tool output can exhaust time or
          cost budgets in just 2–3 steps
        - Because token budgets automatically cache every HTTP response
        - Because wall-clock deadlines replace TLS certificates
      answer: 1
      explanation: >-
        Step count alone does not bound latency or spend: 3 steps with 40k-token
        tool outputs or 30-second API calls can still blow SLAs and budgets.
scenario:
  prompt: >
    You deployed an agent loop with `max_steps=25` and no other termination
    checks.

    A user asks a question about an internal code name that does not exist in
    the knowledge base.

    Logs show the agent took all 25 steps calling `search_kb` with slight
    variations, spent $1.40 in input tokens, took 48 seconds, and finally
    crashed with a generic "Max steps reached" error.


    Explain why cost grew so quickly and how you would redesign the loop.
  hints:
    - >-
      Think about cumulative context growth per step and what happens at step
      25.
    - 'Consider budgets, repetition detection, and graceful degradation.'
  answer: >
    - **Why cost spiked:** Each of the 25 turns re-sent all previous `search_kb`
    calls and results, so total input tokens scaled roughly quadratically with
    step count.

    - **Redesign fixes:**
      1. **Tighter step, token, and time budgets:** Lower `max_steps` (e.g., `6–10` for KB Q&A) and enforce a cumulative token ceiling and wall-clock deadline.
      2. **Duplicate/no-progress detection:** If `search_kb` returns 0 results twice or repeats near-identical queries, inject a system hint or force a final answer (`tool_choice="none"`).
      3. **Graceful fallback on limit:** When any limit is hit, make one final `tool_choice="none"` call asking the model to summarize what it found and clearly state what is missing, instead of crashing.
---

## Beginner

**The agent loop** is the core `while` loop that drives an AI agent: it sends the current conversation state to the LLM, checks if the model requested any tool calls, executes those tools, appends the results as new observations, and repeats until the model produces a final answer or hits a safety limit.

**Analogy:** It works like a detective investigating a case. The detective reviews the case file (context), decides on the next lead to check (tool call), reads the lab report (observation), updates the case file, and repeats until there is enough evidence to close the case—or the chief calls time.

```mermaid
flowchart TD
  Start["Initialize messages with prompt"] --> Call["Call LLM with tools"]
  Call --> Check{"Model returned tool_calls?"}
  Check -- "No" --> Done["Return final assistant message"]
  Check -- "Yes" --> Limit{"Within step, token & time budget?"}
  Limit -- "No" --> Fallback["Force final summary or abort"]
  Limit -- "Yes" --> Exec["Execute tool calls"]
  Exec --> Append["Append tool results to messages"]
  Append --> Call
```

### When to use an agent loop
- **Dynamic multi-step tasks:** When the exact number of lookups or actions depends on what earlier steps discover.
- **Iterative recovery:** When an agent needs to inspect an error, adjust arguments, and try a different approach.

### When not to use an agent loop
- **Fixed linear workflows:** If every request always runs step A -> step B -> step C, write deterministic code instead of paying for repeated LLM routing turns.

## Intermediate

While the agent loop is conceptually simple, production loops must manage **quadratic token growth**, **looping failure modes**, and **partial-progress recovery**. Because LLM APIs are stateless, every iteration resends the growing message list.

### Trade-offs and failure modes
- **Autonomy vs. cost/latency:** More iterations let the agent solve harder problems, but input tokens accumulate across turns and tail latency scales linearly with round-trips.
- **Silent spinning:** A model can get stuck calling the same failing tool with slightly different parameters until `max_steps` expires.
- **Hard crash vs. graceful synthesis:** Aborting immediately when a limit triggers throws away useful work already gathered; forcing one final `tool_choice="none"` turn lets the model summarize partial findings honestly.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| `max_steps` | `5–15` turns | Caps maximum reasoning-action cycles per request |
| `max_total_tokens` | `20k–100k` tokens | Bounds spend regardless of how large tool outputs are |
| `wall_clock_timeout` | `15–90 s` | Protects interactive user SLAs from slow tool chains |
| Repeat-call threshold | `2–3` identical calls | Breaks zero-progress loops early |

### Common mistakes
- **Unbounded `while True` loops:** Always enforce step, token, and time limits together.
- **Mutating shared state without checkpoints:** If step 7 fails, having no trace or checkpoint makes debugging and resuming impossible.
- **Using an agent loop for single-turn tasks:** Adding a loop around a task that needs zero or one fixed lookup adds unnecessary latency.

## Worked Example

Below is a clean, bounded agent loop in Python with step, token, and duplicate-call guards, plus a graceful final-answer fallback when a limit is reached.

```python
async def run_agent_loop(
    messages: list[dict],
    tools: list[dict],
    max_steps: int = 8,
    max_tokens_budget: int = 40_000,
) -> str:
    total_tokens = 0
    seen_calls: set[tuple[str, str]] = set()

    for step in range(max_steps):
        resp = await llm_chat(messages=messages, tools=tools, tool_choice="auto")
        total_tokens += resp.usage.total_tokens
        messages.append(resp.assistant_message)

        if not resp.tool_calls:
            return resp.text  # Normal exit: model produced final answer

        for call in resp.tool_calls:
            signature = (call.name, call.arguments)
            if signature in seen_calls:
                result = '{"error": "Duplicate tool call blocked. Use existing results or answer directly."}'
            else:
                seen_calls.add(signature)
                result = await execute_tool(call.name, call.arguments)

            messages.append({
                "role": "tool",
                "tool_call_id": call.id,
                "content": result,
            })

        if total_tokens >= max_tokens_budget:
            break

    # Graceful synthesis when step or token budget is exhausted
    messages.append({
        "role": "system",
        "content": "Budget reached. Provide the best answer using only information gathered so far.",
    })
    final = await llm_chat(messages=messages, tools=tools, tool_choice="none")
    return final.text
```
