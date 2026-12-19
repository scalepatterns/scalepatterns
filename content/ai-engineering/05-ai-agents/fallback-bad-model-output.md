---
slug: fallback-bad-model-output
number: 201
title: Fallback for Bad Model Output
track: ai-agents
summary: >-
  Recovering from malformed JSON, invalid tool args, or refusals via repair
  prompts and retries.
prerequisites:
  - structured-outputs
  - tool-calling
related:
  - tool-call-validation
  - stop-conditions
  - model-fallbacks
quiz:
  beginner:
    - question: What is a common example of "bad model output" in an agent pipeline?
      options:
        - 'Malformed JSON, missing required fields, or hallucinated tool names'
        - A fast 200 OK response from a health check
        - A valid PostgreSQL index scan
        - A deterministic unit test passing in CI
      answer: 0
      explanation: >-
        Even strong models occasionally emit trailing markdown fences around
        JSON, omit required keys, violate enum constraints, or invent a tool
        name that does not exist.
    - question: What is a "repair prompt" (self-correction retry)?
      options:
        - Rebooting the server whenever JSON parsing fails
        - >-
          Sending the exact validation error back to the model so it can fix its
          output on the next attempt
        - Asking the end user to write valid JSON themselves
        - Deleting the user's account
      answer: 1
      explanation: >-
        Models are very good at fixing syntax or schema errors when shown the
        exact Pydantic or JSON Schema error message, typically succeeding on the
        first retry.
    - question: >-
        Why must output-repair retries be strictly bounded (e.g., max 1–2
        attempts)?
      options:
        - Boundless retries reduce token cost to zero
        - JSON parsers only allow two retries per process
        - >-
          Unlimited repair retries can loop forever if the model cannot satisfy
          an impossible constraint
        - Retries automatically change the schema definition
      answer: 2
      explanation: >-
        If a prompt is ambiguous or contradictory, the model may fail validation
        repeatedly. Bounding retries ensures you fall back to a safe error or
        backup model instead of spinning.
  intermediate:
    - question: >-
        A model wraps valid JSON inside ```json ... ``` markdown fences despite
        instructions not to. What is the cheapest first recovery step?
      options:
        - Immediately escalate to a more expensive reasoning model
        - Re-embed the entire knowledge base
        - Fail the entire user request with HTTP 500
        - >-
          Strip markdown code fences and extract the JSON object
          deterministically before paying for an LLM retry
      answer: 3
      explanation: >-
        Lightweight deterministic cleanup (stripping code fences or whitespace)
        fixes common formatting quirks in microseconds with zero extra token
        cost.
    - question: >-
        When should you switch to a backup model (model fallback) rather than
        retrying the same model with a repair prompt?
      options:
        - >-
          When the primary model repeatedly fails schema validation, emits an
          unexpected refusal, or returns upstream 5xx/429 errors
        - Never; always retry the same prompt 10 times
        - Only when the user's name starts with a vowel
        - On every single request regardless of success
      answer: 0
      explanation: >-
        If one repair turn does not fix the output—or the primary provider is
        throttling or falsely refusing—falling back to a different model or
        deterministic safe response restores reliability.
    - question: >-
        Why can a repair retry still fail if you only say `"Invalid output, try
        again"` without details?
      options:
        - Vague messages automatically trigger a circuit breaker
        - >-
          Without the specific field name and validation rule that failed, the
          model often repeats the exact same mistake
        - Models cannot read messages shorter than 20 words
        - Adding details disables JSON mode
      answer: 1
      explanation: >-
        Actionable feedback—such as `"Field 'date' must match YYYY-MM-DD; got
        'next Friday'"`—tells the model precisely what to correct.
