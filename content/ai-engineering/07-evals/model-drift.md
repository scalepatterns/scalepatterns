---
slug: model-drift
number: 282
title: Model Drift
track: ai-evals
summary: >-
  Changes in model output behavior or accuracy due to provider updates or
  changing inputs.
prerequisites:
  - golden-datasets
  - model-versioning
related:
  - data-drift
  - prompt-drift-checks
  - judge-calibration
quiz:
  beginner:
    - question: What is Model Drift in an LLM application?
      options:
        - Adding more RAM to a database server
        - A change in the user's browser version
        - >-
          A change in how a model responds to the same types of inputs over
          time, degrading accuracy, format, or safety
        - Translating a README into Markdown
      answer: 2
      explanation: >-
        Model drift occurs when the model's output behavior P(Y|X) shifts—for
        instance due to silent provider weight updates, quantization changes, or
        concept drift where the "right" answer itself evolves over time.
    - question: What is "concept drift" as a form of model drift?
      options:
        - A user clicks thumbs-up twice
        - The tokenizer splits words differently
        - The GPU overheats
        - >-
          The correct answer for the same input changes over time (e.g., new tax
          rules, updated APIs, or new company policies)
      answer: 3
      explanation: >-
        Even if weights and inputs look identical, the real-world ground truth
        evolves (e.g., "Who is the CEO?" or "What is our refund window?"),
        causing a frozen model or stale prompt to become wrong.
    - question: How can pinning immutable model snapshots reduce unexpected model drift?
      options:
        - >-
          It prevents upstream providers from silently swapping weights behind a
          floating alias
        - It guarantees the world's facts never change
        - It eliminates the need for RAG
        - It automatically updates your golden dataset
      answer: 0
      explanation: >-
        Pinning exact dated snapshot IDs stops silent weight-update drift,
        though you still need RAG/eval updates to handle concept drift and
        planned model migrations.
  intermediate:
    - question: >-
        How do you distinguish Model Drift from Data Drift when production
        quality drops?
      options:
        - Restart the FastAPI server and check CPU load
        - >-
          Replay a fixed, pinned canary/golden prompt set against the live
          model—if scores drop on identical inputs, it is model drift; if scores
          hold steady on fixed inputs, suspect data drift
        - Ask the model if it has drifted
        - Delete all logs from the past week
      answer: 1
      explanation: >-
        Running a fixed canary set holds input distribution P(X) constant. Any
        drop on identical inputs isolates model/system drift P(Y|X) from
        incoming data drift.
    - question: >-
        When migrating from an older pinned model snapshot to a newer one, why
        can an LLM judge also introduce "judge drift"?
      options:
        - Newer models always output fewer tokens
        - Judges cannot score newer models
        - >-
          If your evaluator uses the same updated model family, the judge's
          scoring strictness or verbosity preference may shift simultaneously
        - Judge drift only affects SQL queries
      answer: 2
      explanation: >-
        If you use a floating alias for your LLM-as-a-judge, an upstream update
        changes your ruler at the same time you measure your system, making
        historical eval trends incomparable.
    - question: >-
        Which production output metrics help detect subtle Model Drift even
        before human labels are collected?
      options:
        - CSS animation frame rate
        - Number of TCP sockets open
        - Disk space on the CI runner
        - >-
          Schema/tool-call parse failure rate, refusal rate, output token length
          distribution, and automated faithfulness/guardrail trigger rates
      answer: 3
      explanation: >-
        Model updates frequently manifest first as shifts in refusal rates,
        response verbosity, JSON formatting errors, or guardrail triggers—all of
        which can be monitored continuously in production.
