---
slug: cosine-similarity
number: 156
title: Cosine Similarity
track: ai-rag
summary: >-
  Measuring angular similarity between normalized embedding vectors regardless
  of document length.
prerequisites:
  - embeddings
related:
  - vector-databases
  - pgvector
  - hnsw-indexes
quiz:
  beginner:
    - question: What does cosine similarity measure between two vectors?
      options:
        - >-
          The cosine of the angle between them, capturing directional alignment
          rather than vector magnitude
        - The number of shared characters between two strings
        - The straight-line Euclidean distance scaled by chunk byte size
        - The time taken to compute an embedding
      answer: 0
      explanation: >-
        Cosine similarity ranges from -1 (opposite direction) to 1 (identical
        direction), focusing on orientation in vector space rather than vector
        length.
    - question: >-
        When two embedding vectors are normalized to unit length (L2 norm = 1),
        what is the relationship between cosine similarity and dot product?
      options:
        - They are unrelated
        - Cosine similarity equals the dot product exactly
        - Dot product is always twice cosine similarity
        - Dot product becomes negative
      answer: 1
      explanation: >-
        Because cos(θ) = (A · B) / (||A|| ||B||), when ||A|| = 1 and ||B|| = 1,
        the denominator is 1 and cosine similarity simplifies directly to the
        dot product A · B.
    - question: What is cosine distance as used in SQL libraries like pgvector (`<=>`)?
      options:
        - '1 + cosine similarity'
        - 'cosine similarity × 100'
        - >-
          1 - cosine similarity, where smaller values mean closer matches
        - The square of the dot product
      answer: 2
      explanation: >-
        Distance metrics sort ascending (0 = identical). Cosine distance is
        defined as 1 - cos(θ), so a similarity of 0.92 equals a cosine distance
        of 0.08.
  intermediate:
    - question: >-
        Why do vector databases often recommend L2-normalizing embeddings at
        ingestion time and using inner product (`IP`) at query time?
      options:
        - Cosine similarity cannot be used with HNSW graphs
        - Inner product fixes broken PDF parsing
        - L2 normalization doubles the number of dimensions
        - >-
          Inner product avoids computing vector norms at query time, making ANN
          comparisons faster while giving identical rankings to cosine
          similarity
      answer: 3
      explanation: >-
        Computing `||A||` and `||B||` for every candidate comparison wastes CPU
        cycles. Pre-normalizing vectors once lets inner product produce the
        exact same ranking with fewer operations.
    - question: >-
        Why is a fixed global cosine similarity threshold (such as `score >=
        0.80`) brittle across different embedding models or query types?
      options:
        - >-
          Different embedding models have vastly different score distributions
          and anisotropy, so 0.75 can be a strong match in one model and noise
          in another
        - Cosine similarity is only defined for 2D vectors
        - Cosine similarity changes based on PostgreSQL table size
        - Unit normalization makes all scores equal to 0.5
      answer: 0
      explanation: >-
        Some models cluster random pairs around 0.65 while others cluster around
        0.15. Always calibrate thresholds empirically per model and corpus, or
        use relative score drops / rerankers.
    - question: >-
        If you use `ORDER BY embedding <=> query_vec` in pgvector (cosine
        distance) and want to convert it back to cosine similarity in SQL, which
        expression is correct?
      options:
        - '`embedding <=> query_vec`'
        - '`1 - (embedding <=> query_vec)`'
        - '`1 + (embedding <=> query_vec)`'
        - '`-1 * (embedding <=> query_vec)`'
      answer: 1
      explanation: >-
        Since pgvector's `<=>` operator returns cosine distance (1 - cos(θ)),
        computing `1 - (embedding <=> query_vec)` recovers the cosine similarity.
scenario:
  prompt: >
    A developer on your team notices that pgvector's cosine distance operator
    (`<=>`) returns `0.18` for a top chunk, while another teammate's Python
    script computes cosine similarity and gets `0.82`.

    Meanwhile, a second bug occurs: someone filters out results where `embedding
    <=> query_vec > 0.75`, thinking they are keeping high-similarity chunks, and
    the chatbot starts returning completely irrelevant chunks.


    Explain both behaviors and how to fix the SQL filter.
  hints:
    - >-
      Recall the difference between cosine similarity and cosine distance (`1 -
      cosine similarity`).
    - >-
      Check the direction of the inequality when filtering by distance vs.
      similarity.
  answer: >
    1. **Similarity vs. distance:** `0.18` and `0.82` are consistent because
    cosine distance $= 1 - \text{cosine similarity} = 1 - 0.82 = 0.18$.

    2. **Inverted filter bug:** Filtering `embedding <=> query_vec > 0.75` keeps
    chunks with cosine similarity **less than 0.25** (the worst matches!).

    3. **Fix:** Filter on distance being *below* a ceiling—for example `WHERE
    (embedding <=> $1) < 0.25` (which corresponds to similarity `> 0.75`), or
    explicitly compute similarity as `1 - (embedding <=> $1) > 0.75` and
    calibrate the threshold on your specific embedding model's score
    distribution.
