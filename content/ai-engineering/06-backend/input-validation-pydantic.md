---
slug: input-validation-pydantic
number: 243
title: Input Validation with Pydantic
track: ai-backend
summary: >-
  Runtime schema validation and coercion for API payloads and structured LLM
  outputs.
prerequisites:
  - type-hints
related:
  - fastapi
  - structured-outputs
  - rest-api-design
quiz:
  beginner:
    - question: >-
        What happens when incoming JSON fails validation against a Pydantic
        `BaseModel` in FastAPI?
      options:
        - FastAPI silently sets invalid fields to `None`
        - The database automatically rolls back
        - >-
          Pydantic raises `ValidationError` and FastAPI returns `422
          Unprocessable Content` with field-level error details
        - Python converts the payload into a raw string
      answer: 2
      explanation: >-
        Pydantic validates types, ranges, and custom rules at runtime, and
        FastAPI translates `ValidationError` into a structured 422 response
        showing exactly which fields failed.
    - question: >-
        In Pydantic v2, which decorator validates a single field and which
        validates relationships across multiple fields?
      options:
        - '`@property` and `@staticmethod`'
        - '`@validator` and `@root_validator` from Pydantic v2'
        - '`@check_field` and `@check_all`'
        - >-
          `@field_validator` for single fields and `@model_validator` for
          cross-field checks
      answer: 3
      explanation: >-
        Pydantic v2 replaced v1's `@validator` and `@root_validator` with
        `@field_validator` and `@model_validator`.
    - question: >-
        How do you reject unknown extra JSON keys instead of silently ignoring
        them in Pydantic v2?
      options:
        - Set `model_config = ConfigDict(extra="forbid")`
        - Pass `ignore=False` to `BaseModel`
        - 'Use `dict[str, Any]` as the field type'
        - Add `# strict` at the top of the file
      answer: 0
      explanation: >-
        By default Pydantic ignores extra keys (`extra="ignore"`). Setting
        `ConfigDict(extra="forbid")` rejects unexpected fields, catching client
        typos and unapproved parameters early.
  intermediate:
    - question: >-
        Why might `temperature: float` accept the string `"0.7"` by default in
        Pydantic v2, and how do you disable that coercion when needed?
      options:
        - Pydantic never validates floats
        - >-
          Pydantic defaults to lax mode and coerces compatible types; set
          `ConfigDict(strict=True)` or `StrictFloat` to require an actual JSON
          number
        - JSON does not distinguish strings from numbers
        - Use `Field(coerce=False)`
      answer: 1
      explanation: >-
        Lax coercion is helpful for query strings and env vars, but for strict
        API or LLM tool-call contracts `ConfigDict(strict=True)` ensures `"0.7"`
        or `"true"` is rejected rather than silently coerced.
    - question: >-
        When validating JSON returned by an LLM with
        `Model.model_validate_json(raw_text)`, what is a major benefit over
        `json.loads` + manual dict checks?
      options:
        - '`model_validate_json` automatically calls the LLM again on error'
        - It bypasses all `Field` constraints
        - >-
          It parses and validates in one fast Rust-backed pass and produces
          actionable `ValidationError` paths you can feed back into a repair
          prompt
        - It stores the output in PostgreSQL automatically
      answer: 2
      explanation: >-
        Pydantic v2's `pydantic-core` parses JSON directly in Rust and reports
        exact field paths and constraint violations, which makes retry/repair
        prompts for structured LLM outputs straightforward.
    - question: >-
        What is a dangerous pitfall when writing `tags: list[str] = []` on a
        non-Pydantic Python class vs a Pydantic `BaseModel`—and what about
        `Field(default_factory=list)`?
      options:
        - 'Pydantic crashes if you use `list[str]`'
        - '`list[str]` cannot be serialized to JSON'
        - '`default_factory` shares one list across all instances'
        - >-
          Using `Field(default_factory=list)` is the clearest, safest idiom
          across both dataclasses and Pydantic models to ensure a fresh list per
          instance
      answer: 3
      explanation: >-
        While Pydantic deep-copies mutable defaults, using
        `Field(default_factory=list)` is explicit, matches `dataclasses`, and
        avoids subtle bugs when mixing models and Python classes.
scenario:
  prompt: >
    An AI agent tool-execution endpoint accepts a JSON payload:

    ```json

    {
      "model": "gpt-4o-mini",
      "max_tokens": 500000,
      "min_score": 0.9,
      "max_score": 0.2,
      "unknwon_flag": true
    }

    ```

    Currently the model is just `class RunConfig(BaseModel): model: str;
    max_tokens: int; min_score: float; max_score: float`.

    As a result, `max_tokens=500000` blows the budget, `min_score > max_score`
    causes zero search results, and typos like `unknwon_flag` are silently
    ignored.


    Design a Pydantic v2 `RunConfig` model that catches all three issues.
  hints:
    - Use `ConfigDict(extra="forbid")` for unknown keys.
    - >-
      Use `Field(ge=..., le=...)` for bounds and
      `@model_validator(mode="after")` for `min_score <= max_score`.
  answer: >
    ```python

    from typing import Literal

    from pydantic import BaseModel, ConfigDict, Field, model_validator



    class RunConfig(BaseModel):
        model_config = ConfigDict(extra="forbid")

        model: Literal["gpt-4o-mini", "gpt-4o"]
        max_tokens: int = Field(ge=1, le=16_384)
        min_score: float = Field(ge=0.0, le=1.0)
        max_score: float = Field(ge=0.0, le=1.0)

        @model_validator(mode="after")
        def check_score_range(self) -> "RunConfig":
            if self.min_score > self.max_score:
                raise ValueError("min_score must be <= max_score")
            return self
    ```

    This rejects unknown keys (`unknwon_flag`), bounds `max_tokens` and scores,
    restricts `model` to an allowlist, and enforces `min_score <= max_score`.
