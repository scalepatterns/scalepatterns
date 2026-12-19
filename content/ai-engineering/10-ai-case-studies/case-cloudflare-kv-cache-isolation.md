---
slug: case-cloudflare-kv-cache-isolation
number: 414
title: "Cloudflare: Cross-Request KV Cache Isolation"
track: "ai-production-case-studies"
summary: >-
  How prompts exceeding cache boundaries broke tenant isolation in shared
  inference KV caches, and the hard partitioning controls required to stop
  leaks.
prerequisites:
  - data-leakage
  - kv-cache
  - prefix-caching
related:
  - multi-tenant-design
  - access-control-in-rag
  - case-snap-mcp-gateway-identity
quiz:
  beginner:
    - question: >-
        What went wrong in a shared LLM KV-cache incident when prompts exceeded
        expected cache boundaries?
      options:
        - >-
          Improper cache-key/boundary handling caused Tenant B's response to
          read or leak state belonging to Tenant A
        - Tokens compressed into smaller images
        - GPUs automatically shut down TLS
        - Prompts were translated into SQL
      answer: 0
      explanation: >-
        When KV-cache pages or prefix keys collide or truncate ambiguously,
        shared inference workers can cross tenant isolation boundaries.
    - question: >-
        What must ALWAYS be part of a multi-tenant prefix/KV cache lookup key?
      options:
        - Only the first 50 characters of the prompt
        - >-
          An explicit tenant/isolation namespace ID plus the full collision-free
          hash of the exact token sequence (never a truncated prefix)
        - The server's local clock time
        - The client's browser user-agent string
      answer: 1
      explanation: >-
        Truncation or missing tenant namespaces allows two unrelated tenants
        with similar beginnings—or oversized prompts—to collide onto the same
        cached state.
    - question: >-
        What is the safest architectural default for high-sensitivity tenants
        handling regulated data?
      options:
        - Share global cross-tenant KV pages without namespaces
        - Increase temperature to 1.8
        - >-
          Disable cross-tenant prefix/KV sharing completely (tenant-isolated
          cache pools or dedicated workers)
        - Store secrets in system prompts without encryption
      answer: 2
      explanation: >-
        Even tiny cache-hit savings never justify cross-tenant data leakage or
        timing side channels on sensitive workloads.
  intermediate:
    - question: >-
        Why can truncating or hashing only a fixed leading byte/token slice of a
        large prompt break isolation or correctness in prefix caching?
      options:
        - >-
          Two prompts longer than the slice that share the same leading header
          map to the identical key, returning cached state from the wrong suffix
          or tenant
        - GPUs cannot hash strings longer than 10 characters
        - Truncation doubles VRAM capacity
        - Hashing disables continuous batching
      answer: 0
      explanation: >-
        If a cache key only covers `tokens[0..N]` or omits tenant boundaries,
        prompts exceeding `N` tokens collide dangerously.
    - question: >-
        Besides direct payload exposure, what subtle security risk exists when
        multiple tenants share a single prefix/KV cache even with exact token
        keys?
      options:
        - Automatic SQL injection
        - Permanent disk corruption
        - DNS cache poisoning
        - >-
          Timing side channels: Tenant B can probe whether TTFT is suspiciously
          fast for a guessed secret prefix, inferring Tenant A's private data
      answer: 3
      explanation: >-
        If caches are shared globally without `tenant_id` scoping, measuring
        cache-hit latency reveals whether another tenant sent an identical
        prefix.
    - question: >-
        How should an inference engine enforce isolation at BOTH the key level
        and memory-page level?
      options:
        - Rely on prompt text saying "Do not share secrets"
        - Keep old KV pages warm across tenants indefinitely
        - >-
          Namespace cache keys by `tenant_id`, validate full sequence hashes
          with zero truncation bugs, and zero/unmap KV blocks strictly on
          eviction or tenant boundary changes
        - Disable bounds checks on sequence length
      answer: 2
      explanation: >-
        Defense in depth combines strict tenant key namespacing, bug-free
        full-sequence block addressing, and memory-zeroing on eviction.
scenario:
  prompt: >
    Your multi-tenant vLLM inference platform enabled prefix/KV caching across
    all enterprise customers to cut TTFT by 40%. A bug report arrives: when two
    tenants send prompts exceeding the 8,192-token cache-block window with the
    same boilerplate system template, responses occasionally reflect context
    from the other tenant.


    Identify the boundary flaws and design hard isolation controls.
  hints:
    - >-
      Check both tenant-ID namespacing on every KV block hash and how oversized
      prompts handle block truncation/overflow.
    - >-
      Consider dedicated per-tenant cache partitions and timing side-channel
      mitigation.
  answer: >
    1. **Mandatory Tenant Namespacing:** Hash `tenant_id` (and isolation tier)
    into the root seed of every KV block/prefix chain so two tenants can never
    compute matching block keys, even for identical boilerplate prompts—closing
    both payload leaks and timing side channels.

    2. **Fix Boundary/Overflow Handling:** Never silently truncate cache keys or
    reuse stale block pointers when prompt length exceeds `max_cache_tokens`;
    fail safe by bypassing cache or evicting cleanly when bounds are exceeded.

    3. **Memory Hygiene & Verification:** Zero KV-cache pages on reallocation
    across tenants, add automated multi-tenant fuzzing tests with oversized
    prompts (`> max_cache_tokens`) in CI, and offer opt-out dedicated pools for
    regulated tenants.
