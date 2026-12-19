---
slug: openai-agents-sdk
number: 226
title: OpenAI Agents SDK
track: ai-agents
summary: >-
  Lightweight agent framework centered on instructions, tools, handoffs, and
  guardrails.
prerequisites:
  - the-agent-loop
  - tool-calling
related:
  - multi-agent-handoffs
  - langgraph
  - input-guardrails
quiz:
  beginner:
    - question: What are the core building blocks of the OpenAI Agents SDK?
      options:
        - 'Agents, Tools, Handoffs, and Guardrails'
        - 'Kubernetes Pods, Helm Charts, and Ingresses'
        - 'SQL Views, Triggers, and Stored Procedures'
        - 'LoRA Adapters, Quantizers, and Tokenizers'
      answer: 0
      explanation: >-
        The OpenAI Agents SDK is intentionally minimal, organizing workflows
        around Agents (instructions + model), Tools (Python functions), Handoffs
        (delegating to another Agent), and Guardrails (parallel or sequential
        checks).
    - question: How does the SDK's `Runner` loop know when to stop?
      options:
        - It runs forever until the process is killed
        - >-
          It stops when the active agent produces a final output without tool
          calls or handoffs, or when `max_turns` is reached
        - It stops after every single tool call automatically
        - It only stops when the user sends `/exit`
      answer: 1
      explanation: >-
        Like any standard agent loop, `Runner` executes tool calls and handoffs
        iteratively until a final text/structured response is produced or the
        turn limit trips.
    - question: What is the role of Guardrails in the OpenAI Agents SDK?
      options:
        - To speed up GPU matrix multiplication
        - To replace JSON Schema for tool parameters
        - >-
          To validate user inputs or agent outputs against policy and tripwire
          rules
        - To store long-term vector embeddings
      answer: 2
      explanation: >-
        Input and output guardrails check for policy violations, prompt
        injection, or invalid responses and can trigger a tripwire exception to
        halt unsafe execution.
  intermediate:
    - question: >-
        How does the OpenAI Agents SDK compare architecturally to graph-based
        frameworks like LangGraph?
      options:
        - Neither framework supports structured outputs
        - LangGraph cannot call Python functions
        - OpenAI Agents SDK requires writing YAML state graphs for every tool
        - >-
          OpenAI Agents SDK favors a lightweight Python-first agent loop with
          handoffs, while LangGraph models explicit state machines with durable
          node checkpoints
      answer: 3
      explanation: >-
        OpenAI Agents SDK optimizes for fast setup with minimal abstractions
        (agents, tools, handoffs), whereas LangGraph shines when you need
        explicit deterministic edges, custom state schemas, and built-in
        checkpoint replay.
    - question: >-
        Why do input guardrails in the OpenAI Agents SDK often run concurrently
        with the first agent turn (or on a fast model)?
      options:
        - >-
          To minimize added latency on normal requests while still halting via a
          tripwire if a violation is detected
        - To increase token costs intentionally
        - Because Python asyncio cannot run functions sequentially
        - To disable tracing spans
      answer: 0
      explanation: >-
        Running a lightweight classifier guardrail alongside or before the main
        call keeps happy-path latency low while aborting unsafe runs via a
        tripwire.
    - question: >-
        What should you watch out for when using `handoffs` in a multi-agent SDK
        setup?
      options:
        - Setting `max_turns` too low for a 1-step query
        - >-
          Overlapping agent descriptions causing handoff loops, and ensuring
          shared context/permissions are validated across agents
        - Using `@function_tool` with type hints
        - Enabling built-in tracing
      answer: 1
      explanation: >-
        Just like custom handoff loops, unclear specialist boundaries can cause
        ping-ponging until `max_turns` is hit, and downstream tools must still
        enforce authorization.
scenario:
  prompt: |
    Your team is building an internal IT helpdesk bot that resets passwords,
    checks VPN status, and escalates hardware requests. You want a lightweight
    Python framework with built-in tracing, typed Python tools, and clean
    delegation between a Triage agent and two specialist agents, plus a check
    that blocks users from asking the bot to run arbitrary shell commands.

    Sketch how you would structure this using the OpenAI Agents SDK primitives.
  hints:
    - >-
      Map each capability to `Agent`, `@function_tool`, `handoffs`, and an input
      guardrail.
    - Set `max_turns` and keep tool scopes minimal.
  answer: |
    1. **Define narrow `@function_tool` functions:** Implement typed tools like
       `check_vpn_status(user_id: str)` and `create_hardware_ticket(...)` with
       Pydantic/type-hint validation and server-side user identity.
    2. **Create specialist `Agent`s:** `AccessAgent` (password/VPN tools) and
       `HardwareAgent` (ticketing tools), each with concise, non-overlapping
       instructions.
    3. **Create `TriageAgent` with `handoffs`:** Configure
       `handoffs=[access_agent, hardware_agent]` so `TriageAgent` routes
       requests cleanly.
    4. **Attach an `InputGuardrail`:** Run a fast policy check on incoming
       requests to trigger a tripwire if the user attempts prompt injection or
       asks for arbitrary shell/admin execution.
    5. **Run with `Runner.run(..., max_turns=8)`:** Bound execution steps and
       inspect built-in traces for debugging tool calls and handoffs.
