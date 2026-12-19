---
slug: golden-datasets
number: 252
title: Golden Datasets
track: ai-evals
summary: >-
  Curated, representative input-output test sets used to benchmark model and
  prompt changes.
prerequisites: []
related:
  - error-analysis
  - synthetic-test-data
  - regression-evals-in-ci
  - human-labeling
quiz:
  beginner:
    - question: What is the primary purpose of a golden dataset in LLM evaluation?
      options:
        - To train a base foundation model from scratch
        - >-
          To provide a fixed, trusted benchmark for measuring how prompt or
          model changes affect quality
        - To replace production logging and distributed tracing
        - To cache identical user responses at the API gateway
      answer: 1
      explanation: >-
        A golden dataset is a curated, versioned set of inputs and reference
        expectations used to test whether a prompt, retrieval, or model change
        improves or degrades system quality.
    - question: >-
        Which source typically yields the highest-signal examples for a golden
        dataset?
      options:
        - Randomly generated Lorem Ipsum strings
        - Production user queries, edge cases, and real failure logs
        - Only the happy-path examples written by the prompt author
        - Unfiltered web-scraped marketing copy
      answer: 1
      explanation: >-
        Real production traffic and logged failures capture the actual phrasing,
        ambiguity, and edge cases users encounter, whereas author-written happy
        paths miss real-world distribution quirks.
    - question: >-
        Why should a golden dataset be versioned alongside code or tracked with
        immutable dataset IDs?
      options:
        - So evaluation scores remain comparable across runs over time
        - Because LLMs cannot read JSON files without Git tags
        - To prevent the vector database from running HNSW compaction
        - To automatically bypass provider rate limits
      answer: 0
      explanation: >-
        If examples are silently added, edited, or deleted between runs, a
        score change could reflect a different test set rather than an actual
        change in model or prompt behavior.
  intermediate:
    - question: >-
        What happens when a team repeatedly tunes its system prompt directly on
        the same small golden dataset without a holdout split?
      options:
        - The model weights permanently overfit via API calls
        - >-
          The team overfits the prompt to those specific test cases while
          generalization on unseen traffic degrades
        - Token pricing automatically drops to cached rates
        - Recall@k increases to 1.0 across all tenants
      answer: 1
      explanation: >-
        Just like in traditional ML, tuning prompts or rubrics against the
        exact test set causes prompt overfitting: scores rise on the golden set
        while real-world performance stagnates or drops.
    - question: >-
        Why is stratified sampling preferred over pure uniform random sampling
        when building a golden dataset from production logs?
      options:
        - Uniform sampling guarantees equal representation of rare failure modes
        - >-
          Stratified sampling ensures rare but high-impact intents, languages,
          and edge cases are adequately represented
        - Stratified sampling eliminates the need for human review
        - Uniform sampling cannot be stored in JSONL format
      answer: 1
      explanation: >-
        In production, 80% of traffic may belong to a few easy intents.
        Stratified sampling guarantees that critical, high-risk, or rare
        categories (such as refunds, multi-hop queries, or refusals) have enough
        cases to detect regressions.
    - question: >-
        How should a team handle a golden dataset item when product
        requirements or ground-truth policies legitimately change?
      options:
        - Delete the entire dataset and start from zero
        - Leave the outdated reference answer untouched and ignore failures
        - >-
          Update the item in a new dataset version and record the rationale so
          historical baselines remain interpretable
        - Lower the CI pass threshold until the test passes
      answer: 2
      explanation: >-
        Versioning the dataset (e.g., v1 -> v2) with a changelog keeps old
        benchmark comparisons valid while ensuring current evaluations reflect
        updated product truth.
