---
slug: data-leakage
number: 290
title: Data Leakage
track: ai-security
summary: >-
  Preventing cross-tenant exposure via shared caches, prompts, logs, or
  fine-tuned weights.
prerequisites:
  - multi-tenant-design
related:
  - pii-redaction
  - access-control-in-rag
  - data-privacy
  - audit-logging
quiz:
  beginner:
    - question: How can a shared semantic cache cause cross-tenant data leakage?
      options:
        - Redis compresses strings with gzip
        - Caches encrypt data with the same TLS key
        - >-
          User B asks a similar question and receives a cached answer generated
          from User A's private documents
        - Semantic caches only store integer IDs
      answer: 2
      explanation: >-
        If a semantic cache keys only on the query embedding without including
        tenant_id and permission scope, one tenant can receive answers derived
        from another tenant's private context.
    - question: >-
        Why is fine-tuning a single shared model on multiple customers' private
        data risky?
      options:
        - Fine-tuning disables JSON output
        - It forces temperature to 0
        - Fine-tuned weights cannot run on GPUs
        - >-
          Models can memorize and regurgitate verbatim training examples from
          one customer to another
      answer: 3
      explanation: >-
        LLMs can memorize rare strings, names, or secrets present in training
        data and emit them later when prompted by a different user.
    - question: >-
        Which practice prevents accidental data leakage through shared prompt or
        response logs?
      options:
        - >-
          Redacting PII/secrets before logging and isolating log access by
          tenant and role
        - Printing full prompts to stdout in production
        - Storing all user prompts in a public S3 bucket
        - Disabling authentication on telemetry dashboards
      answer: 0
      explanation: >-
        Scrubbing sensitive fields before writing logs and restricting access to
        trace stores prevents internal or cross-tenant exposure.
  intermediate:
    - question: >-
        What is a subtle risk of using prefix caching or KV-cache sharing across
        multiple tenants?
      options:
        - Prefix caching doubles GPU VRAM automatically
        - >-
          If a tenant-specific prefix is accidentally shared, or via timing side
          channels, one tenant could infer or receive another tenant's context
        - KV caches only work with batch size 1
        - Prefix caching deletes vector indexes
      answer: 1
      explanation: >-
        Shared KV/prefix caches must strictly namespace cached prefixes by
        tenant/isolation boundary so private system or document prefixes are
        never reused across tenants.
    - question: >-
        How should a RAG pipeline partition vector storage to prevent
        cross-tenant leakage?
      options:
        - Rely on the LLM prompt to say "only use docs for tenant X"
        - Sort results alphabetically by document title
        - >-
          Enforce mandatory tenant_id metadata filtering (or separate
          namespaces/indexes) at the database query layer
        - Return top-50 chunks to the client and filter in React
      answer: 2
      explanation: >-
        Database-level tenant isolation (separate namespaces or mandatory
        pre-filtered `tenant_id` predicates) ensures another tenant's chunks
        never enter the context window.
    - question: >-
        What happens if an evaluation or training dataset is built from
        unredacted production traces?
      options:
        - Latency drops to zero
        - Tokenization becomes 2x faster
        - Vector similarity improves to 1.0
        - >-
          Annotators and downstream fine-tuned models gain access to live
          customer secrets and private records
      answer: 3
      explanation: >-
        Copying raw production traces into labeling tools or training pipelines
        widens the blast radius of any secret or private customer record in
        those traces.
scenario:
  prompt: |
    A B2B SaaS company adds a semantic cache (keyed by embedding similarity) and
    a shared fine-tuned summarization model to cut LLM costs. A week later,
    Tenant B reports seeing a cached summary mentioning Tenant A's unreleased
    product name.

    Identify the root causes and list the isolation fixes required across
    caching, RAG, and model customization.
  hints:
    - Look at how cache keys and vector lookups are scoped.
    - Consider the risk of shared fine-tuning on multi-tenant data.
  answer: |
    1. **Namespace the semantic cache by tenant (and role):** Include
       `tenant_id` (and permission group hash) as a hard pre-filter on every
       cache lookup and write so Tenant B can never hit Tenant A's cached
       entries.
    2. **Enforce tenant isolation in RAG:** Partition vector indexes or enforce
       mandatory `tenant_id` pre-filters in the database query layer—never rely
       on prompt instructions for isolation.
    3. **Stop shared fine-tuning on private tenant data:** Keep base/shared
       models free of customer-specific secrets; use RAG for tenant knowledge or
       isolated per-tenant LoRA adapters if fine-tuning is required.
    4. **Audit and purge:** Flush the unpartitioned semantic cache immediately
       and add automated cross-tenant canary tests in CI.