scenario:
  prompt: >
    Your invoice-extraction agent parses PDF text into a strict Pydantic schema.

    About 4% of calls fail:

    - Half fail because the model wraps JSON in markdown fences or uses `"N/A"`
    for a numeric `total` field.

    - The other half fail when a rare multi-currency invoice causes the small
    primary model to omit `currency` twice in a row.


    Design a layered fallback pipeline to maximize parse success while keeping
    latency and cost low.
  hints:
    - >-
      Order recovery from cheapest/fastest (deterministic cleanup) to targeted
      repair, then model fallback, then graceful human/error escalation.
  answer: >
    1. **Layer 1 — Constrained decoding + deterministic cleanup:** Enable native
    Structured Outputs (`json_schema`) where available, and strip markdown
    fences (` ```json `) before `model_validate_json`.

    2. **Layer 2 — Bounded repair prompt (max 1–2 retries):** On
    `ValidationError`, feed back the exact field path and constraint (e.g.,
    `"total must be a float or null, not 'N/A'"`) at low temperature.

    3. **Layer 3 — Escalation / model fallback:** If the small model still fails
    after 1–2 repair turns, escalate that single request to a stronger fallback
    model.

    4. **Layer 4 — Graceful terminal fallback:** If all tiers fail, return a
    structured partial-extraction status and route the document to a human
    review queue rather than silently dropping or corrupting data.
---

## Beginner

**Fallback for bad model output** is the set of defensive recovery steps your application runs when an LLM returns unusable output—such as broken JSON, missing required fields, an unknown tool name, or an unexpected refusal. Because LLMs are probabilistic, your code must handle imperfect outputs gracefully instead of crashing.

**Analogy:** Think of a form submission on a website. If a user types `"tomorrow"` into a date field, the system does not crash; it highlights the exact field with a clear error message, gives them a chance to fix it, and offers a help option if they still get stuck.

```mermaid
flowchart TD
  Out["Raw Model Output"] --> Clean["Deterministic cleanup (strip fences)"]
  Clean --> Valid{"Passes Pydantic / policy?"}
  Valid -- "Yes" --> Ok["Proceed safely"]
  Valid -- "No" --> Retry{"Repair attempts < max?"}
  Retry -- "Yes" --> Repair["Send exact error back to LLM"]
  Repair --> Clean
  Retry -- "No" --> Escalate["Fallback model or safe user message"]
```

### When to add output fallbacks
- **Structured extraction & tool calling:** Any pipeline that parses model output into JSON, SQL, or function arguments needs validation and recovery.
- **Small or open-weight models:** Smaller models are fast and cheap but more likely to slip on strict formatting without constrained decoding.

### When simple validation is enough
- **Free-form chat:** Plain prose replies rarely fail parsing; basic safety and length checks are usually sufficient.

## Intermediate

A strong recovery pipeline follows an **escalation ladder** from cheapest to most expensive: deterministic normalization, targeted repair prompts, fallback models, and finally a safe user-facing degradation.

### Trade-offs and failure modes
- **Repair latency vs. accuracy:** Every repair round-trip adds a full LLM call to tail latency. Constrained decoding (native JSON Schema mode) eliminates syntax errors upfront so repair retries are reserved for semantic/business-rule failures.
- **Context pollution during repair:** Appending 3 failed attempts and error tracebacks bloats the conversation. Once repair succeeds, keep only the valid output in long-lived thread state if possible.
- **False refusals:** Safety-tuned models occasionally refuse benign requests containing sensitive keywords. Falling back to a secondary model or rephrasing with clearer policy context can recover without failing the user.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Deterministic pre-clean | Always on | Strips markdown fences and stray prose around JSON |
| Max repair retries | `1–2` attempts | Fixes minor schema/format slips without infinite loops |
| Repair temperature | `0.0–0.2` | Keeps correction focused and deterministic |
| Fallback model trigger | After `1–2` failed repairs | Escalates hard cases from a small model to a stronger one |

### Common mistakes
- **Using `eval()` or unsafe regex hacks on broken JSON:** Always use a strict parser (`json.loads` / `pydantic`) after safe fence stripping.
- **Hiding the validation error:** Returning `"Try again"` forces the model to guess what broke; include the exact field path and expected type.
- **Silent fallbacks with fabricated data:** If extraction fails completely, never invent default numbers—surface an explicit error or human-review state.

## Worked Example

This Python helper implements a 3-tier recovery ladder: fence cleanup, bounded Pydantic repair retries with exact error feedback, and fallback to a stronger model.

```python
import re
from pydantic import BaseModel, ValidationError

class InvoiceExtract(BaseModel):
    invoice_id: str
    currency: str
    total: float

def strip_code_fences(text: str) -> str:
    cleaned = text.strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
    cleaned = re.sub(r"\s*```$", "", cleaned)
    return cleaned.strip()

async def parse_with_fallback(prompt: str, max_repairs: int = 2) -> InvoiceExtract:
    messages = [{"role": "user", "content": prompt}]
    raw = await call_llm(model="small-fast-model", messages=messages)

    for attempt in range(max_repairs + 1):
        try:
            return InvoiceExtract.model_validate_json(strip_code_fences(raw))
        except ValidationError as exc:
            if attempt < max_repairs:
                err_summary = "; ".join(f"{e['loc']}: {e['msg']}" for e in exc.errors())
                messages.append({"role": "assistant", "content": raw})
                messages.append({
                    "role": "user",
                    "content": f"Fix JSON validation errors and return ONLY valid JSON: {err_summary}",
                })
                raw = await call_llm(model="small-fast-model", messages=messages, temperature=0.0)
            else:
                # Final escalation to stronger fallback model
                raw = await call_llm(model="frontier-fallback-model", messages=messages[:1], temperature=0.0)
                return InvoiceExtract.model_validate_json(strip_code_fences(raw))
```
