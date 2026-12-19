---
slug: hnsw-indexes
number: 166
title: HNSW Indexes
track: ai-rag
summary: >-
  Hierarchical Navigable Small World graphs for fast approximate nearest-neighbor
  vector search.
prerequisites:
  - vector-databases
  - cosine-similarity
related:
  - pgvector
  - metadata-filtering
  - recall-at-k
quiz:
  beginner:
    - question: >-
        How does an HNSW index avoid scanning every vector in a million-row
        database?
      options:
        - It sorts all vectors alphabetically
        - >-
          It builds a multi-layer proximity graph where sparse upper layers
          take big jumps across vector space and dense bottom layers refine the
          final neighborhood
        - It converts vectors into SQL LIKE patterns
        - It deletes 90% of the vectors
      answer: 1
      explanation: >-
        Like a highway system (upper layers) leading into local streets (layer
        0), HNSW navigates greedily toward the query region in logarithmic
        hops instead of scanning every point.
    - question: >-
        What is the main trade-off of HNSW compared to exact brute-force search?
      options:
        - >-
          HNSW is orders of magnitude faster at query time, at the cost of
          higher RAM usage and a small chance of missing a true nearest neighbor
        - HNSW has zero RAM overhead
        - HNSW only works for 2D coordinates
        - HNSW guarantees 100% exact recall on every query
      answer: 0
      explanation: >-
        HNSW is an approximate index: keeping the multi-layer adjacency graph in
        memory makes queries sub-10ms while trading ~1–3% recall depending on
        tuning.
    - question: >-
        Which HNSW parameter can you raise at *query time* (without rebuilding
        the index) to trade latency for higher recall?
      options:
        - "`m`"
        - "`ef_construction`"
        - "`ef_search`"
        - "`vector_dims`"
      answer: 2
      explanation: >-
        `m` and `ef_construction` are build-time parameters baked into the
        graph, while `ef_search` controls how many candidates are explored
        during each query.
  intermediate:
    - question: >-
        What does increasing the build-time parameter `M` (for example, from `16`
        to `48`) do to an HNSW index?
      options:
        - Shrinks index memory by 3x
        - >-
          Increases the max edges per node, improving recall on dense/high-dim
          datasets while increasing RAM usage and index build time
        - Disables Layer 0
        - Forces exact brute-force scans
      answer: 1
      explanation: >-
        Each node stores up to `M` links (and `2*M` on layer 0). Higher `M`
        creates richer navigation paths at the cost of roughly `M * 8` extra
        bytes per vector plus slower graph construction.
    - question: >-
        Why does HNSW query performance degrade sharply if the graph spills out
        of RAM onto slow disk?
      options:
        - Graph traversal performs many small random-access pointer hops across memory; disk seeks turn microsecond hops into milliseconds
        - Disks cannot store floating-point numbers
        - Cosine similarity becomes undefined on SSDs
        - "`ef_search` resets to 1 on disk"
      answer: 0
      explanation: >-
        Unlike sequential table scans, HNSW jumps unpredictably from node to
        node. Keeping the graph (and quantized vectors) in RAM is critical for
        low p99 latency.
    - question: >-
        What happens to `ef_search` if you request `top_k = 50` results while
        `ef_search` is set to `20`?
      options:
        - HNSW returns 50 exact neighbors anyway
        - >-
          `ef_search` must be at least `k`; otherwise the candidate queue is too
          small to explore 50 quality neighbors cleanly
        - The index rebuilds itself automatically
        - Layer 0 is skipped
      answer: 1
      explanation: >-
        `ef_search` defines the dynamic candidate list size during Layer-0
        search. Setting `ef_search >= k` (typically `2x–4x k`) is required for
        good recall.
scenario:
  prompt: |
    Your team built an HNSW index over 5 million `1536`-dim `float32` vectors with `M = 64` and `ef_construction = 400`, and `ef_search = 32` at query time.
    Two issues show up:
    1. Index builds take 9 hours and OOM on a 64 GB RAM node.
    2. `Recall@50` is mediocre because `ef_search = 32` is smaller than `k = 50`.

    How would you tune `M`, `ef_construction`, `ef_search`, and vector precision to fit in 64 GB RAM with fast builds and strong `Recall@50`?
  hints:
    - Estimate memory for 5M x 1536 float32 vectors (~28.6 GB raw) plus `M = 64` graph links (~2.5 GB+ overhead) vs. `halfvec`/`int8` quantization.
    - Look at typical production values for `M`, `ef_construction`, and `ef_search` relative to `k = 50`.
  answer: |
    1. **Cut vector memory first:** `5M * 1536 * 4 bytes` is `~28.6 GB` for raw vectors alone, plus `M = 64` graph links and build-time working memory exceeding 64 GB. Switch vectors to **`int8` scalar quantization** (`~7.2 GB`) or **`float16`/`halfvec`** (`~14.3 GB`), or truncate Matryoshka dims to `768`/`512`.
    2. **Right-size build parameters:** Lower `M` from `64` to **`16` or `24`** and `ef_construction` from `400` to **`100–128`**. This cuts build time and graph edge memory dramatically while preserving high recall.
    3. **Fix `ef_search` for `k = 50`:** `ef_search` must always be `>= k`. Raise `ef_search` to **`100–150`** at query time (and optionally oversample + rescore with full-precision vectors from disk) to hit high `Recall@50` in ~10 ms.