---

## Beginner

**Data leakage** in AI systems occurs when sensitive, proprietary, or tenant-specific information is exposed to unauthorized users, models, or logs. Unlike traditional web apps where leaks usually come from a single broken SQL query, AI pipelines have *new* leakage surfaces: shared semantic caches, RAG vector stores, prompt logs, and memorized fine-tuning data.

**Analogy:** Imagine a shared office printer where everyone's documents land in the same unlabelled tray. Even if each person's computer is password-protected, anyone walking up to the tray can accidentally pick up someone else's confidential report.

```mermaid
flowchart TD
  UserB["Tenant B Query"] --> Cache{"Semantic Cache Lookup"}
  Cache -- "Scoped by tenant_id + role" --> HitB["Tenant B Cached Answer"]
  Cache -- "Miss" --> RAG["Vector Search (Mandatory tenant_id Filter)"]
  RAG --> LLM["Shared Base LLM (No Tenant Secrets in Weights)"]
  LLM --> Store["Cache Write Under Tenant B Namespace"]
```

### Common AI data leakage channels
- **Shared semantic caches:** Returning Tenant A's cached answer to Tenant B because their questions were semantically similar.
- **Unscoped RAG retrieval:** Fetching chunks across tenants when `tenant_id` filtering is missing or applied too late.
- **Memorized training/fine-tuning data:** A shared model trained on private customer text regurgitating it to another customer.
- **Over-broad telemetry:** Saving unredacted prompts and retrieved chunks in shared dashboards.

## Intermediate

Preventing data leakage requires enforcing **tenant and permission boundaries deterministically** at every storage and caching layer—never trusting the LLM or similarity thresholds to keep data apart.

### Trade-offs and failure modes
- **Cache hit rate vs. isolation:** Scoping semantic caches per `tenant_id` (and per ACL group) reduces cross-user cache hits, but eliminates cross-tenant leakage. For shared public docs, use a separate `public` namespace.
- **RAG vs. fine-tuning:** RAG keeps tenant data in a queryable database where access controls and deletions (`DELETE`) take effect immediately; fine-tuning bakes data into weights where deletion and per-user ACLs are impractical.
- **Post-filtering leaks in vector search:** Fetching `top_k = 10` globally and filtering by `tenant_id` afterward can yield 0 results for small tenants or accidentally leak metadata if filtering fails. Always **pre-filter** or use per-tenant namespaces.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Cache key scope | `tenant_id + acl_hash + model_id` | Guarantees zero cross-tenant or cross-role cache hits |
| Vector store isolation | Namespace per tenant or pre-filter | Prevents other tenants' chunks from entering context |
| Fine-tuning data policy | Public/synthetic or per-tenant adapter | Prevents weight memorization across customers |
| Trace retention TTL | `7–30` days (redacted) | Limits exposure window of historical prompt logs |

### Common mistakes
- **Keying caches only on query text or embedding:** Always partition cache lookups by tenant and authorization context.
- **Building shared eval sets from raw customer data:** Anonymize and scrub PII/secrets before copying traces into eval or training buckets.
- **Assuming prompt instructions isolate tenants:** Telling an LLM "only answer about Company B" does not stop leakage if Company A's chunks are already in the prompt.

## Worked Example

Below is an insecure semantic cache lookup that leaks across tenants, followed by a tenant-scoped lookup that enforces `tenant_id` and `acl_scope` as mandatory partition keys.

```python
# VULNERABLE: semantic cache keyed only by query embedding
def get_cached_answer_vulnerable(query_vec: list[float], cache_db) -> str | None:
    hit = cache_db.nearest_neighbor(vector=query_vec, min_score=0.92)
    # Any tenant asking a similar question gets another tenant's answer!
    return hit.answer if hit else None


# DEFENSIVE: partition cache namespace by tenant_id and permission scope
def make_namespace(tenant_id: str, acl_scope: str) -> str:
    return f"tenant:{tenant_id}:scope:{acl_scope}"

def get_cached_answer_secure(
    query_vec: list[float],
    tenant_id: str,
    acl_scope: str,
    cache_db,
) -> str | None:
    ns = make_namespace(tenant_id, acl_scope)
    hit = cache_db.nearest_neighbor(
        namespace=ns,
        vector=query_vec,
        min_score=0.92,
    )
    return hit.answer if hit else None
```
