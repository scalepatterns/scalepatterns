---
slug: context-precision
number: 272
title: Context Precision
track: ai-evals
summary: >-
  Measuring how much of the retrieved context is actually useful versus
  distracting noise.
prerequisites:
  - recall-at-k
  - mrr-and-ndcg
related:
  - answer-relevance
  - reranking
  - hybrid-search
quiz:
  beginner:
    - question: What does Context Precision measure in a RAG pipeline?
      options:
        - The total number of documents stored in the vector database
        - The speed of the embedding model in tokens per second
        - >-
          The proportion and ranking quality of retrieved chunks that are
          actually relevant to answering the query
        - The maximum context window size of the LLM
      answer: 2
      explanation: >-
        Context precision measures how clean and well-ranked the retrieved
        context is—specifically whether relevant chunks appear near the top
        rather than being buried among irrelevant distractors.
    - question: Why does low Context Precision hurt an LLM even when Recall@k is 100%?
      options:
        - LLMs cannot read more than 2 chunks at a time
        - Vector databases refuse to return results when precision is low
        - Low precision forces temperature to become 1.0
        - >-
          Irrelevant chunks distract the model, waste context tokens, and
          increase hallucination risk
      answer: 3
      explanation: >-
        Even if the single right chunk is in the top 10, stuffing 9 noisy chunks
        into the prompt bloats token cost, increases latency, and can confuse
        the model ("lost in the middle").
    - question: >-
        Which retrieval stage is most commonly added to improve Context
        Precision?
      options:
        - Adding a cross-encoder reranker and tightening top-k
        - 'Increasing chunk size to 4,000 tokens'
        - Removing metadata filters
        - Disabling BM25 keyword search
      answer: 0
      explanation: >-
        A two-stage pipeline fetches a broad candidate pool (for high recall)
        and uses a cross-encoder reranker to push truly relevant chunks to the
        top so fewer noisy chunks reach the LLM.
  intermediate:
    - question: >-
        In rank-aware Context Precision@K, why is a relevant chunk at rank 1
        weighted higher than the same chunk at rank 5?
      options:
        - Rank 1 chunks are billed at a lower token price
        - >-
          Models attend more reliably to top-ranked context and top-k truncation
          keeps higher-ranked chunks first
        - Rank 5 chunks are automatically deleted by the tokenizer
        - Cosine similarity only works on rank 1
      answer: 1
      explanation: >-
        Rank-aware Context Precision (often computed as mean precision@i over
        relevant positions i = 1..K) rewards placing signal at the very top of
        the context window, where LLMs attend best and smaller k budgets still
        capture it.
    - question: >-
        Your RAG system retrieves k=20 chunks and achieves Recall@20 = 0.95, but
        Context Precision = 0.25 and answer accuracy is poor. What is the most
        likely bottleneck?
      options:
        - The embedding model dimension is too small
        - The LLM needs a higher temperature
        - >-
          Too many irrelevant chunks are being passed to the generator, diluting
          signal and raising noise
        - The database lacks an ACID transaction
      answer: 2
      explanation: >-
        High recall paired with low precision means retrieval finds the right
        information eventually, but surrounds it with 75% noise. Adding a
        reranker, score threshold, or smaller post-rerank k fixes the
        signal-to-noise ratio.
    - question: >-
        What is the danger of setting an aggressive similarity score cutoff to
        maximize Context Precision?
      options:
        - It increases token usage
        - It disables prompt caching
        - It breaks HNSW graph connectivity
        - >-
          It can drop borderline-relevant chunks, causing Context Recall to
          plummet
      answer: 3
      explanation: >-
        Precision and recall trade off directly: filtering too aggressively
        removes noise but also risks discarding the one nuance or edge-case
        chunk needed to answer the query completely.
