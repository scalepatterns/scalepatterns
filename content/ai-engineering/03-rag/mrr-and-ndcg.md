---
slug: mrr-and-ndcg
number: 172
title: MRR and nDCG
track: ai-rag
summary: >-
  Ranking metrics that evaluate how high relevant chunks appear in retrieval
  results.
prerequisites:
  - recall-at-k
related:
  - reranking
  - hybrid-search
  - context-precision
quiz:
  beginner:
    - question: >-
        If the first relevant chunk for a query appears at rank #4, what is the
        Reciprocal Rank (RR) for that query?
      options:
        - '0.40'
        - '4.00'
        - '0.25'
        - '0.75'
      answer: 2
      explanation: >-
        Reciprocal Rank is `1 / rank_of_first_relevant_item`, so rank #4 gives
        `1 / 4 = 0.25`. Mean Reciprocal Rank (MRR) averages this across all
        queries.
    - question: >-
        What key advantage does nDCG (Normalized Discounted Cumulative Gain)
        have over MRR?
      options:
        - MRR only works on images
        - nDCG does not require any ground-truth labels
        - nDCG ignores rank position completely
        - >-
          nDCG evaluates *all* relevant items in the top-k list and supports
          graded relevance (such as 0, 1, 2, 3), whereas MRR only looks at the
          single highest-ranked relevant item
      answer: 3
      explanation: >-
        MRR stops caring once it finds the first relevant result. nDCG rewards
        putting multiple highly relevant results near the very top and handles
        graded relevance scores.
    - question: Why does nDCG divide DCG by IDCG (Ideal DCG)?
      options:
        - >-
          To normalize the score into `[0, 1]` across queries that have
          different numbers of relevant documents
        - To make the score negative
        - To convert cosine similarity to BM25
        - 'To penalize rank #1 heavily'
      answer: 0
      explanation: >-
        A query with 10 relevant documents has a much higher raw DCG than a
        query with 1 relevant document. Dividing by the ideal ordering's DCG
        normalizes every query to a `0.0–1.0` scale.
  intermediate:
    - question: >-
        In standard DCG@k (sum from i=1 to k of (2^rel_i - 1) / log2(i + 1)),
        why does the denominator use log2(i + 1)?
      options:
        - It converts binary labels to percentages
        - >-
          It applies logarithmic position discounting so mistakes near rank 1
          hurt far more than swaps between rank 8 and rank 9
        - It ensures `DCG` is always equal to `Recall@k`
        - It counts the number of tokens in chunk `i`
      answer: 1
      explanation: >-
        Because `log2(1+1) = 1`, `log2(2+1) = 1.58`, `log2(5+1) = 2.58`, items
        at rank #1 carry full weight while deeper ranks decay smoothly.
    - question: >-
        When evaluating a cross-encoder reranker on top-5 RAG output, why can
        `MRR@5` stay flat while `nDCG@5` improves significantly?
      options:
        - 'Because nDCG ignores rank #1'
        - Because MRR is always zero when `k = 5`
        - >-
          If rank #1 was already relevant, MRR is maxed out at `1.0`, whereas
          nDCG still rewards promoting a second and third relevant chunk from
          ranks #4–#5 up to #2–#3
        - 'Because rerankers only change rank #1'
      answer: 2
      explanation: >-
        For multi-fact RAG questions needing 2–3 supporting chunks, MRR only
        checks the first hit; nDCG@5 captures whether *all* needed evidence
        moved to the top.
    - question: >-
        Why should you track both `Recall@50` (Stage 1) and `nDCG@5` (Stage 2)
        in CI eval gates?
      options:
        - '`Recall@50` measures LLM hallucinations'
        - Using both eliminates the need for a golden dataset
        - '`nDCG@5` measures GPU VRAM usage'
        - >-
          `Recall@50` ensures the retriever finds candidates, while `nDCG@5`
          ensures the reranker puts the most relevant evidence at the top of the
          LLM prompt
      answer: 3
      explanation: >-
        These two metrics cover complementary stages: broad candidate coverage
        before reranking (`Recall@N`) and top-position ordering quality into the
        LLM (`nDCG@k`).
