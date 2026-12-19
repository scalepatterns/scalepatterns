---
slug: tool-call-accuracy
number: 273
title: Tool Call Accuracy
track: ai-evals
summary: >-
  Evaluating whether an agent selects the right tool and supplies valid,
  accurate arguments.
prerequisites:
  - tool-calling
  - tool-call-validation
related:
  - trajectory-evals
  - structured-outputs
  - golden-datasets
quiz:
  beginner:
    - question: What does Tool Call Accuracy evaluate in an AI agent?
      options:
        - >-
          Whether the model chose the right tool, provided schema-valid
          arguments, and extracted accurate values
        - Only the final prose style of the assistant's reply
        - How fast the GPU renders CSS
        - Whether the database server is running Linux
      answer: 0
      explanation: >-
        Tool call accuracy checks three things: selecting the right function (or
        no tool when none is needed), matching the JSON parameter schema, and
        populating accurate argument values from the user's request.
    - question: >-
        A user asks "What is the weather in Tokyo?" and the model outputs a
        syntactically valid call `get_weather(city="Kyoto")`. Which check
        failed?
      options:
        - JSON schema syntax
        - Argument value accuracy
        - Network TLS handshake
        - Rate limiting
      answer: 1
      explanation: >-
        The tool name and schema types are valid, but the argument value
        ("Kyoto" instead of "Tokyo") is factually wrong relative to the user's
        prompt.
    - question: >-
        Why should tool-call evals include negative cases where no tool should
        be called?
      options:
        - Because LLMs cannot output plain text without a tool
        - To double the API billing cost
        - >-
          To test if the agent over-triggers tools when a simple direct answer
          or clarification is appropriate
        - To force the agent into an infinite loop
      answer: 2
      explanation: >-
        Agents frequently over-call tools on greetings, out-of-scope requests,
        or ambiguous queries where asking a clarifying question is safer than
        guessing parameters.
  intermediate:
    - question: >-
        Why is exact string matching on the entire tool-call JSON often too
        brittle for evaluating arguments like search queries?
      options:
        - JSON keys are always encrypted
        - Tool calls never contain strings
        - Python dicts cannot be compared
        - >-
          Semantically equivalent search strings (e.g., "refund policy" vs
          "return policy") should often pass even if wording differs slightly
      answer: 3
      explanation: >-
        Exact match is ideal for enums, IDs, dates, and booleans, but free-text
        parameters like `query` or `reason` benefit from normalized comparison,
        regex/AST checks, or an LLM judge.
    - question: >-
        You add 15 new tools with overlapping descriptions to an agent and Tool
        Selection Accuracy drops from 95% to 74%. What is the most direct cause?
      options:
        - >-
          Tool schema bloat and ambiguous tool descriptions confusing the
          router/model
        - Python's asyncio event loop ran out of memory
        - The vector database lost its HNSW index
        - Output tokens became cheaper
      answer: 0
      explanation: >-
        Exposing many overlapping tools crowds the context and blurs tool
        boundaries, causing the model to pick near-duplicate functions or invent
        parameters.
    - question: >-
        What is the best way to evaluate Tool Call Accuracy quickly in CI
        without hitting live third-party APIs?
      options:
        - Run against production payment and email APIs on every commit
        - >-
          Mock or stub tool responses deterministically and inspect the emitted
          tool-call payloads directly
        - Disable tool calling during CI
        - Only check HTTP 200 on the health endpoint
      answer: 1
      explanation: >-
        Single-turn tool-call accuracy can be evaluated cleanly against mocked
        tool definitions by asserting on the model's emitted `tool_name` and
        `arguments` without side effects or network flakiness.
scenario:
  prompt: |
    Your travel-booking agent has 12 tools (`search_flights`, `book_flight`,
    `cancel_flight`, `search_hotels`, etc.). Users complain that the agent
    sometimes calls `cancel_flight` when they only asked about cancellation
    fees, and occasionally passes dates in `MM/DD/YYYY` instead of ISO
    `YYYY-MM-DD`.

    How do you build a Tool Call Accuracy eval suite that catches both issues
    before deployment?
  hints:
    - >-
      Break evaluation into tool selection (including "no tool"), schema
      validation, and argument correctness.
    - >-
      Include adversarial/ambiguous queries that should NOT trigger mutating
      tools.
  answer: >
    1. **Decompose Tool Call Accuracy into three layers:**
       - **Selection accuracy:** Did the model pick `expected_tool` (or `NO_TOOL` for policy questions like "What is your cancellation fee?")?
       - **Schema validity:** Do arguments pass strict Pydantic / JSON Schema validation (e.g., ISO `YYYY-MM-DD` date regex)?
       - **Argument accuracy:** Do IDs, dates, cities, and enums match the golden values?
    2. **Add negative and no-tool test cases:** Explicitly include queries about
    fees, policies, and incomplete requests where calling `cancel_flight` or
    `book_flight` is an automatic failure.

    3. **Evaluate with mocked tools in CI:** Run the suite without live API side
    effects on every prompt or tool-schema change, and gate merges on 0%
    unauthorized mutating tool calls.
