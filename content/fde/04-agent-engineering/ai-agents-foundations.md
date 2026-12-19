---
slug: ai-agents-foundations
number: 358
title: AI Agents
track: fde-agent-engineering
summary: >-
  Designing autonomous and semi-autonomous AI agents, deciding between
  deterministic workflows and dynamic agent loops, and bounding execution.
verifiedAt: "2026-12-04"
sources:
  - title: Anthropic — Building Effective Agents
    org: Anthropic
    url: https://docs.anthropic.com/en/docs/build-with-claude/develop-with-claude
    type: engineering-guide
    verifiedAt: "2026-12-04"
  - title: Model Context Protocol Specification
    org: Model Context Protocol
    url: https://modelcontextprotocol.io/introduction
    type: standard
    verifiedAt: "2026-12-04"
prerequisites:
  - llm-apis
  - tool-calling
related:
  - the-agent-loop
  - agent-evals
  - human-in-the-loop
  - mcp-servers
quiz:
  beginner:
    - question: What distinguishes an AI agent from a single-turn LLM call?
      options:
        - An agent uses a larger GPU
        - An agent iteratively plans, calls tools, observes results, and decides next steps in a loop until a goal or stop condition is reached
        - An agent never uses system prompts
        - An agent only runs offline without network access
      answer: 1
      explanation: >-
        Agents combine an LLM with tools and a feedback loop, inspecting tool
        outputs to decide subsequent actions dynamically.
    - question: When should you prefer a deterministic workflow over an open-ended agent loop?
      options:
        - Never; agents are always better
        - When the steps are well-defined and predictable, because workflows are cheaper, faster, and easier to test
        - Only when you have zero tools
        - When you want unpredictable latency
      answer: 1
      explanation: >-
        Fixed workflows (prompt chaining, routing) deliver higher reliability
        and lower cost when the task structure is known upfront.
    - question: Why must every agent loop enforce a maximum step/iteration limit?
      options:
        - To prevent infinite tool-calling loops that burn tokens, time out requests, or spam external APIs
        - Because Python only allows 10 iterations per process
        - To disable logging
        - To remove the need for error handling
      answer: 0
      explanation: >-
        Bounded step counts, token budgets, and wall-clock timeouts protect
        against stuck reasoning loops and runaway API costs.
  intermediate:
    - question: How should an FDE classify agent tools by risk before deploying to an enterprise customer?
      options:
        - Grant all tools unrestricted write access by default
        - Separate read-only tools (auto-allowed) from state-mutating or external-facing tools (scoped, idempotent, or gated by human approval)
        - Disable all tool arguments
        - Let the LLM generate raw SQL strings directly against production
      answer: 1
      explanation: >-
        Read vs write separation and human-in-the-loop gates for high-impact
        mutations limit blast radius if the model misinterprets an input.
    - question: What is the primary trade-off of multi-agent architectures compared to a single well-tooled agent?
      options:
        - Multi-agent systems always have lower latency
        - Multi-agent setups add coordination overhead, higher token cost, and harder debugging, so they are justified only when distinct contexts or specializations are needed
        - Single agents cannot call more than one tool
        - Multi-agent systems require zero evals
      answer: 1
      explanation: >-
        Every handoff serializes context and adds LLM round-trips; start with
        a single agent and split only when toolsets or contexts conflict.
    - question: Why should tool responses returned to the agent be concise and structured?
      options:
        - Large, noisy payloads bloat the context window, dilute attention, and degrade subsequent tool-calling accuracy
        - LLMs cannot parse JSON
        - Concise responses bypass rate limits
        - Short responses disable checkpoints
      answer: 0
      explanation: >-
        Clean, structured tool outputs (plus actionable error messages) help the
        model recover from errors without wasting context budget.
scenario:
  prompt: >-
    A customer support agent enters an infinite loop calling `search_orders`
    with the same invalid customer ID 40 times in a row, racking up $12 in API
    calls before the HTTP gateway times out.
  hints:
    - Think about loop termination conditions and token/step budgets.
    - Think about tool error messages and duplicate-call detection.
  answer: >-
    Enforce a strict `max_steps` cap (e.g., 8) and token budget per run, return
    clear actionable error messages from tools (e.g., "Invalid ID format; ask
    user for order number"), and detect repeated identical tool calls to break
    the loop gracefully with a fallback message.
---

## Beginner

An **AI Agent** is a system where an LLM dynamically directs its own process—choosing which tools to invoke, inspecting tool outputs, and iterating until it has enough information to complete a task.

### The Workflow vs Agent Spectrum

Not every problem needs an autonomous agent:
- **Deterministic Workflow**: Fixed sequence of LLM calls and code steps (e.g., extract invoice -> validate schema -> post draft). Predictable, fast, and cheap.
- **AI Agent**: Dynamic loop (`observe -> think -> act`) used when the path depends on intermediate discoveries (e.g., investigating an incident across logs, metrics, and docs).

### Core Anatomy of an Agent

1. **Model**: Reasons over state and selects the next action.
2. **Tools**: Typed functions (search, SQL query, API call) with clear schemas and descriptions.
3. **Loop & Stop Conditions**: Bounded iterations (`max_steps`), token/cost caps, and explicit completion signals.
4. **State & Memory**: Conversation history, intermediate tool results, and persistent checkpoints.

## Intermediate

### Engineering Agents for Enterprise Reliability

1. **Start Simple**: Begin with a deterministic workflow or single agent with 3–5 well-designed tools before introducing multi-agent handoffs. Every additional handoff adds serialization overhead, latency, and failure surface.
2. **Design Tools for the Model**: Use unambiguous parameter names, enum constraints, and helpful error strings (e.g., `"Date must be YYYY-MM-DD, got 'next Friday'"`) so the agent can self-correct on the next turn instead of guessing blindly.
3. **Bound the Blast Radius**:
   - Read-only tools (search, lookup, status checks) can run automatically with tenant scoping.
   - Destructive or external mutations (sending emails, issuing refunds, updating CRM records) require **human-in-the-loop** confirmation or strict policy guardrails before execution.
4. **Loop Guards & Fallbacks**: Track `(tool_name, args_hash)` history and wall-clock/token budgets; if the agent repeats the same failing call twice or exhausts its step budget, terminate cleanly and escalate to a human operator with partial context.
5. **Trace Every Step**: Log every model decision, tool input, tool output, and latency span with a shared `trace_id` so engineers can replay and debug unexpected trajectories.

## Worked Example

```python
from dataclasses import dataclass


@dataclass
class AgentResult:
    answer: str
    steps_used: int
    stopped_reason: str


def run_bounded_agent(step_fn, max_steps: int = 6) -> AgentResult:
    history: list[str] = []
    seen_calls: set[str] = set()

    for step in range(1, max_steps + 1):
        action = step_fn(history)
        if action["type"] == "final":
            return AgentResult(action["text"], step, "completed")

        call_key = f"{action['tool']}:{action['args']}"
        if call_key in seen_calls:
            return AgentResult(
                "Unable to make further progress; escalating to human operator.",
                step,
                "duplicate_tool_call",
            )
        seen_calls.add(call_key)
        history.append(f"Called {call_key} -> {action['output']}")

    return AgentResult(
        "Reached maximum step budget; please review partial results.",
        max_steps,
        "max_steps_exceeded",
    )
```
