---
slug: distillation
number: 151
title: Distillation
track: ai-llms
summary: >-
  Training a smaller, faster student model to mimic a larger teacher model on
  narrow tasks.
prerequisites:
  - model-selection
  - lora-fine-tuning
related:
  - model-routing
  - lora-fine-tuning
  - synthetic-test-data
quiz:
  beginner:
    - question: What is knowledge distillation in LLM engineering?
      options:
        - >-
          Training a smaller, faster student model to reproduce the outputs or
          behavior of a larger, more capable teacher model
        - Deleting unused tokens from a prompt
        - Converting a Python script into a binary executable
        - Running a larger model at higher temperature
      answer: 0
      explanation: >-
        Distillation transfers task-specific capability from an expensive
        teacher model into a compact student model that runs much faster and
        cheaper in production.
    - question: >-
        Why do teams use distillation instead of keeping the teacher model in
        production?
      options:
        - Teacher models cannot output text
        - >-
          The student model cuts inference latency and token/GPU cost
          dramatically while matching teacher quality on a narrow, well-defined
          task
        - Student models automatically gain general knowledge beyond the teacher
        - Distillation removes the need for any evaluation dataset
      answer: 1
      explanation: >-
        A specialized student model does not need broad world knowledge; it only
        needs to match the teacher on one production task at a fraction of the
        cost and latency.
    - question: What is a key requirement before starting a distillation pipeline?
      options:
        - Disabling all logging in production
        - At least 100 billion parameters in the student model
        - >-
          Representative production inputs and a reliable way to filter or
          verify the teacher's generated labels
        - Removing all validation schemas
      answer: 2
      explanation: >-
        Distillation learns from the teacher's outputs; if the teacher makes
        mistakes on noisy inputs and you do not filter them, the student learns
        those errors.
  intermediate:
    - question: >-
        What is the difference between logit-based distillation and
        response-based (black-box) distillation?
      options:
        - They are identical terms
        - Response-based distillation requires modifying the teacher's weights
        - Logit-based distillation only works on closed APIs
        - >-
          Logit-based distillation matches the teacher's full token probability
          distribution (requiring weight/logit access), while response-based
          distillation fine-tunes the student on curated teacher text outputs
      answer: 3
      explanation: >-
        When using a closed frontier teacher API, you typically perform
        response-based (supervised) distillation on verified teacher outputs,
        whereas open-weight teachers also allow KL-divergence logit matching.
    - question: What is "model collapse" or error compounding in synthetic distillation?
      options:
        - >-
          If teacher outputs are unverified or repeatedly recycled across
          generations, subtle errors and reduced diversity compound in the
          student
        - The GPU overheats during training
        - The student model exceeds the teacher's parameter count
        - Tokenization splits every word into single characters
      answer: 0
      explanation: >-
        Training blindly on unfiltered synthetic outputs bakes in teacher biases
        and hallucinations; automated verification and human spot-checks are
        essential.
    - question: >-
        Why is distilling a frontier reasoning model's step-by-step traces into
        a small student model effective for narrow tasks?
      options:
        - Small models cannot process JSON without reasoning traces
        - >-
          The teacher's explicit intermediate reasoning steps provide rich
          supervision showing *how* to arrive at the answer, not just the final
          label
        - Reasoning traces compress the student's weights to 1-bit
        - It eliminates the need for a validation split
      answer: 1
      explanation: >-
        Supervising on verified reasoning traces teaches the smaller student a
        reliable decomposition pattern for that domain.
scenario:
  prompt: |
    Your company runs an e-commerce product-attribute extractor using a frontier
    model API. It achieves 97% accuracy on extracting `brand`, `material`,
    `size`, and `color` from messy seller descriptions, but at 5 million calls
    per day the API bill is unsustainable and p95 latency is 1.8 seconds.

    Design a distillation pipeline to replace the frontier model with a compact
    student model (e.g., 3B–8B parameters) while preserving at least 96%
    accuracy.
  hints:
    - >-
      Consider how to collect diverse real seller descriptions, generate and
      filter teacher labels, and train the student.
    - >-
      Think about keeping a confidence-based fallback to the teacher for rare
      edge cases.
  answer: |
    1. **Curate real inputs:** Sample ~50,000–100,000 diverse seller
       descriptions across all product categories, deduplicating near-identical
       listings.
    2. **Generate and verify teacher labels:** Run the frontier teacher model
       over the sampled inputs. Filter out malformed JSON, invalid enum values,
       and low-confidence extractions (plus spot-check a human-labeled golden
       test set of ~1,000 examples that is strictly held out).
    3. **Train the student:** Fine-tune a 3B–8B open-weight student model (using
       LoRA or full SFT) on the verified `(description, attributes_json)` pairs.
    4. **Evaluate and shadow-test:** Benchmark the student on the held-out
       golden set. Deploy in shadow mode on live traffic to compare agreement
       with the teacher, and optionally route rare low-confidence extractions
       back to the teacher as a fallback.
