---
slug: reasoning-models
number: 144
title: Reasoning Models
track: ai-llms
summary: >-
  Models trained to spend test-time compute generating internal reasoning tokens
  before answering.
prerequisites:
  - chain-of-thought
  - token-pricing
related:
  - model-selection
  - model-routing
  - time-to-first-token
quiz:
  beginner:
    - question: What distinguishes a reasoning model from a standard chat LLM?
      options:
        - Reasoning models cannot process text prompts
        - Reasoning models have zero latency
        - >-
          Reasoning models are trained to generate internal thinking tokens at
          inference time before emitting the final answer
        - Reasoning models do not use transformer attention
      answer: 2
      explanation: >-
        Reasoning models allocate extra test-time compute—producing hidden or
        delimited reasoning tokens—to explore, verify, and backtrack before
        writing the user-facing response.
    - question: How do internal reasoning tokens affect API billing and latency?
      options:
        - They are free and instantaneous
        - They reduce output token counts to zero
        - They are billed as cached input tokens
        - >-
          They are billed as output tokens and increase Time to First Visible
          Answer
      answer: 3
      explanation: >-
        Even when reasoning tokens are hidden from the final response, the model
        still generates them autoregressively, so they count toward output
        tokens, cost, and wait time.
    - question: For which workload is a reasoning model usually the wrong choice?
      options:
        - >-
          High-throughput, low-latency autocomplete or simple sentiment
          classification
        - Solving complex multi-constraint scheduling or debugging subtle bugs
        - Formal code verification and mathematical derivations
        - Planning multi-step refactoring across unfamiliar modules
      answer: 0
      explanation: >-
        Simple classification and real-time autocomplete do not benefit from
        extended test-time deliberation and suffer from the added latency and
        token cost.
  intermediate:
    - question: What is "test-time compute scaling" in the context of reasoning models?
      options:
        - Adding more GPUs to the training cluster after deployment
        - >-
          Trading additional inference tokens (thinking time) for higher
          accuracy on hard problems without changing model weights
        - Increasing the batch size of incoming user requests
        - Quantizing model weights from FP16 to INT4
      answer: 1
      explanation: >-
        Test-time compute scaling improves problem-solving performance by
        letting the model spend more inference steps searching, verifying, and
        self-correcting before answering.
    - question: >-
        Why can setting a very small max_output_tokens limit cause a reasoning
        model to return an empty final answer?
      options:
        - Reasoning models ignore max_output_tokens
        - Small token limits disable the tokenizer
        - >-
          The token budget may be exhausted entirely by internal reasoning
          tokens before the model reaches the final answer phase
        - The model switches to image generation mode
      answer: 2
      explanation: >-
        Because internal reasoning tokens share the total output generation
        budget, capping max tokens too tightly can cut off generation
        mid-thought with no visible answer emitted.
    - question: >-
        How should prompting style change when moving from a standard chat model
        to a reasoning model?
      options:
        - Add 10 paragraphs of manual step-by-step instructions
        - Remove all context and examples from the prompt
        - Always set temperature to 2.0
        - >-
          Keep prompts clear and goal-focused with constraints and acceptance
          criteria, avoiding rigid micromanagement of how to think
      answer: 3
      explanation: >-
        Reasoning models already have learned internal deliberation strategies;
        over-specifying step-by-step phrasing can constrain their search,
        whereas clear goals and constraints work best.
scenario:
  prompt: |
    Your team upgraded a customer-facing FAQ chatbot from a standard fast model
    to a reasoning model to "make it smarter."

    Immediately, p95 Time to First Visible Token jumps from 450 ms to 9 seconds,
    monthly API spend triples, and simple greetings like "Hi, what are your
    hours?" take 4 seconds to answer.

    Diagnose why this happened and design a fix that keeps high accuracy for
    hard questions without ruining latency and cost.
  hints:
    - >-
      Consider how reasoning models handle simple queries and how reasoning
      effort / routing can be controlled.
    - >-
      Think about token budgets and separating easy FAQ lookups from complex
      troubleshooting.
  answer: |
    **Diagnosis:** Reasoning models spend test-time compute generating internal
    reasoning tokens even on trivial queries, inflating latency (TTFT) and
    output token bills without improving simple FAQ retrieval.

    **Fix:**
    1. **Route by complexity:** Use a fast, non-reasoning model (or
       deterministic intent router) for greetings, standard FAQs, and simple
       lookups. Escalate to the reasoning model only for multi-step
       troubleshooting, policy exceptions, or complex comparisons.
    2. **Tune reasoning effort:** Where supported by the API, set `reasoning`
       effort to `low` or `medium` for moderately hard tasks instead of `high`.
    3. **Stream status and bound tokens:** Show a streaming status indicator
       when escalating to the reasoning tier and set `max_output_tokens` high
       enough to cover both thinking and the final response.
