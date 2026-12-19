---
slug: react-pattern
number: 198
title: ReAct Pattern
track: ai-agents
summary: >-
  Interleaving reasoning traces and tool actions so agents adapt to observed
  outputs.
prerequisites:
  - the-agent-loop
  - chain-of-thought
related:
  - planning
  - reflection
  - stop-conditions
quiz:
  beginner:
    - question: What does "ReAct" stand for in AI agent design?
      options:
        - Recursive Activation Trees
        - Reactive Database Caching
        - Reasoning and Acting
        - Real-time Audio Transcription
      answer: 2
      explanation: >-
        ReAct stands for Reasoning and Acting (from Yao et al., 2022), where the
        model interleaves explicit reasoning steps with external tool actions
        and observations.
    - question: What is the core loop sequence in a ReAct agent?
      options:
        - Action -> Model Training -> Deployment
        - Prompt -> Tokenization -> Quantization
        - Observation -> User Login -> Schema Migration
        - Thought -> Action -> Observation (repeated until Final Answer)
      answer: 3
      explanation: >-
        In each ReAct iteration, the model writes a Thought about what it needs,
        triggers an Action (tool call), reads the Observation (tool output), and
        repeats until ready to answer.
    - question: >-
        Why does ReAct improve on pure Chain-of-Thought prompting for factual
        tasks?
      options:
        - >-
          It lets the model verify facts against external tools instead of
          relying solely on memorized weights
        - It removes the need for a context window
        - It guarantees zero token cost
        - It disables all sampling parameters
      answer: 0
      explanation: >-
        Pure Chain-of-Thought reasons internally and can hallucinate facts.
        ReAct grounds each reasoning step in real tool observations.
  intermediate:
    - question: >-
        When using native tool calling APIs or reasoning models, how is the
        "Thought" step typically handled in modern ReAct systems?
      options:
        - >-
          Users must always parse raw `Thought:` strings with regex from plain
          text
        - >-
          Either via native tool-call reasoning/thinking blocks or structured
          `thought` fields without brittle text parsing
        - Thoughts are deleted before the model generates any action
        - Thoughts are stored only in browser cookies
      answer: 1
      explanation: >-
        Classic ReAct used text markers (`Thought:`, `Action:`, `Observation:`),
        which were brittle to parse. Modern systems combine native tool calling
        with hidden reasoning tokens or structured reasoning fields.
    - question: >-
        What is a common failure mode when a ReAct agent encounters an ambiguous
        or noisy tool observation?
      options:
        - Instant reduction of output latency to 0 ms
        - Automatic conversion of the model into an embedding model
        - >-
          Error propagation where a flawed early assumption steers subsequent
          thoughts and tool calls off course
        - Permanent deletion of the system prompt
      answer: 2
      explanation: >-
        Because each Thought conditions on all prior Thoughts and Observations,
        an early misinterpretation can compound across remaining steps unless
        explicit reflection or validation catches it.
    - question: >-
        Why might you hide intermediate `Thought` traces from end users while
        keeping them in internal logs?
      options:
        - Hiding traces removes the need for tool schemas
        - End users are not allowed to read UTF-8 text
        - Hiding traces doubles the GPU clock speed
        - >-
          Raw reasoning traces can expose internal tool names, prompt
          instructions, or verbose trial-and-error
      answer: 3
      explanation: >-
        Internal reasoning helps debugging and evals, but streaming raw
        scratchpads to users can feel noisy or leak internal system details;
        many apps show brief status updates ("Searching orders...") instead.
scenario:
  prompt: >
    Your team built a classic text-based ReAct agent that prompts the model to
    output `Thought: ...`, `Action: search[...]`, and parses it with regex.

    In production, two problems keep happening:

    1. Roughly 8% of turns fail regex parsing because the model writes `Action:
    search("...")` or adds markdown bolding.

    2. On multi-hop questions, the agent sometimes states a final answer after
    step 1 before checking the second fact.


    How would you modernize this ReAct implementation to fix both issues?
  hints:
    - Replace fragile text-action parsing with native structured tool calling.
    - Consider prompt/rubric guidance and verification before answering.
  answer: >
    1. **Switch from regex parsing to native tool calling:** Use the provider's
    `tools` parameter with JSON Schema so actions are emitted as structured
    `tool_calls` rather than free-text `Action:` lines. Keep an optional
    `reasoning` field or model thinking trace for observability.

    2. **Prevent premature answers:** Update system instructions to require
    gathering and citing evidence for *all* parts of a multi-hop question before
    emitting a final response, and add a verification check or reflection step
    if the question has multiple sub-questions.

    3. **Trace every step:** Log `(thought, tool_call, observation)` spans in
    your observability tool so you can inspect where multi-hop reasoning
    derails.
