---
slug: model-selection
number: 141
title: Model Selection
track: ai-llms
summary: >-
  Choosing between frontier, mid-tier, and small models based on task
  complexity, latency, and cost.
prerequisites:
  - token-pricing
  - context-windows
related:
  - model-routing
  - open-vs-closed-models
  - distillation
quiz:
  beginner:
    - question: >-
        Why is using the largest frontier model for every task in an application
        usually a poor default?
      options:
        - >-
          Simple tasks like classification or extraction pay unnecessary token
          cost and higher latency for capability they do not need
        - Frontier models cannot output JSON
        - Frontier models do not support system prompts
        - Small models always have larger context windows than frontier models
      answer: 0
      explanation: >-
        Matching model tier to task complexity avoids paying frontier prices and
        waiting for slower generation on straightforward classification,
        routing, or extraction calls.
    - question: >-
        Which task is typically the best candidate for a small or mid-tier
        model?
      options:
        - Ambiguous multi-step architectural planning across large codebases
        - >-
          Intent classification, entity extraction, or simple formatting with
          clear examples
        - Open-ended novel scientific synthesis
        - Debugging subtle race conditions without hints
      answer: 1
      explanation: >-
        Narrow, well-defined tasks with clear schemas or few-shot examples are
        reliably handled by smaller, faster, lower-cost models.
    - question: What should drive a model upgrade or downgrade decision in production?
      options:
        - Public leaderboard rankings alone
        - The length of the model's marketing name
        - >-
          Evaluations on your own golden dataset measuring task accuracy,
          latency, and cost per request
        - Choosing whichever model was released most recently
      answer: 2
      explanation: >-
        Public benchmarks rarely reflect your domain's exact prompts, edge
        cases, and latency targets; task-specific evals give reliable evidence.
  intermediate:
    - question: >-
        You notice a small model fails 15% of complex edge cases, while a
        frontier model succeeds on 98% but costs 10x more. What architecture
        balances both?
      options:
        - Run the frontier model twice on every request
        - Disable structured outputs on both models
        - Increase temperature on the small model to 1.8
        - >-
          Use a cascade or router: send easy/common queries to the small model
          and escalate uncertain or complex queries to the frontier model
      answer: 3
      explanation: >-
        Model routing or cascading lets the fast, cheap model handle the bulk of
        traffic while reserving frontier compute for hard cases.
    - question: >-
        When evaluating models for a real-time voice or autocomplete feature,
        which metric often matters most alongside accuracy?
      options:
        - Time to First Token (TTFT) and inter-token latency
        - Training dataset size in terabytes
        - Number of supported languages in the tokenizer
        - Total disk size of the checkpoint
      answer: 0
      explanation: >-
        Interactive UX depends heavily on TTFT and streaming speed; a slightly
        more accurate model that stalls for 3 seconds can break the user flow.
    - question: >-
        Why can a well-prompted or fine-tuned small model sometimes outperform a
        default frontier model on a narrow production task?
      options:
        - Small models have infinite context windows
        - >-
          Targeted examples or fine-tuning align the small model tightly to the
          exact schema and domain distribution at a fraction of the latency
        - Small models ignore system prompts less often by skipping attention
        - Frontier models cannot follow JSON schemas
      answer: 1
      explanation: >-
        Specialization on a narrow task distribution (via few-shot prompts,
        distillation, or LoRA) often beats general-purpose capability in both
        consistency and speed.
scenario:
  prompt: |
    You are building an email triage pipeline that processes 500,000 support
    emails per day. Each email needs:
    1. Category classification (`billing`, `bug`, `feature`, `spam`)
    2. Priority extraction (`low`, `medium`, `high`)
    3. A draft reply for complex `billing` disputes only (~10% of volume)

    A teammate proposes using a single frontier reasoning model for all three
    steps. How would you redesign the model selection strategy and validate it?
  hints:
    - >-
      Separate high-volume structured classification from low-volume nuanced
      drafting.
    - >-
      Think about how to prove a smaller model meets quality bars before
      shipping.
  answer: |
    1. **Split by task complexity:** Use a small, fast model (or fine-tuned
       classifier) for steps 1 and 2 (`category` and `priority`) across all
       500,000 emails, using structured JSON output.
    2. **Reserve frontier compute for hard cases:** Route only the ~10%
       complex `billing` disputes (step 3) to a frontier or mid-tier model that
       excels at nuanced policy reasoning and tone.
    3. **Validate on a golden dataset:** Sample 500–1,000 real labeled emails,
       benchmark accuracy, schema compliance, p95 latency, and cost per 1,000
       emails across candidate tiers before committing.
    4. **Monitor drift:** Track escalation rates and human-edit rates on draft
       replies after launch so you catch quality regressions early.
