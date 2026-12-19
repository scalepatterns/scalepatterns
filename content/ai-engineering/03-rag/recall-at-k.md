---
slug: recall-at-k
number: 165
title: Recall@k
track: ai-rag
summary: Fraction of relevant documents retrieved within the top k results.
prerequisites: []
related:
  - mrr-and-ndcg
  - hybrid-search
  - reranking
quiz:
  beginner:
    - question: >-
        If a query has 4 known relevant chunks in the corpus and your retriever
        returns 3 of them inside the top-10 results, what is `Recall@10`?
      options:
        - '0.30'
        - '0.40'
        - '0.75'
        - '1.00'
      answer: 2
      explanation: >-
        `Recall@10` is `(relevant items found in top 10) / (total relevant
        items)` = `3 / 4 = 0.75`.
    - question: >-
        Why is `Recall@k` considered the foundational metric for Stage 1
        retrieval in RAG?
      options:
        - Recall@k penalizes exact keyword matches
        - Recall@k measures how fast the GPU generates tokens
        - Recall@k automatically fixes chunk overlap
        - >-
          If the relevant chunk is not retrieved in the top-k candidates,
          neither the reranker nor the LLM can use it to answer the question
      answer: 3
      explanation: >-
        Stage 1 retrieval sets the ceiling for the entire RAG pipeline. Missing
        evidence in top-k guarantees either an incomplete answer or a
        hallucination.
    - question: >-
        What happens to `Recall@k` as `k` increases (for example, from `k=5` to
        `k=50`)?
      options:
        - It stays the same or increases (monotonic non-decreasing)
        - It strictly decreases
        - It becomes negative
        - It equals MRR
      answer: 0
      explanation: >-
        Expanding the cutoff `k` can only include additional relevant items—it
        never removes items already found in smaller cutoffs.
  intermediate:
    - question: >-
        What is the main blind spot of `Recall@k` when evaluating results sent
        directly to an LLM?
      options:
        - Recall@k cannot be computed on binary relevance labels
        - >-
          Recall@k is order-blind within the top `k` and does not penalize
          relevant chunks sitting at rank 9 below 8 irrelevant distractors
        - 'Recall@k only works for BM25, not dense vectors'
        - Recall@k requires graded relevance scores from 0 to 5
      answer: 1
      explanation: >-
        A retriever that puts the answer at rank #10 gets the exact same
        `Recall@10` as one that puts it at rank #1. Pair `Recall@k` with `MRR`
        or `nDCG` to measure rank quality.
    - question: >-
        When evaluating a two-stage pipeline (Stage 1 hybrid search fetching 50
        candidates -> Stage 2 reranker outputting 5), at which cutoffs should
        you measure `Recall@k`?
      options:
        - Only `Recall@1` on Stage 1
        - '`Recall@1000` on Stage 2'
        - >-
          `Recall@50` on Stage 1 (to verify candidates reach the reranker) and
          `Recall@5` on Stage 2 (to verify the reranker promotes them to the
          LLM)
        - Neither; only measure LLM temperature
      answer: 2
      explanation: >-
        Measuring `Recall@N` at the Stage 1 handoff (`N=50`) and `Recall@k` at
        the LLM prompt cutoff (`k=5`) isolates whether failures come from
        indexing/search or from reranking.
    - question: >-
        How can `Recall@k` be misleading if your evaluation dataset has only 1
        labeled relevant chunk per query, while the corpus actually contains
        near-duplicate or paraphrased answers?
      options:
        - It forces MRR to equal 1.0
        - It inflates Recall@k above 1.0
        - It crashes the HNSW index
        - >-
          Retrieving a valid unlabeled paraphrase counts as a miss,
          underestimating true recall unless all equivalent chunks are labeled
      answer: 3
      explanation: >-
        Incomplete ground-truth labels penalize retrievers that find equally
        valid alternative passages. Curate complete relevance judgments or
        deduplicate near-identical chunks before labeling.
