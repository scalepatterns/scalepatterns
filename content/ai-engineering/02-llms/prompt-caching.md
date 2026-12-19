---
slug: prompt-caching
number: 135
title: Prompt Caching
track: ai-llms
summary: >-
  Reusing computed KV states for repeated prompt prefixes to cut TTFT and input
  token cost.
prerequisites:
  - context-windows
related:
  - cache-friendly-prompt-order
  - token-pricing
  - kv-cache
quiz:
  beginner:
    - question: What does prompt caching reuse across multiple LLM API calls?
      options:
        - >-
          The precomputed Key-Value (KV) attention states for an identical
          leading prompt prefix
        - The final generated text response for semantically similar questions
        - Only the JSON output schema
        - The user's HTTP cookies
      answer: 0
      explanation: >-
        Prompt caching (prefix caching) saves the intermediate KV cache tensors
        computed during prefill for the exact leading tokens of a prompt,
        skipping recomputation when subsequent requests start with the same
        prefix.
    - question: >-
        Which two metrics improve most directly when a request achieves a high
        prompt cache hit rate?
      options:
        - Output token length and temperature
        - Time to First Token (TTFT) and input token cost
        - Vocabulary size and embedding dimension
        - Max output tokens and rate limits
      answer: 1
      explanation: >-
        Skipping prefill computation for cached prefix tokens reduces GPU work
        before decoding begins (lowering TTFT), and providers bill cached input
        tokens at a substantial discount.
    - question: >-
        What happens if a single character changes at token position 50 of a
        2,000-token prefix?
      options:
        - 'Only token #50 is recomputed while tokens #51–#2,000 stay cached'
        - The provider automatically repairs the cache
        - 'The cache misses from token #50 onward, forcing tokens #50–#2,000 to be recomputed'
        - Output tokens become free
      answer: 2
      explanation: >-
        Because causal self-attention makes every token depend on all preceding
        tokens, any mutation invalidates the KV cache for that position and
        every token that follows it.
  intermediate:
    - question: >-
        Why do LLM providers enforce a minimum prefix length (e.g., 1,024
        tokens) before activating prompt caching?
      options:
        - Shorter prompts cannot be tokenized
        - Short prompts are always billed as output tokens
        - Short prompts do not use attention layers
        - >-
          Storing, indexing, and fetching KV cache blocks across GPU/host memory
          only pays off when the prefix is large enough to outweigh cache lookup
          overhead
      answer: 3
      explanation: >-
        Managing KV cache blocks in VRAM or tiered memory has storage and
        routing overhead; below ~1k tokens, running prefill directly is fast and
        cheap enough that caching adds little benefit.
    - question: How does prompt caching differ from semantic caching?
      options:
        - >-
          Prompt caching caches exact leading KV states so the model still
          generates a fresh completion for the new suffix; semantic caching
          returns a stored final response for a similar query
        - >-
          Prompt caching returns a previously generated answer; semantic caching
          only caches KV tensors
        - They are identical terms for the same mechanism
        - Semantic caching only works on open-weight models
      answer: 0
      explanation: >-
        Prompt caching accelerates prefill for shared prefixes (like system
        prompts, tools, and docs) while still running decoding for each unique
        user query. Semantic caching bypasses the LLM entirely when a whole
        query matches a past answer.
    - question: >-
        In a multi-turn agent loop where each turn appends a tool result to the
        conversation history, why does prompt caching still save significant
        cost?
      options:
        - Tool results are never tokenized
        - >-
          Turn N's entire prior conversation (system + tools + turns 1..N-1)
          forms an exact prefix of Turn N+1, yielding high cache hits on every
          step
        - The agent resets its history on every turn
        - Output tokens are cached instead of input tokens
      answer: 1
      explanation: >-
        Each step in a multi-turn chat or agent loop only appends new messages
        to the end, so the entire growing prefix from earlier turns matches the
        KV cache written on the previous turn.
scenario:
  prompt: >
    Your coding agent sends a 4,000-token system prompt + tool definitions plus

    1,000 tokens of user/history context on each of 10 agent turns.


    Even though your provider supports prompt caching (with a 1,024-token

    minimum), your dashboard shows a 0% cache hit rate. Inspecting the request

    builder, you see:

    - `system_prompt` starts with `"Request ID: <uuid> | Date: <iso_timestamp>"`

    - `tools` are serialized from a Python `set` whose iteration order varies
    per process.


    Diagnose why caching failed and how to fix it.
  hints:
    - >-
      Prompt caching requires byte-for-byte / token-for-token identical leading
      prefixes.
    - >-
      Check both the dynamic header at token 0 and non-deterministic tool
      ordering.
  answer: >
    - **Why cache hit rate was 0%:**
      1. **Dynamic prefix at position 0:** Putting a unique `Request ID` and
         timestamp at the start of `system_prompt` guarantees every request has
         a different leading token sequence, invalidating the cache immediately.
      2. **Non-deterministic tool serialization:** Iterating an unordered `set`
         scrambles tool definitions across workers/restarts, breaking the prefix
         even if the system prompt matched.

    **How to fix it**

    1. **Keep the leading prefix 100% static:** Move `Request ID` and
       timestamps out of `system_prompt` (keep request IDs in HTTP headers/logs,
       or place date context at the end of the user turn if needed).
    2. **Sort tools deterministically** (e.g., `sorted(tools, key=lambda t:
    t["name"])`
       with deterministic JSON key ordering) before sending.
    3. **Verify cache metrics** (`cached_tokens` in usage metadata) across
       multi-turn runs to confirm >80% prefix hit rate.