scenario:
  prompt: |
    Your engineering docs RAG assistant retrieves `k=15` chunks per query using
    dense embeddings. Recall@15 is 94%, so the right answer is almost always
    somewhere in the retrieved set.

    However, Context Precision is only 0.31, average input tokens per request
    exceed 6,500, and users report that the bot frequently cites outdated
    sections or misses key details buried in chunk #11 or #12.

    How do you improve Context Precision and answer quality without sacrificing
    Recall?
  hints:
    - >-
      Think about two-stage retrieval (broad recall first, sharp reranking
      second).
    - 'Consider metadata filtering, chunk sizing, and score thresholds.'
  answer: >
    1. **Add a two-stage reranker:** Keep broad first-stage retrieval (`k=20–30`
    with hybrid BM25 + dense search) to preserve 94%+ recall, then pass
    candidates through a cross-encoder reranker and send only the top `4–6`
    chunks to the LLM.

    2. **Apply metadata filtering and freshness boosts:** Filter out deprecated
    doc versions or irrelevant product areas before scoring so outdated sections
    do not pollute top ranks.

    3. **Tune chunk size and overlap:** If chunks are too large, each chunk
    mixes relevant and irrelevant paragraphs; test smaller chunks (e.g., 300–500
    tokens) or parent-child chunking.

    4. **Measure both Context Precision and Recall@k in CI:** Verify that
    tightening `k` and adding the reranker raises Context Precision (e.g., from
    `0.31` to `>0.70`) while holding Recall steady.
---

## Beginner

**Context precision** measures how much of the retrieved context passed into an LLM is genuinely relevant to the user's question, and whether those useful chunks are ranked near the top. High context precision means minimal distracting noise in the prompt.

**Analogy:** If you ask a research assistant for three pages that explain a tax rule and they hand you a 50-page binder with two useful paragraphs hidden on pages 34 and 41, they technically found the answer—but made your job slow and error-prone. Context precision checks how clean and well-ordered that binder is.

```mermaid
flowchart TD
  Query["User Query"] --> Ret["First-Stage Retrieval (k=20)"]
  Ret --> Rerank["Cross-Encoder Reranker"]
  Rerank --> Filter["Keep Top 5 Relevant Chunks"]
  Filter --> Metric["Context Precision: Signal vs Noise"]
  Filter --> LLM["LLM Generator (Clean Prompt)"]
```

### When to measure context precision
- **Noisy or expensive RAG prompts:** When you retrieve many chunks (`k=10–20`) and suspect irrelevant text is inflating token bills or confusing the model.
- **Evaluating rerankers and filters:** When tuning cross-encoders, hybrid search weights, or metadata filters.

### When context precision is less critical
- **Tiny knowledge bases:** When the entire relevant document fits comfortably in a short prompt without retrieval noise.

## Intermediate

Context precision complements **Recall@k**. While recall asks *"Did we find all the needed facts?"*, context precision asks *"How much junk came along with them, and were the useful chunks ranked first?"* Rank-aware formulations compute average precision across retrieved positions $1 \dots K$:

$$\text{Context Precision@K} = \frac{\sum_{i=1}^{K} (\text{Precision@}i \times v_i)}{\text{Total relevant chunks in top } K}$$

where $v_i \in \{0, 1\}$ indicates whether the chunk at rank $i$ is relevant. Placing relevant chunks at ranks 1 and 2 yields a much higher score than placing them at ranks 9 and 10.

### Trade-offs and failure modes
- **Precision vs. Recall trade-off:** Shrinking `k` or raising a similarity cutoff immediately improves precision, but risks dropping the single subtle chunk needed for a complete answer.
- **"Lost in the middle" degradation:** Even with large context windows, LLMs attend less reliably to facts buried in the middle of noisy, low-precision retrieval dumps.
- **Chunk-boundary dilution:** Oversized chunks (1,500+ tokens) often contain one relevant sentence surrounded by 10 unrelated paragraphs, dragging down precision.
- **LLM-judge labeling cost:** Without ground-truth chunk labels, computing context precision requires an LLM judge (or human labeler) to classify each retrieved chunk as relevant or not for every query.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| First-stage `k` | `20–50` | Captures high recall before filtering |
| Post-rerank `k` | `3–8` | Keeps generator prompt focused and low-noise |
| Rerank score threshold | `0.2–0.5` (model-dependent) | Drops clearly irrelevant tail chunks |
| Chunk size | `250–512` tokens | Balances self-contained meaning against noise |

### Common mistakes
- **Tuning `k` without a reranker:** Simply cutting `k` from 15 to 4 on raw cosine similarity often wrecks recall; use a cross-encoder reranker first.
- **Ignoring metadata pre-filtering:** Letting archived docs or wrong-tenant records enter the top-k pool destroys context precision even with a strong embedding model.
- **Tracking only final answer accuracy:** Without measuring context precision separately, teams keep tweaking system prompts when the real culprit is noisy retrieval.
