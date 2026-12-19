---
slug: hyde
number: 168
title: HyDE
track: ai-rag
summary: >-
  Hypothetical Document Embeddings embed a generated draft answer to bridge
  query-document vocabulary gaps.
prerequisites:
  - embeddings
  - query-rewriting
related:
  - cosine-similarity
  - hybrid-search
  - recall-at-k
quiz:
  beginner:
    - question: >-
        What does HyDE (Hypothetical Document Embeddings) do before searching
        the vector database?
      options:
        - Deletes all short documents from the index
        - Trains a custom BM25 tokenizer on every query
        - >-
          Asks an LLM to write a plausible hypothetical answer passage, embeds
          that passage, and uses its vector to search for real chunks
        - Re-embeds the entire database for every user
      answer: 2
      explanation: >-
        Questions and answers often look very different in embedding space.
        Embedding a hypothetical answer places the search vector in the "answer
        neighborhood" of real documents.
    - question: >-
        Why can a short user question sometimes match poorly against a dense
        document chunk?
      options:
        - Embedding models ignore verbs
        - Vector databases cannot embed sentences ending in a question mark
        - Cosine similarity only works on paragraphs over 500 words
        - >-
          Questions are brief and phrased as unknowns, whereas documents are
          longer, declarative, and use domain terminology
      answer: 3
      explanation: >-
        A 6-word question ("Why is my bill suddenly higher?") has a different
        style and vocabulary from a 300-word billing policy section ("Prorated
        seat upgrades take effect...").
    - question: >-
        Wait—if the LLM's hypothetical document contains made-up facts, doesn't
        HyDE show hallucinations to the user?
      options:
        - >-
          No, the hypothetical draft is only used as a temporary search vector
          to retrieve real chunks; the final answer is generated strictly from
          the retrieved real chunks
        - 'Yes, HyDE returns the hypothetical draft directly to the user'
        - HyDE only works when the LLM has 100% factual accuracy
        - HyDE disables the final LLM generation step
      answer: 0
      explanation: >-
        The hypothetical passage is discarded after vector search. Its job is
        simply to supply realistic vocabulary and structure so the retriever
        finds the true source chunks.
  intermediate:
    - question: >-
        In what scenario does HyDE actively *hurt* retrieval accuracy compared
        to standard hybrid search?
      options:
        - When documents are stored in pgvector
        - >-
          When the query asks about private internal acronyms, proprietary APIs,
          or recent events unknown to the LLM, causing the hypothetical draft to
          hallucinate unrelated concepts
        - When `top_k` is 5
        - When chunks are 300 tokens long
      answer: 1
      explanation: >-
        If the LLM has no idea what internal project `Project Zephyr` is, its
        hypothetical document will invent plausible-sounding fiction about wind
        or weather, pulling the search vector far away from the real internal
        docs.
    - question: >-
        How is HyDE best combined with standard retrieval to minimize both
        hallucinated drift and latency?
      options:
        - Replace BM25 and raw query embeddings completely with HyDE
        - Generate 20 hypothetical documents per query
        - >-
          Fuse HyDE vector results with the raw query's dense + BM25 results (or
          trigger HyDE only as a fallback when initial retrieval scores are low)
        - Run HyDE on every greeting message
      answer: 2
      explanation: >-
        Fusing HyDE with the original query prevents rare/proprietary terms from
        being lost, and conditional/fallback execution avoids paying an extra
        LLM generation on easy queries.
    - question: >-
        In the original HyDE formulation, how can multiple hypothetical
        generations be combined before vector search?
      options:
        - 'Concatenate them into one 5,000-token string'
        - Store them permanently in the production index
        - Multiply their BM25 scores together
        - >-
          Embed each hypothetical passage separately, average their vectors (and
          re-normalize), then run one vector search
      answer: 3
      explanation: >-
        Averaging embeddings of 3–5 short hypothetical passages (and
        re-normalizing to unit length) smooths out odd phrasing in any single
        generation before querying the index once.
scenario:
  prompt: >
    Your team enabled HyDE on an internal engineering RAG assistant.

    While conceptual questions like *"How do we handle database connection
    spikes?"* improved, queries mentioning internal codenames like *"How does
    Project Kestrel handle failover?"* started returning completely unrelated
    bird/aerospace or generic cloud docs.

    Average TTFT also jumped by 650 ms on every query.


    Explain why both issues occurred and how you would fix the architecture.
  hints:
    - >-
      Think about what an LLM generates when asked to write a hypothetical doc
      for an unknown internal codename (`Project Kestrel`).
    - >-
      Consider fusing with the raw query (BM25 + dense) and making HyDE
      conditional or parallelized.
  answer: >
    1. **Why `Project Kestrel` broke:** The LLM has no pretraining knowledge of
    internal codename `Project Kestrel`, so its hypothetical document
    hallucinated generic or literal concepts, steering the embedding away from
    the real internal docs—and because HyDE replaced the raw query, BM25 never
    got to match `Kestrel`.

    2. **Fix 1 (Never drop the raw query):** Always run **BM25 + raw query dense
    search** and merge HyDE's vector results via RRF so exact internal names
    still anchor retrieval.

    3. **Fix 2 (Conditional / fallback HyDE to save 650 ms):** Only invoke HyDE
    when the query is conceptual/underspecified or when initial hybrid retrieval
    returns low reranker confidence—or run a small fast model generating a brief
    2–3 sentence hypothetical snippet in parallel when needed.
