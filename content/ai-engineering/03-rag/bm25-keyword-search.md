---
slug: bm25-keyword-search
number: 160
title: BM25 Keyword Search
track: ai-rag
summary: >-
  Probabilistic lexical ranking that excels on exact identifiers, error codes,
  and rare terms.
prerequisites: []
related:
  - hybrid-search
  - embeddings
  - recall-at-k
quiz:
  beginner:
    - question: >-
        In what scenario does BM25 consistently outperform dense embedding
        search?
      options:
        - >-
          Queries containing exact part numbers, error codes (like `ERR_4291`),
          people's names, or rare acronyms
        - Broad conceptual questions with no shared vocabulary
        - Image similarity search
        - Translating Spanish queries to English documents
      answer: 0
      explanation: >-
        BM25 matches exact lexical tokens and heavily weights rare terms via
        IDF, making it far more reliable than embeddings for opaque codes and
        exact names.
    - question: What does Inverse Document Frequency (IDF) measure in BM25?
      options:
        - How long a document is in bytes
        - >-
          How rare a term is across the entire corpus, giving higher weight to
          distinctive words than common ones
        - How many times a user clicked a result
        - The cosine angle between two vectors
      answer: 1
      explanation: >-
        Common words like "system" or "the" appear in almost every document and
        get low IDF, while rare words like "pgvector" or "CVE-2024-3094" get
        high IDF.
    - question: >-
        Why does BM25 apply term-frequency saturation (controlled by `k1`)
        instead of scoring a word linearly by raw count?
      options:
        - To make shorter documents score zero
        - Because inverted indexes cannot count past 10
        - >-
          So repeating a keyword 50 times in one chunk does not give it 50x the
          score and overwhelm other matching terms
        - To disable stemming
      answer: 2
      explanation: >-
        Once a chunk mentions "Kubernetes" 4 or 5 times, mentioning it 50 times
        does not make it 10x more relevant. Saturation prevents keyword stuffing
        from dominating rankings.
  intermediate:
    - question: 'In the BM25 formula, what does setting `b = 0` do?'
      options:
        - Disables Inverse Document Frequency
        - Doubles the weight of stop words
        - Forces exact phrase matching only
        - >-
          Disables document length normalization, treating short and long chunks
          identically regardless of `dl / avgdl`
      answer: 3
      explanation: >-
        The length normalization term is `(1 - b + b * dl / avgdl)`. When `b =
        0`, that factor becomes `1`, removing any penalty for longer documents.
    - question: >-
        Why do custom tokenizers matter for BM25 in technical and code RAG
        corpora?
      options:
        - >-
          Standard whitespace/punctuation analyzers split `ERR_TX_904` or
          `snake_case` identifiers inconsistently, breaking exact symbol matches
        - Custom tokenizers convert BM25 into a neural network
        - Standard analyzers cannot index UTF-8
        - Custom tokenizers remove the need for an inverted index
      answer: 0
      explanation: >-
        If the analyzer strips underscores or splits camelCase inconsistently
        between index and query time, exact technical identifier searches fail.
    - question: >-
        What is a key weakness of standalone BM25 that motivates combining it
        with dense vector search?
      options:
        - BM25 cannot run on CPUs
        - >-
          Vocabulary mismatch: BM25 scores zero when a user asks about "car
          repair" and the document only says "automobile maintenance"
        - BM25 requires GPU VRAM for every query
        - BM25 cannot filter by metadata
      answer: 1
      explanation: >-
        Lexical search only matches shared tokens (after stemming/synonyms).
        When user phrasing and document wording use different synonyms, BM25
        misses the document entirely.
