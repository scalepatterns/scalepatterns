---
slug: few-shot-prompting
number: 133
title: Few-shot Prompting
track: ai-llms
summary: >-
  Providing input-output demonstrations inside the prompt to guide format and
  edge cases.
prerequisites:
  - prompt-engineering
related:
  - structured-outputs
  - system-prompts
  - temperature-and-top-p
quiz:
  beginner:
    - question: What distinguishes few-shot prompting from zero-shot prompting?
      options:
        - >-
          Few-shot prompting includes a small number of input-output examples
          directly in the prompt
        - Few-shot prompting updates the model's neural network weights
        - Few-shot prompting disables the attention mechanism
        - 'Few-shot prompting requires at least 10,000 labeled examples'
      answer: 0
      explanation: >-
        Zero-shot gives only instructions, whereas few-shot includes 2–5+
        concrete input-output demonstrations in the prompt so the model learns
        the desired pattern in-context.
    - question: >-
        Why do few-shot examples often outperform long paragraphs of
        instructions for formatting or classification?
      options:
        - Examples are billed at 0 tokens
        - >-
          Demonstrations show exact edge-case boundaries and output structure
          unambiguously
        - Examples automatically set temperature to 0
        - Models ignore instructions when examples are absent
      answer: 1
      explanation: >-
        Showing 3 concrete examples communicates nuance, tone, and edge-case
        decisions far more precisely than abstract prose rules.
    - question: What is a key drawback of adding 20 few-shot examples to every prompt?
      options:
        - It breaks UTF-8 tokenization
        - It prevents the model from using JSON
        - It increases input token cost and latency on every request
        - It deletes the system prompt
      answer: 2
      explanation: >-
        Every example consumes input tokens on every API call, increasing
        billing and prefill latency; beyond ~3–8 well-chosen examples, returns
        often diminish.
  intermediate:
    - question: >-
        What happens if all of your few-shot examples share the same output
        label (e.g., all `"positive"`)?
      options:
        - The model becomes more accurate on `"negative"` examples
        - Prompt caching fails
        - The API rejects the prompt
        - The model exhibits majority-label bias and over-predicts `"positive"`
      answer: 3
      explanation: >-
        In-context learning is sensitive to label distribution and ordering.
        Imbalanced examples bias the model toward the dominant or most recent
        label in the demonstrations.
    - question: >-
        When should you consider dynamic few-shot selection (retrieving examples
        per query) instead of static examples?
      options:
        - >-
          When the task spans dozens of categories or complex SQL/code patterns
          that cannot all fit in a static prompt
        - When there are only 2 possible output classes
        - When you want to maximize prefix cache hits across all queries
        - Dynamic selection is always worse than zero-shot
      answer: 0
      explanation: >-
        Retrieving the top-k most similar labeled examples for each query helps
        on broad, multi-domain tasks—though it trades off prefix cacheability
        because the prompt prefix changes per request.
    - question: What is "few-shot prompting vs. fine-tuning" as a progression path?
      options:
        - Always fine-tune before trying few-shot prompting
        - >-
          Start with zero-shot, add 3–5 few-shot examples for tricky edge cases,
          and fine-tune only if cost, latency, or accuracy still falls short
        - Few-shot prompting and fine-tuning cannot be used together
        - Fine-tuning eliminates the need for evaluation datasets
      answer: 1
      explanation: >-
        Few-shot prompting requires no training pipeline and iterates in
        minutes. Fine-tuning is justified when you have hundreds/thousands of
        validated examples and want to bake the behavior into weights to save
        prompt tokens or boost accuracy.
scenario:
  prompt: |
    Your team built a zero-shot prompt to classify customer feedback into 4
    labels: `BUG`, `FEATURE_REQUEST`, `BILLING`, and `PRAISE`.

    On an eval set, the model keeps confusing complaints about slow loading
    (`BUG`) with requests for an offline mode (`FEATURE_REQUEST`), and sometimes
    outputs `"Bug Report"` instead of `"BUG"`.

    Design a few-shot prompting strategy to fix both issues without exploding
    token cost.
  hints:
    - >-
      Balance the examples across all 4 labels and specifically target the `BUG`
      vs `FEATURE_REQUEST` boundary.
    - Keep examples concise and place them in a static prefix for caching.
  answer: |
    - **Why zero-shot struggled:** Abstract label names leave boundary cases
      ambiguous, and without concrete demonstrations the model occasionally
      drifts on label casing/formatting.

    **Few-shot design**
    1. **Add 4–6 balanced, concise examples** covering every label (`BUG`,
       `FEATURE_REQUEST`, `BILLING`, `PRAISE`), with at least two examples
       explicitly illustrating the boundary between broken/slow existing
       behavior (`BUG`) and net-new capabilities (`FEATURE_REQUEST`).
    2. **Keep examples short** (1–2 lines each, ~150–250 tokens total) and
       place them right after the static system instructions so **prompt
       caching** reuses the prefix across all classification calls.
    3. **Pair with Structured Outputs** (enum constraint on the 4 labels) and
       re-run the eval set to verify boundary accuracy improved.