---

## Beginner

The **OpenAI Agents SDK** is a lightweight, Python-first framework for building single- and multi-agent workflows. Instead of requiring heavy graph DSLs, it centers on four simple primitives: **Agents** (an LLM with instructions and tools), **Tools** (typed Python functions), **Handoffs** (delegating control to another agent), and **Guardrails** (input/output safety checks).

**Analogy:** Think of a small customer-service desk built from standard office roles. Each **Agent** is a staff member with a clear job description (`instructions`), a set of **Tools** on their desk, a phone button to **Handoff** to a specialist, and a **Guardrail** policy checklist at the door.

```mermaid
flowchart TD
  User["User Input"] --> Guard{"Input Guardrail"}
  Guard -- "Tripwire triggered" --> Block["Halt and return policy message"]
  Guard -- "Pass" --> Triage["Triage Agent"]
  Triage -- "Handoff" --> Spec["Specialist Agent"]
  Spec -- "function_tool" --> Tool["Execute Python Tool"]
  Tool --> Spec
  Spec --> Out{"Output Guardrail"}
  Out --> Reply["Final Response"]
```

### When to use the OpenAI Agents SDK
- **Fast iteration in Python:** When you want minimal boilerplate, automatic JSON schema generation from Python type hints, and built-in execution tracing.
- **Agent-driven routing (handoffs):** Support, triage, and assistant workflows where specialists hand off conversation control dynamically.

### When to look at alternatives
- **Complex durable state machines:** If you need explicit deterministic graph edges, pause/resume across days, or time-travel checkpointing, `langgraph` gives finer control.
- **Simple deterministic pipelines:** If a task needs no dynamic looping, plain API calls (`skip-the-llm-when-you-can`) are even simpler.

## Intermediate

The OpenAI Agents SDK trades **explicit graph-level control over every state transition** for **ergonomic Python abstractions and rapid development**. Understanding how `Runner`, handoffs, and guardrails behave under load is key to running it safely in production.

### Trade-offs and failure modes
- **Opaque control flow vs. explicit graphs:** Because the LLM decides when to call tools or trigger handoffs inside `Runner.run`, debugging unexpected paths relies heavily on inspecting traces (`trajectory-evals`) and enforcing `max_turns`.
- **Handoff context & cost:** When Agent A hands off to Agent B, the conversation history travels to Agent B. Long tool outputs from Agent A can bloat Agent B's context unless trimmed or summarized (`multi-agent-handoffs`).
- **Guardrail latency vs. fail-closed safety:** Running an input guardrail *before* the agent adds latency; running it *in parallel* saves happy-path latency but means the main agent may start executing tools before a tripwire fires—so never pair parallel-only guardrails with irreversible side-effect tools.
- **In-memory vs. durable state:** The SDK loop itself is lightweight; for long-lived multi-day workflows or crash recovery, you still need your own database persistence for conversation history and checkpoints (`state-and-checkpoints`).

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| `max_turns` | `5–15` | Prevents runaway tool or handoff loops |
| `tool_use_behavior` | `"run_llm_again"` or `"stop_on_first_tool"` | Controls whether a tool result ends the turn directly |
| Guardrail model | Small/fast classifier | Keeps input/output policy checks cheap and fast |
| `RunConfig` tracing | Enabled with PII redaction | Captures spans for tool calls, handoffs, and latency |

### Common mistakes
- **Allowing irreversible tools before input guardrails finish:** Use blocking (pre-execution) guardrails or `human-in-the-loop` confirmation for writes, refunds, or deletes.
- **Forgetting `max_turns`:** Leaving turn limits unbounded exposes you to infinite retry or handoff loops.
- **Writing vague tool docstrings:** `@function_tool` derives parameter descriptions from Python docstrings and type hints; sloppy docstrings directly degrade tool-call accuracy.

## Worked Example

This example illustrates the core OpenAI Agents SDK structure: typed `@function_tool` definitions, a specialist `Agent`, a `Triage` agent with `handoffs`, an `InputGuardrail`, and a bounded `Runner.run` call.

```python
from agents import Agent, GuardrailFunctionOutput, InputGuardrail, Runner, function_tool


@function_tool
def check_vpn_status(employee_id: str) -> str:
    """Check whether an employee's VPN certificate is active."""
    return f"VPN for {employee_id}: active (expires in 42 days)"


async def block_shell_requests(ctx, agent, input_data) -> GuardrailFunctionOutput:
    text = str(input_data).lower()
    triggered = "rm -rf" in text or "run bash" in text
    return GuardrailFunctionOutput(
        output_info={"reason": "shell execution disallowed"} if triggered else {},
        tripwire_triggered=triggered,
    )


access_agent = Agent(
    name="AccessAgent",
    instructions="Help employees with VPN and access status using your tools.",
    tools=[check_vpn_status],
)

triage_agent = Agent(
    name="TriageAgent",
    instructions="Route VPN or access questions to AccessAgent.",
    handoffs=[access_agent],
    input_guardrails=[InputGuardrail(guardrail_function=block_shell_requests)],
)


async def handle_helpdesk(query: str) -> str:
    result = await Runner.run(triage_agent, query, max_turns=6)
    return str(result.final_output)
```