scenario:
  prompt: |
    Your production RAG assistant uses a pinned model snapshot, and your
    scheduled canary prompt check still passes at 93%. However, users report
    that answers about "enterprise SSO setup" and "pricing tiers" are wrong
    this month.

    Meanwhile, your provider announces that your pinned snapshot will be
    deprecated in 30 days, and early tests on the replacement snapshot show
    a 6% drop in structured JSON tool-call accuracy.

    Explain the two types of drift happening here and how you handle both.
  hints:
    - >-
      Separate concept drift (stale facts/corpus) from weight-update drift
      (upcoming model migration).
    - >-
      Think about RAG updates, golden dataset updates, and prompt/schema tuning
      before the 30-day migration deadline.
  answer: >
    1. **Diagnose both drift sources:**
       - **Concept drift (stale knowledge):** The model weights didn't change, but enterprise SSO steps and pricing tiers changed in the real world—either the RAG index has stale docs or the golden dataset still expects old answers.
       - **Provider-migration model drift:** Moving to the replacement snapshot changes `P(Y|X)`, dropping tool-call JSON accuracy by 6%.
    2. **Fix concept drift:** Sync updated SSO and pricing docs into the RAG
    index (with freshness timestamps/deprecation metadata) and update the
    corresponding golden dataset expectations.

    3. **Manage the model migration safely:** Run your full CI regression suite
    + `k=3` repeat runs on the replacement snapshot, tune tool descriptions /
    few-shot examples / strict schema mode to recover the 6% drop, and roll out
    via a canary release while monitoring schema errors, refusal rate, and user
    feedback.
---

## Beginner

**Model drift** occurs when an AI system's outputs change in quality, accuracy, tone, or format over time for the same kinds of inputs. It happens for two main reasons: **upstream model changes** (weight updates, quantization, or forced snapshot migrations) and **concept drift** (real-world facts, policies, or user expectations changing while the model or knowledge base stays frozen).

**Analogy:** Even if you ask the exact same question every year—"Who is the current Prime Minister?" or "What is the tax rate?"—a printed encyclopedia from 2020 becomes wrong over time (concept drift). And if the publisher quietly prints a revised edition with different rules (weight drift), your old study notes may no longer match.

```mermaid
flowchart TD
  Drop["Production Quality Drop"] --> Replay["Replay Fixed Canary Inputs"]
  Replay --> Same{"Scores Drop on Fixed Inputs?"}
  Same -- "Yes" --> Weight["Model Weight / Serving Drift"]
  Same -- "No" --> CheckWorld{"Did Real-World Facts Change?"}
  CheckWorld -- "Yes" --> Concept["Concept Drift: Update RAG & Golden Set"]
  CheckWorld -- "No" --> Data["Data Drift: Input Distribution Shifted"]
```

### When to watch for model drift
- **Provider model migrations or floating aliases:** Whenever weights, safety tuning, or serving quantization change.
- **Time-sensitive domains:** Pricing, legal policies, software docs, and product catalogs where truth changes monthly.

### When model drift is minimal
- **Timeless, self-hosted pinned tasks:** Static grammar correction or mathematical parsing on immutable self-hosted weights.

## Intermediate

Diagnosing model drift requires isolating **input changes** ($P(X)$, data drift) from **behavior changes** ($P(Y \mid X)$, model drift). Keeping a **fixed canary evaluation suite** and **pinning both your production model and your LLM judge** are the foundation of drift control.

### Trade-offs and failure modes
- **Pinning vs. forced deprecation:** Pinning a dated snapshot prevents surprise drift, but providers eventually deprecate old snapshots. Treat model upgrades like major dependency upgrades with a dedicated regression run and canary rollout.
- **Judge drift:** If your automated evaluator uses a floating model alias, an upstream update can make your judge stricter or more lenient overnight—making week-over-week quality charts meaningless.
- **Serving-stack drift:** Even with identical weights, changing inference engines, batch sizes, or FP16-to-INT8/FP8 quantization can subtly degrade reasoning or structured output accuracy.
- **Concept drift in fine-tuned models:** Fine-tuning bakes point-in-time facts or formats into weights; when business rules evolve, RAG is far cheaper to keep fresh than re-fine-tuning.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Model pinning | `Immutable dated snapshot` | Eliminates unannounced upstream weight changes |
| Canary replay cadence | `Every 1–6 hours` | Isolates model drift from incoming data drift |
| Output guardrail alerts | `Refusal / JSON error > +2%` | Catches behavioral shifts in live traffic |
| Migration soak window | `7–14 days` canary | Validates new snapshot before full cutover |

### Common mistakes
- **Blaming the prompt when facts changed:** Concept drift requires updating the RAG corpus and golden expectations, not endless prompt tweaking.
- **Leaving the LLM judge unpinned:** Never measure model drift with a drifting ruler.
- **Waiting until deprecation day:** Test replacement snapshots weeks ahead so you have time to adjust prompts, few-shot examples, or tool schemas.