---

## Beginner

**Few-shot prompting** (also called *in-context learning*) is the technique of including a handful of concrete **input-output examples** directly inside the prompt before asking the model to process a new input. Instead of only describing what you want, you *show* the model how to handle real cases.

**Analogy:** Imagine teaching someone to sort incoming mail into four bins. Giving them a written policy manual helps, but handing them four already-sorted envelopes (*"This one goes in Billing, this one goes in Urgent"*) makes the pattern click immediately.

```mermaid
flowchart LR
  Inst["Instructions & Rules"] --> Ex1["Example 1: Input -> Output"]
  Ex1 --> Ex2["Example 2: Input -> Output"]
  Ex2 --> Ex3["Example 3: Edge Case -> Output"]
  Ex3 --> Query["New Input -> Model Generates Output"]
```

### When to use few-shot prompting
- **Nuanced classification boundaries:** Clarifying gray areas where two categories overlap.
- **Consistent tone, style, or formatting:** Showing exact phrasing, field names, or `null` handling.
- **Domain-specific transformations:** Mapping natural language into a custom DSL, SQL dialect, or internal schema.

### When to skip few-shot prompting
- **Simple tasks where zero-shot already scores >98%:** Extra examples add token cost without measurable gain.
- **Reasoning models on open-ended math/logic:** Some reasoning models perform best with clear zero-shot problem statements rather than rigid step-by-step imitation.

## Intermediate

LLMs adapt their next-token probabilities based on patterns present in the context window. Well-chosen demonstrations anchor both **label space** (exact valid outputs) and **decision boundaries** (how ambiguous inputs map to labels).

### Trade-offs and failure modes
- **Label & recency bias:** If examples are imbalanced (e.g., 4 positive, 1 negative) or grouped all-positive then all-negative, the model often over-predicts the majority or final label. Always balance and interleave classes.
- **Token cost vs. diminishing returns:** Going from 0 to 3–5 examples often yields a large accuracy jump; going from 10 to 30 examples rarely helps proportionally and inflates input token cost on every request.
- **Static vs. dynamic examples:** Static few-shot examples sit in the prompt prefix and benefit from **prompt caching**. Dynamic few-shot (retrieving top-k similar examples via embeddings per query) can improve accuracy on large label spaces, but breaks prefix caching.

### Few-shot calibration knobs

| Knob | Typical range | Guidance |
| --- | --- | --- |
| Number of examples (`k`) | `2 – 8` | Cover every class plus 1–2 hard edge cases |
| Class balance | Equal per label | Shuffle order so the last example does not bias output |
| Example length | Minimal representative snippet | Strip irrelevant fields to save input tokens |
| Placement | After static instructions | Keeps prefix cacheable across requests |

### Common mistakes
- **Only showing easy happy-path examples:** Models need demonstrations of `null`, missing fields, and borderline cases to handle production noise.
- **Using inconsistent formatting across examples:** Even a tiny mismatch (like trailing commas or differing key order) teaches the model inconsistent output structure.
- **Forgetting to test zero-shot first:** Always measure a zero-shot baseline on your eval set so you know whether the extra example tokens actually improve accuracy.

## Worked Example

Here is a concise, balanced **4-shot prompt** using chat turns (`user` / `assistant` pairs) to resolve `BUG` vs. `FEATURE_REQUEST` ambiguity:

```python
FEW_SHOT_MESSAGES = [
    {
        "role": "system",
        "content": (
            "Classify the ticket into exactly one label: "
            "BUG, FEATURE_REQUEST, BILLING, or PRAISE."
        ),
    },
    # Balanced, interleaved examples targeting edge cases
    {"role": "user", "content": "Ticket: Dashboard charts take 45s to load since yesterday."},
    {"role": "assistant", "content": "BUG"},
    {"role": "user", "content": "Ticket: Can you add a dark mode toggle to settings?"},
    {"role": "assistant", "content": "FEATURE_REQUEST"},
    {"role": "user", "content": "Ticket: I was charged twice for my May renewal."},
    {"role": "assistant", "content": "BILLING"},
    {"role": "user", "content": "Ticket: Love the new keyboard shortcuts, huge time saver!"},
    {"role": "assistant", "content": "PRAISE"},
    # Edge case: slow/broken existing export vs. new format request
    {"role": "user", "content": "Ticket: Would be great if CSV export also supported Parquet."},
    {"role": "assistant", "content": "FEATURE_REQUEST"},
]

def classify_ticket(ticket_text: str) -> list[dict[str, str]]:
    return [
        *FEW_SHOT_MESSAGES,
        {"role": "user", "content": f"Ticket: {ticket_text}"},
    ]
```

Notice how all 5 demonstrations are short (~120 tokens total), balanced across classes, and share an identical `Ticket: ...` format, while keeping the entire `FEW_SHOT_MESSAGES` prefix cacheable across requests.
