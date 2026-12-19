---
slug: temperature-and-top-p
number: 130
title: Temperature and Top-p
track: ai-llms
summary: >-
  Sampling controls that shape output randomness versus determinism during token
  generation.
prerequisites:
  - transformer-architecture
related:
  - structured-outputs
  - prompt-engineering
  - few-shot-prompting
quiz:
  beginner:
    - question: >-
        What does setting `temperature = 0` (greedy decoding) do during token
        generation?
      options:
        - Forces the model to output random words from the vocabulary
        - Doubles the model's context window
        - Always selects the single highest-probability token at each step
        - Disables the system prompt
      answer: 2
      explanation: >-
        At temperature 0, the model picks the argmax token at every decoding
        step, maximizing determinism and consistency for tasks like extraction
        or classification.
    - question: How does `top_p` (nucleus sampling) filter candidate tokens?
      options:
        - It always keeps exactly `p` tokens regardless of probability
        - It caps the maximum output length at `p` words
        - It removes all punctuation tokens from the vocabulary
        - >-
          It keeps the smallest set of top-ranked tokens whose cumulative
          probability reaches `p`
      answer: 3
      explanation: >-
        Nucleus sampling sorts tokens by probability and keeps only the top
        candidates whose probabilities sum to at least `top_p`, cutting off the
        unlikely long tail dynamically.
    - question: >-
        Which sampling setting is best suited for extracting invoice fields into
        JSON?
      options:
        - 'temperature = 0.0 (or <= 0.2), top_p = 1.0'
        - 'temperature = 1.5, top_p = 1.0'
        - 'temperature = 2.0, top_p = 0.1'
        - Random seed disabled with high temperature
      answer: 0
      explanation: >-
        Structured extraction requires deterministic, faithful adherence to the
        source text and schema, so near-zero temperature minimizes creative
        drift or invalid syntax.
  intermediate:
    - question: >-
        How does temperature `T` mathematically modify the raw logits `z_i`
        before softmax?
      options:
        - 'It adds T to every logit: z_i + T'
        - 'It divides each logit by T: z_i / T'
        - It multiplies each probability by T after softmax
        - It drops any logit smaller than T
      answer: 1
      explanation: >-
        Softmax computes `exp(z_i / T) / sum(exp(z_j / T))`. Values `T < 1`
        sharpen the distribution toward the top token, while `T > 1` flattens it
        and raises the chance of lower-ranked tokens.
    - question: >-
        Why do most LLM API guidelines recommend tuning either `temperature` OR
        `top_p`, rather than aggressively lowering both?
      options:
        - Setting both causes an HTTP 500 error on all providers
        - top_p overrides temperature = 0 and forces random sampling
        - >-
          Both restrict token diversity; tuning one while leaving the other at
          default makes behavior predictable and easier to calibrate
        - Combining them doubles token billing
      answer: 2
      explanation: >-
        Temperature reshapes the probability curve while `top_p` truncates its
        tail. Adjusting both simultaneously creates interacting effects that are
        harder to reason about and tune reliably.
    - question: >-
        Even with `temperature = 0`, why can two identical API calls to a hosted
        frontier LLM occasionally return slightly different outputs?
      options:
        - Temperature 0 still samples uniformly from the top 5 tokens
        - HTTPS headers alter the softmax calculation
        - The tokenizer randomizes subword merges per request
        - >-
          Floating-point non-associativity in batched GPU kernels and MoE
          routing can flip near-tied token logits
      answer: 3
      explanation: >-
        When two candidate tokens have nearly identical logits, tiny numerical
        differences from dynamic batching or Mixture-of-Experts routing on GPUs
        can change which token wins the argmax.
scenario:
  prompt: |
    Your team built a support-ticket classifier that outputs JSON with a
    category and priority. In staging, developers set `temperature = 0.9` and
    `top_p = 0.95` copied from a creative writing demo.

    In production, 12% of classifications flip categories on identical re-runs,
    and occasional responses invent non-existent priority labels.

    Explain why these sampling settings caused the issue and what configuration
    you should deploy instead.
  hints:
    - >-
      Consider how `T = 0.9` flattens probabilities when two categories are
      close, or allows low-probability tokens into the nucleus.
    - Pair low temperature with schema enforcement.
  answer: |
    - **Why it failed:** `temperature = 0.9` keeps the probability distribution
      relatively flat, giving runner-up tokens a significant chance of being
      sampled—causing inconsistent labels across identical inputs and
      increasing the risk of drifting off-schema.

    **Recommended configuration**
    1. **Set `temperature = 0.0` (or `0.1`)** and leave `top_p = 1.0` so the
       model consistently picks the highest-probability classification.
    2. **Enforce Structured Outputs (JSON Schema / enum constraints)** so the
       model is constrained at decoding time to only valid `category` and
       `priority` enum values.
    3. **Run repeat-run evals** on a golden dataset to verify determinism and
       classification accuracy before shipping.
---

## Beginner

**Temperature** and **top-p** (nucleus sampling) are decoding parameters that control how an LLM chooses the next token from its predicted probability distribution. Together, they let you trade off **deterministic consistency** (ideal for code, JSON, and extraction) against **creative diversity** (useful for brainstorming or varied phrasing).

