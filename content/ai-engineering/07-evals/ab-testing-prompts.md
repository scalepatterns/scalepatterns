---
slug: ab-testing-prompts
number: 262
title: A/B Testing Prompts
track: ai-evals
summary: >-
  Controlled online experiments comparing prompt variants on user-facing
  outcomes.
verifiedAt: "2026-12-04"
sources:
  - title: "Prompt A/B Testing Documentation"
    org: "Langfuse"
    url: "https://langfuse.com/docs/prompt-management/features/a-b-testing"
    type: "official-doc"
    verifiedAt: "2026-12-04"
  - title: "Evaluation Best Practices"
    org: "OpenAI"
    url: "https://platform.openai.com/docs/guides/evaluation-best-practices"
    type: "official-doc"
    verifiedAt: "2026-12-04"
prerequisites:
  - regression-evals-in-ci
related:
  - ab-testing-models
  - user-feedback-loops
  - multi-armed-bandits
  - golden-datasets
quiz:
  beginner:
    - question: >-
        What does online A/B testing of prompts measure that offline golden
        datasets cannot?
      options:
        - Whether the prompt parses as valid UTF-8
        - Exact GPU VRAM allocation on the inference server
        - >-
          Real user behavior—such as thumbs-up rate, task completion, edits, or
          conversion—under live traffic
        - Whether a JSON schema compiles in Python
      answer: 2
      explanation: >-
        Offline evals measure proxy quality on fixed test cases, whereas online
        A/B tests measure how real users actually react to prompt variants in
        production.
    - question: >-
        Why should prompt assignment in an A/B test typically be sticky per user
        or session rather than purely random on every turn?
      options:
        - Sticky assignment reduces prompt token count by half
        - Random per-turn assignment is illegal in HTTP
        - Sticky assignment eliminates the need for logging
        - >-
          Switching prompt styles mid-conversation creates jarring, inconsistent
          behavior and contaminates session-level metrics
      answer: 3
      explanation: >-
        If Turn 1 uses Prompt A (concise) and Turn 2 uses Prompt B (detailed),
        the user experience degrades and you cannot cleanly attribute session
        success to either variant.
    - question: >-
        What must you pass before launching a new prompt variant into a live A/B
        test?
      options:
        - Offline regression evals and safety/schema checks
        - A full base-model pretraining run
        - Deleting all previous prompt versions
        - Raising temperature to 1.8
      answer: 0
      explanation: >-
        Never expose live users to an untested prompt. Offline regression evals
        catch broken formatting, policy leaks, and obvious quality drops first.
  intermediate:
    - question: 'What is "peeking" in an online A/B test, and why is it dangerous?'
      options:
        - Logging the prompt version ID in Langfuse or Opik
        - >-
          Stopping the experiment early as soon as p < 0.05 appears mid-test,
          which drastically inflates false-positive winner declarations
        - Hashing user_id before bucketing traffic
        - Running a two-proportion z-test after reaching planned sample size
      answer: 1
      explanation: >-
        Repeatedly checking p-values and stopping early when a variant looks
        ahead turns a 5% false-positive rate into 20–30%+. Pre-commit to a
        sample size (or use sequential testing).
    - question: >-
        Why should every prompt A/B test track guardrail metrics alongside the
        primary success metric?
      options:
        - Guardrail metrics force 50/50 traffic splits to become 90/10
        - Guardrail metrics replace sample size calculations
        - >-
          A prompt that boosts engagement or clicks might simultaneously spike
          hallucinations, token cost, or p99 latency
        - Providers require guardrail metrics for TLS termination
      answer: 2
      explanation: >-
        For example, a chattier prompt might raise initial thumbs-up rate while
        doubling output tokens and latency. Guardrails protect cost, latency,
        and safety.
    - question: >-
        How should you handle prompt caching when A/B testing two system prompts
        on shared traffic?
      options:
        - Alternate Variant A and B inside the same user session
        - Concatenate both system prompts into one request
        - Disable all logging on Variant B
        - >-
          Keep static prefixes identical where possible and route/tag each
          variant cleanly so cache hit rates are measured per variant
      answer: 3
      explanation: >-
        Changing the very first tokens of a prompt can alter prefix-cache hit
        rates and TTFT; tracking cost and latency per variant reveals whether a
        prompt change hurts cache efficiency.
scenario:
  prompt: >
    Your team wants to test a new "concise & direct" system prompt (Variant B)
    against the current detailed prompt (Variant A) for a customer support
    assistant. Yesterday, an engineer flipped it on for 2 hours, saw Variant B
    had a 3% higher thumbs-up rate across 120 sessions, and wants to ship
    Variant B to 100% of users today.


    Explain why that 2-hour check is unreliable and design a proper prompt A/B
    test.
  hints:
    - >-
      Address sample size / statistical power, time-of-day bias, sticky
      user/session assignment, and guardrail metrics (escalation rate, latency,
      token cost).
    - Include offline gating before launch and clear stopping rules.
  answer: >
    - **Why the 2-hour check is unreliable:** `n = 120` sessions has huge
    statistical uncertainty (a 3% difference is well within random noise), a
    2-hour window introduces time-of-day/cohort bias, and stopping as soon as a
    metric looks positive ("peeking") inflates false positives.


    **Proper A/B test design**

    1. **Offline gate first:** Run Variant B through the golden regression suite
    (schema, faithfulness, safety) before exposing any users.

    2. **Deterministic sticky bucketing:** Hash `user_id` (or `session_id`) +
    `experiment_id` to assign 50/50 (or 90/10 ramp -> 50/50) consistently across
    turns and sessions.

    3. **Pre-calculate sample size:** Compute required `n` per variant for your
    baseline rate and minimum detectable effect (e.g., detecting a 2–3% lift at
    80% power, $\alpha = 0.05$) and run for at least 7 full days to cover
    weekday/weekend cycles.

    4. **Primary + guardrail metrics:** Primary = resolution rate without human
    escalation (or explicit thumbs-up); Guardrails = p95 latency, cost per
    session, and async faithfulness score. Ship Variant B only if primary
    improves significantly without violating guardrails.
