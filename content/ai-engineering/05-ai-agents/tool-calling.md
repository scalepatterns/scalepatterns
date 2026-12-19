---
slug: tool-calling
number: 194
title: Tool Calling
track: ai-agents
summary: "Structured model outputs requesting external function execution with validated arguments."
prerequisites:
  - structured-outputs
  - prompt-engineering
related:
  - tool-execution-workflows
  - tool-design
  - tool-call-validation
quiz:
  beginner:
    - question: What does an LLM actually do when it makes a tool call?
      options:
        - It directly executes Python or SQL code inside its neural network weights
        - It emits a structured request naming a tool and JSON arguments for the host application to run
        - It opens an outbound TCP socket from the GPU cluster to the target API
        - It modifies its own weights to store the result of the external operation
      answer: 1
      explanation: >-
        An LLM cannot execute code or call APIs by itself. Tool calling means the
        model generates structured output (tool name, call ID, and JSON arguments)
        that your application runtime parses, validates, and executes.
    - question: Why are JSON Schemas attached to tool definitions in the model request?
      options:
        - To compress the model's KV cache by 50%
        - To replace authentication tokens when calling third-party APIs
        - To describe each tool's purpose, parameter names, types, and required fields so the model formats arguments correctly
        - To permanently save conversation history in a relational database
      answer: 2
      explanation: >-
        Tool definitions include a name, description, and JSON Schema for parameters.
        The model uses these definitions to decide when a tool is appropriate and
        which arguments to populate.
    - question: What happens after the host application executes a requested tool?
      options:
        - The tool output is appended to the conversation as a tool result message and sent back to the model
        - The user session is immediately terminated
        - The model weights are re-trained on the tool output
        - The JSON Schema is deleted from the system prompt
      answer: 0
      explanation: >-
        Tool calling is a round-trip protocol: the model requests a call, the host
        runs the function and returns the result linked by tool call ID, and the
        model uses that result to continue reasoning or answer the user.
  intermediate:
    - question: >-
        A model returns `tool_calls` with valid JSON syntax, but the `amount`
        field is `-50` for a refund function. What should happen next?
      options:
        - Execute the refund anyway because JSON parsing succeeded
        - Silently drop the tool call and return an empty string to the user
        - Reject the call in application-side validation and return a structured error message to the model
        - Increase the model's temperature to 1.5 and retry
      answer: 2
      explanation: >-
        Schema conformance or valid JSON does not guarantee business-logic
        validity. The host runtime must validate ranges, permissions, and state
        before execution, returning an actionable error to the model if invalid.
    - question: >-
        Why does placing dozens of overlapping tool definitions in every request
        degrade tool-calling accuracy?
      options:
        - Tool schemas consume context tokens and increase ambiguity between similar functions
        - JSON Schema disables streaming token generation across all providers
        - Models can only parse a maximum of two JSON keys per tool
        - Adding tools automatically lowers the model's context window to 4k tokens
      answer: 0
      explanation: >-
        Every tool definition occupies input tokens and competes for attention.
        Many overlapping tools increase wrong-tool selection and argument
        confusion, so keeping the active tool set small and distinct improves
        reliability.
    - question: >-
        Which `tool_choice` setting forces the model to emit a tool call rather
        than plain text on that turn?
      options:
        - "`none`"
        - "`auto`"
        - "`required` (or naming a specific function)"
        - "`off`"
      answer: 2
      explanation: >-
        Setting `tool_choice` to `auto` lets the model choose text or tools,
        `none` forbids tool calls, and `required` (or specifying a particular
        tool name) constrains the model to emit a tool call.
scenario:
  prompt: |
    You are building a customer support agent with 28 tools across billing, shipping, CRM, and Slack.
    In production logs, you observe two issues:
    1. The model frequently picks `update_ticket` instead of `update_order_shipping` when users ask to change a delivery address.
    2. Occasionally the model invents an `order_id` like `"ORD-0000"` instead of asking the user for it.

    What changes would you make to the tool-calling setup to fix both issues?
  hints:
    - Look at tool count, overlapping descriptions, and whether parameters are clearly marked or constrained.
    - Consider how the model behaves when a required identifier is missing from context.
  answer: |
    1. **Reduce and disambiguate active tools:** Route by intent or keep only the relevant subset (e.g., 4–8 tools) per turn, and rewrite `update_ticket` vs `update_order_shipping` descriptions to state explicit boundaries ("Updates support ticket status/notes only; does NOT modify order shipping addresses").
    2. **Constrain schemas and missing-input behavior:** Make `order_id` required in the schema, document its exact format (`pattern` or description), and instruct the system prompt and tool description to ask the user when an ID is not present in conversation history rather than guessing.
    3. **Validate before execution:** Verify `order_id` exists and belongs to the authenticated user in application code; if invalid, return a clear error telling the model the ID was not found so it can ask the user.
---

## Beginner

**Tool calling** (also called function calling) is a capability where an LLM outputs a structured request—naming a function and providing JSON arguments—instead of plain prose, asking your application to run an external action or lookup. The model never runs the function itself; your backend executes the code, captures the output, and feeds the result back into the conversation so the model can form a grounded final answer.