scenario:
  prompt: >
    Your developer documentation RAG system uses pure dense embeddings.

    Support engineers complain that searching for exact error codes like
    `ORA-01555` or flag names like `--max-wal-senders` returns generic
    Postgres/Oracle overview pages instead of the exact troubleshooting section.

    You decide to add a BM25 index alongside your vector store, but after
    indexing, searching `ORA-01555` still misses because the default analyzer
    splits on `-` and treats `01555` as a separate common number.


    How would you configure BM25 tokenization and scoring for this technical
    corpus?
  hints:
    - >-
      Think about how the analyzer tokenizes hyphens, underscores, and leading
      `--` flags.
    - >-
      Consider `k1` and `b` tuning when chunk lengths are relatively uniform vs.
      variable.
  answer: >
    1. **Fix the analyzer for technical identifiers:** Use a
    code/identifier-aware analyzer (e.g., `whitespace` + lowercase +
    word-delimiter/preserve-original tokens) so `ORA-01555` and
    `--max-wal-senders` are indexed **both** as exact whole tokens (`ora-01555`,
    `max-wal-senders`) and sub-tokens (`ora`, `01555`, `max`, `wal`, `senders`),
    without aggressive Porter stemming that mangles technical terms.

    2. **Tune BM25 parameters:** Keep `k1` around `1.2` and `b` around
    `0.4–0.75` (lower `b` if chunks are already fixed-token size so slightly
    longer chunks aren't over-penalized).

    3. **Combine with dense search via Hybrid Search:** Pair BM25 with your
    dense vector retriever using Reciprocal Rank Fusion (RRF) so conceptual
    queries and exact error-code queries both succeed.
---

## Beginner

**BM25 (Best Matching 25)** is a classic, fast lexical search algorithm that ranks documents based on exact keyword overlap, giving extra weight to rare words and normalizing for document length.

**Analogy:** If you search a codebase for `ERR_CONNECTION_RESET`, you do not want a poetic AI summary of "network concepts"—you want the exact file containing that string. BM25 is like a smart Ctrl+F across millions of chunks that knows rare error codes matter much more than common words like "error" or "the."

```mermaid
flowchart TD
  Doc["Indexed Chunks"] --> Tok["Tokenize + Normalize (Lowercase / Stem)"]
  Tok --> Inv["Inverted Index (Term -> Chunk IDs + Frequencies)"]
  Query["User Query"] --> QTok["Tokenize Query"]
  QTok --> Lookup["Look Up Posting Lists in Inverted Index"]
  Lookup --> Score["Compute BM25 (TF Saturation + IDF + Length Norm)"]
  Score --> TopK["Ranked Lexical Top-k"]
```

### The three core ideas behind BM25
1. **Term Frequency (TF) with saturation:** A chunk containing a query word several times scores higher than one mentioning it once, but returns diminish quickly so keyword stuffing does not win.
2. **Inverse Document Frequency (IDF):** Words that appear in few documents (like `pgvector` or `HNSW`) carry much higher weight than words appearing everywhere (like `data` or `use`).
3. **Document length normalization:** Prevents long chunks from unfairly outscoring short, focused chunks simply because they contain more total words.

## Intermediate

The standard Okapi BM25 score for a document $D$ and query $Q = \{q_1, \dots, q_n\}$ is:

$$\text{BM25}(D, Q) = \sum_{i=1}^{n} \text{IDF}(q_i) \cdot \frac{f(q_i, D) \cdot (k_1 + 1)}{f(q_i, D) + k_1 \cdot \left(1 - b + b \cdot \frac{|D|}{\text{avgdl}}\right)}$$

where $f(q_i, D)$ is term frequency in $D$, $|D|$ is document length, $\text{avgdl}$ is average document length in the corpus, and $\text{IDF}(q_i) = \ln\left(\frac{N - n(q_i) + 0.5}{n(q_i) + 0.5} + 1\right)$.

### Trade-offs and failure modes
- **Vocabulary mismatch:** BM25 has zero semantic understanding. A query for *"how to terminate an employee"* will miss a chunk titled *"Offboarding Procedure"* unless synonyms are explicitly expanded.
- **Analyzer mismatches:** Applying aggressive English stemming (e.g., Snowball/Porter) to code, SKUs, or medical terms can merge distinct identifiers or break exact-match expectations.
- **Unbounded score scale:** Unlike cosine similarity (`[-1, 1]`), BM25 scores are unbounded positive floats (`0` to `30+`) that depend on query length and corpus IDF—you cannot directly average raw BM25 scores with cosine similarity without normalization or rank fusion.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| `k1` (TF saturation) | `1.2 – 2.0` | Controls how fast repeated term matches saturate; lower saturates faster |
| `b` (length norm) | `0.4 – 0.75` | `1.0` = full length penalty, `0.0` = none (use lower `b` for uniform chunks) |
| Analyzer / stemmer | `standard` / `code-aware` | Controls case folding, punctuation splitting, and stemming |
| Boosts (field weights) | `title: 2x, body: 1x` | Gives higher weight to matches in headings or titles |

### Common mistakes
- **Summing raw BM25 and cosine scores directly:** A BM25 score of `18.4` completely drowns out a cosine score of `0.85`. Use Reciprocal Rank Fusion (RRF) or min-max/z-score normalization instead.
- **Stripping numbers or hyphens in technical corpora:** Destroys error codes (`HTTP-503`), dates, and version numbers (`v2.4.1`).
- **Ignoring stop words or synonyms:** For domain jargon, maintain a small synonym map or rely on hybrid dense retrieval.
