---
slug: structured-outputs
number: 134
title: Structured Outputs
track: ai-llms
summary: >-
  Enforcing JSON schemas or constrained decoding so model responses parse
  deterministically.
verifiedAt: "2026-12-04"
sources:
  - title: "Structured Outputs Guide"
    org: "OpenAI"
    url: "https://platform.openai.com/docs/guides/structured-outputs"
    type: "official-doc"
    verifiedAt: "2026-12-04"
  - title: "Pydantic JSON Schema Concepts"
    org: "Pydantic"
    url: "https://docs.pydantic.dev/latest/concepts/json_schema/"
    type: "official-doc"
    verifiedAt: "2026-12-04"
prerequisites:
  - prompt-engineering
related:
  - temperature-and-top-p
  - few-shot-prompting
  - input-validation-pydantic
quiz:
  beginner:
    - question: >-
        Why is asking an LLM "Please reply in JSON" in a plain prompt
        insufficient for production pipelines?
      options:
        - LLMs cannot generate curly braces
        - Plain JSON prompts disable streaming
        - >-
          The model may still wrap JSON in Markdown fences, add conversational
          text, or omit required fields
        - JSON costs 5x more per token
      answer: 2
      explanation: >-
        Prompt-only formatting is probabilistic: models frequently add "Here is
        your JSON:" preambles, ```json fences, or mistyped keys that crash
        `json.loads()`.
    - question: >-
        How does constrained decoding (schema-guided generation) guarantee valid
        JSON syntax?
      options:
        - It runs a regex replace after the model finishes generating
        - It converts the JSON into XML internally
        - It restarts the GPU whenever a bracket is missing
        - >-
          At each decoding step, it masks out any token that would violate the
          target JSON Schema or grammar
      answer: 3
      explanation: >-
        Constrained decoding compiles the JSON Schema into a finite-state
        machine or context-free grammar and sets invalid next-token logits to
        -infinity before sampling.
    - question: >-
        Which Python library is commonly paired with LLM Structured Outputs to
        define schemas and validate parsed objects?
      options:
        - Pydantic
        - NumPy
        - Matplotlib
        - BeautifulSoup
      answer: 0
      explanation: >-
        Pydantic `BaseModel` classes export standard JSON Schema definitions for
        the LLM API and validate/parse the returned JSON into typed Python
        objects.
  intermediate:
    - question: >-
        What is a critical limitation of constrained decoding that developers
        often overlook?
      options:
        - It cannot enforce `string` or `boolean` types
        - >-
          It guarantees syntactic schema compliance, NOT factual accuracy or
          semantic correctness
        - It only works when temperature is 2.0
        - It prevents the use of system prompts
      answer: 1
      explanation: >-
        Constrained decoding ensures the output matches the schema (e.g., an
        integer in `age`), but the model can still hallucinate a wrong integer
        if the source text is missing or ambiguous.
    - question: >-
        Why can overly strict or deeply nested JSON Schemas sometimes hurt model
        reasoning quality?
      options:
        - JSON keys are billed at double rate
        - JSON Schema disables self-attention
        - >-
          Forcing immediate adherence to rigid keys before allowing reasoning
          can cause the model to commit to a wrong answer prematurely
        - Nested objects cannot be parsed by Python
      answer: 2
      explanation: >-
        If a schema puts `answer: boolean` as the very first field, the model
        must decide `true`/`false` before writing any explanation. Putting a
        `reasoning` field first (or using a reasoning model) lets the model
        think before committing.
    - question: >-
        What happens in production if `max_tokens` is set too low when using
        Structured Outputs?
      options:
        - The model compresses the JSON keys automatically
        - The schema ignores `max_tokens`
        - The provider automatically retries with a larger limit
        - >-
          Generation stops mid-object, producing truncated, unparseable JSON
          despite schema constraints
      answer: 3
      explanation: >-
        Constrained decoding only governs which tokens are valid while
        generating; if generation hits `max_tokens` (finish_reason = `length`),
        the JSON will be cut off mid-stream and fail parsing.
scenario:
  prompt: |
    An extraction service uses a Pydantic model to request Structured Outputs
    with fields `{"is_eligible": bool, "reason": str, "discount_pct": int}`.

    Schema parsing succeeds 100% of the time, but an audit reveals two issues:
    1. Accuracy on `is_eligible` is 15% lower than when the model answered in
       freeform text.
    2. On long invoices, ~3% of responses still fail `json.loads()` with
       `EOF while parsing`.

    Diagnose both issues and propose concrete fixes.
  hints:
    - Look at the field order (`is_eligible` appears before `reason`).
    - Check what happens when an output hits `max_tokens` mid-JSON.
  answer: >
    - **Issue 1 (15% accuracy drop):** Because `is_eligible` is the first field
    in
      the JSON object, the autoregressive model must commit to `true` or `false`
      on token 2 *before* it has generated any `reason` analyzing the invoice
      rules.
      - *Fix:* Reorder the schema so `reason` (or `analysis_steps`) comes
        **first**, followed by `is_eligible` and `discount_pct`.
    - **Issue 2 (3% `EOF` parse failures):** Those long invoices are hitting
      `max_tokens` (`finish_reason == "length"`), truncating the JSON before the
      closing brace.
      - *Fix:* Check `finish_reason` before calling `json.loads()`, increase
        `max_tokens` with sufficient headroom, and make optional/verbose fields
        concise.
