---
slug: reranking
number: 162
title: Reranking
track: ai-rag
summary: >-
  Two-stage retrieval using a cross-encoder to rescore top candidates for higher
  precision.
prerequisites:
  - hybrid-search
related:
  - embeddings
  - recall-at-k
  - mrr-and-ndcg
quiz:
  beginner:
    - question: >-
        Why don't RAG systems run a cross-encoder reranker over the entire
        database of 1 million chunks on every query?
      options:
        - >-
          Cross-encoders must process `(query, chunk)` pairs jointly at query
          time, making full-corpus scoring orders of magnitude too slow and
          expensive
        - Cross-encoders cannot score text longer than 10 words
        - Cross-encoders only work on numeric tables
        - Cross-encoders delete vectors after scoring
      answer: 0
      explanation: >-
        Unlike bi-encoders (which pre-compute document vectors offline), a
        cross-encoder runs full self-attention across the query and each
        candidate together, which is only fast enough for ~20–100 candidates.
    - question: >-
        What is the goal of two-stage retrieval (fast first-stage retrieval
        followed by reranking)?
      options:
        - Replace the LLM generator completely
        - >-
          Maximize recall in Stage 1 over millions of chunks, then maximize
          precision at the top positions in Stage 2 before sending context to
          the LLM
        - Reduce the number of chunks in the database
        - Avoid using metadata filters
      answer: 1
      explanation: >-
        Stage 1 (hybrid BM25 + vector) quickly narrows millions of chunks down
        to ~50 candidates; Stage 2 (cross-encoder) carefully orders the best
        5–10 to place into the LLM prompt.
    - question: >-
        If Stage 1 retrieval misses a relevant chunk completely (Recall@50 = 0
        for that doc), what can the reranker do?
      options:
        - Recover it from the embedding model
        - Generate the missing chunk synthetically
        - >-
          Nothing—a reranker can only reorder candidates it receives from Stage
          1
        - Query the database directly
      answer: 2
      explanation: >-
        Reranking improves precision and MRR/nDCG within the candidate pool, but
        it cannot fix a Stage 1 recall failure.
  intermediate:
    - question: >-
        Why does a cross-encoder typically produce much sharper relevance scores
        than a bi-encoder?
      options:
        - 'Cross-encoders use 10,000-dimensional vectors'
        - Cross-encoders run BM25 internally
        - Cross-encoders ignore stop words
        - >-
          Cross-attention lets every query token interact directly with every
          document token inside the transformer, instead of compressing each
          into a single independent vector
      answer: 3
      explanation: >-
        Bi-encoders compress an entire chunk into one vector before seeing the
        query. Cross-encoders compare query and document token-by-token,
        catching subtle negations, qualifiers, and exact relationships.
    - question: >-
        When does adding a reranker hurt user experience despite improving
        nDCG@5?
      options:
        - >-
          When reranking 100+ long chunks adds 400–800 ms to Time to First Token
          (TTFT) on latency-sensitive queries without batching or candidate caps
        - When chunks are stored in PostgreSQL
        - When `top_k` is set to 5
        - Whenever hybrid search is enabled
      answer: 0
      explanation: >-
        Cross-encoder inference adds serial latency before LLM generation can
        start. Keeping `top_n` candidates bounded (e.g., 25–50) and using fast
        reranker models controls tail latency.
    - question: >-
        How can reranker scores help reduce LLM context bloat and
        hallucinations?
      options:
        - 'By doubling the chunk size to 2,000 tokens'
        - >-
          Cross-encoder relevance probabilities are well-calibrated enough to
          apply a score floor, dropping irrelevant noise when only 2 of 10
          candidates are truly useful
        - By disabling citations
        - By replacing temperature with top-p
      answer: 1
      explanation: >-
        Unlike raw cosine scores, calibrated reranker logits/probabilities
        distinguish relevant passages from distractor passages cleanly, letting
        you prune low-scoring tail chunks.