---

## Beginner

**Pydantic** is Python's standard library for **runtime data validation and serialization** using type annotations. While static type checkers like `mypy` check your code before it runs, Pydantic checks untrusted data—HTTP request bodies, environment variables, and LLM JSON outputs—at runtime and converts or rejects it with clear error messages.

**Analogy:** Type hints alone are like a sign on a bridge saying "Max 10 tons." Pydantic is the weigh station at the entrance that actually weighs every truck (`model_validate`) and turns away anything overweight before it damages the bridge.

```mermaid
flowchart LR
  Raw["Untrusted JSON Payload"] --> Parse["Pydantic v2 Validation"]
  Parse -- "Valid" --> Model["Typed BaseModel Instance"]
  Parse -- "Invalid" --> Err["ValidationError -> HTTP 422"]
```

### When to use Pydantic
- **API request and response schemas:** Define exact shapes, min/max lengths, numeric bounds (`Field(ge=1, le=100)`), and enum/literal allowlists.
- **Validating LLM structured outputs:** Parse model JSON with `model_validate_json(...)` so malformed or out-of-range fields are caught before reaching your database or tools.

### When simpler structures suffice
- **Internal pure-Python objects:** For trusted internal data passed between functions where runtime validation overhead is unnecessary, standard `@dataclass` or `TypedDict` is lighter.

## Intermediate

Pydantic v2 is powered by a Rust core (`pydantic-core`), making validation orders of magnitude faster than v1 while introducing cleaner, stricter APIs (`ConfigDict`, `model_validate`, `model_dump`, `@field_validator`, `@model_validator`).

### Trade-offs and failure modes
- **Lax coercion surprises:** By default, Pydantic coerces `"123"` to `123` and `"true"` to `True`. For security-sensitive fields or strict JSON APIs, enable `ConfigDict(strict=True)` or per-field `StrictInt` / `StrictBool`.
- **Silently ignored typos (`extra="ignore"`):** Without `ConfigDict(extra="forbid")`, a client sending `{"temprature": 0.2}` succeeds silently and uses the default temperature. Use `extra="forbid"` on strict request/tool schemas.
- **Validating untrusted huge strings/lists:** Unbounded `text: str` or `items: list[str]` lets a single request allocate gigabytes of memory. Always set `max_length` on strings and lists at the API boundary.
- **v1 vs v2 API drift:** Mixing legacy v1 methods (`.dict()`, `.parse_raw()`, `@validator`) with v2 triggers deprecation warnings or subtle behavior differences.

### Common Pydantic v2 validation knobs

| Feature | Usage | Purpose |
| --- | --- | --- |
| `Field(min_length=1, max_length=4000)` | String/list bounds | Prevents empty inputs and memory abuse |
| `ConfigDict(extra="forbid")` | Reject unknown keys | Catches client typos and unapproved fields |
| `ConfigDict(strict=True)` | Disable type coercion | Enforces exact JSON types |
| `@field_validator("email")` | Single-field normalization/check | Trims whitespace, lowercases, or checks format |
| `@model_validator(mode="after")` | Cross-field invariant | Validates `start_date < end_date` or `min <= max` |

### Common mistakes
- **Using `float` for money:** Use `int` (cents) or `Decimal` with `Field(ge=0)` to avoid binary floating-point rounding bugs.
- **Validating inside route bodies manually with `if/else`:** Centralizing rules in Pydantic models keeps validation reusable across FastAPI routes, CLI scripts, and background workers.

## Worked Example

This Pydantic v2 example validates an LLM extraction output—enforcing string bounds, strict types, enum values, and a cross-field rule—and shows how to handle `ValidationError`.

```python
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator, model_validator


class ExtractedTicket(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    title: str = Field(min_length=3, max_length=120)
    priority: Literal["low", "medium", "high"]
    confidence: float = Field(ge=0.0, le=1.0)
    escalate: bool = False

    @field_validator("title")
    @classmethod
    def strip_title(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("title cannot be blank")
        return cleaned

    @model_validator(mode="after")
    def high_priority_needs_confidence(self) -> "ExtractedTicket":
        if self.priority == "high" and self.confidence < 0.7:
            raise ValueError("high priority requires confidence >= 0.7")
        return self


raw_llm_json = '{"title": "DB pool exhausted", "priority": "high", "confidence": 0.5}'

try:
    ticket = ExtractedTicket.model_validate_json(raw_llm_json)
except ValidationError as exc:
    # Feed exc.errors() into logs or a bounded LLM repair retry
    print(exc.errors())
```

Because `confidence` is `0.5` for a `"high"` priority ticket, `ExtractedTicket.model_validate_json(...)` raises a structured `ValidationError` before bad data ever enters the ticketing system.
