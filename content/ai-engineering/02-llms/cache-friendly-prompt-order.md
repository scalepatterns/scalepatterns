---
slug: cache-friendly-prompt-order
number: 136
title: Cache-friendly Prompt Order
track: ai-llms
summary: >-
  Placing static instructions and tools before dynamic user context to maximize
  prefix cache hits.
prerequisites:
  - prompt-caching
related:
  - system-prompts
  - token-pricing
  - context-windows
quiz:
  beginner:
    - question: >-
        What is the golden rule for ordering sections in a cache-friendly
        prompt?
      options:
        - Place the user's latest question first and the system prompt last
        - Randomize section order on every call
        - >-
          Order sections from most static (globally shared) at the start to most
          dynamic (per-request) at the end
        - Put retrieved RAG chunks before tool definitions
      answer: 2
      explanation: >-
        Prefix caching only matches from token 0 up to the first differing
        token. Putting globally static content first and per-request data last
        maximizes the shared prefix length.
    - question: >-
        In an AI assistant with tools, RAG documents, and chat history, which
        element should come LAST in the prompt?
      options:
        - Tool definitions
        - System instructions
        - Few-shot examples
        - Per-turn retrieved context or the latest user message
      answer: 3
      explanation: >-
        Per-turn retrieved snippets and the newest user query change on every
        request, so placing them at the very end preserves cache hits for
        everything above them.
    - question: >-
        Why should you avoid injecting `"Current time: 14:32:09"` into the
        system prompt?
      options:
        - >-
          A per-second timestamp at the start of the prompt breaks prefix
          caching for every single request
        - Models cannot read 24-hour clocks
        - Timestamps double output token length
        - APIs strip colons from system prompts
      answer: 0
      explanation: >-
        Changing even one token at the beginning of the prompt invalidates the
        entire downstream KV cache. If the model needs the date, round it (e.g.,
        date only) or place it in the dynamic user turn.
  intermediate:
    - question: >-
        Suppose your system has (A) 2k-token system rules, (B) 3k-token tool
        schemas, (C) 8k-token shared tenant handbook, and (D) 500-token user
        query. Which ordering maximizes cross-request cache hits?
      options:
        - D -> A -> B -> C
        - A -> B -> C -> D
        - C -> D -> A -> B
        - B -> D -> C -> A
      answer: 1
      explanation: >-
        Ordering from widest reuse to narrowest reuse (`A` & `B` shared across
        all users, `C` shared across all queries for that tenant, `D` unique per
        request) maximizes cache reuse at every tier.
    - question: >-
        In a multi-turn RAG chatbot, why is injecting newly retrieved chunks
        into Turn 1's system message worse than appending them inside the latest
        user turn?
      options:
        - System messages are ignored in multi-turn chats
        - Appending to the user turn compresses tokens by 50%
        - >-
          Modifying Turn 1's system message on Turn 2 invalidates the KV cache
          for the entire conversation history
        - User turns cannot contain XML tags
      answer: 2
      explanation: >-
        If you mutate an early message on Turn 2, every subsequent turn in the
        history shifts and misses cache. Appending new RAG chunks only in the
        latest user message keeps Turns 1..N-1 cached.
    - question: >-
        What subtle serialization bug often ruins cache-friendly prompt order in
        Python or Node.js backends?
      options:
        - Using UTF-8 encoding
        - Passing `temperature = 0`
        - Using async/await when building strings
        - >-
          Iterating over unordered sets or dicts with unstable key ordering when
          formatting tools or metadata
      answer: 3
      explanation: >-
        Even when logical sections are ordered properly, unstable key or item
        ordering inside a tool schema or example list changes the serialized
        tokens across processes and breaks exact prefix matching.
