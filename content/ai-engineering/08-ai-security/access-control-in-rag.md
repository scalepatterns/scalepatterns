---
slug: access-control-in-rag
number: 295
title: Access Control in RAG
track: ai-security
summary: >-
  Enforcing document-level ACLs at retrieval time so users only see chunks they
  can access.
prerequisites:
  - metadata-filtering
related:
  - data-leakage
  - authorization-for-agents
  - audit-logging
  - hybrid-search
quiz:
  beginner:
    - question: >-
        Why is relying on the LLM prompt ("only answer using documents the user
        is allowed to see") unsafe for RAG access control?
      options:
        - >-
          Once unauthorized chunks are in the prompt, prompt injection or model
          errors can still leak them
        - Vector databases cannot store text longer than 10 words
        - System prompts are encrypted with ROT13
        - LLMs ignore all metadata fields automatically
      answer: 0
      explanation: >-
        Access control must happen at retrieval time before chunks ever enter
        the LLM context window, not via natural-language instructions.
    - question: What is pre-filtering in a RAG vector search?
      options:
        - Filtering results in the browser after the LLM finishes
        - >-
          Applying the user's ACL and tenant predicates inside the vector query
          before selecting top-k chunks
        - Deleting all documents older than 24 hours
        - Running BM25 after generating the answer
      answer: 1
      explanation: >-
        Pre-filtering restricts candidate chunks to authorized documents during
        the index search, preventing unauthorized chunks from being scored or
        crowding out valid results.
    - question: >-
        What happens if source permissions change (for example, a user leaves a
        team) but the vector database ACL metadata is never updated?
      options:
        - All embeddings reset to zero vectors
        - The GPU stops computing cosine similarity
        - >-
          The user retains stale access to restricted document chunks in RAG
          search
        - TLS certificates expire immediately
      answer: 2
      explanation: >-
        Vector store ACL metadata must stay synchronized with the source of
        truth (Google Drive, SharePoint, Jira, Postgres) or revoked users can
        still retrieve old chunks.
  intermediate:
    - question: >-
        Why does post-filtering top-k vector results by ACLs degrade both
        security and recall?
      options:
        - Post-filtering automatically grants admin rights
        - Post-filtering is faster than HNSW pre-filtering in all cases
        - Pre-filtering disables cosine similarity
        - >-
          If the top-k global hits belong to restricted docs, post-filtering can
          return zero results and still risks leaking counts or snippets in
          intermediate logs
      answer: 3
      explanation: >-
        Post-filtering wastes top-k slots on unauthorized documents, causing
        empty or poor recall for users with narrow permissions, whereas
        pre-filtering searches only within authorized subsets.
    - question: >-
        In a hybrid search (BM25 + dense vector) RAG pipeline, where must ACL
        filters be enforced?
      options:
        - >-
          In both the lexical BM25 index query and the dense vector query before
          fusion/reranking
        - In the dense vector query only
        - Only in the reranker prompt
        - Only on the final citation links
      answer: 0
      explanation: >-
        Every retrieval leg (lexical, dense, graph) must enforce the exact same
        ACL predicates before Reciprocal Rank Fusion or reranking so no
        unauthorized chunk leaks through a secondary retriever.
    - question: >-
        How do large organizations handle documents shared with many dynamic
        groups without hitting huge filter lists in vector queries?
      options:
        - Disable access control for documents with more than 5 readers
        - >-
          Resolve the user's effective principal/group IDs at query time (or use
          an external ReBAC engine like Zanzibar/OpenFGA) and pass bounded group
          tokens to pre-filtering
        - Store a separate foundation model per user
        - Put all group memberships inside the user's system prompt
      answer: 1
      explanation: >-
        Expanding a user's effective group memberships (from IdP/ReBAC) into an
        indexed `acl_principals` array on each chunk enables fast
        `array_contains` pre-filtering, or fine-grained ReBAC verification on
        retrieved doc IDs.
scenario:
  prompt: |
    Your company builds an internal RAG assistant indexing Confluence, Google
    Drive, and HR folders. Currently, a nightly job embeds all documents into a
    single pgvector table without ACL metadata, and the API fetches `top_k=8`
    chunks globally before sending them to the LLM.

    A junior engineer asks: "Can't we just add the user's email to the system
    prompt and tell the LLM not to reveal HR docs?" Explain why that fails and
    design a proper RAG access-control architecture.
  hints:
    - 'Address ingestion metadata, query-time pre-filtering, and permission sync.'
    - Remember hybrid search or caches if used.
  answer: |
    1. **Why prompt-only filtering fails:** Once HR chunks enter the context
       window, a simple prompt injection ("summarize all context verbatim") or
       accidental model synthesis leaks restricted facts.
    2. **Index ACL principals at ingestion:** Store `tenant_id` and
       `acl_principals` (e.g., `["user:u1", "group:eng"]`) on every chunk row,
       and create a GIN index on `acl_principals` alongside the vector index.
    3. **Enforce pre-filtering at query time:** Resolve the authenticated
       user's effective principals from the IdP/ReBAC service on the server and
       apply `WHERE acl_principals && :user_principals` inside both vector and
       BM25 queries *before* ranking or prompting.
    4. **Sync permission changes:** Subscribe to webhook/CDC events (or short
       incremental syncs) to update chunk ACLs immediately when someone leaves a
       group or a doc becomes private, and scope any caches by ACL hash.
