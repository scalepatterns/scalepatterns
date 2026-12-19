---
slug: embeddings
number: 155
title: Embeddings
track: ai-rag
summary: >-
  Dense vector representations that map semantic meaning into geometric
  proximity.
prerequisites:
  - tokenization
related:
  - cosine-similarity
  - vector-databases
  - hybrid-search
quiz:
  beginner:
    - question: What does an embedding model output for a given text chunk?
      options:
        - A compressed ZIP archive of the text
        - A SQL schema for the document
        - >-
          A fixed-length list of floating-point numbers (a dense vector)
          representing its semantic meaning
        - A sorted list of unique keywords
      answer: 2
      explanation: >-
        An embedding model maps variable-length text into a fixed-dimensional
        vector (such as 768 or 1,536 floats) where semantically similar texts
        lie close together.
    - question: >-
        Why can dense embeddings retrieve relevant chunks even when the user
        uses different words than the document?
      options:
        - They run a spellchecker on every SQL table
        - They store exact inverted indexes of every character
        - They translate all queries into Latin first
        - >-
          They encode semantic meaning so synonyms and paraphrases (like "car"
          and "automobile") map to nearby regions in vector space
      answer: 3
      explanation: >-
        Unlike exact keyword matching, embedding models learn semantic
        relationships during training, placing paraphrases and related concepts
        near each other.
    - question: >-
        What happens if you embed documents with Model A and embed user queries
        with Model B?
      options:
        - >-
          Similarity scores become meaningless because the two models have
          different, incompatible vector spaces
        - Retrieval accuracy doubles
        - Model B automatically converts Model A's vectors
        - Cosine similarity runs twice as fast
      answer: 0
      explanation: >-
        Each embedding model defines its own coordinate space. Query vectors and
        document vectors must come from the exact same model (and version).
  intermediate:
    - question: >-
        Why do dense embeddings often struggle with exact product SKUs, error
        codes, or rare proper nouns?
      options:
        - Embedding models only accept lowercase ASCII
        - >-
          Subword tokenization and semantic compression smooth over arbitrary
          alphanumeric identifiers that carry little training-corpus meaning
        - Cosine similarity cannot compare vectors with numbers
        - Vector databases strip digits during indexing
      answer: 1
      explanation: >-
        An error code like `ERR_TX_9042` has no rich semantic neighborhood, so
        dense vectors treat it similarly to other generic error strings. BM25 or
        hybrid search solves this gap.
    - question: >-
        What is Matryoshka Representation Learning (MRL) used for in modern
        embedding models?
      options:
        - Generating synthetic training documents
        - Encrypting vectors inside PostgreSQL
        - >-
          Training embeddings so the leading dimensions carry the most signal,
          allowing safe truncation (e.g., 1536 down to 512) to save memory
        - Replacing cross-encoder rerankers completely
      answer: 2
      explanation: >-
        MRL orders information from coarse to fine across vector dimensions,
        letting teams trade a small accuracy drop for 3x smaller vector storage
        and faster search.
    - question: >-
        What is the key difference between a bi-encoder (used for embeddings)
        and a cross-encoder (used for reranking)?
      options:
        - Bi-encoders only work on images
        - Bi-encoders require no training data
        - 'Cross-encoders output 1,536-dimensional vectors'
        - >-
          A bi-encoder embeds query and document separately (enabling
          pre-computed vector search), while a cross-encoder processes both
          together for higher accuracy at higher cost
      answer: 3
      explanation: >-
        Bi-encoders let you pre-compute document vectors offline and compare at
        query time in milliseconds, whereas cross-encoders run full attention
        across each `(query, doc)` pair at query time.
scenario:
  prompt: >
    Your team upgraded your RAG embedding model from `embed-small-v1` (384 dims)
    to `embed-large-v2` (1536 dims) for new incoming documents, while keeping
    older chunks in the same vector table.

    Immediately, search quality collapses for older documents, and storage
    memory spikes 4x.


    Explain why both issues occurred and how to fix the migration safely.
  hints:
    - >-
      Can vectors from two different models or dimensions be compared in the
      same index?
    - >-
      Think about blue/green re-indexing and dimension reduction options like
      Matryoshka truncation or quantization.
  answer: >
    1. **Incompatible vector spaces:** `embed-small-v1` and `embed-large-v2`
    have completely different coordinate spaces (and different dimensions).
    Mixing them in one index makes similarity comparisons invalid.

    2. **Fix the migration with blue/green re-indexing:** Create a new
    index/table for `embed-large-v2`, backfill and re-embed all existing
    documents with `embed-large-v2`, validate `Recall@k` on your golden dataset,
    and atomically switch query traffic to the new index. Always tag chunks with
    `embedding_model_version`.

    3. **Control the 4x memory spike:** If `embed-large-v2` supports Matryoshka
    Representation Learning (MRL), truncate vectors from `1536` to `512` or
    `768` dimensions (testing recall impact first), or apply scalar quantization
    (`int8`) in the vector database to cut RAM usage by 4x with minimal recall
    loss.