scenario:
  prompt: >
    Your RAG team reports that `Recall@5` is stuck at `0.58`, causing the LLM to
    say "I don't know" on 40% of golden evaluation questions.

    When you inspect Stage 1 hybrid search at `k = 50`, `Recall@50` is `0.94`.


    Diagnose where the pipeline is losing relevant chunks and outline the exact
    steps to raise `Recall@5`.
  hints:
    - >-
      Compare `Recall@50 = 0.94` with `Recall@5 = 0.58`. Are the chunks missing
      from the index, or just ranked between positions 6 and 50?
    - 'Think about reranking, hybrid fusion tuning, and chunk context enrichment.'
  answer: >
    1. **Diagnosis:** `Recall@50 = 0.94` proves Stage 1 retrieval *is* finding
    the relevant chunks—they are just sitting between ranks #6 and #50 instead
    of the top 5. Re-chunking or re-embedding alone isn't the primary
    bottleneck; **ranking precision** is.

    2. **Fix:** Add (or upgrade) a **cross-encoder reranker** taking the top-50
    Stage 1 candidates and returning the top-5 to the LLM.

    3. **Verify per stage:** Measure `Recall@50` on Stage 1 (keep `>= 0.94`) and
    `Recall@5` + `MRR@5` / `nDCG@5` after reranking. If some queries still miss
    in Stage 1 (`6%`), inspect those misses for vocabulary gaps (fix with
    contextual retrieval or query rewriting) or chunk boundary splits.
---

## Beginner

**Recall@k** measures what fraction of all relevant documents (or chunks) for a query appear anywhere inside the top `k` retrieved results:

$$\text{Recall@}k = \frac{|\{\text{relevant items}\} \cap \{\text{top-}k\text{ retrieved}\}|}{|\{\text{relevant items}\}|}$$

**Analogy:** If you misplaced 4 important receipts in a filing cabinet and you pull out the top 10 folders, finding 3 of the 4 receipts gives you a `Recall@10` of `3 / 4 = 0.75` (75%).

```mermaid
flowchart LR
  Total["4 Relevant Chunks in Corpus"] --> TopK["Top-10 Retrieved Results"]
  TopK --> Found["3 Relevant Found in Top-10"]
  Found --> Score["Recall@10 = 3 / 4 = 0.75"]
```

### Why Recall@k is the #1 Stage 1 retrieval metric
- **Upper bound on generation:** If a required fact is missing from the `top-k` chunks sent to the LLM, the model cannot reliably answer from context.
- **Separates retrieval from generation:** Before tweaking prompts or swapping LLMs, `Recall@k` tells you whether the retriever actually handed the LLM the right evidence.

## Intermediate

While `Recall@k` is indispensable, relying on a single `k` value without complementary ranking metrics hides critical pipeline trade-offs.

### Trade-offs and failure modes
- **Order blindness:** `Recall@10` gives full credit whether the right chunk is at rank #1 or rank #10. Because LLMs suffer from "lost in the middle" attention decay and rerankers have tight input caps, pair `Recall@k` with **MRR** and **nDCG**.
- **The `k` vs. noise trade-off:** Increasing `k` from `5` to `25` always improves or maintains `Recall@k`, but stuffing 25 chunks into the LLM prompt inflates token cost, slows Time to First Token (TTFT), and increases distractor noise.
- **Stage-specific cutoffs:** Measure `Recall@N` at the Stage 1 candidate pool (e.g., `Recall@50` feeding a reranker) and `Recall@k` at the final LLM prompt cutoff (e.g., `Recall@5` or `Recall@8`).
- **Document-level vs. chunk-level recall:** If a document was split into multiple chunks, evaluate whether *any* chunk containing the answer was retrieved—or track exact `chunk_id` recall when testing chunking changes.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Stage 1 `k` (into reranker) | `30 – 100` | Target `Recall@N >= 0.90–0.95` before reranking |
| Final `k` (into LLM) | `3 – 10` | Balances high recall against prompt token budget and noise |
| HNSW `ef_search` | `40 – 200` | Raises ANN `Recall@k` closer to exact k-NN at slight latency cost |

### Common mistakes
- **Evaluating RAG only by end-to-end LLM answer quality:** When an answer is wrong, you won't know whether retrieval missed (`Recall@k`) or the LLM misread (`Faithfulness`).
- **Testing with too few queries:** A 10-query eval set has huge variance; aim for 100+ representative queries covering exact keywords, paraphrases, and multi-hop questions.
- **Forgetting `k` cap edge cases:** When a query has only 1 relevant chunk, `Recall@1` is either `0` or `1`, so always average `Recall@k` across the full evaluation set (`mean Recall@k`).
