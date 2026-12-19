---
slug: rag-vs-fine-tuning
number: 181
title: RAG vs Fine-tuning
track: ai-system-design
summary: >-
  Deciding between retrieval for fresh knowledge and fine-tuning for style,
  format, or domain skill.
prerequisites:
  - lora-fine-tuning
  - hybrid-search
related:
  - distillation
  - hallucinations
  - access-control-in-rag
quiz:
  beginner:
    - question: >-
        Which approach is best when your AI assistant must answer questions
        using company documents that change every hour?
      options:
        - >-
          Retrieval-Augmented Generation (RAG), because updating a vector/search
          index takes seconds without retraining
        - Full fine-tuning every hour
        - Hardcoding all documents into the Python source code
        - Increasing model temperature to 2.0
      answer: 0
      explanation: >-
        RAG injects fresh, mutable knowledge at query time from an external
        index, whereas fine-tuning bakes static patterns into weights and cannot
        keep up with hourly data changes.
    - question: What is fine-tuning best suited for compared to RAG?
      options:
        - Enforcing per-user document permissions at runtime
        - >-
          Teaching a model a consistent output format, domain tone, specialized
          syntax, or compact skill
        - Providing live stock prices
        - Replacing the HTTP API gateway
      answer: 1
      explanation: >-
        Fine-tuning excels at shaping *how* a model behaves—style, terse JSON
        structure, domain jargon, or distilling a large model's skill into a
        smaller faster one.
    - question: >-
        Why does fine-tuning alone struggle with strict source citations and
        access control?
      options:
        - Fine-tuning deletes the tokenizer
        - Fine-tuned models cannot output URLs
        - >-
          Knowledge baked into model weights cannot be selectively filtered per
          user or traced to an exact live document ID
        - Fine-tuned models only work offline
      answer: 2
      explanation: >-
        Once facts are memorized in weights, you cannot apply per-user ACLs or
        guarantee verifiable chunk citations the way RAG does at retrieval time.
  intermediate:
    - question: When does combining RAG and fine-tuning make the most sense?
      options:
        - To avoid writing any evaluation tests
        - Only when you have zero training data and zero documents
        - Whenever you want to double inference latency
        - >-
          When you need live, permissioned facts from RAG AND want a smaller
          fine-tuned model to follow strict citation/tool-calling conventions
          reliably
      answer: 3
      explanation: >-
        RAG and fine-tuning are complementary: fine-tuning teaches the model how
        to reason over retrieved chunks, refuse when evidence is missing, and
        emit structured citations, while RAG supplies the fresh facts.
    - question: >-
        What happens if you try to use fine-tuning to memorize 100,000 internal
        wiki pages?
      options:
        - >-
          High training cost, stale answers as soon as docs change, and
          hallucinated blends of outdated facts
        - Instant 100% factual recall with zero hallucinations
        - Zero GPU memory usage during inference
        - Automatic deletion of duplicate wiki pages
      answer: 0
      explanation: >-
        Models do not act as reliable key-value databases for large mutable
        corpora; memorizing facts in weights is expensive to update and prone to
        hallucination.
    - question: >-
        How can fine-tuning (or distillation) reduce production inference cost
        when RAG prompts are working well?
      options:
        - By removing all input tokens from RAG requests
        - >-
          By training a smaller model on golden frontier-model RAG traces so it
          matches quality at much lower latency and token price
        - By disabling batching on the GPU
        - By converting weights from FP16 to FP64
      answer: 1
      explanation: >-
        Once a frontier model + RAG pipeline performs well, you can fine-tune a
        smaller model on those input-output pairs (distillation) to cut serving
        cost and TTFT while keeping RAG for fresh retrieval.
scenario:
  prompt: >
    Your engineering team is debating how to build an internal legal &
    compliance

    assistant. Requirements:

    - Must cite exact policy section IDs from 15,000 contracts updated daily.

    - Users have strict department-level access permissions (Finance cannot see
    HR contracts).

    - Output must follow a rigid 6-field compliance JSON schema, and p95 latency
      must stay low without paying frontier-model prices for every query.
    Recommend whether to use RAG, fine-tuning, or both—and justify each piece.
  hints:
    - >-
      Separate "what facts the model needs" (mutable, permissioned) from "how
      the model formats and behaves".
    - >-
      Think about how you can start with prompting + RAG and only add
      fine-tuning if formatting/cost gaps appear.
  answer: |
    1. **Use RAG for all contract knowledge & permissions:**
       - Contracts change daily and require department-level ACLs. Index chunks in a vector/hybrid search store with `department` metadata pre-filtering so Finance users can never retrieve HR chunks, and attach exact `policy_section_id` metadata for verifiable citations.
    2. **Start with prompting + structured outputs (no fine-tuning on day 1):**
       - Build a golden eval dataset first. Use RAG + structured JSON decoding with a strong model to validate retrieval recall and schema accuracy.
    3. **Add targeted fine-tuning only if needed for cost/format:**
       - If the prompt becomes bloated with dozens of few-shot compliance examples or frontier API costs are too high, fine-tune (via LoRA/distillation) a smaller model on curated RAG traces so it reliably emits the 6-field JSON and refuses unsupported claims at lower cost and latency.