---

## Beginner

The **ReAct pattern** (short for **Reasoning and Acting**) is an agent design pattern where an LLM alternates between writing a short reasoning step (*Thought*), invoking an external tool (*Action*), and reading the result (*Observation*) before deciding what to do next.

**Analogy:** Imagine solving a crossword puzzle with a dictionary beside you. You think aloud about a clue (*Thought*), look up a word (*Action*), read the definition (*Observation*), and then realize how it fits—or try another word if it does not.

```mermaid
flowchart TD
  Q["User Question"] --> T["Thought: What do I need to know?"]
  T --> A["Action: Call tool"]
  A --> O["Observation: Read tool result"]
  O --> Done{"Enough evidence?"}
  Done -- "No" --> T
  Done -- "Yes" --> Ans["Final Answer"]
```

### When to use ReAct
- **Exploratory multi-step tasks:** When the next step depends on what the previous tool returned (e.g., incident triage, research, or support debugging).
- **Dynamic recovery:** When tools can return empty results or errors that require adapting the query.

### When not to use ReAct
- **Predictable pipelines:** If you already know the exact sequence of API calls for every request, hardcoded orchestration is faster and cheaper.
- **High-stakes upfront planning:** Complex multi-file refactors or long workflows often benefit from an explicit upfront plan before acting.

## Intermediate

ReAct bridges **Chain-of-Thought** (internal reasoning) and **tool calling** (external grounding). While the original 2022 formulation used text prefixes (`Thought:`, `Action:`, `Observation:`), modern implementations use native structured tool calling paired with either reasoning-model thinking or explicit scratchpad turns.

### Trade-offs and failure modes
- **Adaptability vs. latency:** Interleaving reasoning and acting handles surprises well, but every step requires a full LLM round-trip, making deep ReAct chains slow.
- **Context snowballing:** Thoughts, tool payloads, and observations stay in the prompt, increasing token cost and distraction as the trajectory grows.
- **Reasoning-action drift:** A model may write a sensible `Thought` ("I should check order ORD-99") and then emit a `tool_call` with different arguments, or rationalize a flawed observation.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Max ReAct iterations | `5–12` steps | Balances multi-hop depth against cost and latency |
| Reasoning visibility | Internal trace vs. user status | Logs full thoughts for evals while showing clean UI progress |
| Tool output budget | `500–1,500` tokens/step | Prevents observations from drowning out prior thoughts |
| Reflection trigger | On empty/error observation | Prompts model to rethink strategy instead of repeating |

### Common mistakes
- **Parsing `Action:` with regex:** Modern LLM APIs support native `tool_calls`; regex text parsing breaks on minor formatting shifts.
- **Prompting long essays in every `Thought`:** Keep reasoning concise (1–3 sentences) so it guides the next action without burning output tokens.
- **Skipping trajectory evals:** Evaluating only the final answer misses cases where the agent got lucky despite wasted or wrong intermediate steps.

## Worked Example

This example shows a modern ReAct step using native tool calling with an optional `thought` field on a reasoning-aware wrapper, avoiding brittle regex parsing.

```python
# System prompt encourages concise reasoning before tool calls
REACT_SYSTEM_PROMPT = """
You are a support research agent.
For each step:
1. Briefly state what fact you still need and why.
2. Call the appropriate tool to verify it.
3. Never guess IDs or policies—verify every part of the user's question before answering.
"""

async def react_step(messages: list[dict], tools: list[dict]) -> tuple[str | None, list]:
    response = await llm_chat(
        messages=[{"role": "system", "content": REACT_SYSTEM_PROMPT}, *messages],
        tools=tools,
        tool_choice="auto",
    )
    # Log any accompanying reasoning text alongside tool_calls for trajectory evals
    if response.text and response.tool_calls:
        logger.info("ReAct thought: %s | actions: %s", response.text, [c.name for c in response.tool_calls])

    if not response.tool_calls:
        return response.text, []

    observations = []
    for call in response.tool_calls:
        obs = await execute_tool(call.name, call.arguments)
        observations.append({"role": "tool", "tool_call_id": call.id, "content": obs})
    return None, observations
```