**Analogy:** A restaurant diner cannot walk into the kitchen and cook. Instead, the diner writes a structured order ticket for the kitchen staff, waits for the dish to come back, and then decides whether to order dessert or pay the bill.

```mermaid
sequenceDiagram
  participant User
  participant App as Host App
  participant LLM
  participant Tool as External Function

  User->>App: "What is the weather in Tokyo?"
  App->>LLM: Prompt + tool schemas
  LLM-->>App: tool_call("get_weather", {"city": "Tokyo"})
  App->>Tool: Execute get_weather("Tokyo")
  Tool-->>App: {"temp_c": 22, "condition": "Clear"}
  App->>LLM: Append tool result (matching call_id)
  LLM-->>App: "It is currently 22°C and clear in Tokyo."
```

### When to use tool calling
- **Live or private data:** Fetching current inventory, database rows, or user account details not in training weights.
- **Deterministic computation:** Running exact math, date arithmetic, or SQL queries instead of letting the model guess.
- **Controlled side effects:** Creating tickets, sending notifications, or updating records through audited APIs.

### When not to use tool calling
- **Pure text tasks:** Summarizing, translating, or rewriting text already present in the prompt.
- **High-volume deterministic pipelines:** If a fixed script can route or transform data without reasoning, skip the LLM round-trip.

## Intermediate

Tool calling introduces a boundary between **probabilistic generation** (the LLM choosing a tool and arguments) and **deterministic execution** (your application validating and running code). Reliability depends on both the schema sent to the model and the runtime guards around execution.

### Trade-offs and failure modes
- **Context overhead vs. capability:** Tool JSON Schemas are serialized into input tokens on every turn. Exposing 30+ tools inflates latency and cost while diluting attention, which raises wrong-tool selection rates.
- **Parallel vs. sequential tool calls:** Many models can emit multiple `tool_calls` in one turn (e.g., fetching weather for two cities at once). Parallel calls cut round-trips, but dependent steps (search first, then fetch by ID) must execute sequentially.
- **Hallucinated arguments:** Even with strict JSON Schema mode (`strict: true` where supported), a model can invent plausible-looking IDs or pass semantically invalid values that satisfy types (like a past date for a new booking).
- **Prompt injection via tool results:** Untrusted text returned by a tool (web pages, emails, ticket bodies) enters the model's context and can attempt to trigger unauthorized subsequent tool calls.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Active tools per turn | `3–10` tools | Keeps selection accurate and prompt token overhead low |
| `tool_choice` mode | `auto`, `required`, `none`, or named | Controls whether the model may answer directly or must call a tool |
| Parallel tool calls | `enabled` for reads, `disabled` for ordered writes | Balances round-trip latency against strict execution ordering |
| Schema strictness | `strict: true` + `additionalProperties: false` | Eliminates unexpected keys and missing required fields |

### Common mistakes
- **Trusting model arguments without validation:** Treating JSON Schema conformance as authorization or business-rule validation.
- **Returning raw stack traces:** Sending huge exception dumps back to the model wastes tokens and confuses recovery; return concise, actionable error messages instead.
- **Missing `tool_call_id` matching:** Most chat APIs require every assistant `tool_calls` entry to be followed by matching `tool` role messages referencing the exact `id`, or the next API call will fail with a `400` error.

## Worked Example

Below is a complete, minimal tool-calling round-trip in Python using an OpenAI-compatible chat completions structure, showing schema definition, argument validation, and returning the result by `tool_call.id`.

```python
import json
from pydantic import BaseModel, Field, ValidationError

# 1. Define the validated argument schema
class OrderLookupArgs(BaseModel):
    order_id: str = Field(pattern=r"^ORD-\d{4,8}$")

# 2. Tool schema sent to the LLM
TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "get_order_status",
            "description": "Look up shipping status for an order ID (format ORD-1234). Ask the user if unknown.",
            "parameters": {
                "type": "object",
                "properties": {
                    "order_id": {"type": "string", "description": "Order ID like ORD-4821"}
                },
                "required": ["order_id"],
                "additionalProperties": False,
            },
        },
    }
]

def run_get_order_status(raw_args: str, current_user_id: str) -> str:
    try:
        args = OrderLookupArgs.model_validate_json(raw_args)
    except ValidationError as exc:
        return json.dumps({"error": f"Invalid arguments: {exc.errors()[0]['msg']}"})

    # Enforce ownership in application code, never trust the LLM alone
    record = db_find_order(order_id=args.order_id, user_id=current_user_id)
    if record is None:
        return json.dumps({"error": f"Order {args.order_id} not found for this user."})
    return json.dumps({"order_id": record.id, "status": record.status, "eta": record.eta})
```

When the model responds with `assistant_msg.tool_calls`, the host appends the assistant message, executes `run_get_order_status`, appends a `{"role": "tool", "tool_call_id": call.id, "content": result}` message, and calls the model again for the user-facing reply.
