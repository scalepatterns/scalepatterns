---
slug: vector-databases
number: 157
title: Vector Databases
track: ai-rag
summary: >-
  Specialized stores indexing high-dimensional embeddings alongside metadata for
  fast ANN search.
prerequisites:
  - embeddings
  - cosine-similarity
related:
  - pgvector
  - hnsw-indexes
  - metadata-filtering
quiz:
  beginner:
    - question: >-
        Why do vector databases use Approximate Nearest Neighbor (ANN) indexes
        instead of exact brute-force comparison on large datasets?
      options:
        - Exact comparison cannot compute cosine similarity
        - ANN compresses text into images
        - >-
          Scanning millions of high-dimensional vectors on every query is too
          slow, whereas ANN trades a tiny bit of recall for millisecond latency
        - Brute-force search only works on integers
      answer: 2
      explanation: >-
        Exact k-NN scales linearly with corpus size (`O(N * d)`). ANN indexes
        like HNSW or IVF search a small fraction of vectors to return top-k
        results in single-digit milliseconds.
    - question: >-
        What two things does a production vector database store together for
        each chunk?
      options:
        - Only the vector; text must be discarded
        - Raw PDF binary bytes inside the HNSW graph
        - Only SQL foreign keys
        - >-
          The embedding vector plus payload metadata (text, document ID, tenant,
          ACLs, timestamps)
      answer: 3
      explanation: >-
        Storing chunk text and filterable metadata alongside the vector allows
        filtered search and returning usable context in one round trip.
    - question: >-
        When is an existing relational database with vector support (like
        pgvector) often preferable to a standalone vector database?
      options:
        - >-
          When you have under a few million vectors and need transactional
          joins, ACID guarantees, and simpler operations
        - Whenever you have 10 billion vectors across 50 regions
        - When you do not want any SQL support
        - Only when vectors have 2 dimensions
      answer: 0
      explanation: >-
        For small-to-medium corpora, keeping vectors in PostgreSQL avoids
        cross-database sync bugs and lets you join vectors with relational
        tables directly.
  intermediate:
    - question: >-
        What is the primary trade-off of scalar or product quantization (SQ/PQ)
        in a vector database?
      options:
        - Eliminating the need for an embedding model
        - >-
          Large memory reduction and faster distance math in exchange for a
          small drop in retrieval recall (often mitigated by rescoring)
        - Increasing RAM usage by 4x to boost precision
        - Disabling metadata filtering permanently
      answer: 1
      explanation: >-
        Quantization shrinks float32 vectors to int8 or compact codes so the
        index fits in RAM. Rescoring top candidates with full-precision vectors
        from disk recovers most of the lost recall.
    - question: >-
        Why can frequent single-vector deletes and updates degrade an HNSW-based
        vector database over time?
      options:
        - Deletes convert float32 vectors to float64
        - Updates automatically switch cosine distance to Euclidean distance
        - >-
          Deleted vectors are marked as tombstones and remain in graph routing
          paths until compaction or re-indexing cleans them up
        - HNSW forbids more than 100 updates per day
      answer: 2
      explanation: >-
        Graph indexes mark deleted nodes as tombstones so traversal stays
        connected, which increases memory waste and traversal hops until
        background compaction rebuilds segments.
    - question: >-
        What architectural pattern do dedicated vector databases use to isolate
        thousands of B2B customers without spinning up separate clusters?
      options:
        - Storing every tenant's data without any tenant ID
        - Creating one physical server per user
        - Running brute-force scans across all customers and filtering in Python
        - >-
          Namespaces, collections, or shard-key partitioning by `tenant_id` so
          queries only scan that tenant's segments
      answer: 3
      explanation: >-
        Partitioning or namespacing by `tenant_id` keeps each tenant's ANN
        traversal isolated and fast while sharing underlying cluster compute.
scenario:
  prompt: >
    Your startup stores 18 million 1536-dimensional `float32` embeddings in a
    managed vector database.

    Monthly RAM costs have exploded, and p99 query latency spikes whenever a
    background job deletes 50,000 stale documents per hour.


    Propose concrete vector database optimizations to cut RAM usage and
    stabilize p99 latency.
  hints:
    - >-
      Calculate how much RAM 18M x 1536 float32 vectors consume and consider
      quantization + oversampling/rescoring.
    - >-
      Think about how segment compaction, batching deletes, or disk-backed
      vectors affect latency spikes.
  answer: >
    1. **Quantize vectors in RAM with full-precision rescoring:** `18M * 1536 *
    4 bytes` is ~103 GB before HNSW graph overhead. Enable **int8 scalar
    quantization** (4x smaller, ~26 GB) or **binary quantization** if your model
    supports it, then oversample `top-3x` candidates and rescore using
    full-precision `float32` vectors stored on SSD/NVMe.

    2. **Consider Matryoshka dimension reduction:** If your embedding model
    supports MRL, re-indexing at 512 or 768 dimensions cuts memory another
    2x–3x.

    3. **Batch writes/deletes and tune compaction:** Instead of trickling 50,000
    individual deletes/hour (which creates tombstones and triggers frequent
    segment merges), batch deletes into off-peak windows or scheduled
    micro-batches, and separate ingestion replicas from query replicas if
    supported.