scenario:
  prompt: >
    Your RAG pipeline uses hybrid search (BM25 + dense vectors) to fetch
    `top-50` candidates and sends all 50 chunks directly to the LLM, or
    truncates blindly to `top-5` after RRF.

    When sending all 50 chunks, input token costs are huge and the LLM gets
    distracted by borderline matches. When truncating RRF to `top-5`, the true
    answer is often sitting at rank #12 and gets cut off.


    Design a two-stage reranking step that solves both problems while keeping
    added latency under 150 ms.
  hints:
    - >-
      Think about how many candidates to pass into a cross-encoder vs. how many
      to pass to the LLM.
    - 'Consider batching, token length caps, and relevance score thresholds.'
  answer: >
    1. **Two-stage funnel:** Keep Stage 1 hybrid search + RRF fetching `top-40`
    (or `top-50`) candidates to preserve high recall, then pass those `40`
    candidates through a **cross-encoder reranker** in a single batched
    inference call.

    2. **Prune before generation:** Pass only the reranked `top-5` to `top-8`
    chunks (and drop any chunk below a calibrated reranker threshold, e.g., `<
    0.15` probability) to the LLM. This slashes input tokens and removes
    distractor noise while rescuing relevant chunks that sat at rank #12–#40 in
    RRF.

    3. **Stay under 150 ms:** Use a compact, fast cross-encoder (e.g.,
    MiniLM/BGE-reranker-base or a dedicated GPU reranker endpoint) rather than
    an LLM-as-reranker, keep chunk sizes around `256–512` tokens so pairs fit in
    one GPU batch, and set a tight timeout fallback to RRF order if the reranker
    spikes.
---

## Beginner

**Reranking** is a second-stage scoring step in RAG: after fast first-stage retrieval (vector search, BM25, or hybrid) gathers a broad pool of candidate chunks (say, `30–50`), a more accurate **cross-encoder** model reads the query alongside each chunk and reorders them so the best `5–8` land at the very top.

**Analogy:** Hiring uses two stages. First, a keyword/resume filter narrows 1,000 applicants down to 30 candidates in seconds (Stage 1). Then, a hiring manager carefully reads those 30 resumes side-by-side against the job description to pick the top 5 to interview (Stage 2: reranking).

```mermaid
flowchart TD
  Corpus["1M+ Indexed Chunks"] --> Stage1["Stage 1: Fast Hybrid Search (Bi-Encoder + BM25)"]
  Stage1 --> Pool["Top-40 Candidates (High Recall)"]
  Pool --> Stage2["Stage 2: Cross-Encoder Reranker"]
  Stage2 --> TopK["Top-5 High-Precision Chunks"]
  TopK --> LLM["Send to LLM Prompt"]
```

### Why two stages?
- **Stage 1 (Bi-encoder + BM25):** Fast (`5–30 ms` over millions of chunks) because document representations are pre-computed. Great for recall, weaker at fine-grained nuance.
- **Stage 2 (Cross-encoder):** Slow per document, so it only scores `20–100` candidates, but processes `(query, chunk)` together with full token-level attention for far higher precision.

## Intermediate

Adding a cross-encoder reranker typically delivers one of the largest single boosts to **MRR**, **nDCG**, and downstream answer faithfulness—provided you manage its **latency budget** and **Stage 1 recall ceiling**.

### Trade-offs and failure modes
- **Cannot fix Stage 1 misses:** If Stage 1 fetches `top-20` and the right chunk was at rank #35, the reranker never sees it. Always measure `Recall@N` at your reranker input cutoff `N`.
- **Latency & TTFT impact:** Reranking `100` long chunks on CPU can add `500+ ms` before the LLM even starts streaming. On GPU or managed rerank APIs, scoring `25–50` `512`-token chunks typically takes `40–120 ms`.
- **Cross-encoder vs. LLM-as-reranker:** Dedicated encoder rerankers (like `bge-reranker` or `Cohere Rerank`) are cheap and fast. Using a general-purpose LLM to rank 30 passages via listwise prompting is much slower and costlier, reserved for complex reasoning queries.
- **Position & noise sensitivity:** Sending fewer, higher-precision chunks (`5–8` instead of `20+`) cuts prompt token cost and reduces "lost in the middle" distraction in the LLM.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Stage 1 candidate pool (`N`) | `25 – 100` | Higher `N` raises recall ceiling; lower `N` keeps rerank latency low |
| Final context count (`k`) | `4 – 10` | Number of top reranked chunks passed into the LLM prompt |
| Score threshold | Model-calibrated (e.g. `0.1 – 0.3`) | Drops off-topic chunks when fewer than `k` relevant matches exist |
| Rerank timeout fallback | `150 – 300 ms` | Falls back to Stage 1 RRF order if reranker service degrades |

### Common mistakes
- **Reranking too many chunks (`N > 200`):** Blows up latency with diminishing recall returns.
- **Ignoring chunk token limits:** Cross-encoders commonly cap `(query + chunk)` at `512` tokens; oversized chunks get truncated during reranking.
- **Skipping Stage 1 recall evaluation:** Tuning a reranker while Stage 1 `Recall@50` is broken wastes effort.
