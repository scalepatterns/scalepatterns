---
slug: semantic-caching
number: 184
title: Semantic Caching
track: ai-system-design
summary: >-
  Serving cached LLM responses for semantically similar queries above a cosine
  similarity threshold.
prerequisites:
  - caching
  - embeddings
  - cosine-similarity
related:
  - prefix-caching
  - multi-tenant-design
  - single-flight-locks
quiz:
  beginner:
    - question: >-
        How does semantic caching differ from traditional exact-match key-value
        caching?
      options:
        - It requires every character and punctuation mark to match identically
        - It only caches HTTP 404 responses
        - >-
          It embeds the incoming query into a vector and returns a cached answer
          if a previous query has high semantic similarity
        - It stores responses inside browser cookies only
      answer: 2
      explanation: >-
        Two users asking "How do I reset my password?" and "I forgot my login
        password, how to reset?" have different strings but the same meaning;
        semantic caching matches them via embedding similarity.
    - question: >-
        What happens if you set the cosine similarity threshold too low (for
        example, 0.70)?
      options:
        - Embeddings automatically switch to exact string matching
        - The cache stops storing any entries
        - Latency drops to negative values
        - >-
          The cache returns wrong answers to merely vaguely related questions
          (false cache hits)
      answer: 3
      explanation: >-
        A low similarity threshold matches queries that share a topic but ask
        for completely different facts (e.g., "cancel plan" vs. "upgrade plan"),
        serving confident wrong answers.
    - question: >-
        Why must a semantic cache check tenant ID and user permissions before
        returning a cached hit?
      options:
        - >-
          To prevent serving a private or tenant-specific answer generated for
          one user to another unauthorized user
        - Because Redis rejects keys without underscores
        - To increase the embedding vector dimension
        - Because cosine similarity only works on UUIDs
      answer: 0
      explanation: >-
        Without scoping the cache by tenant, role, and prompt version, a
        semantic hit can leak confidential RAG data across users.
  intermediate:
    - question: >-
        Which type of query is a dangerous false-positive trap for semantic
        caching even at 0.95 cosine similarity?
      options:
        - Exact duplicate FAQ questions
        - >-
          Queries differing only by a critical negation, number, entity ID, or
          date (e.g., "Q1 2024 revenue" vs. "Q1 2025 revenue")
        - Static documentation definitions
        - Queries with identical embeddings
      answer: 1
      explanation: >-
        Dense embeddings often place "2024" and "2025" or "enable" and "disable"
        very close in vector space; a high cosine score does not guarantee the
        same answer when specific entities, dates, or negations differ.
    - question: >-
        What is the latency budget constraint of the embedding + vector lookup
        step in a semantic cache?
      options:
        - It only runs after the LLM finishes generating
        - It can take 10 seconds as long as the LLM takes 11 seconds
        - >-
          It must be much faster than the LLM's TTFT (typically < 30–50 ms),
          otherwise cache misses pay extra latency for little gain
        - It requires 100% cache hit rate to be useful
      answer: 2
      explanation: >-
        Every cache miss pays the embedding + ANN search overhead before calling
        the LLM; keeping that lookup fast (using a tiny local embedding model
        and in-memory vector index) is critical.
    - question: >-
        Why should you include `model_id`, `prompt_version`, and
        `corpus_version` in semantic cache metadata?
      options:
        - So users can edit cached responses directly
        - So the vector database uses less RAM
        - So cosine similarity becomes Euclidean distance
        - >-
          So updating a system prompt, swapping models, or re-indexing docs
          automatically invalidates stale cached answers
      answer: 3
      explanation: >-
        When underlying policies, prompts, or RAG documents change, old cached
        answers become stale; versioning cache partitions prevents serving
        outdated responses.