---

## Beginner

**Model selection** is the practice of choosing the right LLM tier—small, mid-tier, or frontier—for each task in your system based on required reasoning depth, latency budget, and cost. Rather than using one flagship model for everything, effective AI systems match model capability to the difficulty of each step.

**Analogy:** You do not hire a senior heart surgeon to take a patient's temperature at the front desk. A trained nurse handles routine intake quickly and affordably, while the specialist steps in for complex diagnoses.

```mermaid
flowchart TD
  Task["Incoming AI task"] --> Simple{"Narrow classification or extraction?"}
  Simple -- "Yes" --> Small["Small / fast model"]
  Simple -- "No" --> Latency{"Strict real-time latency?"}
  Latency -- "Yes" --> Mid["Mid-tier balanced model"]
  Latency -- "No" --> Frontier["Frontier or reasoning model"]
```

### When to pick a smaller model
- **High-volume, narrow tasks:** Classification, sentiment tagging, PII detection, query rewriting, and schema extraction.
- **Strict latency budgets:** Autocomplete, voice assistants, and inline UI helpers where sub-second response matters.

### When to pick a frontier or reasoning model
- **Complex synthesis and planning:** Multi-step code generation, ambiguous policy interpretation, and long-context analysis where errors are expensive.

## Intermediate

Model selection is a multi-objective optimization across **quality, latency, cost, and operational control**. Choosing blindly from public leaderboards often leads to overpaying for simple steps or under-serving domain-specific edge cases.

### Trade-offs and failure modes
- **Capability vs. cost and latency:** Frontier models handle ambiguity and instruction following best, but they cost significantly more per token and have higher Time to First Token (TTFT) and slower output rates.
- **Benchmark mismatch:** Public benchmarks measure general knowledge or competition math, which may not correlate with your exact JSON schema, tone, or proprietary jargon.
- **Prompt fragility on smaller models:** Smaller models are more sensitive to ambiguous instructions and multi-constraint prompts; moving down a tier often requires simplifying the prompt or adding few-shot examples.
- **Single-model lock-in:** Hardcoding one provider and model ID across your codebase makes it painful to swap tiers when pricing changes or an endpoint degrades.

### Tunable knobs

| Dimension | Typical choice | Purpose |
| --- | --- | --- |
| Task tiering | Small for routing, frontier for synthesis | Cuts cost without sacrificing final answer quality |
| Golden eval threshold | Domain-specific accuracy & schema pass rate | Verifies a cheaper model meets quality bars |
| Latency SLA | p95 TTFT and total generation time | Ensures interactive features stay responsive |
| Fallback model | Secondary tier or provider | Preserves availability during rate limits or outages |

### Common mistakes
- **Using a reasoning model for simple formatting:** Reasoning models spend extra time and tokens generating internal thought chains that add latency without helping simple extraction.
- **Optimizing only for input price:** Output tokens are typically priced several times higher than input tokens; verbose models can erase apparent per-token savings.
- **Skipping re-evaluation after switching models:** Prompts tuned for one model family often behave differently on another, especially around tool calling and abstention.

## Worked Example

A practical way to select a model is to run a lightweight **evaluation matrix** against a labeled golden dataset, comparing quality, p95 latency, and cost per 1,000 requests across candidate tiers.

```python
from dataclasses import dataclass


@dataclass
class ModelEvalResult:
    model_name: str
    accuracy: float          # 0.0 to 1.0 on golden dataset
    schema_pass_rate: float  # 0.0 to 1.0 valid JSON outputs
    p95_latency_ms: int
    cost_per_1k_reqs_usd: float


def select_best_model(
    candidates: list[ModelEvalResult],
    min_accuracy: float = 0.94,
    min_schema_pass: float = 0.99,
    max_p95_ms: int = 1200,
) -> ModelEvalResult | None:
    """Pick the lowest-cost model that satisfies all quality and latency SLAs."""
    eligible = [
        c for c in candidates
        if c.accuracy >= min_accuracy
        and c.schema_pass_rate >= min_schema_pass
        and c.p95_latency_ms <= max_p95_ms
    ]
    if not eligible:
        return None
    return min(eligible, key=lambda c: c.cost_per_1k_reqs_usd)
```

If no single model meets both the accuracy and cost/latency targets, use the small model as the default and route low-confidence or complex cases to the frontier tier.
