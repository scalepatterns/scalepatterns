---
slug: parent-child-chunking
number: 170
title: Parent-Child Chunking
track: ai-rag
summary: >-
  Indexing small child chunks for sharp retrieval while returning larger parent
  windows to the LLM.
prerequisites:
  - chunking-strategies
related:
  - contextual-retrieval
  - reranking
  - token-budgets
quiz:
  beginner:
    - question: What is the core idea of Parent-Child (or small-to-big) chunking in RAG?
      options:
        - Embed entire books as single vectors
        - Only index parent documents and delete children
        - >-
          Embed and search small, focused child chunks for high retrieval
          precision, then swap in their larger parent chunk when building the
          LLM prompt
        - Store parent chunks in BM25 and child chunks in S3
      answer: 2
      explanation: >-
        Small chunks (100–200 tokens) produce sharp embeddings that match
        specific queries well, while larger parent sections (600–1,200 tokens)
        give the LLM full surrounding context to reason accurately.
    - question: >-
        What happens if three different child chunks from the *same* parent
        section all appear in the top-10 search results?
      options:
        - The parent chunk should be sent to the LLM three times
        - Throw an error and retry the query
        - Delete two of the child chunks from the database
        - >-
          Deduplicate by `parent_id` after mapping children to parents so the
          LLM only receives that parent section once
      answer: 3
      explanation: >-
        Multiple matching children from one parent confirm strong relevance, but
        sending the same 1,000-token parent three times wastes context budget.
        Always deduplicate by `parent_id`.
    - question: Do you need to generate vector embeddings for the large parent chunks?
      options:
        - >-
          No—only the small child chunks are indexed in the vector store; parent
          text is fetched by `parent_id` from a docstore or SQL table
        - 'Yes, every parent must be embedded twice'
        - Only if using cosine distance
        - 'Yes, otherwise BM25 fails'
      answer: 0
      explanation: >-
        Parent chunks are just retrieval payloads looked up by key
        (`parent_id`), saving embedding cost and avoiding blurry large-chunk
        vectors.
  intermediate:
    - question: >-
        In a two-stage pipeline with a cross-encoder reranker, should you rerank
        the *child* chunks or the *parent* chunks?
      options:
        - 'Always expand to 2,000-token parents before reranking'
        - >-
          Typically rerank the child chunks (or a concise window) because
          cross-encoders have tight 512-token limits, then expand the winning
          unique parents for the LLM
        - Never use a reranker with parent-child chunking
        - Rerank random sentences from the corpus
      answer: 1
      explanation: >-
        Cross-encoders often truncate inputs past 512 tokens. Reranking the
        focused child chunks keeps scoring fast and within token limits before
        expanding to parent context.
    - question: >-
        What is a key risk of making parent chunks too large (for example, 3,000
        tokens each)?
      options:
        - HNSW index RAM explodes
        - Child embeddings lose accuracy
        - >-
          Returning just 5 parent chunks consumes 15,000 prompt tokens, blowing
          up TTFT, cost, and "lost in the middle" distraction
        - '`parent_id` lookups fail'
      answer: 2
      explanation: >-
        Even if child retrieval is sharp, oversized parents bloat the LLM
        prompt. Keep parents sized to a coherent section (`500–1,200 tokens`)
        and enforce a total context token budget.
    - question: >-
        What is an alternative to fixed parent-child hierarchies that achieves a
        similar "small-to-big" effect?
      options:
        - Removing metadata filtering
        - Disabling chunk overlap
        - Using 1-word chunks
        - >-
          Sentence-window retrieval (fetch `k` surrounding sentences/chunks
          `i-1, i, i+1` around a matched chunk)
      answer: 3
      explanation: >-
        Sentence-window (or neighbor-chunk expansion) indexes small chunks and
        fetches `[chunk_idx - 1, chunk_idx, chunk_idx + 1]` at query time,
        avoiding rigid parent boundary cuts.
