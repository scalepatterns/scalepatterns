---
slug: multi-tenant-design
number: 180
title: Multi-tenant Design
track: ai-system-design
summary: >-
  Isolating data, vector namespaces, rate limits, and billing across customer
  organizations.
prerequisites:
  - access-control-in-rag
  - data-leakage
related:
  - metadata-filtering
  - provider-rate-limits
  - semantic-caching
quiz:
  beginner:
    - question: >-
        What is the primary risk of forgetting tenant isolation in a
        multi-tenant RAG system?
      options:
        - Higher DNS lookup latency
        - Slightly slower CSS animations
        - >-
          Cross-tenant data leakage where Organization A's documents appear in
          Organization B's answers
        - Automatic conversion of embeddings to 64-bit integers
      answer: 2
      explanation: >-
        If vector searches, caches, or logs are not strictly scoped by
        `tenant_id`, retrieved chunks or cached answers from one customer can
        leak into another customer's response.
    - question: >-
        How do multi-tenant vector databases typically isolate customer
        embeddings without spinning up a separate cluster per user?
      options:
        - Encrypting the prompt with the model's temperature
        - Storing all tenants' data in a single unindexed CSV file
        - Disabling cosine similarity
        - >-
          Using per-tenant namespaces/collections or mandatory `tenant_id`
          metadata filtering
      answer: 3
      explanation: >-
        Logical isolation via namespaces, partitions, or enforced `tenant_id`
        filters gives strong isolation while sharing underlying compute and
        storage efficiently.
    - question: What is the "noisy neighbor" problem in a multi-tenant AI service?
      options:
        - >-
          One tenant's heavy traffic or huge prompts exhausts shared rate limits
          or GPU capacity, degrading latency for all other tenants
        - A tenant uploads files with uppercase filenames
        - A tenant uses dark mode in the UI
        - Two tenants choose the same model name
      answer: 0
      explanation: >-
        Without per-tenant quotas and fair queuing, a single tenant running a
        bulk job can consume the shared provider TPM/RPM budget and cause 429s
        for everyone else.
  intermediate:
    - question: >-
        Why is post-filtering by `tenant_id` after a global top-k vector search
        dangerous for both security and recall?
      options:
        - Post-filtering doubles the embedding dimension
        - >-
          If a small tenant's matches rank below top-k globally, post-filtering
          returns zero results; any bug in the filter leaks other tenants'
          chunks
        - Post-filtering disables HNSW graphs permanently
        - Post-filtering only works on SQLite
      answer: 1
      explanation: >-
        In a global top-k search, a large tenant can crowd out all k slots
        before the filter runs, starving small tenants of results. Pre-filtering
        or physical/namespace partitioning avoids recall collapse and enforces
        isolation earlier.
    - question: >-
        How can a shared semantic cache or prefix cache accidentally cause
        cross-tenant data leakage?
      options:
        - Prefix caches store database passwords in HTTP headers
        - Caches automatically email responses to all tenants
        - >-
          If the cache key omits `tenant_id`, Tenant B can receive a cached
          response generated from Tenant A's private RAG context
        - Semantic caches ignore cosine similarity
      answer: 2
      explanation: >-
        Any semantic cache (and any tenant-specific prefix cache) must include
        `tenant_id` (and permission scope) in the lookup key/partition so
        private answers are never served across tenant boundaries.
    - question: >-
        When should an architecture graduate a tenant from shared logical
        isolation (pooled) to dedicated physical isolation (siloed)?
      options:
        - When the tenant's name starts with a vowel
        - Whenever a tenant creates their second user account
        - Only when the tenant uses fewer than 100 tokens per month
        - >-
          When enterprise compliance, custom KMS keys, or extreme sustained
          volume require dedicated indices, GPUs, or provider accounts
      answer: 3
      explanation: >-
        Pooled multi-tenancy optimizes cost and operations for most tenants,
        while siloed isolation (dedicated DB/index/endpoint) is reserved for
        regulated enterprise tiers or massive noisy neighbors.
scenario:
  prompt: |
    You run a B2B SaaS AI copilot serving 400 companies on a single shared
    backend, shared pgvector table, shared Redis semantic cache, and one
    upstream LLM API key.
    Two incidents happen in the same week:
    1. Company X runs a 50,000-document backfill that triggers 429s across all
       other 399 companies.
    2. A support ticket reports that a user at Company Y saw a cached answer
       referencing Company Z's internal product codename.
    Design the multi-tenant isolation fixes for data, caching, and quotas.
  hints:
    - >-
      Audit every shared stateful component (vector store, cache, logs, queue,
      and rate limiter) for `tenant_id` scoping.
    - Separate per-tenant rate limits and interactive vs. backfill lanes.
  answer: >
    1. **Fix the cross-tenant cache leak immediately:** Scope every Redis
    semantic cache key and vector lookup by `tenant_id` (and user ACL group),
    e.g., `cache:{tenant_id}:{acl_hash}:{query_hash}`, and flush existing
    unscoped cache entries.

    2. **Enforce tenant isolation in vector retrieval:** Partition pgvector by
    `tenant_id` (or use Postgres Row-Level Security + per-tenant partial/HNSW
    indexes or dedicated partitions for large tenants) so queries never scan or
    return another tenant's rows.

    3. **Stop noisy-neighbor 429s:**
       - Add per-tenant RPM/TPM token buckets at the gateway so Company X is throttled at its own tier limit without exhausting the global provider quota.
       - Route bulk backfills to a separate async queue and dedicated batch API key/deployment, isolated from interactive chat traffic.
    4. **Per-tenant metering & observability:** Tag every LLM call, token count,
    and error metric with `tenant_id` for accurate billing, chargeback, and
    anomaly alerts.