scenario:
  prompt: >
    You added a cross-encoder reranker to your RAG pipeline.

    Your evaluation dashboard shows `Recall@5` stayed at `0.82`, and `MRR@5`
    stayed near `0.85`, yet human reviewers say multi-part answers got
    noticeably better.

    When you check the logs, you see that previously a query's two supporting
    chunks sat at ranks #1 and #5 (with 3 distractors at #2, #3, #4), and now
    they sit at ranks #1 and #2.


    Explain why `Recall@5` and `MRR@5` missed this improvement, and which metric
    captures it.
  hints:
    - >-
      Check what `Recall@5` and `MRR@5` actually measure when relevant items
      move from rank 5 to rank 2.
    - >-
      Apply the `nDCG@5` formula to see how position discounting rewards moving
      the second relevant chunk up.
  answer: >
    1. **Why `Recall@5` missed it:** Both `{#1, #5}` and `{#1, #2}` contain the
    same 2 relevant chunks inside the top 5, so `Recall@5` is identical.

    2. **Why `MRR@5` missed it:** MRR only looks at the *first* relevant item
    (`1 / 1 = 1.0` in both cases), completely ignoring where the second relevant
    chunk sits.

    3. **Metric that captures it (`nDCG@5`):** With binary relevance (`rel = 1`
    for relevant, `0` for distractor):
       - Old `{#1, #5}`: `DCG@5 = 1/log2(2) + 1/log2(6) = 1.0 + 0.387 = 1.387`, `IDCG@5 = 1.0 + 0.631 = 1.631` -> `nDCG@5 = 0.850`.
       - New `{#1, #2}`: `DCG@5 = 1/log2(2) + 1/log2(3) = 1.0 + 0.631 = 1.631` -> `nDCG@5 = 1.000`.
       Add `nDCG@5` (with graded relevance `0/1/2` if available) alongside `Recall@k` in your retrieval eval suite.
---

## Beginner

**MRR (Mean Reciprocal Rank)** and **nDCG (Normalized Discounted Cumulative Gain)** measure **ranking quality**—not just *whether* relevant chunks were retrieved, but *how close to rank #1* they appear.

**Analogy:** If you ask a friend for the best pizza place in town and they give you a list of 10 restaurants, putting the true winner at #1 is much more helpful than burying it at #9. `Recall@10` treats #1 and #9 as equal; **MRR** and **nDCG** give far more credit for putting winners at the very top.

```mermaid
flowchart LR
  Results["Top-k Results"] --> MRR["MRR: 1 / Rank of First Relevant Hit"]
  Results --> NDCG["nDCG: Graded Relevance Discounted by log2(rank + 1)"]
  MRR --> Single["Best for Single-Answer Lookups"]
  NDCG --> Multi["Best for Multi-Chunk + Graded Relevance"]
```

### MRR in plain terms
For each query, take the rank position of the **first** relevant result ($\text{rank}_1$) and compute its reciprocal $\frac{1}{\text{rank}_1}$ (or `0` if none found in `top-k`). Average across all queries:

$$\text{MRR} = \frac{1}{|Q|} \sum_{q \in Q} \frac{1}{\text{rank}_q}$$

### nDCG in plain terms
nDCG sums the relevance score of *every* item in the top-k list, dividing each by a logarithmic penalty as rank increases, then divides by the best possible ("Ideal") score so the final metric always sits between `0` and `1`:

$$\text{DCG@}k = \sum_{i=1}^{k} \frac{2^{\text{rel}_i} - 1}{\log_2(i + 1)}, \qquad \text{nDCG@}k = \frac{\text{DCG@}k}{\text{IDCG@}k}$$

## Intermediate

Choosing between `Recall@k`, `MRR@k`, and `nDCG@k` depends on **which stage of the RAG pipeline** you are evaluating and **how many chunks** a typical question needs.

### Trade-offs and failure modes
- **MRR blind spot on multi-chunk answers:** MRR stops evaluating after the *first* relevant hit. If an answer requires synthesizing 3 chunks and ranks #2 and #3 are garbage distractors, MRR can still report `1.0`.
- **Graded vs. binary relevance in nDCG:** With binary labels (`0` or `1`), $2^{\text{rel}_i} - 1$ equals `0` or `1`. With graded labels (`0 = irrelevant`, `1 = partial context`, `2 = direct answer`), nDCG strongly rewards ranking direct answers above partial context.
- **Labeling cost:** Graded nDCG requires human or calibrated LLM-judge relevance ratings (`0–2` or `0–3`) across candidate chunks, which takes more curation than binary MRR/Recall labels.
- **Why ranking order matters for LLMs:** Even when all `k` chunks fit in the prompt, LLMs pay stronger attention to the top and bottom of context ("lost in the middle"), and truncating to smaller `k` in production relies directly on top-rank precision.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Cutoff `k` | `5 – 10` (for LLM input) | Matches the actual number of chunks sent to generation |
| Relevance scale | Binary `{0, 1}` or graded `{0, 1, 2}` | Graded labels capture partial vs. complete supporting evidence |
| Stage pairings | `Recall@50` (Stage 1) + `nDCG@5` (Stage 2) | Isolates candidate coverage from reranker ordering quality |

### Common mistakes
- **Evaluating Stage 1 (top-50) with `MRR@50` instead of `Recall@50`:** Before reranking, you care that the chunk is *in the pool*, not whether it sits at #1 vs. #15.
- **Using `nDCG` without checking `IDCG = 0`:** Queries with zero relevant documents in the golden set have `IDCG = 0`; exclude them or handle division by zero cleanly.
- **Comparing `nDCG@5` across different golden datasets:** Only compare metrics across runs on the exact same frozen evaluation set.
