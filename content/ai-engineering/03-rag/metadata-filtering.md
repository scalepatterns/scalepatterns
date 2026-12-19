---
slug: metadata-filtering
number: 159
title: Metadata Filtering
track: ai-rag
summary: >-
  Constraining vector search by tenant, date, or permissions via pre-filtering
  or post-filtering.
prerequisites:
  - vector-databases
related:
  - access-control-in-rag
  - pgvector
  - hnsw-indexes
quiz:
  beginner:
    - question: >-
        What is the main risk of using post-filtering on a vector search query
        with a strict `tenant_id` filter?
      options:
        - It encrypts the query vector
        - Post-filtering doubles the embedding dimension
        - >-
          If none of the top-k global vector matches belong to that tenant, the
          final filtered result can be empty even when matching documents exist
        - It converts cosine similarity into BM25
      answer: 2
      explanation: >-
        Post-filtering runs ANN search across the whole corpus first and drops
        non-matching rows afterward. If a tenant owns 0.5% of chunks, top-20
        global results may contain zero rows for that tenant.
    - question: >-
        Why should access control (ACL) metadata filters be applied during
        retrieval rather than asking the LLM to ignore unauthorized chunks?
      options:
        - LLMs cannot read JSON
        - ACLs reduce token counts to zero
        - Filtering in SQL is slower than LLM generation
        - >-
          Prompt instructions are not a security boundary; unauthorized chunks
          in the prompt can be leaked via normal answers or prompt injection
      answer: 3
      explanation: >-
        Never place unauthorized data into the LLM context window. Security and
        tenant boundaries must be enforced deterministically in the retrieval
        query itself.
    - question: What is pre-filtering in a vector database?
      options:
        - >-
          Evaluating metadata predicates (such as `category = 'billing'`) before
          or during vector similarity comparison so only eligible candidates are
          scored
        - Filtering out chunks after the LLM generates an answer
        - Removing stop words from the user query
        - Compressing PDFs before parsing
      answer: 0
      explanation: >-
        Pre-filtering restricts candidate vectors using an inverted/bitmap index
        before computing distances, guaranteeing all returned results satisfy
        the filter.
  intermediate:
    - question: >-
        Why does pure pre-filtering on a standard HNSW graph fail if applied
        naively?
      options:
        - HNSW cannot store integer metadata
        - >-
          Removing 99% of nodes from the graph can disconnect HNSW navigation
          paths, causing traversal to get stuck or return poor recall
        - Pre-filtering forces cosine similarity to become negative
        - Bitmap indexes cannot evaluate equality predicates
      answer: 1
      explanation: >-
        HNSW relies on connected hops across the graph. If you simply hide
        ineligible nodes, the search can hit dead ends. Modern engines use
        single-stage filter-aware traversal (visiting ineligible nodes as
        bridges without returning them) or fall back to exact scan when
        selectivity is very low.
    - question: >-
        When a metadata filter matches only 200 chunks out of 5 million (0.004%
        selectivity), what is the fastest and most accurate execution strategy?
      options:
        - Traverse the full 5M-node HNSW graph with `ef_search = 10`
        - Post-filter top-10 global results
        - >-
          Use the metadata index to gather the 200 matching IDs and perform an
          exact brute-force vector scan over just those 200 vectors
        - Disable the metadata filter and let the reranker guess
      answer: 2
      explanation: >-
        Computing cosine similarity across 200 vectors takes microseconds and
        gives 100% exact recall, whereas traversing a 5M-node HNSW graph with a
        0.004% pass rate is slower and risks missing results.
    - question: >-
        How do modern vector databases (like Qdrant's ACORN-style / filterable
        HNSW or pgvector's `iterative_scan`) solve mid-selectivity filtered ANN?
      options:
        - >-
          By duplicating the entire database for every possible filter
          combination
        - By rounding all vectors to integers
        - By dropping the vector index completely
        - >-
          By traversing through filtered-out nodes as routing bridges (or
          expanding search depth dynamically) while only collecting nodes that
          match the filter
      answer: 3
      explanation: >-
        Single-stage filter-aware HNSW keeps the graph connected by walking
        across non-matching nodes when needed, or dynamically expanding
        `ef_search` until `k` valid matches are found.
scenario:
  prompt: >
    Your multi-tenant SaaS RAG app stores 4 million chunks across 800 customers
    in one index.

    A small customer (`org_id = "acme"`, 350 chunks) searches for "refund
    policy" and gets 0 results, even though they uploaded a 20-page refund
    policy yesterday.

    Checking the code, you see the app fetches `top_k = 20` vectors globally and
    then filters `[c for c in results if c.org_id == "acme"]` in Python.


    Explain why 0 results were returned and design a proper filtering
    architecture.
  hints:
    - >-
      Look at the selectivity of `org_id = "acme"` (350 out of 4,000,000 chunks)
      vs. global `top_k = 20`.
    - >-
      Consider filter-aware ANN, exact-scan fallback for tiny subsets, and
      tenant partitioning.
  answer: >
    1. **Root cause (post-filtering failure):** `acme` owns less than 0.01% of
    the index. The top-20 global matches for "refund policy" all belonged to
    larger tenants, so Python's post-filter dropped all 20 and returned an empty
    list.

    2. **Immediate fix:** Push `org_id = "acme"` into the **database query
    itself** (never post-filter tenant isolation in application code, which also
    wastes bandwidth and risks security bugs).

    3. **Execution strategy by selectivity:**
       - For small tenants (e.g., 350 chunks), an inverted/B-tree index lookup on `org_id` followed by an **exact brute-force scan** over those 350 vectors gives 100% recall in under 1 ms.
       - For large tenants or multi-attribute filters, use **single-stage filterable HNSW** (or pgvector `hnsw.iterative_scan`) or **partition/namespace by `org_id`** so ANN traversal stays dense and fast.
---

## Beginner

**Metadata filtering** narrows down vector search using structured attributes—such as `tenant_id`, `department`, `created_at`, `language`, or `acl_groups`—so retrieval only returns chunks that are both semantically relevant and eligible.

**Analogy:** Searching a library without metadata filters is like asking for *"books about taxes"* and getting Canadian, Japanese, and 1995 tax guides mixed together. Adding metadata filters (`country = US`, `year >= 2024`) ensures you only search the right shelf.

```mermaid
flowchart TD
  Q["Query + Filter (tenant_id = acme, year >= 2024)"] --> Engine["Vector Engine"]
  Engine --> Post["Post-Filter: ANN First, Filter Last (Can Return Empty)"]
  Engine --> Pre["Pre-Filter / Exact Scan: Filter First, Score Eligible"]
  Engine --> Single["Single-Stage Filterable HNSW: Traverse Graph + Check Filter"]
```

### Three ways filtering works
- **Post-filtering:** Runs ANN search globally for `top-k`, then discards non-matching items. Fast, but breaks badly when filters are selective.
- **Pre-filtering:** Applies the metadata index first to build a bitmap of allowed IDs, then scores only those IDs.
- **Single-stage (filter-aware) ANN:** Evaluates the metadata predicate *during* HNSW graph traversal so the query stops only after finding `k` valid matches.

### Common metadata fields in RAG
- **Security & isolation:** `tenant_id`, `acl_users`, `acl_groups`.
- **Freshness:** `published_at`, `version`, `is_latest`.
- **Scope:** `doc_type`, `product_line`, `language`, `source_system`.

## Intermediate

Combining structured boolean predicates with approximate nearest-neighbor graphs is a classic systems trade-off between **selectivity**, **graph connectivity**, and **tail latency**.

### Trade-offs and failure modes
- **Post-filtering starvation:** If a filter matches 1% of the corpus and you fetch `k = 20` global candidates, the expected number of valid results is `0.2`—frequently returning zero chunks even when hundreds of relevant chunks exist.
- **Pre-filtering graph disconnection:** If you mask out 95% of nodes in an HNSW graph and forbid walking through masked nodes, the search gets trapped in disconnected islands and misses true nearest neighbors.
- **Filter-aware HNSW + exact-scan crossover:** High-performing engines estimate filter selectivity via the payload index. When matching rows are very few (for example, `< 1,000–5,000` vectors), they skip HNSW and run an exact SIMD scan over the matching bitmap. When selectivity is moderate (`5%–50%`), they traverse the HNSW graph using non-matching nodes as bridges while only adding matching nodes to the result heap.
- **Unindexed metadata fields:** Filtering on unindexed JSON keys forces slow row-by-row deserialization during search.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Exact-scan fallback threshold | `500 – 5,000` matching rows | Switches from ANN to exact scan for tiny, selective subsets |
| Post-filter oversampling | `5x – 20x` (fallback only) | Only viable when filter selectivity is high (`> 20%`) |
| Payload indexes | B-tree / inverted / keyword | Ensures metadata predicates resolve in microseconds |
| Tenant partitioning | Namespace or shard key | Isolates large multi-tenant indexes physically or logically |

### Common mistakes
- **Enforcing tenant ACLs in application code after retrieval:** Wastes top-k slots and risks cross-tenant leaks if a limit or cache key is misconfigured.
- **Creating high-cardinality payload indexes unnecessarily:** Indexing free-text fields as exact keywords bloats RAM; index only filterable attributes.
- **Ignoring null/missing metadata values:** Chunks missing `status = 'published'` get silently excluded by strict equality filters.