---

## Beginner

**RAG (Retrieval-Augmented Generation)** gives a model external knowledge at query time by searching a database and pasting relevant snippets into the prompt. **Fine-tuning** updates the model's weights on example input-output pairs so it internalizes a specific style, format, or skill.

**Analogy:** RAG is giving a smart generalist an open-book reference binder that you update every morning. Fine-tuning is sending that person to a multi-week specialized training course so they speak your industry's jargon and fill out your exact forms automatically.

```mermaid
flowchart TD
  Need["What does the model lack?"] --> Fresh{"Fresh or permissioned facts?"}
  Fresh -- "Yes" --> RAG["Use RAG (search + ACLs + citations)"]
  Fresh -- "No" --> Style{"Consistent format, tone, or latency cut?"}
  Style -- "Yes" --> FT["Consider Fine-tuning (LoRA / distillation)"]
  Style -- "No" --> Prompt["Start with Prompting + Few-shot"]
  RAG --> Both["Combine both if small model needs skill + live facts"]
```

### When to choose RAG
- **Frequently changing data:** Docs, tickets, prices, or policies updated daily or hourly.
- **Access control and citations:** When users have different permissions or answers must link to verifiable sources.

### When to choose fine-tuning
- **Behavioral consistency:** Rigid output schemas, domain tone, or specialized code/DSL syntax where few-shot prompts are too long or brittle.
- **Cost/latency distillation:** Teaching a small fast model to match a frontier model on a narrow task.

## Intermediate

In production, RAG and fine-tuning solve **orthogonal problems**: RAG solves **knowledge injection and grounding**, while fine-tuning solves **task specialization and efficiency**. Choosing the wrong one—or fine-tuning prematurely—creates unnecessary operational overhead.

### Trade-offs and failure modes
- **Update velocity:** Updating a RAG index takes seconds (upsert chunks). Updating a fine-tuned model requires dataset curation, training runs, eval gates, and model deployment.
- **Hallucination vs. retrieval miss:** Fine-tuned facts can blend together and hallucinate silently; RAG makes errors debuggable by inspecting which chunks were retrieved.
- **Catastrophic forgetting / regression:** Fine-tuning on a narrow dataset can degrade general reasoning or instruction following unless held-out evals are run.
- **Serving overhead:** Hosting custom fine-tuned weights (even LoRA adapters) often requires dedicated GPU capacity or custom endpoints rather than cheap serverless frontier APIs.

### Tunable knobs

| Dimension | RAG | Fine-tuning |
| --- | --- | --- |
| Knowledge freshness | Seconds to minutes | Days to weeks (retrain cycle) |
| Per-user ACLs | Native via metadata pre-filtering | Not feasible in shared weights |
| Prompt token overhead | Higher (retrieved chunks in prompt) | Lower (fewer/no few-shot examples needed) |
| Upfront engineering | Ingestion, chunking, hybrid search | Dataset curation, training, eval harness |

### Common mistakes
- **Fine-tuning to "teach facts" that change:** Always use RAG for mutable facts.
- **Fine-tuning before optimizing prompts and retrieval:** Most early accuracy failures come from bad chunking or missing hybrid search, not model weights.
- **Skipping regression evals on fine-tuned models:** Always test both target-task accuracy and general refusal/safety behavior after training.

## Worked Example

A practical decision rubric in config/code form—start with prompting + RAG, and only trigger fine-tuning when evals show a clear formatting or unit-economics gap:

```yaml
# Architecture decision checklist for a new AI feature
knowledge_layer:
  data_changes_frequently: true      # -> Requires RAG
  per_user_acls_required: true       # -> Requires RAG metadata pre-filtering
  verifiable_citations: true         # -> Requires RAG chunk IDs

model_behavior_layer:
  baseline_with_prompt_and_rag:
    eval_schema_pass_rate: 0.99      # Already meets 98% target -> skip fine-tuning
    p95_ttft_ms: 520
    cost_per_1k_requests_usd: 1.80
  trigger_fine_tuning_if:
    - "eval_schema_pass_rate < 0.95 after prompt + few-shot tuning"
    - "few_shot_tokens > 3000 per call and distillation cuts cost > 3x"
```

This keeps the system simple on day one (RAG + structured outputs) while defining objective, measurable thresholds for when fine-tuning is actually justified.
