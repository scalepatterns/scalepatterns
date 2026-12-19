---
slug: chain-of-thought
number: 143
title: Chain of Thought
track: ai-llms
summary: >-
  Eliciting intermediate reasoning steps to improve accuracy on multi-step logic
  and math.
prerequisites:
  - prompt-engineering
  - few-shot-prompting
related:
  - reasoning-models
  - structured-outputs
  - reflection
quiz:
  beginner:
    - question: What is Chain of Thought (CoT) prompting?
      options:
        - >-
          Prompting a model to write out intermediate reasoning steps before
          producing its final answer
        - Running two separate models in parallel without sharing context
        - Compressing a prompt into fewer tokens using gzip
        - Fine-tuning a model's tokenizer on math symbols
      answer: 0
      explanation: >-
        Chain of Thought asks the model to break a problem into explicit
        intermediate steps, giving it workspace in the generated tokens to
        compute and verify each part before answering.
    - question: >-
        Why does writing intermediate steps help an autoregressive transformer
        solve multi-step problems?
      options:
        - It doubles the model's parameter count during inference
        - >-
          Each generated token becomes part of the context for subsequent
          tokens, effectively giving the model more sequential computation steps
        - It disables attention over the user prompt
        - It switches the GPU from FP16 to FP64
      answer: 1
      explanation: >-
        Because a transformer performs a fixed amount of computation per token,
        emitting intermediate reasoning tokens lets it store partial results in
        the context window rather than trying to compute everything in one pass.
    - question: When does Chain of Thought prompting usually hurt more than it helps?
      options:
        - Multi-step arithmetic or logic puzzles
        - Comparing dates and eligibility rules across two clauses
        - >-
          Simple classification or extraction tasks where extra reasoning tokens
          add latency and cost with little accuracy gain
        - Writing unit tests for edge cases
      answer: 2
      explanation: >-
        For straightforward classification or extraction, CoT adds output token
        cost and latency without meaningful accuracy improvements.
  intermediate:
    - question: >-
        How does Few-shot Chain of Thought differ from Zero-shot Chain of
        Thought?
      options:
        - Zero-shot CoT only works on image inputs
        - Zero-shot CoT requires training a LoRA adapter first
        - Few-shot CoT cannot be used with structured JSON outputs
        - >-
          Few-shot CoT includes worked step-by-step examples in the prompt,
          whereas Zero-shot CoT appends a cue like "Let's think step by step"
      answer: 3
      explanation: >-
        Zero-shot CoT relies on a simple instruction cue, while Few-shot CoT
        demonstrates the exact reasoning structure and format you want the model
        to follow.
    - question: What is Self-Consistency with Chain of Thought?
      options:
        - >-
          Sampling multiple independent CoT reasoning paths at non-zero
          temperature and taking a majority vote on the final answer
        - Setting temperature to 0.0 and caching the response forever
        - Asking the model to translate its reasoning into three languages
        - Truncating the reasoning trace after 50 tokens
      answer: 0
      explanation: >-
        Self-Consistency samples diverse reasoning chains and aggregates the
        final answers (e.g., majority vote), reducing the impact of a single
        flawed step at the cost of higher compute.
    - question: >-
        When combining Chain of Thought with JSON structured outputs, why do
        engineers place the "reasoning" field before the "answer" field in the
        schema?
      options:
        - JSON parsers require alphabetical key ordering
        - >-
          Because generation is left-to-right, placing reasoning first lets the
          model condition its final answer on the step-by-step trace
        - Putting answer first doubles the input token price
        - Models cannot generate numbers after strings in JSON
      answer: 1
      explanation: >-
        Autoregressive models generate keys in schema order; if the final answer
        is emitted before the reasoning, the reasoning is just post-hoc
        rationalization rather than helping compute the answer.
scenario:
  prompt: >
    You built a loan-eligibility evaluator using an LLM with a JSON schema:

    `{"eligible": boolean, "reason": string}`.


    On multi-condition rules (e.g., income thresholds combined with
    debt-to-income

    ratios and residency exceptions), the model frequently outputs the wrong

    `eligible` boolean, even though its `reason` text contradicts the boolean.


    How do you fix this using Chain of Thought without breaking JSON parsing?
  hints:
    - Consider the order in which an autoregressive model generates JSON fields.
    - >-
      Think about whether end users need to see the internal scratchpad or only
      the final decision.
  answer: |
    1. **Reorder the JSON schema:** Put a `reasoning_steps` (or `analysis`)
       field *before* `eligible`, e.g.,
       `{"checks": [...], "reasoning": "...", "eligible": boolean, "user_summary": "..."}`.
       This forces the model to evaluate each condition before committing to the
       boolean.
    2. **Provide 2–3 few-shot CoT examples:** Show tricky edge cases where one
       rule fails or an exception applies so the model mirrors the exact check
       sequence.
    3. **Strip internal reasoning before returning to clients:** Keep
       `reasoning` in server logs for debugging and evals, while returning only
       `eligible` and `user_summary` to the user-facing API.
    4. **Monitor token latency:** Set a sensible `max_tokens` cap so reasoning
       stays concise.