---

## Beginner

**Multi-tenant design** in AI systems means serving multiple independent customer organizations (tenants) from shared infrastructure while strictly isolating each tenant's **data, retrieval results, caches, rate limits, and billing**.

**Analogy:** An apartment building shares a foundation, plumbing, and power grid (cost efficiency), but every tenant has locked doors, separate mailboxes, and their own utility meter—nobody can walk into a neighbor's apartment or run up a neighbor's electric bill.

```mermaid
flowchart TD
  Req["Authenticated request (tenant_id)"] --> Auth["Verify tenant + user ACL"]
  Auth --> Quota["Per-tenant TPM/RPM limiter"]
  Quota --> Cache["Tenant-scoped cache lookup"]
  Cache -- "Miss" --> Vec["Vector search (tenant_id partition)"]
  Vec --> LLM["LLM Gateway (tagged with tenant_id)"]
  LLM --> Meter["Record usage + cost per tenant"]
```

### When to use pooled multi-tenancy
- **B2B SaaS with dozens to thousands of orgs:** Spinning up dedicated GPUs and vector clusters per small customer is operationally and financially unsustainable.

### When to use siloed (dedicated) tenancy
- **Strict regulatory or contractual isolation:** Healthcare, finance, or government tenants requiring customer-managed encryption keys (CMEK), single-tenant databases, or dedicated inference endpoints.

## Intermediate

Multi-tenancy in AI introduces isolation surfaces that do not exist in traditional CRUD apps: **vector indexes**, **semantic/prefix caches**, **fine-tuned adapters**, and **shared upstream token quotas**.

### Trade-offs and failure modes
- **Pooled vs. partitioned vs. siloed storage:** A single shared vector table with `WHERE tenant_id = ?` is simple, but large tenants skew index traversal and vacuuming. Namespace/table partitioning isolates performance; dedicated clusters maximize security at higher cost.
- **Cache-key leakage:** Sharing an embedding or semantic cache across tenants without `tenant_id` in the key is one of the fastest ways to leak confidential data.
- **Noisy-neighbor token exhaustion:** Because LLM providers enforce global TPM/RPM per API key, one tenant's runaway agent loop can cause 429 outages for every other customer unless per-tenant rate limits and separate batch keys are enforced.
- **Shared observability leaks:** Dumping raw prompts into a single unpartitioned trace viewer can expose Tenant A's PII to operators or support tools scoped to Tenant B.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Per-tenant TPM cap | Tiered (e.g., `50k–2M TPM`) | Prevents one org from starving shared provider quota |
| Interactive vs. batch split | `70% / 30%` quota reserve | Protects live user latency during customer backfills |
| Partition threshold | `> 100k–1M vectors/tenant` | Moves mega-tenants to dedicated partitions/namespaces |
| Token metering granularity | Per-request `(tenant_id, model)` | Enables accurate chargeback and anomaly detection |

### Common mistakes
- **Trusting `tenant_id` from the request body:** Always derive `tenant_id` from verified server-side auth tokens (JWT/session), never client JSON.
- **Forgetting document-level ACLs inside a tenant:** Tenant isolation is not enough if an intern at Company A can retrieve executive HR docs from Company A via RAG.
- **Unscoped Redis caches:** Treating LLM responses like static public web pages leaks tenant-specific context.

## Worked Example

Below is a PostgreSQL + `pgvector` pattern using **Row-Level Security (RLS)** and tenant-scoped semantic cache keys so isolation is enforced at the data layer even if application code forgets a `WHERE` clause:

```sql
-- Enforce tenant isolation directly in PostgreSQL
ALTER TABLE document_chunks ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON document_chunks
  USING (tenant_id = current_setting('app.current_tenant_id')::uuid);
```

And in the Python request handler, bind the verified `tenant_id` to both the database transaction and the Redis cache key:

```python
async def query_tenant_rag(db, redis, tenant_id: str, query: str) -> str:
    # 1. Tenant-scoped cache key prevents cross-tenant leakage
    cache_key = f"semcache:{tenant_id}:{hash_query(query)}"
    if cached := await redis.get(cache_key):
        return cached

    # 2. Set Postgres session variable so RLS enforces tenant_id automatically
    async with db.transaction():
        await db.execute("SELECT set_config('app.current_tenant_id', $1, true)", tenant_id)
        chunks = await db.fetch(
            "SELECT content FROM document_chunks ORDER BY embedding <=> $1 LIMIT 5",
            embed(query),
        )

    answer = await generate_answer(query, chunks, metadata={"tenant_id": tenant_id})
    await redis.setex(cache_key, 3600, answer)
    return answer
```

Because `set_config(..., true)` scopes the setting to the current transaction and `semcache:{tenant_id}:...` namespaces Redis, neither vector search nor caching can cross tenant boundaries.