tradeoff:
  constraint: >-
    Sharing KV/prefix caches across tenants boosts GPU throughput and cuts
    TTFT, but subtle boundary, truncation, or key-scoping bugs can expose one
    tenant's private context to another.
  decision: >-
    Namespace every KV/prefix block strictly by tenant identity, reject/bypass
    caching on boundary overflows rather than truncating keys, and enforce
    memory hygiene plus tenant opt-out isolation.
  tradeoffAccepted: >-
    Lower global cache hit rates (no cross-tenant sharing of identical system
    prompts), higher VRAM usage per tenant, and stricter inference-server
    testing overhead.
  flipCondition: >-
    Only share prefix KV caches globally when serving strictly public,
    non-tenant-specific system prompts and open reference corpora.
---

## Beginner

To make LLM inference fast and affordable, engines reuse **KV caches** (the intermediate attention states computed for repeated prompt prefixes). A real-world Cloudflare security postmortem lesson showed what happens when cache-key boundaries fail on large prompts: **cross-request tenant isolation breaks**, leaking another tenant's data.

**Analogy:** Sharing a public whiteboard at a coworking space saves money on whiteboards—until someone forgets to erase the back half when a long meeting runs past the margin, and the next company reads the previous team's strategy notes.

```mermaid
flowchart LR
  Req["Incoming Request (tenant_id, tokens)"] --> Check{"Length <= Max Cache Window?"}
  Check -- "No" --> Bypass["Fail Safe: Bypass Shared Cache / Evict"]
  Check -- "Yes" --> Key["Key = Hash(tenant_id + Full Prefix Block Chain)"]
  Key --> Pool["Tenant-Scoped KV Cache Pages"]
```

### Three non-negotiable isolation rules
1. **Always namespace by `tenant_id`:** Never share KV blocks across customers—even if they use the same boilerplate system prompt (shared prefixes also leak timing side channels).
2. **Never truncate cache keys:** If a prompt exceeds the cache window or block limit, bypass or fail safe rather than hashing only the first `N` tokens.
3. **Test oversized boundary cases:** Security bugs hide at `limit - 1`, `limit`, and `limit + 1` tokens.

## Intermediate

### Cross-Tenant KV Cache Threat Matrix

| Risk | How It Happens | Hard Defense |
| :--- | :--- | :--- |
| **Key collision / truncation** | Hashing only leading prefix or overflowing buffer indexes | Chain full block hashes seeded with `tenant_id`; bypass cache on overflow |
| **Timing side channel** | Shared global cache lets attacker probe if another tenant used a prefix | Strict per-tenant namespace isolation (`tenant_id` in root block hash) |
| **Stale GPU memory reuse** | Freed KV blocks reassigned without clearing or valid pointer reset | Zero/invalidate metadata and pointers strictly before block reuse |

### Performance vs. Isolation Trade-Off
Cross-tenant sharing maximizes VRAM efficiency when thousands of users send the exact same public prompt. For multi-tenant SaaS where prompts carry customer data, **within-tenant** prefix caching (still huge for multi-turn agent loops and RAG!) gives massive speedups without cross-tenant blast radius.

### Verification & runtime safeguards for inference caches
- **Fuzz boundary lengths in CI:** Specifically test multi-tenant concurrent requests at `cache_block_size - 1`, `cache_block_size`, and `max_cache_tokens + 1` to prove overflow paths bypass safely rather than aliasing another tenant's block pointer.
- **Isolate paged memory cleanly:** Ensure PagedAttention/KV allocators zero or strictly unmap physical GPU pages on eviction before reassigning them across tenants, and isolate enterprise regulated tenants onto dedicated worker pools when policy requires zero shared GPU state.
- **Audit cache-hit telemetry per tenant:** Monitor anomalous cache hits across mismatched tenant IDs as an immediate security pager alert.

## Worked Example

An illustrative chained KV-block key builder enforcing tenant namespacing and fail-safe overflow handling:

```ts
import crypto from "node:crypto";

const BLOCK_SIZE = 16;
const MAX_CACHEABLE_TOKENS = 8192;

function buildTenantScopedBlockKeys(
  tenantId: string,
  tokens: number[]
): string[] | null {
  // Fail safe: never cache or truncate if request exceeds supported boundary
  if (tokens.length > MAX_CACHEABLE_TOKENS) {
    return null;
  }

  const keys: string[] = [];
  // Seed chain with tenantId so different tenants never collide or share timing signals
  let parentHash = crypto.createHash("sha256").update(`tenant:${tenantId}`).digest("hex");

  for (let i = 0; i + BLOCK_SIZE <= tokens.length; i += BLOCK_SIZE) {
    const block = tokens.slice(i, i + BLOCK_SIZE).join(",");
    parentHash = crypto
      .createHash("sha256")
      .update(`${parentHash}|${block}`)
      .digest("hex");
    keys.push(parentHash);
  }
  return keys;
}

console.log(buildTenantScopedBlockKeys("tenant_a", Array(32).fill(7)));
console.log(buildTenantScopedBlockKeys("tenant_b", Array(32).fill(7))); // Completely distinct keys!
```