---

## Beginner

A **vector database** is a database built to store, index, and search high-dimensional embedding vectors alongside structured metadata so an application can find the most semantically similar items in milliseconds.

**Analogy:** A traditional SQL index is like an alphabetical phonebook—great if you know someone's exact last name. A vector database is like a spatial GPS map—great for asking *"what are the 10 nearest coffee shops to this point?"*

```mermaid
flowchart TD
  Ingest["Chunks + Vectors + Metadata"] --> Index["Build ANN Index (HNSW / IVF) + Payload Index"]
  Query["Query Vector + Metadata Filter"] --> Search["Approximate Nearest Neighbor Search"]
  Search --> TopK["Top-k Chunk IDs + Scores"]
  TopK --> Fetch["Return Text and Metadata"]
```

### Exact search (k-NN) vs. Approximate Nearest Neighbor (ANN)
- **Exact k-NN:** Compares the query vector against every vector in the table. Guarantees 100% recall, but latency grows linearly with dataset size.
- **Approximate Nearest Neighbor (ANN):** Uses graph or cluster structures (such as HNSW or IVF) to inspect only a tiny fraction of vectors, trading ~1–3% recall for 10x–100x lower latency.

### Dedicated vector DB vs. vector-enabled general DB
- **Dedicated (Qdrant, Pinecone, Milvus, Weaviate):** Built for tens of millions to billions of vectors, distributed sharding, built-in quantization, and hybrid sparse/dense indexes.
- **Vector-enabled (PostgreSQL `pgvector`, Elasticsearch, OpenSearch):** Ideal when you want vectors inside your existing operational database with transactions, joins, or mature BM25 search.

## Intermediate

Operating a vector database in production is largely an exercise in **memory budgeting**, **recall-vs-latency tuning**, and **filtered ANN behavior**.

### Trade-offs and failure modes
- **RAM bottleneck:** HNSW indexes require fast random memory access. Keeping 10M `1536`-dim `float32` vectors plus graph links in RAM easily exceeds 80–100 GB.
- **Quantization + rescoring:** Scalar quantization (`float32` -> `int8`, 4x RAM reduction) or binary quantization (32x RAM reduction) keeps the search graph in RAM while fetching full-precision vectors from disk only for the top `30–100` candidates to rescore.
- **Tombstone accumulation:** Frequent updates and deletes leave soft-deleted nodes in graph indexes, degrading traversal speed until background compaction merges segments.
- **Multi-tenancy skew:** Putting a giant enterprise tenant and thousands of tiny tenants in one unpartitioned index hurts both filter selectivity and noisy-neighbor latency.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Quantization | `none` / `int8` / `binary` | Trades minor recall loss for 4x–32x lower RAM |
| Oversample factor | `2x – 4x` target `k` | Fetches extra quantized candidates before exact rescoring |
| Shards / partitions | `1` per ~5–20M vectors or per tenant | Parallelizes search and isolates tenant workloads |
| Segment compaction threshold | `10% – 20%` deleted ratio | Reclaims tombstone overhead without constant I/O thrashing |

### Common mistakes
- **Running brute-force scans in production:** Missing an index works at 5,000 chunks in dev and collapses at 500,000 chunks in prod.
- **Storing only IDs in the vector DB and doing N+1 fetches:** Store chunk text or fetch in a single batched `WHERE id IN (...)` query.
- **Ignoring consistency models:** Many distributed vector DBs are eventually consistent after upserts; read-after-write tests must account for indexing lag.

## Worked Example

A typical vector database collection setup uses `int8` scalar quantization in RAM paired with oversampled rescoring from disk, plus a payload index on `tenant_id` for fast multi-tenant isolation:

```python
def search_with_rescore(client, collection: str, query_vec: list[float], tenant_id: str, k: int = 10):
    # Stage 1: Fast ANN search over int8-quantized vectors in RAM, oversampling 3x.
    # Stage 2: Database automatically rescores the top 30 candidates using float32 on disk.
    results = client.query(
        collection_name=collection,
        query_vector=query_vec,
        filter={"must": [{"key": "tenant_id", "match": {"value": tenant_id}}]},
        limit=k,
        search_params={
            "quantization": {"rescore": True, "oversampling": 3.0},
            "hnsw_ef": 128,
        },
    )
    return results
```