---

## Beginner

**A/B testing prompts** is a controlled online experiment where live users are randomly (and consistently) split between two or more prompt versions—Control (A) and Treatment (B)—to measure which performs better on real user outcomes.

**Analogy:** Before a restaurant chain prints 10,000 new menus, it gives half the tables Menu A and half Menu B for two weeks, then compares how often diners order dessert, ask the waiter for clarification, or send dishes back.

```mermaid
flowchart TD
  Req["Incoming User Request"] --> Hash["Deterministic Hash on user_id"]
  Hash -- "50%" --> PromptA["Prompt v1: Control"]
  Hash -- "50%" --> PromptB["Prompt v2: Treatment"]
  PromptA --> LogA["Log Trace + Outcome + Cost"]
  PromptB --> LogB["Log Trace + Outcome + Cost"]
  LogA --> Stats["Compare Metrics at Planned Sample Size"]
  LogB --> Stats
```

### When to A/B test prompts
- **After passing offline evals:** When a new prompt looks promising on your golden dataset and you want to verify real user impact (resolution rate, edits, retention, conversion).
- **Testing tone, length, or UX framing:** Subtle differences in conciseness or follow-up suggestions are hard to judge offline without real user reactions.

### When not to A/B test prompts
- **Low-traffic internal tools:** If you only get 20 queries a week, an A/B test will take months to reach statistical power—rely on golden datasets and user interviews instead.
- **Unvalidated or risky changes:** Never A/B test a prompt that has not passed offline safety and schema checks.

## Intermediate

Prompt A/B testing follows classical experimentation rules, with LLM-specific wrinkles around **session stickiness**, **sparse feedback**, and **token/cache side effects**.

### Trade-offs and failure modes
- **Peeking and underpowered tests:** Checking results every hour and stopping as soon as $p < 0.05$ causes high false-positive rates. Pre-compute sample size from baseline conversion/satisfaction rate and Minimum Detectable Effect (MDE), and run across full weekly cycles.
- **Sparse explicit feedback:** Only a small fraction of users click thumbs-up/down. Pair explicit votes with **implicit behavioral signals** (follow-up correction rate, copy-code clicks, support escalation rate, or session abandonment).
- **Sticky bucketing vs. novelty effects:** Hash `user_id` + `experiment_id` so returning users see a consistent assistant personality, and tag every trace with `prompt_version` and `experiment_variant` in your observability platform.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Traffic split | `90/10` ramp -> `50/50` | Limits blast radius early, maximizes statistical power at 50/50 |
| Significance level ($\alpha$) | `0.05` (two-sided) | Bounds false-positive winner rate to 5% |
| Statistical power ($1 - \beta$) | `0.80` | 80% chance of detecting a true effect of size MDE |
| Minimum duration | `7–14` days | Smooths weekday vs. weekend traffic shifts |

### Common mistakes
- **Changing prompt + model + retrieval at once:** Bundling multiple changes makes it impossible to know which change drove the outcome.
- **Ignoring cost and latency guardrails:** A prompt that gains +1% satisfaction while doubling output tokens and p95 latency may be a net loss.

## Worked Example

Here is how to size and analyze a prompt A/B test cleanly in Python using a two-proportion z-test once the planned sample size is reached:

```python
import hashlib
import math

def assign_variant(user_id: str, experiment_id: str) -> str:
    digest = hashlib.sha256(f"{experiment_id}:{user_id}".encode()).hexdigest()
    bucket = int(digest[:8], 16) % 100
    return "B" if bucket < 50 else "A"

def two_proportion_z_test(succ_a: int, n_a: int, succ_b: int, n_b: int) -> tuple[float, float]:
    p_a = succ_a / n_a
    p_b = succ_b / n_b
    p_pool = (succ_a + succ_b) / (n_a + n_b)
    se = math.sqrt(p_pool * (1 - p_pool) * (1 / n_a + 1 / n_b))
    z = (p_b - p_a) / se
    # Approximate two-sided p-value using complementary error function
    p_value = math.erfc(abs(z) / math.sqrt(2))
    return round(z, 3), round(p_value, 4)

# Example after 2,000 sessions per variant:
# Variant A: 1,240 resolved (62.0%), Variant B: 1,330 resolved (66.5%)
z_score, p_val = two_proportion_z_test(1240, 2000, 1330, 2000)
# z_score = 2.968, p_val = 0.003 -> statistically significant at alpha = 0.05
```

Notice how deterministic hashing ensures sticky assignment per user, and evaluating only after reaching `n = 2,000` per arm avoids peeking bias.