---

## Beginner

**Distillation** (or knowledge distillation) is the process of training a smaller, faster, cheaper **student model** to mimic the behavior of a larger, more capable **teacher model** on a specific task. You pay the high cost of the teacher once offline to generate high-quality training examples, then serve the lightweight student in production.

**Analogy:** A master chef spends years perfecting a complex menu, then writes clear step-by-step recipes and trains a line cook to execute one signature dish at high speed during the dinner rush.

```mermaid
flowchart LR
  Inputs["Diverse unlabeled domain inputs"] --> Teacher["Large teacher model"]
  Teacher --> Filter["Filter and verify outputs"]
  Filter --> Train["Fine-tune small student model"]
  Train --> Eval{"Matches teacher on golden set?"}
  Eval -- "Yes" --> Prod["Serve fast, low-cost student"]
  Eval -- "No" --> Inputs
```

### When to use distillation
- **High-volume, narrow tasks:** Classification, entity extraction, query rewriting, or domain-specific formatting where frontier API costs or latency are too high.
- **Replacing complex few-shot prompts:** Distilling a 2,000-token prompt into a student's weights cuts both input token cost and Time to First Token.

### When not to use distillation
- **Low-volume or rapidly shifting tasks:** If you only make a few thousand calls a month or the task changes weekly, prompting a frontier model is far cheaper than maintaining a training pipeline.

## Intermediate

In modern LLM systems, distillation most commonly takes the form of **response-based (black-box) distillation**: generating curated input-output pairs (and sometimes reasoning traces) from a frontier teacher, filtering them, and fine-tuning an open-weight student via supervised fine-tuning or LoRA. When you have weight/logit access to an open-weight teacher, **logit-based distillation** can also minimize KL divergence between teacher and student token distributions.

### Trade-offs and failure modes
- **Upfront engineering vs. marginal cost:** Distillation requires data curation, filtering, training, evals, and student hosting—only worthwhile once inference volume justifies the fixed effort.
- **Garbage in, garbage out:** If the teacher hallucinates or outputs subtly wrong edge cases and you train on them unfiltered, the student faithfully learns those errors.
- **Narrow generalization:** A distilled 3B or 8B model can match a frontier teacher on the exact task distribution it was trained on, but it will still trail on out-of-distribution queries or unrelated skills.
- **Licensing terms:** Always verify the teacher provider's terms of service—some commercial APIs restrict using their outputs to train competing foundation models, though task-specific enterprise workflows may have distinct terms.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Dataset size | `2,000–100,000` verified pairs | Scales with task complexity and category diversity |
| Student size | `1B–8B` parameters | Smaller gives lower latency; larger retains more nuance |
| Quality filter | Schema + rule + judge checks | Prevents teacher mistakes from poisoning student weights |
| Production fallback | Confidence / schema gate | Escalates rare ambiguous inputs back to the teacher |

### Common mistakes
- **Training on synthetic inputs that miss real-world messiness:** Always seed distillation with real, anonymized production inputs (typos, odd formatting, edge cases) rather than overly clean synthetic prompts.
- **Evaluating on the training distribution:** Keep a human-verified golden test set completely separate from teacher-generated training data.
- **Distilling too early:** Prove product-market fit and stabilize your output schema with a frontier model first; distilling a moving target wastes cycles.

## Worked Example

A critical step in any distillation pipeline is **filtering teacher outputs** before training the student so malformed or ungrounded examples never enter the training set.

```python
import json
from typing import Any


ALLOWED_COLORS = {"black", "white", "red", "blue", "green", "gray", "other"}


def filter_teacher_sample(
    raw_description: str,
    teacher_json_str: str,
) -> dict[str, Any] | None:
    """Validate teacher extraction before adding it to the student SFT dataset."""
    try:
        parsed = json.loads(teacher_json_str)
    except json.JSONDecodeError:
        return None

    required_keys = {"brand", "material", "size", "color"}
    if not isinstance(parsed, dict) or not required_keys.issubset(parsed.keys()):
        return None

    color = str(parsed["color"]).strip().lower()
    if color not in ALLOWED_COLORS:
        return None

    # Grounding check: ensure extracted brand appears in the source description when non-empty.
    brand = str(parsed["brand"]).strip()
    if brand and brand.lower() not in raw_description.lower():
        return None

    return {"input": raw_description, "output": parsed}
```

Running automated schema and grounding filters over teacher outputs ensures your student model trains only on clean, verified examples.