---

## Beginner

**Cosine similarity** measures how closely two vectors point in the same direction by computing the cosine of the angle between them:

$$\text{cosine\_similarity}(A, B) = \frac{A \cdot B}{\|A\|\|B\|} = \frac{\sum_{i=1}^{d} A_i B_i}{\sqrt{\sum_{i=1}^{d} A_i^2}\sqrt{\sum_{i=1}^{d} B_i^2}}$$

Values range from `-1` (pointing in opposite directions) through `0` (orthogonal/unrelated) to `1` (pointing in the exact same direction).

**Analogy:** Imagine two flashlights shining from the center of a dark room. Even if one flashlight is brighter than the other (a longer vector), cosine similarity only asks whether both beams are aimed at the same spot on the wall (the angle between them).

```mermaid
flowchart LR
  Origin["Origin (0,0)"] --> Q["Query Vector"]
  Origin --> Close["Relevant Chunk (Small Angle, High Cosine ~ 0.88)"]
  Origin --> Far["Unrelated Chunk (Large Angle, Low Cosine ~ 0.15)"]
```

### Cosine similarity vs. Euclidean (L2) vs. dot product
- **Cosine similarity:** Ignores vector magnitude and compares direction only.
- **Dot product (inner product):** Multiplies aligned components without dividing by lengths; equals cosine similarity when vectors are L2-normalized to unit length ($\|v\| = 1$).
- **Euclidean (L2) distance:** Straight-line distance between vector tips; for unit-normalized vectors, minimizing L2 distance produces the exact same ranking as maximizing cosine similarity ($\|A - B\|^2 = 2 - 2(A \cdot B)$).

## Intermediate

While the formula is simple, subtle bugs in distance conventions and threshold tuning are among the most common production RAG errors.

### Trade-offs and failure modes
- **Similarity vs. distance confusion:** Python libraries (`scikit-learn`, `numpy`) usually return cosine **similarity** (higher is better), whereas vector databases (`pgvector`, `Milvus`, `FAISS`) often sort by cosine **distance** $= 1 - \cos(\theta)$ (lower is better). Mixing up `>` and `<` silently inverts search results.
- **Model-specific score compression (anisotropy):** Some embedding models pack almost all unrelated English sentences into `[0.55, 0.70]` and good matches into `[0.75, 0.88]`, while others span `[0.05, 0.50]`. Hardcoding `0.8` across models causes zero results or noisy matches.
- **Unnormalized MRL or averaged vectors:** Even if an API returns unit-normalized vectors, averaging chunk vectors or truncating Matryoshka dimensions breaks unit length (`||v|| != 1`), making raw dot product diverge from cosine similarity until you re-normalize.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Metric choice | `cosine` or `inner_product` (unit vectors) | Unit-normalized `IP` saves norm computation per comparison |
| Similarity cutoff | Model-calibrated (e.g. `0.3 – 0.75`) | Drops clearly off-topic tail chunks before generation |
| Relative drop cutoff | `>= 80%` of top-1 score | Adapts better across queries than a rigid absolute threshold |

### Common mistakes
- **Using `<=>` (distance) with `ORDER BY ... DESC`:** Returns the *least* similar chunks first.
- **Applying a universal threshold like `0.7` without checking validation scores:** Always inspect score distributions on positive vs. negative pairs in your own dataset.
- **Forgetting to re-normalize after vector arithmetic:** Averaging or truncating vectors requires dividing by the L2 norm again before using dot product.

## Worked Example

Here is a clean, dependency-free Python comparison showing cosine similarity, cosine distance, and why unit normalization makes dot product equivalent to cosine similarity:

```python
import math


def l2_norm(v: list[float]) -> float:
    return math.sqrt(sum(x * x for x in v))


def normalize(v: list[float]) -> list[float]:
    n = l2_norm(v)
    return [x / n for x in v] if n > 0 else v


def dot(a: list[float], b: list[float]) -> float:
    return sum(x * y for x, y in zip(a, b))


def cosine_similarity(a: list[float], b: list[float]) -> float:
    denom = l2_norm(a) * l2_norm(b)
    return dot(a, b) / denom if denom > 0 else 0.0


q = [0.6, 0.8, 0.0]           # already unit norm (0.36 + 0.64 = 1.0)
doc_a = [3.0, 4.0, 0.0]       # same direction, magnitude 5.0
doc_b = [0.0, 0.0, 1.0]       # orthogonal

print("cos(q, doc_a):", round(cosine_similarity(q, doc_a), 4))        # 1.0
print("dist(q, doc_a):", round(1 - cosine_similarity(q, doc_a), 4))   # 0.0
print("cos(q, doc_b):", round(cosine_similarity(q, doc_b), 4))        # 0.0

# Pre-normalizing doc_a lets raw dot product match cosine similarity:
doc_a_unit = normalize(doc_a)
print("dot(q, unit_a):", round(dot(q, doc_a_unit), 4))                # 1.0
```