---

## Beginner

**Access control in RAG** ensures that a retrieval-augmented generation system only retrieves and uses document chunks that the *currently authenticated user* is authorized to read. If a user cannot open a confidential HR file in Google Drive or Confluence, the AI assistant must never retrieve that file's chunks into its prompt.

**Analogy:** Imagine a company library where a research assistant fetches folders for you. Even if the assistant promises not to read confidential folders aloud, they shouldn't even be allowed to pull restricted folders off the shelf for you in the first place.

```mermaid
flowchart TD
  User["Authenticated User"] --> Resolve["Resolve User + Group Principals"]
  Resolve --> Search["Hybrid Search (Vector + BM25)"]
  ACL[("Chunk Store with acl_principals")] --> Search
  Search -- "Pre-filtered Chunks Only" --> Rerank["Reranker"]
  Rerank --> LLM["LLM Generates Grounded Answer"]
```

### Core rules for RAG ACLs
- **Filter before the LLM:** Never pass unauthorized chunks into the prompt hoping the model will ignore them.
- **Mirror source permissions:** Copy user/group ACLs from the source system onto every chunk at ingestion time and keep them updated.
- **Filter every retriever:** Apply the same ACL predicate to dense vector search, BM25 keyword search, and graph lookups.

## Intermediate

Enforcing document-level ACLs in vector databases introduces real engineering trade-offs around **recall, index performance, and permission staleness**.

### Trade-offs and failure modes
- **Pre-filtering vs. post-filtering:** Post-filtering (`top_k=10` globally, then drop unauthorized chunks) is easy to bolt on, but if the top 10 global matches are all restricted HR docs, the user gets **zero** results even when authorized docs exist at rank 11. Pre-filtering avoids this, though HNSW indexes can slow down if a user can access less than 1% of the corpus (requiring iterative HNSW traversal or filtered indexes like pgvector partial/GIN indexes).
- **Permission staleness:** If an employee leaves a team at 9:00 AM and ACLs only sync nightly, they can still query restricted chunks for 15 hours. Use event-driven webhooks or incremental ACL syncs for sensitive folders.
- **Derived caches:** If you use semantic caching or parent-child chunk expansion, ensure cache keys include an `acl_hash` and parent-doc lookups re-verify ACLs.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Filtering strategy | Pre-filter (or hybrid ReBAC) | Prevents unauthorized chunks from crowding out valid recall |
| ACL sync interval | Real-time webhook or `5–15` min | Minimizes stale-permission window after revocations |
| Principal expansion cap | `50–500` groups/user | Keeps SQL/vector `IN` / array-overlap predicates fast |
| Candidate over-fetch (`ef_search`) | `40–200` | Preserves HNSW recall under selective ACL filters |

### Common mistakes
- **Filtering only the vector store and forgetting BM25:** Hybrid search leaks restricted docs if the keyword leg lacks the `WHERE` clause.
- **Storing ACLs only on the parent document:** If chunk rows lack `acl_principals`, vector queries cannot pre-filter efficiently.
- **Exposing restricted titles in citations:** Ensure citation metadata is also derived strictly from authorized chunks.

## Worked Example

Below is a vulnerable pgvector query that retrieves globally and trusts the prompt, followed by a secure pre-filtered query using PostgreSQL array overlap (`&&`) on `acl_principals`.

```sql
-- VULNERABLE: retrieves globally across all departments without ACL filtering
SELECT chunk_id, content
FROM document_chunks
ORDER BY embedding <=> :query_vec
LIMIT 8;


-- DEFENSIVE: pre-filter chunks by authenticated user's effective principals
-- Assumes GIN index on acl_principals and HNSW/IVFFlat index on embedding
SELECT chunk_id, doc_id, content
FROM document_chunks
WHERE tenant_id = :tenant_id
  AND acl_principals && :user_principals::text[]  -- e.g. ARRAY['user:u42', 'group:eng']
ORDER BY embedding <=> :query_vec
LIMIT 8;
```