---

## Beginner

**Prompt caching** (also called *prefix caching*) is an inference optimization where an LLM provider saves the model's intermediate memory (**Key-Value / KV attention states**) for the leading portion of a prompt so subsequent requests starting with the exact same tokens skip recomputing them. Because the model still generates a fresh completion for the uncached suffix, prompt caching cuts both **Time to First Token (TTFT)**—how quickly the first output token appears—and **input token cost** without changing output quality.

**Analogy:** Imagine reading a 20-page rulebook before answering a customer's question. Without prompt caching, you re-read the entire 20-page rulebook from page 1 for every single customer. With prompt caching, you keep your highlighted notes from the rulebook open on your desk and only read the new 3-line question at the bottom.

```mermaid
flowchart LR
  Req1["Request 1: [Static Prefix 4k] + [Query A]"] --> Prefill1["Full Prefill (Write KV Cache)"]
  Prefill1 --> Out1["Decode Answer A"]
  Req2["Request 2: [Static Prefix 4k] + [Query B]"] --> Hit["Cache Hit on 4k Prefix!"]
  Hit --> Prefill2["Prefill Only Query B"]
  Prefill2 --> Out2["Decode Answer B"]
```

### When prompt caching delivers huge wins
- **Long static system prompts & tool schemas:** Agents and assistants with 2k–10k tokens of fixed instructions and tool definitions shared across every request.
- **Multi-turn conversations & agent loops:** Each new turn appends to the end, so all previous turns remain a cacheable prefix.
- **Repeated document Q&A:** Asking dozens of follow-up questions against the same loaded codebase, contract, or manual.

### When prompt caching does not help
- **Short prompts below the provider threshold:** Most providers require at least ~1,024 tokens in the shared prefix before caching activates.
- **Unique single-turn prompts with dynamic prefixes:** If every request changes early tokens, the cache misses every time.

## Intermediate

In causal Transformers, token $i$'s KV tensors depend **only** on tokens $0 \dots i$. This mathematical property allows serving engines (such as vLLM's Automatic Prefix Caching or managed provider caches) to hash fixed-size blocks of leading tokens (e.g., 16-token or 64-token blocks) and look up their precomputed KV tensors in GPU/host memory.

### Trade-offs and failure modes
- **Prefix-only sensitivity:** Any single token difference at position $k$ invalidates the cache for position $k$ and everything after it. A stray whitespace change, non-deterministic JSON key order, or timestamp in the system prompt destroys hit rates.
- **Cache TTL & eviction:** Managed provider caches typically expire after a short inactivity window (often 5–10 minutes for in-memory caches, or longer on explicit/extended tiers) and are evicted under memory pressure.
- **Cache-write vs. cache-read pricing:** Some providers charge a slight premium (e.g., 1.25x) to *write* a cache entry on the first miss, then discount *reads* by 50%–90%. If a prefix is only used once before expiring, caching can slightly increase cost.

### Prompt caching parameters & behaviors

| Aspect | Typical behavior | Engineering implication |
| --- | --- | --- |
| Minimum prefix | `~1,024` tokens | Combine static system rules, tools, and examples above threshold |
| Cache TTL | `5–10 min` (standard) | High-frequency or multi-turn traffic gets highest hit rates |
| Cache-read discount | `~50% – 90%` off input price | Dramatically lowers cost for agents and long-doc Q&A |
| Routing affinity | Hash-based or sticky routing | Bursting across regions/accounts can fragment cache hits |

### Common mistakes
- **Placing dynamic metadata before static instructions:** Never put `current_time`, `user_id`, or `trace_id` at the top of the prompt.
- **Non-deterministic serialization:** Unsorted dictionaries or sets when serializing tool schemas or few-shot lists silently break token-for-token prefix equality.
- **Assuming cache hits are guaranteed:** Treat prompt caching as a latency/cost optimization, not a hard SLA—evictions during traffic spikes will cause occasional cold prefills.