scenario:
  prompt: >
    Your engineering docs RAG bot uses 150-token chunks so it can pinpoint exact
    configuration flags.

    Retrieval `Recall@10` is great, but the LLM keeps giving incomplete answers
    because a 150-token chunk often contains only a flag's name without the
    surrounding warning paragraph or code example.

    When you tried switching to 1,000-token chunks instead, `Recall@10` dropped
    by 18% because the larger vectors got diluted across multiple flags.


    Design a Parent-Child chunking pipeline that keeps the 150-token retrieval
    sharpness while giving the LLM full surrounding context.
  hints:
    - >-
      Index 150-token child chunks linked via `parent_id` to 800–1,000-token
      parent sections.
    - >-
      Think about deduplicating `parent_id`s and enforcing a total token budget
      before calling the LLM.
  answer: >
    1. **Dual-granularity ingestion:** Split documents into coherent **parent
    sections** (`~800–1,000` tokens along Markdown headings) stored in a
    key-value/SQL table keyed by `parent_id`. Split each parent into **child
    chunks** (`~150–200` tokens) carrying `parent_id` in metadata, and index
    **only** the child chunks in your vector + BM25 stores.

    2. **Query-time expansion & deduplication:** Run hybrid search +
    cross-encoder reranking on the sharp `150`-token child chunks (`top-25` ->
    rerank `top-8`). Map the top child chunks to their `parent_id`s,
    **deduplicate** preserving highest child rank, and fetch the unique parent
    texts in one batched lookup.

    3. **Budget guard:** Cap the final expanded parents to fit your prompt's RAG
    token budget (e.g., max `4–5` parents or `<= 4,000` tokens) so context never
    overflows.
---

## Beginner

**Parent-Child chunking** (also called **small-to-big retrieval**) separates *what you search* from *what you send to the LLM*. You index small, focused **child chunks** (`100–200` tokens) for sharp retrieval, and when a child matches, you return its larger **parent chunk** (`600–1,200` tokens) to the LLM.

**Analogy:** When using a book's index at the back, you look up a specific two-word phrase to find the exact line (the child chunk), but you don't just read that single sentence—you read the whole section on that page (the parent chunk) so you understand the full context.

```mermaid
flowchart TD
  Doc["Document"] --> Parents["Split into Large Parent Sections (800 tokens)"]
  Parents --> Store["Store Parents by parent_id in DB"]
  Parents --> Children["Split Each Parent into Small Children (150 tokens)"]
  Children --> Index["Index Children in Vector + BM25"]
  Index --> Match["Query Matches Child Chunks"]
  Match --> Dedup["Map to parent_id and Deduplicate"]
  Dedup --> LLM["Send Full Parent Sections to LLM"]
```

### Why it solves the chunk-size dilemma
- **Small chunks** (`150` tokens) match queries with laser precision because they don't mix unrelated topics into one vector.
- **Large parents** (`800` tokens) give the LLM complete explanations, preconditions, and code examples without missing half the story.

## Intermediate

Parent-Child chunking is simple in concept, but production implementations must handle **deduplication**, **reranker token limits**, and **context-budget inflation**.

### Trade-offs and failure modes
- **Parent token bloat:** Returning 8 distinct `1,000`-token parents consumes `8,000` tokens of prompt budget—4x–5x more than `200`-token chunks. Always enforce a hard `max_context_tokens` cap after parent expansion.
- **Duplicate parent waste:** If 4 of the top-6 child hits come from the same parent section, failing to deduplicate by `parent_id` sends identical 1,000-token blocks repeatedly. Deduplicating preserves rank order (ranked by best child score or sum of child scores).
- **Reranking before vs. after expansion:** Cross-encoders typically cap inputs at `512` tokens. Rerank the **child chunks** first (or child + small window), then expand the winning top-k to parents.
- **Storage overhead:** Parent text does not need to be stored in the vector DB's RAM; keep only `parent_id` in the vector payload and fetch parent text in a single batched SQL `WHERE id = ANY($1)` or Redis `MGET` call.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Child chunk size | `128 – 256 tokens` | Maximizes embedding & BM25 specificity |
| Parent chunk size | `600 – 1,200 tokens` | Provides complete section context without blowing prompt budgets |
| Max expanded parents | `3 – 6 parents` | Caps total RAG context tokens (`~3,000–5,000` tokens) |
| Neighbor-window alternative | `±1` adjacent child chunk | Simpler alternative when documents lack clean parent sections |

### Common mistakes
- **Embedding parent chunks too:** Wastes embedding cost and storage for no retrieval benefit.
- **Skipping deduplication:** Wastes tokens and biases the LLM toward repeated text.
- **Unbounded parent sizes:** A single 5,000-token Markdown section acting as a "parent" can blow past token budgets in one hit; always cap max parent size.
