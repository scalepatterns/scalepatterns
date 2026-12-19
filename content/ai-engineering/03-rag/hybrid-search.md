---
slug: hybrid-search
number: 161
title: Hybrid Search
track: ai-rag
summary: Combining lexical BM25 and dense vector retrieval via Reciprocal Rank Fusion.
prerequisites:
  - embeddings
  - bm25-keyword-search
related:
  - reranking
  - recall-at-k
  - mrr-and-ndcg
quiz:
  beginner:
    - question: >-
        Why do most production RAG systems use hybrid search instead of only
        dense vectors or only BM25?
      options:
        - Hybrid search does not require any database indexes
        - Hybrid search eliminates the need for chunking
        - >-
          Dense search captures semantic meaning and paraphrases, while BM25
          captures exact keywords, rare terms, and identifiers
        - It reduces embedding dimensions by half
      answer: 2
      explanation: >-
        Dense retrieval and BM25 have complementary strengths and failure modes.
        Combining them covers both conceptual queries and exact-match queries.
    - question: >-
        What problem does Reciprocal Rank Fusion (RRF) solve when merging BM25
        and vector search results?
      options:
        - It translates documents into English
        - It deletes duplicate documents from S3
        - It trains a new embedding model on the fly
        - >-
          It merges ranked lists using only rank positions, avoiding the problem
          of incompatible raw score scales between BM25 and cosine similarity
      answer: 3
      explanation: >-
        BM25 scores can range from 0 to 40+ while cosine similarity sits in [0,
        1]. RRF ignores raw scores and combines lists strictly by rank position
        (`1 / (k + rank)`).
    - question: >-
        Using Reciprocal Rank Fusion (RRF), what happens to a document that
        appears near the top of *both* the BM25 keyword list and the vector
        search list?
      options:
        - 'Its reciprocal rank contributions add together, pushing it to the top'
        - It is penalized and moved to the bottom
        - It is counted only once using the lower rank
        - Its score becomes negative
      answer: 0
      explanation: >-
        Documents retrieved strongly by both retrievers receive two high
        reciprocal rank terms, naturally rising above documents found by only
        one retriever.
  intermediate:
    - question: >-
        In RRF (1 / (k + rank)), what is the effect of the smoothing constant k
        (commonly set to `60`)?
      options:
        - It sets the maximum number of chunks in the database
        - >-
          A larger `k` flattens the difference between rank 1 and rank 2, while
          a smaller `k` heavily rewards top-1 placements
        - It filters out documents shorter than `k` tokens
        - It sets the HNSW `ef_search` parameter
      answer: 1
      explanation: >-
        With `k = 60`, rank 1 gets `1/61 = 0.0164` and rank 2 gets `1/62 =
        0.0161` (a gentle curve). With `k = 5`, rank 1 gets `1/6 = 0.167` vs.
        rank 2 `1/7 = 0.143` (much steeper top-rank preference).
    - question: >-
        When is weighted linear score fusion (e.g., α · dense + (1 - α) ·
        BM25_norm) preferred over RRF?
      options:
        - When you have zero training or evaluation queries
        - When BM25 returns negative numbers
        - >-
          When you want to tune the relative importance of semantic vs. exact
          matching (e.g., `alpha = 0.7`) and properly normalize scores per query
        - Only when using exact brute-force k-NN
      answer: 2
      explanation: >-
        Standard unweighted RRF treats both retrievers equally and discards
        confidence gaps (a 0.99 match vs. a 0.51 match). Normalized linear
        fusion lets you weight dense vs. sparse signals when calibrated on an
        eval set.
    - question: >-
        Why should hybrid search fetch a larger candidate pool (such as `top-50`
        from each retriever) before fusing and passing to a reranker?
      options:
        - To maximize LLM input token costs
        - To bypass metadata filtering
        - Because RRF crashes if given fewer than 50 items
        - >-
          So relevant documents that ranked #15 in one retriever and #40 in the
          other still enter the fusion pool and can be promoted by RRF or a
          reranker
      answer: 3
      explanation: >-
        If you only fetch `top-5` from each branch, a document ranked #8 in both
        never even enters the candidate set. Over-fetching (`top-30` to
        `top-100`) maximizes recall before fusion and reranking.
