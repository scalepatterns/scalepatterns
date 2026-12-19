---
slug: prefix-caching
number: 185
title: Prefix Caching
track: ai-system-design
summary: Sharing KV cache blocks across requests with identical leading tokens.
prerequisites:
  - kv-cache
  - prompt-caching
  - cache-friendly-prompt-order
related:
  - time-to-first-token
  - paged-attention
  - context-window-management
quiz:
  beginner:
    - question: What does prefix caching reuse across multiple LLM requests?
      options:
        - >-
          The precomputed Key and Value (KV) attention tensors for identical
          leading tokens
        - The final generated output text verbatim
        - The user's browser localStorage
        - The TCP socket file descriptor
      answer: 0
      explanation: >-
        Unlike semantic caching (which reuses final output text), prefix caching
        reuses the intermediate KV cache states of identical leading prompt
        tokens, saving prefill compute and cutting TTFT.
    - question: >-
        Why must shared instructions and tool definitions be placed at the very
        start of the prompt for prefix caching to work?
      options:
        - Providers only read the first 100 bytes of JSON
        - >-
          Causal attention depends on all preceding tokens, so any change at
          position 0 invalidates the KV cache for everything after it
        - Tool definitions cannot appear after user messages in HTTP
        - Putting static text first compresses UTF-8 into ASCII
      answer: 1
      explanation: >-
        In causal decoder transformers, token i's KV tensors depend on tokens
        0..i-1. A single changing token (like a timestamp or user ID) early in
        the prompt breaks prefix matching for the entire rest of the prompt.
    - question: What is the difference between prefix caching and semantic caching?
      options:
        - They are identical terms for Redis key-value stores
        - >-
          Prefix caching only works on images; semantic caching only works on
          audio
        - >-
          Prefix caching speeds up prompt prefill while still generating a fresh
          answer for each unique user query; semantic caching skips LLM
          generation entirely
        - Prefix caching increases TTFT while semantic caching increases TPOT
      answer: 2
      explanation: >-
        Prefix caching accelerates the *input* prefill phase even when every
        user asks a brand-new question, whereas semantic caching returns a
        previously generated *output* for similar questions.
  intermediate:
    - question: >-
        How does automatic prefix caching in engines like vLLM match shared
        prefixes in GPU VRAM?
      options:
        - By retraining LoRA adapters per request
        - By running cosine similarity on the entire prompt string
        - By storing full text strings in CPU L1 cache
        - >-
          By hashing fixed-size token blocks (e.g., 16 tokens) along with their
          prefix chain so identical leading blocks map to the same physical KV
          pages
      answer: 3
      explanation: >-
        PagedAttention-based prefix caching hashes each block's token IDs plus
        the parent block hash, allowing multiple requests to reference the same
        physical KV blocks in VRAM with copy-on-write safety.
    - question: >-
        Why can routing requests randomly across 20 independent GPU replicas
        lower your prefix-cache hit rate?
      options:
        - >-
          Each replica holds its own local KV cache in VRAM, so a user's
          multi-turn conversation hits a cold replica on every turn
        - Random routing deletes system prompts
        - Load balancers strip HTTP headers
        - GPUs cannot share TLS certificates
      answer: 0
      explanation: >-
        Without prefix-aware (or session-sticky) routing, consecutive turns of
        an agent or chat session land on different replicas and miss the warm KV
        prefix.
    - question: >-
        What happens in multi-tenant prefix caching if Tenant A and Tenant B
        share physical KV blocks?
      options:
        - Sharing blocks automatically merges their databases
        - >-
          Shared *public* prefixes (like a global system prompt) are safe,
          whereas tenant-specific prefixes must never be shared or must be
          carefully isolated against timing side-channels
        - It halves the model's context window
        - It disables continuous batching
      answer: 1
      explanation: >-
        Global application instructions can safely share KV blocks across
        requests, while tenant-private documents in the prefix should be
        namespaced or isolated if strict side-channel separation is required.
