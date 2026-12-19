---
slug: graph-rag
number: 171
title: GraphRAG
track: ai-rag
summary: >-
  Combining knowledge graphs with vector retrieval to answer multi-hop entity
  and global summary queries.
prerequisites:
  - hybrid-search
  - agentic-rag
related:
  - citations
  - data-collection-ingestion
  - query-rewriting
quiz:
  beginner:
    - question: >-
        What type of question does GraphRAG answer much better than standard
        chunk-based vector RAG?
      options:
        - >-
          Multi-hop relationship queries across many documents and global
          corpus-wide theme summaries ("What are the main themes across all
          5,000 incident reports?")
        - Single-sentence FAQ lookups
        - Exact error code lookups like `HTTP-404`
        - Translating a paragraph into French
      answer: 0
      explanation: >-
        Standard top-k RAG only sees a handful of isolated chunks, so it fails
        on global corpus summaries and multi-hop entity chains spread across
        separate documents.
    - question: >-
        What are the two main building blocks stored in a knowledge graph for
        GraphRAG?
      options:
        - Rows and SQL foreign keys only
        - >-
          Entities (nodes like people, services, or products) and typed
          relationships (edges like `DEPENDS_ON` or `AUTHORED_BY`), often
          grouped into hierarchical communities
        - Audio waveforms and timestamps
        - Only HNSW neighbor pointers
      answer: 1
      explanation: >-
        Extracting entities and relationships lets retrieval traverse explicit
        connections across documents rather than relying solely on surface text
        similarity.
    - question: >-
        Why is GraphRAG rarely used as the *first* RAG architecture for a new
        project?
      options:
        - Graphs cannot store text
        - GraphRAG does not support citations
        - >-
          Entity extraction, disambiguation, and graph maintenance add high
          ingestion cost and complexity compared to hybrid BM25 + vector search
        - Vector databases forbid graph joins
      answer: 2
      explanation: >-
        Building a clean knowledge graph requires LLM extraction over every
        document, entity resolution, and incremental graph updates—overkill when
        hybrid search + reranking already solves 90% of lookups.
  intermediate:
    - question: >-
        What is "entity resolution" (or canonicalization) in a GraphRAG
        ingestion pipeline, and why does it matter?
      options:
        - Deleting all nouns from chunks
        - Running BM25 on node IDs
        - Converting graph edges into cosine distances
        - >-
          Merging surface variations like "K8s", "Kubernetes", and "k8s cluster"
          into one canonical node so graph paths don't fragment
      answer: 3
      explanation: >-
        Without entity resolution, an LLM extractor creates separate nodes for
        "AWS", "Amazon Web Services", and "aws-prod," breaking multi-hop graph
        traversal.
    - question: >-
        How does Microsoft's GraphRAG architecture handle "global" sensemaking
        queries across an entire corpus?
      options:
        - >-
          By clustering the entity graph into hierarchical communities,
          pre-generating community summaries, and map-reducing over those
          summaries at query time
        - 'By stuffing all 10,000 chunks into one prompt'
        - By running `SELECT *` in pgvector
        - By setting `top_k = 1`
      answer: 0
      explanation: >-
        Hierarchical community summaries pre-aggregate corpus themes at
        ingestion time, letting global queries synthesize answers from community
        summaries without reading every raw chunk.
    - question: >-
        Why should GraphRAG systems still link graph nodes and edges back to
        their original source `chunk_id`s?
      options:
        - To make HNSW run faster
        - >-
          To preserve verifiable citations and let the LLM read exact raw
          evidence rather than relying only on lossy extracted triples
        - Because graph databases cannot store strings
        - To disable metadata filtering
      answer: 1
      explanation: >-
        Entity extraction is lossy. Grounding graph traversals back to the
        underlying source chunks preserves nuance and enables real citations.
scenario:
  prompt: >
    Your company's incident-management RAG system works well for single-service
    questions (*"How do we restart the billing worker?"*), but fails completely
    on two query types:

    1. Multi-hop dependency questions (*"Which customer-facing APIs are
    indirectly affected if the `token-signer` service goes down?"*).

    2. Global trend questions (*"What were the top 3 recurring root causes
    across all 2,000 postmortems this year?"*).


    Explain why standard top-10 vector RAG fails on both, and how a GraphRAG
    layer solves them without sacrificing simple lookups.
  hints:
    - >-
      Think about why top-10 chunk retrieval cannot aggregate 2,000 postmortems
      or follow 3-hop `DEPENDS_ON` chains across separate docs.
    - >-
      Consider hybrid routing: standard hybrid RAG for local lookups, graph
      traversal / community summaries for multi-hop and global queries.
  answer: >
    1. **Why standard top-10 RAG fails:** Top-10 retrieval only sees 10 isolated
    chunks—it cannot synthesize patterns across 2,000 postmortems (global
    sensemaking), and if `API A -> Service B -> token-signer` are documented in
    three separate pages with no shared query keywords, single-step similarity
    misses intermediate hops.

    2. **Add a GraphRAG layer alongside hybrid search:**
       - **Entity & relation extraction:** During ingestion, extract canonical entities (`Service`, `Incident`, `RootCause`, `Team`) and typed edges (`DEPENDS_ON`, `CAUSED_BY`), linking every node/edge back to its source `chunk_id`s for citations.
       - **For multi-hop queries (local graph search):** Match starting entities (`token-signer`) and traverse `1–3` hops in the graph to gather connected services and their linked chunks.
       - **For global trend queries:** Cluster the graph into communities (e.g., Leiden clustering) and pre-compute community summaries; run map-reduce synthesis across summaries at query time.
    3. **Route by query type:** Keep simple single-doc lookups on fast hybrid
    BM25 + vector search (~200 ms), and route multi-hop or global queries to
    GraphRAG.
---

## Beginner

**GraphRAG** augments standard vector/keyword retrieval with a **knowledge graph** of entities (people, services, products, concepts) and typed relationships between them, enabling multi-hop reasoning and corpus-wide summaries.

**Analogy:** Standard RAG is like flipping to 5 index-card snippets in a filing cabinet—great if the answer sits on one card. GraphRAG is like having an investigation board with pins and red strings connecting suspects, locations, and dates across 500 case files, plus chapter summaries of each cluster.

```mermaid
flowchart TD
  Docs["Source Documents"] --> Extract["Extract Entities + Typed Relations"]
  Extract --> Graph["Knowledge Graph + Community Summaries"]
  Q["User Query"] --> Route{"Query Type?"}
  Route -- "Specific Fact" --> Hybrid["Standard Hybrid Search"]
  Route -- "Multi-Hop Entity Chain" --> Local["Graph Traversal (1-3 Hops) + Linked Chunks"]
  Route -- "Global Corpus Summary" --> Global["Map-Reduce Over Community Summaries"]
```

### When GraphRAG is worth the complexity
- **Multi-hop dependency chains:** *"Which suppliers are exposed to Component X through Tier-2 subcontractors?"* Standard vector search only sees isolated snippets, whereas GraphRAG walks explicit edges across documents.
- **Global sensemaking:** *"What are the dominant themes across 5,000 customer interview transcripts?"* Pre-built community summaries let the system synthesize corpus-wide patterns without stuffing thousands of raw chunks into one prompt.

## Intermediate

GraphRAG trades **significantly higher ingestion cost, schema design, and operational complexity** for **multi-hop and global reasoning** that flat top-k retrieval fundamentally cannot do.

### Trade-offs and failure modes
- **Ingestion LLM cost:** Running entity/relation extraction across every chunk is expensive and slow compared to embedding. Only enable GraphRAG on corpora where multi-hop or global queries are core requirements.
- **Entity fragmentation:** Without **entity resolution** (merging `"Postgres"`, `"PostgreSQL"`, and `"PG16"`), the graph splits into disconnected fragments and misses hops.
- **Lossy extraction:** Graph triples (`(ServiceA, CALLS, ServiceB)`) drop caveats and conditions (*"only during backfill"*). Always attach `source_chunk_ids` to nodes and edges so the final synthesis reads the original chunks.
- **Incremental graph updates:** Deleting or updating a document requires removing or decrementing edge provenance safely without wiping edges supported by other documents.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Graph hop depth | `1 – 3 hops` | Bounds traversal fan-out (`>= 4` hops explodes into noise) |
| Community resolution | Hierarchical (`Level 0–2`) | Controls granularity of global summary clusters |
| Extraction schema | Domain-specific entity/edge types | Constrains LLM extraction to clean, queryable relations |
| Query router | `Hybrid` vs. `Local Graph` vs. `Global` | Keeps simple lookups fast and cheap |

### Common mistakes
- **Using GraphRAG for simple FAQ bots:** Adds 10x ingestion cost and higher latency for zero gain over hybrid search + reranking.
- **Skipping entity canonicalization:** Unresolved duplicate entity names break multi-hop paths.
- **Unbounded graph traversals:** Expanding 3 hops from a hub node (like `"Production"` or `"User"`) pulls in thousands of irrelevant neighbors; filter by edge type and node degree.

## Worked Example

Here is a minimal local GraphRAG traversal pattern in Python that resolves starting entities, performs a bounded 2-hop traversal, and fetches the grounded source chunks:

```python
from collections import deque


def local_graph_retrieve(
    seed_entities: list[str],
    graph_adj: dict[str, list[tuple[str, str, str]]],  # node -> [(rel, target, chunk_id)]
    chunk_store: dict[str, str],
    max_hops: int = 2,
    max_chunks: int = 12,
) -> list[dict]:
    visited = set(seed_entities)
    queue = deque((ent, 0) for ent in seed_entities)
    collected_chunk_ids: list[str] = []
    seen_chunks: set[str] = set()

    while queue and len(collected_chunk_ids) < max_chunks:
        node, depth = queue.popleft()
        if depth >= max_hops:
            continue
        for _rel, neighbor, chunk_id in graph_adj.get(node, []):
            if chunk_id not in seen_chunks:
                seen_chunks.add(chunk_id)
                collected_chunk_ids.append(chunk_id)
            if neighbor not in visited:
                visited.add(neighbor)
                queue.append((neighbor, depth + 1))

    return [{"id": cid, "text": chunk_store[cid]} for cid in collected_chunk_ids[:max_chunks]]
```