scenario:
  prompt: |
    Your team operates a customer support RAG assistant. Last month you built a 40-example golden dataset written by two engineers during a hackathon. Every PR passes 95%+ on that set, yet support ticket escalations jumped 18% after your latest prompt refactor.

    Inspecting production logs reveals that 35% of real user queries involve multi-item order cancellations, non-English product names, or vague follow-ups—none of which appear in the 40-example set.

    Design a plan to rebuild and govern the golden dataset so it catches these regressions before release.
  hints:
    - Consider how to sample from production logs across intents and failure categories rather than relying on engineer-written examples.
    - Think about separating a development tuning set from a held-out evaluation set, plus dataset versioning.
  answer: |
    - **Diagnose the gap:** The 40-example set suffers from **coverage bias** (author-written happy paths) and **prompt overfitting** (engineers iterating against the same tiny set).

    **Concrete rebuild plan**
    1. **Mine production traffic with stratified sampling:** Pull 150–300 real anonymized queries stratified across top intents, long-tail categories (multi-item cancellations, non-English names, ambiguous follow-ups), and recent escalated failures.
    2. **Split dev vs. holdout:** Keep a development split for rapid prompt iteration and a **held-out golden split** that is only run as a final gate before merge or release.
    3. **Define clear expectations per item:** Store input, expected retrieval doc IDs (for RAG), required key facts or tool calls, and failure-mode tags rather than brittle exact-match strings.
    4. **Version and continuously curate:** Tag dataset versions (`v2.0.0`), add new production bug cases via a weekly error-analysis loop, and require peer review before modifying existing labels.
---

## Beginner

A **golden dataset** is a curated, version-controlled collection of representative inputs and expected outputs (or grading criteria) used to benchmark an AI system reliably across prompt, retrieval, and model changes.

**Analogy:** Think of a golden dataset like a pilot's pre-flight checklist and simulator test route. Instead of guessing whether a new wing flap adjustment feels better on a sunny day, you fly the exact same crosswind, fog, and engine-out scenarios every time and compare the instruments.

```mermaid
flowchart TD
  Prod["Production Logs & Edge Cases"] --> Sample["Stratified Sampling & Anonymization"]
  Sample --> Annotate["Human Review & Ground Truth"]
  Annotate --> Version["Versioned Golden Dataset (v1.2)"]
  Version --> Dev["Dev Split: Prompt Iteration"]
  Version --> Holdout["Holdout Split: Release Gate"]
```

### When to build a golden dataset
- **Before changing prompts or models:** Even 30–50 well-chosen examples give you a baseline so you know whether a change actually helped.
- **When moving from prototype to production:** Automated regression checks prevent silent quality drops on core user journeys.

### When a golden dataset alone is not enough
- **Rapidly shifting user behavior:** A static dataset from six months ago misses new product features, slang, or seasonal queries unless refreshed continuously.
- **Open-ended generation without rubrics:** Storing only one "reference string" fails when multiple phrasings are equally valid; pair inputs with key-fact checklists or rubrics.

## Intermediate

Building an effective golden dataset is an exercise in **statistical representation and experimental hygiene**, not just collecting big files.

### Trade-offs and failure modes
- **Coverage vs. evaluation cost:** Larger datasets (500–2,000+ items) narrow confidence intervals on pass rates, but running an LLM judge or multi-turn agent over thousands of cases on every commit slows CI and increases token spend. Teams commonly split a fast **smoke suite** (30–80 high-risk items per PR) from a **full golden suite** (nightly or pre-release).
- **Prompt overfitting:** Repeatedly tweaking a system prompt until a small golden set hits 100% often degrades generalization on real users. Keeping a **dev set** for iteration and a **holdout set** for final validation prevents overfitting.
- **Label staleness and schema drift:** As product policies, tool schemas, or knowledge-base documents evolve, old reference answers become wrong. Without dataset versioning (`v1` vs `v2`) and ownership, teams lose trust in failing evals and ignore them.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Initial MVP size | `50–100` items | Fast baseline with enough signal to spot major regressions |
| Production golden size | `200–1,000` items | Statistically meaningful pass-rate comparisons across slices |
| Holdout split ratio | `20%–30%` | Guards against overfitting prompts to the dev tuning set |
| Refresh cadence | `Weekly` or per major incident | Incorporates new production failure modes from error analysis |

### Common mistakes
- **Using exact-string match for free-form text:** Valid rephrasings fail unnecessarily; instead store required facts, citation IDs, or rubric criteria.
- **Only testing happy paths:** Failing to include adversarial inputs, empty retrieval results, and malformed user queries hides the failures users hit most.
- **Mutating datasets in place without versioning:** Editing labels silently invalidates historical trend charts.
