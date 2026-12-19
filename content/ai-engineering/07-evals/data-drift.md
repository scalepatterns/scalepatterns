---
slug: data-drift
number: 281
title: Data Drift
track: ai-evals
summary: >-
  Shifts in incoming user query topics, languages, or document distributions
  over time.
prerequisites:
  - golden-datasets
  - monitoring
related:
  - model-drift
  - user-feedback-loops
  - error-analysis
quiz:
  beginner:
    - question: What is Data Drift in an AI application?
      options:
        - >-
          A change in the statistical distribution of incoming inputs (user
          queries, languages, or retrieved documents) compared to your baseline
          or eval set
        - A bug where the LLM provider updates model weights
        - A syntax error in Python
        - A drop in GPU fan speed
      answer: 0
      explanation: >-
        Data drift happens in the inputs arriving at your system—such as new
        product launches, seasonal topics, a surge in Spanish queries, or newly
        ingested PDF formats—even when the model itself has not changed.
    - question: How does Data Drift differ from Model Drift?
      options:
        - Data drift only affects SQL databases
        - >-
          Data drift is a shift in incoming inputs; model drift is a shift in
          how the model maps inputs to outputs
        - Model drift only happens before deployment
        - They are exact synonyms
      answer: 1
      explanation: >-
        Data drift (covariate shift) changes the *input* distribution P(X),
        while model drift changes the *input-to-output* behavior P(Y|X) or
        weight snapshots. Both degrade real-world quality if unmonitored.
    - question: Why does Data Drift make a static golden dataset stale over time?
      options:
        - Static datasets increase API temperature
        - Golden datasets automatically delete themselves after 30 days
        - >-
          Your CI evals might still score 95% on old queries while failing on
          new topics, languages, or formats users are actually sending today
        - Models refuse to read old test cases
      answer: 2
      explanation: >-
        If production traffic shifts toward new topics or document types not
        represented in your golden dataset, CI scores stay green while real
        users experience failures.
  intermediate:
    - question: >-
        Which lightweight signals can detect Data Drift in an LLM or RAG
        pipeline before ground-truth labels arrive?
      options:
        - Counting lines of Python code in the repo
        - Waiting 6 months for annual user surveys
        - Checking the server's CPU uptime
        - >-
          Embedding centroid/cosine distance from baseline queries, query
          length, detected language mix, and retrieval similarity score
          distributions
      answer: 3
      explanation: >-
        Because ground-truth quality labels lag behind live traffic, tracking
        input embedding shifts, language proportions, token lengths, and top-1
        retrieval similarity catches data drift in real time.
    - question: >-
        Your RAG system's top-1 cosine similarity score drops from a median of
        0.82 to 0.61 over two weeks, while the LLM and prompt stayed identical.
        What is the most likely cause?
      options:
        - >-
          Data drift—users are asking about new topics or terms not covered by
          your indexed knowledge base (or new doc ingestion broke chunking)
        - The LLM's temperature changed by itself
        - OpenTelemetry dropped span IDs
        - Python's garbage collector paused
      answer: 0
      explanation: >-
        A sustained drop in retrieval similarity scores with an unchanged index
        and model indicates incoming queries no longer match the indexed
        corpus—classic data/topic drift.
    - question: What is the right remediation loop once Data Drift is confirmed?
      options:
        - Ignore the alert because CI evals are still green
        - >-
          Sample the drifted production queries/docs, label edge cases, update
          the RAG corpus or prompts, and add representative samples to the
          golden dataset
        - 'Increase max_tokens to 32,000'
        - Disable retrieval completely
      answer: 1
      explanation: >-
        Closing the loop means updating both the system (missing docs,
        multilingual prompts, parser fixes) and the golden dataset so future
        evals reflect current production reality.