scenario:
  prompt: |
    Your multi-turn coding agent sends an average 14,000-token prompt on every
    turn:
    - System prompt + 25 tool definitions: 5,000 tokens
    - Current date/time + `user_id` header at line 1 of system prompt: 40 tokens
    - Repository summary + conversation turns: ~9,000 tokens
    You enabled prefix caching on your inference cluster (10 GPU replicas behind
    round-robin load balancing), yet your prefix cache hit rate is under 8% and
    p95 TTFT remains high.
    Identify why prefix caching is failing and how to raise the hit rate.
  hints:
    - Look at what is at line 1 of the system prompt.
    - Look at how requests are routed across the 10 GPU replicas.
  answer: >
    1. **Fix the cache-busting prefix order:** Move the dynamic `current
    date/time` and `user_id` out of line 1 of the system prompt and place them
    at the *end* (e.g., inside the latest user/context message). Keep the
    5,000-token system prompt + tool schemas 100% static and deterministic at
    position 0.

    2. **Fix replica fragmentation with prefix-aware routing:** Replace pure
    round-robin load balancing with **session/prefix-aware consistent hashing**
    (hashing the session ID or leading token blocks to a primary replica, with
    overflow to neighbors only when overloaded) so multi-turn agent histories
    hit the same warm GPU KV cache.

    3. **Align with block boundaries & compaction:** Avoid mutating earlier
    conversation turns between turns (only append new turns, compacting only at
    high-water marks) so the entire growing prefix stays cached across turns.
---

## Beginner

**Prefix caching** (also called prompt caching) saves and reuses the intermediate GPU memory states (**KV cache**) for the static beginning of a prompt—such as a long system prompt, tool schemas, or a shared document—so the model does not have to recompute them on every request.

**Analogy:** If you have to read a 20-page rulebook before answering each customer's question, prefix caching is like keeping your mental notes from those 20 pages open on the desk and only reading the new 2-line question each time.

```mermaid
flowchart LR
  P1["Req 1: [5k System + Tools] + [User Q1]"] --> Prefill1["Compute 5k KV + Q1 KV"]
  Prefill1 --> Cache[("KV Prefix Cache (5k blocks)")]
  P2["Req 2: [5k System + Tools] + [User Q2]"] --> Lookup{"Prefix match?"}
  Lookup -- "Hit 5k blocks" --> Cache
  Cache --> Prefill2["Compute ONLY Q2 KV (fast TTFT)"]
```

### When to use prefix caching
- **Long static system prompts and tool definitions:** Agents or apps with 2k–10k tokens of fixed instructions and JSON tool schemas.
- **Multi-turn conversations and agents:** Each new turn appends to the previous transcript, so 80–95% of the prompt is an exact prefix of the previous turn.
- **Repeated document Q&A:** Multiple users querying the same large manual or codebase.

### When not to use prefix caching
- **Short, completely unique prompts:** If the shared prefix is tiny (e.g., under a few hundred tokens; many providers require a minimum like 1,024 tokens), caching yields negligible savings.

## Intermediate

Prefix caching turns **compute-bound prefill** into a **fast KV-block lookup**, cutting both TTFT and input token costs (providers often discount cached input tokens by 50–90%). However, it is strictly sensitive to **exact token-level prefix alignment** and **cache locality**.

### Trade-offs and failure modes
- **Prefix invalidation by early dynamic tokens:** Putting a timestamp, `request_id`, or `A/B_variant` at the start of the system prompt shifts or alters token 0, resulting in a 0% cache hit rate.
- **Distributed replica misses:** In self-hosted clusters (e.g., vLLM behind a round-robin load balancer), KV blocks live in each GPU's local VRAM. Round-robin spreads a 10-turn session across 10 GPUs, missing the cache on every turn unless you use **prefix-aware / consistent-hash routing**.
- **VRAM eviction pressure:** Cached prefix blocks compete with active decoding requests for GPU KV memory; under heavy load, LRU eviction drops cold prefixes before they are reused.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Minimum cacheable prefix | `512–1,024 tokens` | Avoids hashing/indexing overhead on tiny prompts |
| KV block size (self-hosted) | `16–32 tokens` | Sets granularity of prefix block sharing |
| Sticky / prefix routing weight | `70%–90%` affinity | Balances cache hit rate against GPU load balance |
| Eviction policy | `LRU` with priority | Keeps hot system prefixes resident in VRAM |

### Common mistakes
- **Randomly shuffling tool definitions or JSON keys:** Non-deterministic dict iteration order changes the prefix hash on every request; always serialize tools deterministically.
- **Mutating middle turns on every step:** Rewriting or summarizing earlier turns on every single turn invalidates the cached prefix; append-only + periodic compaction preserves hits.
- **Expecting prefix cache to skip decode:** Prefix caching accelerates *prefill* (TTFT); output generation (TPOT) still runs token by token.