---

## Beginner

**HNSW (Hierarchical Navigable Small World)** is the most widely used Approximate Nearest Neighbor (ANN) index in vector databases. It organizes vectors into a multi-layer graph so queries can jump quickly into the right neighborhood and then fine-tune locally.

**Analogy:** Imagine traveling from New York to a specific coffee shop in Seattle. You don't drive down every neighborhood street across the entire country. First you take interstate highways (top sparse layers) to get near Seattle, then state roads (middle layers), and finally local city streets (bottom dense layer) to reach the exact storefront.

```mermaid
flowchart TD
  L2["Layer 2 (Sparse Highway): Long-Range Jumps"] --> L1["Layer 1 (Regional): Medium Jumps"]
  L1 --> L0["Layer 0 (Dense Street Grid): All Vectors + Local Search"]
  L0 --> TopK["Return Top-k Closest Vectors"]
```

### How HNSW search works
1. **Top-down greedy descent:** Start at an entry point in the highest layer and greedily hop to whichever neighbor is closest to the query vector until no closer neighbor exists on that layer.
2. **Drop down one layer:** Repeat from that node on the next denser layer.
3. **Layer 0 beam search:** On the bottom layer (which holds all vectors), maintain a dynamic priority queue of size `ef_search` to explore the best `k` candidates.

## Intermediate

HNSW delivers exceptional speed-vs-recall (`~95–99%` recall in `2–15 ms` over millions of vectors), but its graph structure makes it **RAM-heavy** and sensitive to **build/query parameter balance**.

### Trade-offs and failure modes
- **Memory footprint:** Total RAM is `N * (dims * bytes_per_dim + M * 2 * 4 bytes)` (plus upper-layer overhead, roughly `~1.1x–1.3x` `M` links). High `M` (`48–64`) on `1536`-dim `float32` vectors exhausts RAM quickly.
- **Build time vs. recall:** `ef_construction` controls how thoroughly the graph is wired during insertion. Setting it too low (`< 40`) creates suboptimal shortcuts; setting it too high (`> 300`) slows ingestion/rebuilds with minimal recall gain.
- **Tombstones on delete:** HNSW cannot easily unlink deleted nodes without breaking reachability, so engines mark nodes as deleted and clean them up during segment compaction or index rebuilds.
- **`ef_search < k` bug:** If `k = 50` and `ef_search = 40`, the search beam isn't wide enough to reliably populate 50 neighbors.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| `M` (max links/node) | `16 – 32` | Controls graph connectivity, RAM overhead, and build time |
| `ef_construction` | `64 – 200` | Build-time search depth; higher builds a cleaner graph |
| `ef_search` | `max(k, 64) – 256` | Query-time search beam; tunes latency vs. `Recall@k` live |

### Common mistakes
- **Over-provisioning `M` and `ef_construction` by default:** `M = 16, ef_construction = 64–128` is plenty for most `384–1536`-dim text corpora.
- **Letting the HNSW index exceed available RAM:** Page faults during random graph traversal destroy p99 latency.
- **Ignoring filtered-search behavior:** Standard HNSW degrades on `< 1%` filter selectivity unless iterative scan or filter-aware traversal is enabled.

## Worked Example

Here is a compact Python helper to budget HNSW RAM requirements (vectors + Layer-0/upper-layer graph links) before provisioning a server:

```python
def estimate_hnsw_ram_gb(
    num_vectors: int,
    dims: int,
    bytes_per_dim: int = 4,
    m: int = 16,
) -> dict[str, float]:
    vector_bytes = num_vectors * dims * bytes_per_dim
    # Layer 0 stores up to 2*M neighbor IDs (4 bytes each); upper layers add ~10%
    link_bytes = num_vectors * (2 * m * 4) * 1.1
    total_bytes = vector_bytes + link_bytes
    gb = 1024**3
    return {
        "vectors_gb": round(vector_bytes / gb, 2),
        "graph_links_gb": round(link_bytes / gb, 2),
        "total_gb": round(total_bytes / gb, 2),
    }


print("5M x 1536 float32, M=16:", estimate_hnsw_ram_gb(5_000_000, 1536, 4, 16))
print("5M x 1536 int8,    M=16:", estimate_hnsw_ram_gb(5_000_000, 1536, 1, 16))
print("5M x 512  int8,    M=16:", estimate_hnsw_ram_gb(5_000_000, 512, 1, 16))
```