---

## Beginner

**Chain of Thought (CoT)** prompting encourages an LLM to write out intermediate reasoning steps before stating its final answer. Instead of jumping straight from a complex question to a single-token conclusion, the model uses generated text as a scratchpad to break the problem down.

**Analogy:** Asking someone to multiply `47 x 38` in their head and blurt out the answer immediately leads to mistakes. Giving them a notepad to write `47 x 30 = 1410` and `47 x 8 = 376`, then adding `1410 + 376 = 1786`, makes the answer far more reliable.

```mermaid
flowchart LR
  Q["Complex question"] --> Direct["Direct answer: single forward pass"]
  Q --> CoT["CoT prompt: step-by-step trace"]
  CoT --> S1["Step 1: parse constraints"]
  S1 --> S2["Step 2: compute intermediate values"]
  S2 --> Ans["Final verified answer"]
```

### When to use Chain of Thought
- **Multi-step logic and arithmetic:** Rule evaluation, date/time calculations, word problems, and policy eligibility checks.
- **Debugging and code analysis:** Tracing variable state across branches before proposing a fix.

### When not to use Chain of Thought
- **Simple classification or extraction:** Sentiment labeling, keyword extraction, or formatting tasks rarely improve with CoT and only become slower and more expensive.

## Intermediate

A transformer performs a bounded amount of computation per generated token. When forced to answer a multi-hop question in one token, it must compress all intermediate state into a single forward pass. Chain of Thought converts **hidden depth** into **explicit sequence length**, allowing later tokens to attend to earlier intermediate results.

### Trade-offs and failure modes
- **Accuracy vs. latency and output cost:** Output tokens are slower to generate (one token per decode step) and cost more per token than input tokens. Verbose CoT can double or triple end-to-end latency.
- **Unfaithful reasoning:** A model's written chain of thought does not always reflect its true internal computation—especially if the answer is obvious or if the prompt nudges it toward a conclusion. Never treat CoT text as a formal proof.
- **Post-hoc rationalization in JSON:** If a JSON schema places `{"answer": ..., "reasoning": ...}`, the model commits to `answer` first and then writes `reasoning` to justify it. Always place `reasoning` *before* `answer`.
- **Self-consistency cost:** Sampling $k$ CoT paths and taking a majority vote improves accuracy on hard reasoning tasks, but multiplies token cost by $k$.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| CoT style | Zero-shot cue vs. 2–5 few-shot examples | Few-shot CoT enforces consistent step structure |
| Schema field order | `steps` / `reasoning` before `final_answer` | Ensures final answer conditions on intermediate work |
| Self-consistency samples ($k$) | `1` (default) or `3–5` for high-stakes offline | Trades $k\times$ cost for higher accuracy via majority vote |
| Output token cap (`max_tokens`) | Task-bounded (e.g., `300–1,000`) | Prevents runaway verbose reasoning loops |

### Common mistakes
- **Exposing raw scratchpads to end users:** Internal CoT can look repetitive or leak prompt phrasing; parse out the final field for the UI and log the trace for debugging.
- **Using CoT on reasoning-native models:** Models trained specifically for internal reasoning already generate hidden thought tokens; adding verbose "think step by step" prompts on top can add unnecessary overhead.
- **Forgetting to evaluate without CoT:** Always benchmark CoT against a direct prompt on your golden dataset so you know whether the extra latency actually buys accuracy.

## Worked Example

Below is a Pydantic schema that places structured reasoning checks **before** the final decision, ensuring the autoregressive model evaluates every rule before emitting `eligible`.

```python
from pydantic import BaseModel, Field


class RuleCheck(BaseModel):
    rule_name: str
    passed: bool
    evidence: str


class EligibilityEvaluation(BaseModel):
    # Reasoning fields come FIRST so the model computes them before the final boolean.
    rule_checks: list[RuleCheck] = Field(
        description="Evaluate each policy rule individually with brief evidence."
    )
    reasoning_summary: str = Field(
        description="Synthesize how the rule checks and any exceptions combine."
    )
    # Final decision comes LAST, conditioned on the checks above.
    eligible: bool
    user_facing_message: str


def to_api_response(eval_result: EligibilityEvaluation) -> dict[str, object]:
    """Return only the clean decision to the user; keep rule_checks for audit logs."""
    return {
        "eligible": eval_result.eligible,
        "message": eval_result.user_facing_message,
    }
```

When using Structured Outputs with this schema, the model writes `rule_checks` and `reasoning_summary` first, catching edge cases before committing to `eligible`.