scenario:
  prompt: |
    Your company launches a new mobile app tier in Brazil and Germany, and
    also ingests 4,000 scanned PDF manuals into your RAG knowledge base.

    Your CI golden dataset (200 English web-help queries) still passes at 94%.
    Yet production support escalations double over two weeks.

    How do you detect this Data Drift automatically and update your evals and
    pipeline to recover?
  hints:
    - >-
      Look at both incoming query shifts (language, topics) and corpus shifts
      (scanned PDF parsing quality).
    - >-
      Think about unsupervised drift metrics (embedding distance, retrieval
      similarity, language mix) and golden-set refresh.
  answer: >
    1. **Monitor unsupervised input & retrieval drift metrics:**
       - Track **detected query language**, **token length**, and **query embedding distance** against the baseline window.
       - Track **top-1/top-5 retrieval similarity** and **empty/low-score retrieval rate** to spot new topics or badly parsed PDFs.
    2. **Audit corpus ingestion quality:** Inspect the 4,000 scanned PDFs—if OCR
    failed or produced garbled text, fix document parsing and re-index.

    3. **Refresh the golden dataset:** Sample drifted Portuguese, German, and
    new-manual queries from production traces, have humans label 50–100
    representative cases, and add them to the CI golden suite.

    4. **Tune prompts/retrieval for the new slice:** Verify multilingual
    embedding support and add language-aware evaluation slices so regressions on
    non-English traffic cannot hide behind English averages.
---

## Beginner

**Data drift** occurs when the real-world inputs entering your AI system—such as user query topics, languages, prompt lengths, or newly ingested RAG documents—gradually or suddenly shift away from the examples your prompts and golden datasets were built for.

**Analogy:** A weather forecaster trained and tested only on summer data will look 95% accurate in July, then fail badly in November—not because their math broke, but because the weather itself changed.

```mermaid
flowchart LR
  Base["Baseline Traffic & Docs"] --> Ref["Reference Distribution"]
  Live["Live Production Queries & Docs"] --> Mon["Drift Monitor"]
  Ref --> Mon
  Mon --> Sig1["Language / Length Shift"]
  Mon --> Sig2["Embedding Distance Shift"]
  Mon --> Sig3["Retrieval Score Drop"]
  Sig1 --> Act["Sample & Refresh Golden Set + Corpus"]
  Sig2 --> Act
  Sig3 --> Act
```

### When to monitor data drift
- **Consumer or multi-region AI apps:** New product launches, marketing campaigns, or seasonal events rapidly change what users ask.
- **Dynamic RAG corpora:** Whenever automated pipelines ingest new PDFs, Confluence pages, or tickets that may have different formatting or vocabulary.

### When data drift is low
- **Narrow, fixed-schema internal tools:** For example, a batch extractor processing the exact same standardized form layout every day.

## Intermediate

Because human quality labels arrive slowly (or never), production data drift detection relies on **unsupervised proxy signals** comparing a rolling production window against a reference baseline.

### Trade-offs and failure modes
- **False alarms from normal seasonality:** Weekend vs. weekday traffic often differs naturally. Compare rolling 7-day windows against the same day-of-week baseline rather than a single hour.
- **High-dimensional embedding noise:** Measuring raw distance in 1,536-dimensional embedding space can be noisy; pair dimensionality reduction (or cluster/topic classification) with interpretable signals like language, intent category, and retrieval similarity.
- **Silent corpus drift:** Data drift does not only come from users—a broken PDF parser ingesting blank or garbled chunks into your vector store shifts retrieval distributions just as severely.
- **Aggregate masking:** A 5% traffic slice in a new language can fail 100% of the time while moving the overall global error rate by only 5%. Slice drift metrics by tenant, language, and intent.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Comparison window | `Rolling 24h vs 14-day baseline` | Smooths hourly noise while catching shifts quickly |
| PSI / JS divergence alert | `> 0.20–0.25` (intent/language mix) | Flags meaningful categorical distribution shifts |
| Retrieval score drop | `> 10%–15%` below baseline median | Catches unindexed topics or broken ingestion |
| Golden dataset refresh | `Monthly` or on drift alert | Keeps CI evals aligned with live traffic |

### Common mistakes
- **Assuming green CI evals mean production is healthy:** A static golden dataset cannot detect new user behaviors it has never seen.
- **Ignoring document-side drift:** Monitoring only user queries misses ingestion regressions on newly added knowledge-base documents.