scenario:
  prompt: |
    You added a semantic cache (Redis vector index, threshold `0.85`) in front
    of your customer-support RAG bot. Hit rate jumped to 45%, but two bugs
    appeared in production:
    1. A user asking "What is the fee for **international** wire transfers?" got
       the cached answer for "What is the fee for **domestic** wire transfers?".
    2. After Legal updated the refund policy in the RAG database, users kept
       receiving the old refund policy for 3 days.
    Diagnose both failures and explain how to redesign the cache safely.
  hints:
    - >-
      Think about why `0.85` cosine similarity fails on antonym/modifier swaps
      ("international" vs. "domestic").
    - >-
      Think about cache invalidation when RAG documents or prompts update, and
      whether caching is appropriate for every query type.
  answer: >
    1. **Eliminate false hits ("international" vs. "domestic"):**
       - Raise the cosine similarity threshold significantly (e.g., `0.95–0.97` tested against an adversarial eval set) AND add a lightweight **exact entity/keyword/cross-encoder check** (or only enable semantic caching for vetted FAQ intents, bypassing it when numbers, dates, or high-risk modifiers differ).
    2. **Fix stale policy answers:**
       - Include `prompt_version` and `policy_corpus_version` (or document hash) in the cache filter/namespace, and set a shorter TTL (e.g., 1–6 hours instead of 72 hours).
       - Trigger selective invalidation or version-bump on document ingestion webhooks when Legal updates a policy.
    3. **Scope by tenant & personalization:** Ensure `tenant_id` and user
    tier/ACL are mandatory pre-filters on every cache lookup so personalized
    answers never leak.
---

## Beginner

**Semantic caching** stores past LLM responses and serves them again when a new user query has nearly the same *meaning* (measured by vector embedding similarity), even if the exact wording is different.

**Analogy:** A customer service rep keeps a binder of pre-written answers for common questions. Whether a caller asks "How do I cancel?" or "Can you tell me how to end my subscription?", the rep recognizes it is the same question and reads the same approved answer immediately.

```mermaid
flowchart TD
  Q["User query"] --> Emb["Embed query (< 20 ms)"]
  Emb --> Search["Vector search (scoped by tenant + version)"]
  Search --> Hit{"Similarity >= threshold?"}
  Hit -- "Yes" --> Verify["Verify entities / ACL"]
  Verify -- "Pass" --> Return["Return cached response"]
  Verify -- "Fail" --> LLM["Call LLM + store in cache"]
  Hit -- "No" --> LLM
```

### When to use semantic caching
- **High-repetition public or FAQ traffic:** Support bots, documentation search, and product Q&A where thousands of users ask the same questions in slightly different ways.
- **Expensive or slow pipelines:** Cutting out an entire RAG + frontier-LLM round trip drops latency from seconds to ~30 ms and saves 100% of token cost on hits.

### When not to use semantic caching
- **Highly personalized or real-time queries:** "What is my account balance right now?" or "Summarize this uploaded file" should never hit a shared semantic cache.
- **Low-repetition long-tail traffic:** If hit rate is under 5%, the embedding and vector lookup overhead on every miss can hurt p95 latency more than hits help.

## Intermediate

Semantic caching is much trickier than exact-key Redis caching because **similarity is probabilistic, not exact**. A single false-positive cache hit can return a confident, completely wrong answer.

### Trade-offs and failure modes
- **False-positive hits on subtle differences:** Embedding models compress meaning into dense vectors where "Can I get a refund after 30 days?" and "Can I get a refund within 30 days?" may score 0.94 cosine similarity despite opposite answers.
- **Stale answers after RAG updates:** When underlying documents change, an unversioned semantic cache continues serving yesterday's facts until TTL expires.
- **Cache-miss latency tax:** Every miss pays embedding generation + vector ANN search before the LLM even starts. Use a fast, small local embedding model (not a slow remote API) for the cache lookup.
- **Cross-tenant leakage:** Omitting `tenant_id` or user ACL scope from the cache filter leaks private answers between customers.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Cosine similarity threshold | `0.94–0.98` | Minimizes false-positive semantic collisions |
| Cache TTL | `1–24 hours` | Bounds staleness when underlying data changes |
| Lookup latency budget | `< 30–50 ms` | Keeps miss penalty negligible compared to LLM TTFT |
| Minimum hit-rate target | `> 15%–20%` | Ensures net cost and latency savings justify complexity |

### Common mistakes
- **Setting threshold to 0.80–0.85 without adversarial testing:** Almost always causes embarrassing false hits on numbers, negations, or product names.
- **Caching non-deterministic or time-sensitive queries:** Always bypass the cache for queries containing user-specific context, live timestamps, or transactional intents.
- **Forgetting to version cache entries:** Bump a `cache_version` tag whenever you change the system prompt, model, or knowledge base.