---

## Beginner

**Structured Outputs** force an LLM to return data conforming to an exact **JSON Schema** (or grammar) rather than unpredictable freeform prose. Instead of hoping the model remembers to close brackets and avoid Markdown code fences, the inference engine enforces the schema during token generation so downstream code can parse the response reliably.

**Analogy:** Asking for JSON in a plain prompt is like asking someone to fill out a form on a blank piece of paper—they might write notes in the margins or skip a box. Structured Outputs is like giving them an online web form where every dropdown only allows valid choices and the Submit button stays disabled until every required field is filled.

```mermaid
flowchart LR
  Schema["Pydantic / JSON Schema"] --> FSM["Compile to Grammar / FSM"]
  Logits["Model Next-Token Logits"] --> Mask["Mask Invalid Tokens (-inf)"]
  FSM --> Mask
  Mask --> Sample["Sample Valid Token"]
  Sample --> Parse["Deterministic JSON Parse"]
```

### When to use Structured Outputs
- **Data extraction & classification:** Pulling typed fields (`dates`, `enums`, `booleans`, `arrays`) from unstructured emails, PDFs, or logs.
- **UI rendering & API pipelines:** Feeding LLM outputs directly into database writes, React components, or downstream microservices.

### When NOT to use Structured Outputs
- **Open-ended prose or chat:** Conversational replies do not need rigid JSON wrappers.

## Intermediate

Modern LLM APIs and open-source serving engines (like vLLM and llama.cpp via Outlines/XGrammar) implement Structured Outputs via **constrained decoding**. The JSON Schema is compiled into a state machine that tracks valid next characters at every token position, masking out any vocabulary token that would break the schema before softmax sampling.

### Trade-offs and failure modes
- **Syntax vs. semantics:** Constrained decoding guarantees **valid structure**, not **truthfulness**. A model can still output a syntactically valid `"price": 999.00` that it hallucinated. Always pair schemas with `null`/optional escape hatches and grounding evals.
- **Field order affects accuracy:** Because LLMs generate left-to-right, placing a boolean verdict *before* a reasoning field forces the model to guess the verdict before analyzing the evidence.
- **First-request schema compilation latency:** Compiling complex nested or recursive schemas into a grammar can add noticeable latency on the very first request for a new schema (cached afterward).
- **Truncated JSON on `max_tokens`:** If generation hits the output token cap (`finish_reason == "length"`), the JSON is cut off and still fails parsing.

### Schema design guidelines

| Feature | Recommended practice | Watch out for |
| --- | --- | --- |
| Field ordering | Put `reasoning` / `evidence` before final `verdict` | Committing to labels on token 1 hurts accuracy |
| Missing data | Use `T \| null` (nullable types) | Non-nullable required fields force the model to guess |
| Enums | Keep enum values clear and mutually exclusive | Overlapping enum names confuse classification |
| Nesting depth | Keep schemas flat (`1–2` levels) | Deeply nested/recursive schemas slow grammar compilation |

### Common mistakes
- **Skipping `finish_reason` checks:** Always verify `finish_reason == "stop"` (and handle refusals) before parsing JSON.
- **Assuming schema compliance means no validation needed:** Still run Pydantic validation for business-rule invariants (e.g., `start_date <= end_date` or non-empty lists).
- **Using `temperature > 0.2` for extraction:** Keep temperature near `0` even with constrained decoding so field values remain deterministic.

## Worked Example

Here is a production pattern using **Pydantic** and the OpenAI-style `response_format` / `parse` pattern, placing `reasoning` before the final classification:

```python
from enum import Enum
from typing import Optional
from pydantic import BaseModel, Field

class Priority(str, Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"

class TicketTriage(BaseModel):
    # Put reasoning FIRST so the model analyzes evidence before committing
    reasoning: str = Field(description="Brief 1-sentence justification from the ticket.")
    priority: Priority
    affected_order_id: Optional[str] = Field(
        default=None,
        description="Order ID if explicitly present, otherwise null.",
    )

# Example JSON Schema exported to the LLM API:
schema = TicketTriage.model_json_schema()

# Simulated API response payload:
raw_json = '{"reasoning": "Customer reports checkout 500 error blocking payment.", "priority": "high", "affected_order_id": null}'

# Deterministic parse + runtime validation:
triage = TicketTriage.model_validate_json(raw_json)
assert triage.priority == Priority.HIGH
assert triage.affected_order_id is None
```

Notice how `reasoning` precedes `priority`, `affected_order_id` is explicitly `Optional` (`null` escape hatch), and `TicketTriage.model_validate_json()` guarantees type safety at runtime.