**Analogy:** Imagine ordering dinner from a menu ranked by how much you want each dish. **Temperature** controls how adventurous you feel—at `0`, you always order your #1 favorite; at `1.2`, your #3 or #4 choice looks nearly as tempting. **Top-p** draws a cutoff line down the menu once the cumulative likelihood reaches `p` (for example, `90%`), crossing out bizarre options at the bottom before you pick.

```mermaid
flowchart LR
  Logits["Raw Model Logits"] --> Scale["Divide by Temperature (z / T)"]
  Scale --> Softmax["Softmax -> Token Probabilities"]
  Softmax --> TopP["Top-p Filter (keep cumulative <= p)"]
  TopP --> Sample["Sample Next Token"]
```

### When to use low temperature (`0.0 – 0.2`)
- **Classification, extraction, and tool calling:** You want repeatable, factual outputs that stick closely to the prompt and schema.
- **Code generation and SQL:** Minimizes syntax errors and invented identifiers.

### When to use moderate temperature (`0.6 – 1.0`)
- **Brainstorming, copywriting, and conversational variety:** Prevents repetitive phrasing when generating multiple alternatives.

## Intermediate

At each generation step, the Transformer's output head produces a vector of raw scores (logits $z_i$) across the entire vocabulary. Temperature $T$ scales those logits before the softmax function:

$$P(x_i) = \frac{\exp(z_i / T)}{\sum_j \exp(z_j / T)}$$

- **$T \to 0$ (Greedy):** All probability mass collapses onto the single highest logit.
- **$T = 1.0$:** Uses the model's unscaled learned distribution.
- **$T > 1.0$:** Flattens differences between logits, raising the odds of rare tokens.

After softmax, **top-p** sorts tokens in descending order and retains the smallest prefix whose probabilities sum to $\ge p$, then re-normalizes and samples.

### Trade-offs and failure modes
- **High temperature hallucination:** Raising $T > 1.0$ does not make a model "smarter"—it only boosts low-probability tokens, which quickly degrades into factual errors, broken syntax, or gibberish above ~`1.3`.
- **Repetition loops at `T = 0`:** Pure greedy decoding can occasionally get stuck repeating a phrase if an initial token traps the model in a high-probability loop.
- **Non-determinism even at `T = 0`:** Hosted APIs batch requests on GPUs; floating-point rounding differences across batch sizes can flip near-tied logits.

### Recommended parameter presets

| Use case | `temperature` | `top_p` | Notes |
| --- | --- | --- | --- |
| JSON extraction / classification | `0.0 – 0.1` | `1.0` | Maximum consistency; pair with schema constraints |
| Code generation / RAG Q&A | `0.0 – 0.3` | `1.0` | Grounded and predictable |
| General chat / summarization | `0.5 – 0.7` | `1.0` | Natural phrasing without drifting |
| Brainstorming / creative drafts | `0.8 – 1.0` | `0.9 – 0.95` | Diverse ideas while trimming absurd tail tokens |

### Common mistakes
- **Setting both `temperature` and `top_p` to extreme values:** Alter one knob at a time and leave the other at its default (`1.0`).
- **Using high temperature to fix a bad prompt:** If outputs are generic or wrong, improve the instructions, context, or few-shot examples rather than raising temperature.
- **Forgetting reasoning-model restrictions:** Many reasoning models fix or ignore `temperature` and `top_p` because internal chain-of-thought sampling is calibrated during RL training.

## Worked Example

Consider a decoding step where the model outputs logits for 4 candidate next tokens: `"Paris": 4.0`, `"Lyon": 2.5`, `"London": 1.0`, `"Banana": -2.0`. Here is how `temperature` and `top_p` change the selection probabilities in Python:

```python
import numpy as np

tokens = ["Paris", "Lyon", "London", "Banana"]
logits = np.array([4.0, 2.5, 1.0, -2.0])

def sample_probs(logits: np.ndarray, temp: float, top_p: float) -> dict[str, float]:
    scaled = logits / temp
    probs = np.exp(scaled - np.max(scaled))
    probs /= probs.sum()

    # Sort descending and apply top-p nucleus cutoff
    idx = np.argsort(probs)[::-1]
    cum = np.cumsum(probs[idx])
    keep = cum <= top_p
    keep[0] = True  # Always keep at least the top token
    # Include the first token that crosses top_p
    first_cross = np.argmax(cum >= top_p)
    keep[: first_cross + 1] = True

    filtered = np.zeros_like(probs)
    filtered[idx[keep]] = probs[idx[keep]]
    filtered /= filtered.sum()
    return {t: round(float(p), 4) for t, p in zip(tokens, filtered)}

print("Low temp (T=0.3, p=1.0):", sample_probs(logits, temp=0.3, top_p=1.0))
print("Default  (T=1.0, p=0.9):", sample_probs(logits, temp=1.0, top_p=0.9))
print("High     (T=1.5, p=1.0):", sample_probs(logits, temp=1.5, top_p=1.0))
```

Observed behavior:
- At **`T = 0.3, p = 1.0`**, `"Paris"` gets **~99.3%** probability, making output nearly deterministic.
- At **`T = 1.0, p = 0.9`**, `"Paris"` (~79%) and `"Lyon"` (~18%) together exceed `0.90`, so `"London"` and `"Banana"` are zeroed out before sampling.
- At **`T = 1.5, p = 1.0`**, `"Lyon"` and `"London"` gain significant probability, increasing variety at the risk of wrong answers.