scenario:
  prompt: |
    A multi-turn customer support agent has:
    - Static instructions (1,500 tokens)
    - 12 tool definitions (2,000 tokens)
    - Customer profile JSON fetched from Postgres (300 tokens)
    - Conversation history (growing from 500 to 6,000 tokens)
    - Newly retrieved KB articles per turn (1,200 tokens)

    Currently, the backend rebuilds the system prompt on every turn as:
    `Instructions + Customer Profile + Latest KB Articles + Tools`.
    Cache hit rate is under 10%.

    Reorder the prompt structure to maximize prefix cache hits across both
    users and turns.
  hints:
    - >-
      Rank each component by how often it changes (globally static -> session
      static -> per-turn dynamic).
    - Never mutate earlier messages in a multi-turn conversation.
  answer: >
    - **Why the current order fails:** Putting `Customer Profile` and `Latest KB
    Articles`
      inside the system prompt *before* `Tools` means every user gets a
      different prefix after token 1,500, and every new turn invalidates the
      `Tools` and `Conversation History` blocks below it.

    **Cache-friendly order**

    1. **Global static prefix (cached across ALL users & turns):**
       `Static Instructions (1,500)` -> `Deterministically Sorted Tools (2,000)`
       (3,500 tokens shared globally).
    2. **Session-scoped prefix (cached across turns for this user):**
       `Customer Profile JSON` in the initial context turn, never mutated mid-session.
    3. **Append-only conversation history:** Turns `1..N-1` remain untouched so
       the entire prior thread stays cached on Turn `N`.
    4. **Per-turn dynamic suffix (at the very end):**
       `Latest KB Articles` + `Current User Message` appended inside the newest
       user turn.
---

## Beginner

**Cache-friendly prompt order** is the practice of arranging prompt components strictly from **most static** at the beginning to **most dynamic** at the end. Because prompt caching only reuses KV states from the very start of the prompt up to the first changed token, ordering your prompt thoughtfully can turn a 0% cache hit rate into an 80–95% hit rate with zero change to model quality.

**Analogy:** Think of assembling a daily newspaper. If you print the unchanging masthead and standard legal disclaimers on pages 1–4 and put today's breaking news on page 5, you can reuse the exact same printing plates for pages 1–4 all month. If you put today's date in the top-left corner of page 1, you have to re-etch every plate every morning.

```mermaid
flowchart TD
  S1["1. Static System Instructions (Global)"] --> S2["2. Sorted Tool Schemas & Few-Shot Examples (Global)"]
  S2 --> S3["3. Shared Document / Tenant Context (Session)"]
  S3 --> S4["4. Append-Only Conversation History (Multi-turn)"]
  S4 --> S5["5. Dynamic RAG Snippets + Latest User Query (Per-turn)"]
```

### When prompt ordering matters most
- **High-volume agents & chatbots:** Shared system prompts and tool definitions are sent thousands of times per hour.
- **Multi-turn workflows:** Keeping history append-only ensures Turn 8 reuses the cached computation of Turns 1–7.

## Intermediate

Prompt caching operates on **exact token prefixes**. Every section in your prompt has a different **blast radius of change**: global (changes only on deploy), tenant/document (changes per workspace), session (changes per conversation), and turn (changes on every request). Placing a higher-churn section ahead of a lower-churn section forces unnecessary prefill of the static sections below it.

### Trade-offs and failure modes
- **Mutating history breaks multi-turn caching:** Rewriting an earlier assistant message, re-summarizing mid-thread without a stable boundary, or injecting updated state into Turn 0 invalidates the entire conversation's KV cache on the next turn.
- **Recency vs. prefix stability:** Models pay strong attention to the end of the prompt. Putting dynamic RAG chunks and the latest user query at the very end is *both* better for prompt caching *and* better for recency attention.
- **Tool-list churn:** Dynamically toggling which tools are enabled per user turn changes the tool block early in the prompt. If a tool set is small, keeping the full tool list static often saves more via caching than omitting 1–2 tools saves in token count.

### Ordering tiers and cache scope

| Order | Content | Scope of reuse | Stability rule |
| --- | --- | --- | --- |
| 1 | System / developer prompt | All requests, all users | No timestamps, UUIDs, or user names |
| 2 | Tool definitions & few-shot examples | All requests, all users | Sort tools & JSON keys deterministically |
| 3 | Shared corpus / tenant docs | Per document or session | Keep identical formatting across queries |
| 4 | Conversation turns `1..N-1` | Single multi-turn session | Append-only; avoid editing past turns |
| 5 | New RAG chunks & user query | Single turn | Always place last |

### Common mistakes
- **Template interpolation in the system message:** Embedding `Hello {{user_name}}, today is {{date}}` at line 1 destroys global cache sharing.
- **Updating "current state" in the system prompt every turn:** In agents, append state updates as new user/tool messages rather than patching the system prompt.
- **Unstable JSON/dict serialization:** Always serialize tool schemas and structured context with deterministic sorting (`sort_keys=True`).