---

## Beginner

**HyDE (Hypothetical Document Embeddings)** is a retrieval technique where an LLM first writes a short, plausible *fake* answer to the user's question, and then you embed that hypothetical answer—instead of the raw question—to search the vector database.

**Analogy:** Imagine trying to find a specific medical textbook page when you only know the symptom (*"sharp pain in my heel when waking up"*). If you first ask a knowledgeable friend to jot down what a textbook paragraph on that condition might sound like (*"Plantar fasciitis is inflammation of the plantar fascia..."*), searching the index with that textbook-style paragraph matches the real page far better than your casual question.

```mermaid
flowchart TD
  Q["User Question"] --> LLM["LLM Generates Short Hypothetical Passage"]
  LLM --> Emb["Embed Hypothetical Passage"]
  Emb --> Vec["Vector Search Against Real Chunks"]
  Q --> Hybrid["Original Query: BM25 + Dense"]
  Vec --> RRF["Merge with RRF"]
  Hybrid --> RRF
  RRF --> Final["Generate Final Answer Strictly from Real Chunks"]
```

### Why HyDE helps
- **Bridges style mismatch:** Turns short, interrogative user prompts into longer, declarative passages that look geometrically closer to indexed document chunks.
- **No fine-tuning required:** Works zero-shot with off-the-shelf embedding models and LLMs.
- **Safe grounding:** The hypothetical document is thrown away after search; the final response is grounded only in real retrieved chunks.

## Intermediate

HyDE is powerful for **underspecified conceptual queries**, but it is **not** a free upgrade—it adds an LLM generation step before retrieval and fails on **out-of-distribution internal jargon**.

### Trade-offs and failure modes
- **Pre-retrieval latency:** Generating a 100-token hypothetical passage adds `300–800 ms` to Time to First Token (TTFT) before vector search even begins.
- **Hallucinated drift on proprietary terms:** If a query references an internal codename, SKU, or recent API that the LLM wasn't trained on, the hypothetical draft invents plausible-sounding nonsense and steers the vector search off-topic.
- **Token cost:** Every query pays an extra small LLM call upfront unless HyDE is gated.
- **BM25 incompatibility:** You should **not** feed the verbose hypothetical document into BM25, as hallucinated keywords will flood lexical search with false positives; keep HyDE on the dense vector branch and keep the raw query on BM25 + dense.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Draft length | `50 – 150 tokens` | Long enough for answer vocabulary, short enough to keep TTFT low |
| Trigger policy | `Fallback` or `conceptual-only` | Avoids paying HyDE latency on exact-match or easy queries |
| Multi-HyDE samples | `1` (prod) to `4` (offline/high-recall) | Averaging multiple normalized draft vectors smooths variance |

### Common mistakes
- **Replacing the raw query with HyDE:** Always fuse HyDE with raw dense + BM25 retrieval so exact terms are never lost.
- **Using a slow frontier model for the hypothetical draft:** A fast small model generates plenty of answer-style vocabulary at a fraction of the cost and latency.
- **Feeding the hypothetical draft into the final generator prompt:** Never let the fake passage leak into the final answer context.

## Worked Example

Here is how to implement HyDE safely—averaging or embedding a short hypothetical passage, keeping it strictly on the vector branch, and fusing with raw hybrid search:

```python
import math


def average_and_normalize(vectors: list[list[float]]) -> list[float]:
    dims = len(vectors[0])
    avg = [sum(v[i] for v in vectors) / len(vectors) for i in range(dims)]
    norm = math.sqrt(sum(x * x for x in avg))
    return [x / norm for x in avg] if norm > 0 else avg


def hyde_hybrid_search(query: str, fast_llm, embedder, retriever, use_hyde: bool = True):
    # Branch 1 & 2: Raw query BM25 + raw query dense vector
    bm25_hits = retriever.bm25_search(query, top_k=30)
    raw_vec = embedder.embed_query(query)
    dense_hits = retriever.vector_search(raw_vec, top_k=30)
    lists = [bm25_hits, dense_hits]

    # Branch 3: Optional HyDE vector search (never sent to BM25)
    if use_hyde:
        hyp_doc = fast_llm.generate(
            f"Write a concise, factual documentation paragraph answering: {query}",
            max_tokens=120,
        )
        hyp_vec = embedder.embed_document(hyp_doc)
        lists.append(retriever.vector_search(hyp_vec, top_k=30))

    return retriever.reciprocal_rank_fusion(lists, k=60)
```