---

## Beginner

An **embedding** is a fixed-length list of numbers (a dense vector) produced by a neural network that captures the semantic meaning of a piece of text. Texts with similar meanings end up close to each other in this high-dimensional space.

**Analogy:** Imagine organizing every book in a bookstore on a giant map where the coordinates represent topics—technical depth on one axis, finance vs. biology on another, tutorial vs. reference on another. Two books about "PostgreSQL indexing" and "Postgres B-tree tuning" land in the same neighborhood even if their titles share few words.

```mermaid
flowchart LR
  Q["Query: reset my password"] --> E1["Embedding Model"]
  D1["Chunk: Account recovery steps"] --> E2["Embedding Model"]
  D2["Chunk: Quarterly tax filing"] --> E3["Embedding Model"]
  E1 --> V1["Vector Space: Close to D1"]
  E2 --> V1
  E3 --> V2["Vector Space: Far from Query"]
```

### Why embeddings matter in RAG
- **Semantic matching:** Finds relevant chunks across synonyms, paraphrases, and conceptual descriptions (e.g., *"cancel subscription"* matching *"terminate billing plan"*).
- **Pre-computation:** Document chunks are embedded once during ingestion. At query time, you only embed the user's short query and compare numbers.

### Asymmetric vs. symmetric models
- **Symmetric tasks:** Clustering or deduplication, where two chunks of similar length are compared.
- **Asymmetric tasks (RAG):** Short queries compared against longer passages. Some models require prefixes like `query: ` and `passage: ` (or `input_type="search_query"`) to align short questions with long answers.

## Intermediate

Embedding models are **bi-encoders**: they map text independently into $\mathbb{R}^d$ (typically `384` to `3072` dimensions). While fast and scalable, dense embeddings have clear geometric and operational trade-offs.

### Trade-offs and failure modes
- **Dimensionality vs. memory & latency:** A `1536`-dim `float32` vector takes $1536 \times 4 = 6,144$ bytes in raw RAM (before HNSW graph overhead). For 10 million chunks, that is ~61 GB just for vectors.
- **Exact token blindness:** Bi-encoders compress meaning into a single vector, so exact identifiers (`CVE-2024-3094`, `ERR_403`, part numbers) often wash out.
- **Silent truncation:** Most embedding models have a strict token ceiling (commonly `512` or `8,192` tokens). Text past the limit is silently dropped, making the tail of oversized chunks invisible to search.
- **Model lock-in:** Changing embedding models invalidates the entire existing vector index and requires full re-embedding.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Vector dimensions | `384 – 1536` (or MRL truncated `512`) | Balances semantic fidelity against RAM and search speed |
| Quantization | `float32`, `float16`, `int8`, `binary` | Cuts memory 2x–32x with small recall trade-offs |
| Max input tokens | `256 – 8192` | Must match or exceed chunk size to avoid truncation |
| Query/doc prefix | Model-specific (`query:` / `document:`) | Improves asymmetric retrieval when trained into the model |

### Common mistakes
- **Omitting required task prefixes:** Many open-weight embedding models drop significantly in recall if `query:` / `passage:` prefixes are omitted.
- **Comparing vectors from different models:** Never mix embeddings from two models or two Matryoshka dimensions in the same index.
- **Relying on dense embeddings alone:** Without BM25 hybrid search, exact-match queries fail unpredictably.

## Worked Example

Here is how to estimate vector RAM footprint and verify normalization/truncation when working with Matryoshka embeddings in Python:

```python
import math


def estimate_vector_ram_gb(num_chunks: int, dims: int, bytes_per_dim: int = 4) -> float:
    """Estimate raw vector storage (add ~1.3x-1.8x for HNSW graph links)."""
    total_bytes = num_chunks * dims * bytes_per_dim
    return total_bytes / (1024**3)


def truncate_and_renormalize(vec: list[float], target_dims: int) -> list[float]:
    """Safely truncate a Matryoshka (MRL) embedding and re-normalize to unit length."""
    sliced = vec[:target_dims]
    norm = math.sqrt(sum(x * x for x in sliced))
    if norm == 0:
        return sliced
    return [x / norm for x in sliced]


# Example: 10M chunks at 1536-dim float32 vs 512-dim int8
print(f"1536 float32: {estimate_vector_ram_gb(10_000_000, 1536, 4):.2f} GB")  # 57.22 GB
print(f"512 int8:     {estimate_vector_ram_gb(10_000_000, 512, 1):.2f} GB")   # 4.77 GB
```