---

## Beginner

**Reasoning models** are LLMs trained—typically with reinforcement learning—to spend extra **test-time compute** generating internal reasoning tokens before producing a final answer. During that internal phase, the model can break down a problem, test hypotheses, spot its own mistakes, and backtrack before committing to a user-facing response.

**Analogy:** A standard chat model is like a quiz contestant answering on instinct the moment the buzzer sounds. A reasoning model is like a chess player taking 30 seconds to calculate variations in their head before touching a piece.

```mermaid
flowchart LR
  Prompt["User prompt"] --> Think["Internal reasoning tokens"]
  Think --> Check{"Mistake spotted?"}
  Check -- "Yes" --> Backtrack["Revise approach"]
  Backtrack --> Think
  Check -- "No" --> Answer["Emit final visible answer"]
```

### When to use reasoning models
- **Hard, verifiable tasks:** Complex debugging, algorithm design, multi-constraint planning, math, and nuanced legal or policy analysis.
- **Asynchronous or agentic steps:** Background workflows where 5–30 seconds of thinking is acceptable in exchange for fewer errors.

### When not to use reasoning models
- **Latency-sensitive UX:** Real-time chat greetings, autocomplete, voice turn-taking, or simple classification where users expect sub-second responses.

## Intermediate

Reasoning models shift the scaling axis from **pretraining compute alone** to **test-time compute**. While standard models emit the first visible token immediately after prefill, reasoning models spend a variable decode phase thinking first.

### Trade-offs and failure modes
- **Accuracy vs. TTFT and cost:** Internal reasoning tokens are generated autoregressively and billed as output tokens. A single query can consume hundreds or thousands of hidden reasoning tokens before emitting one visible word, increasing both latency and spend.
- **Overthinking simple prompts:** Without routing or reasoning-effort controls, reasoning models can burn thousands of tokens deliberating over trivial inputs.
- **Budget starvation:** Because reasoning tokens and visible answer tokens share the output limit (`max_completion_tokens` / `max_output_tokens`), setting a tight cap can exhaust the budget mid-thought and yield an empty visible response.
- **Prompt over-engineering:** Explicitly instructing a reasoning model to "think step by step in 5 bullet points" can interfere with its learned internal search; clear problem statements, constraints, and evaluation criteria are more effective.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Reasoning effort | `low`, `medium`, `high` | Bounds how many internal thinking tokens the model spends |
| Max output tokens | `2,000–16,000+` | Must leave headroom for both internal thinking and final answer |
| Complexity router | Classifier or heuristic | Sends easy traffic to fast models, hard traffic to reasoning tier |
| Timeout budget | `30–120 s` | Accommodates longer decode phases without premature client aborts |

### Common mistakes
- **Using a reasoning model as a drop-in replacement for a fast chat model:** Always measure TTFT and output token cost per request before swapping models on interactive routes.
- **Setting `max_tokens` too low:** A `300`-token cap that worked on a standard model will frequently truncate a reasoning model before it finishes thinking.
- **Ignoring streaming UX:** Even if reasoning tokens are hidden, sending SSE keep-alives or status events prevents clients and proxies from timing out while the model thinks.

## Worked Example

A clean production pattern is to **route by task complexity** and configure `reasoning_effort` plus a generous output token budget only when escalating to the reasoning tier.

```python
from typing import Literal

ReasoningEffort = Literal["low", "medium", "high"]


def build_inference_config(task_type: str) -> dict[str, object]:
    """Select model tier, reasoning effort, and output budget by task complexity."""
    if task_type in {"greeting", "faq_lookup", "classification"}:
        return {
            "model": "fast-chat-model",
            "max_output_tokens": 500,
            "timeout_seconds": 10,
        }

    effort: ReasoningEffort = "medium"
    if task_type in {"root_cause_analysis", "multi_file_refactor"}:
        effort = "high"

    return {
        "model": "reasoning-model",
        "reasoning_effort": effort,
        # Include headroom for internal reasoning tokens + visible answer.
        "max_output_tokens": 8000 if effort == "high" else 4000,
        "timeout_seconds": 60,
    }
```

This keeps interactive FAQ latency low while reserving test-time compute for tasks where deliberation materially improves correctness.