scenario:
  prompt: >
    You implemented hybrid search by running BM25 and cosine vector search in
    parallel and combining results with:

    `final_score = 0.5 * bm25_score + 0.5 * cosine_similarity`

    After launch, users notice that semantic matches almost never appear—results
    are nearly identical to pure BM25.


    Explain why this happened and how to fix it properly.
  hints:
    - >-
      Compare the numerical range of raw BM25 scores vs. cosine similarity
      scores.
    - >-
      Consider Reciprocal Rank Fusion (RRF) or min-max normalization plus
      reranking.
  answer: >
    1. **Why BM25 dominated:** Cosine similarity is bounded in `[-1, 1]`
    (typically `0.2–0.85`), whereas BM25 is unbounded (`5.0–35.0+`). Multiplying
    both by `0.5` lets BM25's raw magnitude completely drown out the vector
    score.

    2. **Fix Option A (Reciprocal Rank Fusion - RRF):** Replace the raw sum with
    `score(d) = 1/(60 + rank_bm25(d)) + 1/(60 + rank_vec(d))` (fetching `top-50`
    from each branch). RRF is scale-invariant and requires no score calibration.

    3. **Fix Option B (Normalized linear fusion + Reranker):** If you need
    tunable weighting (`alpha`), min-max normalize each branch's scores per
    query (handling the single-result/zero-variance edge case), compute `alpha *
    dense_norm + (1 - alpha) * bm25_norm`, and pass the fused top-30 candidates
    into a cross-encoder reranker for final ordering.
---

## Beginner

**Hybrid search** runs both **lexical search (BM25)** and **dense vector search** on the same query, then merges their ranked results into a single list.

**Analogy:** Imagine hiring two detectives to find a suspect: one checks exact license plate numbers and spelling (BM25), while the other recognizes faces and descriptions even if the witness got the wording slightly wrong (dense embeddings). Combining both leads catches far more cases than either alone.

```mermaid
flowchart TD
  Q["User Query"] --> Dense["Dense Vector Search (Top-50)"]
  Q --> Sparse["BM25 Keyword Search (Top-50)"]
  Dense --> Fuse["Reciprocal Rank Fusion (RRF)"]
  Sparse --> Fuse
  Fuse --> TopK["Merged Top-k (or Pass to Reranker)"]
```

### Why hybrid beats single-mode retrieval
- **Dense search** handles synonyms, intent, and paraphrased questions (*"how to speed up slow queries"* -> *"index tuning"*).
- **BM25 search** handles exact identifiers, error codes, product SKUs, and rare acronyms (`ERR_SSL_04`, `pgvector`, `SOC2`).
- **Together:** Queries with both conceptual framing and specific product names get boosted to the top when both retrievers agree.

## Intermediate

Merging two fundamentally different ranking systems requires solving **score incomparability** and **candidate pool sizing**.

### Reciprocal Rank Fusion (RRF)
RRF (Cormack et al., 2009) combines ranked lists using only rank positions $r_i(d) \in \{1, 2, \dots\}$:

$$\text{RRF}(d) = \sum_{i \in \{\text{BM25}, \text{Dense}\}} \frac{1}{k + r_i(d)}$$

where $k = 60$ is a standard smoothing constant. If a document appears in only one list, it receives only that list's term.

### Trade-offs and failure modes
- **RRF vs. score-normalized linear fusion:** RRF is robust, parameter-light, and immune to score scale differences, but it ignores *confidence gaps* (a 0.99 cosine match and a 0.51 match both at rank #1 get identical credit). Min-max or z-score linear fusion (`alpha * dense + (1 - alpha) * bm25`) preserves confidence gaps and lets you weight dense vs. lexical, but is sensitive to outlier scores.
- **Metadata filter consistency:** Both the BM25 index and the vector index must apply the **exact same** ACL and metadata filters, otherwise one branch can leak or drop documents asymmetrically.
- **Latency budget:** Running two queries in parallel adds minimal latency if both use the same engine (like Elasticsearch, Qdrant, or Postgres `tsvector` + `pgvector`), or incurs `max(t_bm25, t_vec)` when run concurrently across two stores.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Candidate fetch per branch | `20 – 100` | Ensures overlap candidates enter the fusion pool |
| RRF constant `k` | `20 – 60` | Lower `k` rewards top-1 ranks more aggressively; `60` is standard |
| Linear fusion weight `alpha` | `0.5 – 0.8` (dense weight) | Tunes semantic vs. exact-match bias when using normalized scores |

### Common mistakes
- **Summing unnormalized BM25 and cosine scores:** Raw BM25 magnitudes dwarf `[0, 1]` cosine scores.
- **Fusing only `top-5` from each branch:** Leaves too little overlap between lists and starves downstream rerankers.
- **Using inconsistent analyzers or chunk IDs across stores:** Makes deduplicating and merging results fail silently.