---

## Beginner

**Tool call accuracy** measures whether an LLM agent chooses the right external function for a user request, formats the arguments according to the tool's schema, and fills in accurate parameter values—including knowing when *not* to call any tool at all.

**Analogy:** Imagine a receptionist with a desk full of forms (refund form, booking form, FAQ binder). Tool call accuracy checks three things: did they grab the right form, did they put the date in the date box instead of the name box, and did they copy the customer's actual flight number?

```mermaid
flowchart TD
  Prompt["User Request + Tool Schemas"] --> Model["LLM Emits Tool Call (or Text)"]
  Model --> S1["1. Tool Selection: Right tool or NO_TOOL?"]
  S1 --> S2["2. Schema Check: Valid types and enums?"]
  S2 --> S3["3. Argument Accuracy: Exact IDs, dates, intent?"]
  S3 --> Pass["Tool Call Accuracy Score"]
```

### When to measure tool call accuracy
- **Function-calling assistants and agents:** Whenever an LLM triggers database queries, internal APIs, or external integrations.
- **After editing tool descriptions or adding new tools:** Adding one new tool often degrades selection accuracy on existing tools.

### When tool call accuracy alone is not enough
- **Multi-step workflows:** When an agent must chain 4–5 dependent calls and recover from tool errors, use **trajectory evals** as well.

## Intermediate

Evaluating tool calls requires separating **tool selection**, **syntactic schema conformance**, and **semantic argument correctness**. Conflating them into a single exact-match check either misses subtle bugs or falsely fails valid paraphrases.

### Trade-offs and failure modes
- **Exact match vs. semantic match:** Strict equality works well for IDs, enums, numbers, and ISO dates, but fails unfairly on free-text arguments like `search_query="best Italian food NYC"` vs `"top Italian restaurants New York"`. Use field-level comparators.
- **Over-eager tool calling:** Models often invoke a tool when the answer is already in conversation history or when the user is only asking a hypothetical question ("How do I cancel?").
- **Hallucinated parameter values:** Even with constrained decoding (structured outputs), a model can invent a plausible-looking `user_id` or default date instead of asking the user for missing required information.
- **Schema bloat:** Passing 20+ tools with vague descriptions increases selection confusion and input token latency.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Selection accuracy gate | `>= 95%` (higher for mutating tools) | Prevents wrong-action execution |
| Schema conformance | `100%` (with strict mode/Pydantic) | Eliminates runtime parser crashes |
| Negative (`NO_TOOL`) ratio | `15%–25%` of test set | Catches over-triggering on non-action queries |
| Field comparator | `Exact` (IDs/enums) / `Judge` (free text) | Avoids brittle false negatives |

### Common mistakes
- **Testing only happy-path tool triggers:** If every test case expects a tool call, you will never catch an agent that triggers tools unnecessarily.
- **Hitting live APIs in unit/CI evals:** Live endpoints introduce network flakiness and side effects; stub tool execution when scoring single-turn tool-call accuracy.

## Worked Example

Here is a field-aware Python evaluator that separates tool selection, Pydantic schema validation, and per-field argument accuracy:

```python
from datetime import date
from pydantic import BaseModel, ValidationError

class SearchFlightsArgs(BaseModel):
    origin: str
    destination: str
    depart_date: date  # Enforces ISO YYYY-MM-DD

TOOL_SCHEMAS = {"search_flights": SearchFlightsArgs}

def eval_tool_call(predicted: dict | None, expected: dict | None) -> dict:
    # Case 1: Expected no tool call
    if expected is None:
        ok = predicted is None
        return {"selection_ok": ok, "schema_ok": ok, "args_ok": ok}

    if predicted is None or predicted["name"] != expected["name"]:
        return {"selection_ok": False, "schema_ok": False, "args_ok": False}

    schema = TOOL_SCHEMAS[expected["name"]]
    try:
        parsed = schema.model_validate(predicted["arguments"])
    except ValidationError:
        return {"selection_ok": True, "schema_ok": False, "args_ok": False}

    # Exact check on structured fields
    args_ok = (
        parsed.origin.upper() == expected["arguments"]["origin"].upper()
        and parsed.destination.upper() == expected["arguments"]["destination"].upper()
        and str(parsed.depart_date) == expected["arguments"]["depart_date"]
    )
    return {"selection_ok": True, "schema_ok": True, "args_ok": args_ok}
```

Separating `selection_ok`, `schema_ok`, and `args_ok` pinpoints whether a failure came from confusing tool descriptions, bad date formatting, or misreading the user's city.
