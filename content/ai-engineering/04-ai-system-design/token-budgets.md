---
slug: token-budgets
number: 176
title: Token Budgets
track: ai-system-design
summary: "Allocating strict token caps across system prompt, history, RAG context, and output."
prerequisites:
  - tokenization
  - context-windows
related:
  - context-window-management
  - token-estimation
  - cost-per-request
quiz:
  beginner:
    - question: What is a token budget in an LLM application?
      options:
        - A fixed allocation of tokens across prompt sections and output to stay within model limits and cost targets
        - A cryptographic key used to sign JWTs
        - A GPU hardware register for storing weights
        - A rule that forces every answer to be exactly 100 words
      answer: 0
      explanation: >-
        A token budget divides available context and spend into explicit
        quotas—system instructions, chat history, retrieved context, and
        reserved output tokens—so requests do not overflow or blow up costs.
    - question: Why must you reserve tokens for output (`max_tokens`) inside the model's total context window?
      options:
        - Output tokens are billed separately from context limits
        - The model's context window must fit both input tokens and generated output tokens combined
        - Reserving output tokens disables the system prompt
        - Providers only count output tokens on Tuesdays
      answer: 1
      explanation: >-
        A model's context window is a shared ceiling for input + output. If
        input consumes 99% of the window, the model has almost no room to
        complete its answer.
    - question: What happens if a prompt exceeds the model's maximum context window without budget enforcement?
      options:
        - The provider silently doubles the context window for free
        - The API rejects the request with a 400 context-length-exceeded error
        - The model automatically summarizes the prompt first
        - The response streams twice as fast
      answer: 1
      explanation: >-
        Exceeding the model's context limit triggers a hard API error (or
        silent truncation on some local servers), breaking the user request.
  intermediate:
    - question: Why is estimating tokens using character count alone (`len(text) / 4`) risky for strict budget enforcement?
      options:
        - Character-per-token ratios vary widely across code, JSON, URLs, and non-English scripts
        - Dividing by 4 always overestimates by 10x
        - Providers charge per character instead of per token
        - Python strings do not support `len()`
      answer: 0
      explanation: >-
        English prose averages ~4 chars/token, but minified JSON, UUIDs, code,
        and CJK text can tokenize at 1–2 chars/token, causing a naive character
        heuristic to undercount and overflow the context window.
    - question: In a budgeted prompt builder, which section should be truncated or pruned first when total tokens exceed the cap?
      options:
        - The system prompt and safety policies
        - The user's current question
        - Oldest conversation turns or lowest-ranked RAG chunks
        - The output `max_tokens` reservation below minimum answer length
      answer: 2
      explanation: >-
        System instructions and the active user query are essential; oldest
        history turns and lower-relevance retrieved chunks are the safest
        candidates to trim first.
    - question: How do reasoning models affect output token budgeting?
      options:
        - They generate internal reasoning tokens that count against `max_completion_tokens` and cost before emitting visible text
        - They never emit output tokens
        - They store reasoning tokens outside the context window
        - They reduce input token counts to zero
      answer: 0
      explanation: >-
        Reasoning models spend hidden thinking tokens inside the output budget;
        setting `max_completion_tokens` too low can exhaust the budget on
        thinking and leave an empty visible answer.
scenario:
  prompt: |
    Your document Q&A service uses a model with a 32,768-token context window.
    In production, 4% of requests fail with `context_length_exceeded` errors,
    and monthly spend is 40% over budget because some users paste huge logs
    into chat alongside 12 retrieved RAG chunks and 20 turns of history.
    Design a deterministic token-budgeting pipeline to eliminate overflow errors
    and cap per-request cost.
  hints:
    - Assign explicit priority order and max token caps to each prompt slot.
    - Use an actual tokenizer (plus a small safety margin) rather than a rough character rule.
  answer: |
    1. **Define explicit slot budgets (total <= 32,768):**
       - Reserved output (`max_tokens`): `2,048` tokens.
       - System prompt + tool schemas (fixed): `2,000` tokens.
       - Current user message (hard-capped or chunked): up to `4,000` tokens.
       - RAG context (ranked chunks): up to `12,000` tokens.
       - Conversation history (most recent turns first): remaining budget up to `8,000` tokens.
       - Safety margin for chat-template/framing overhead: `500` tokens.
    2. **Use exact tokenization:** Count tokens with the model's tokenizer (or a fast local approximation with a 10% safety buffer for closed models) before assembling the final payload.
    3. **Priority-based assembly:** Always include system prompt and current user query; pack RAG chunks in descending relevance score until the RAG cap is hit; pack recent history turns newest-first until the history cap is hit.
    4. **Graceful handling of oversized inputs:** If a user pastes a 20k-token log, reject cleanly with a helpful message or summarize/chunk it before sending, rather than letting the provider return a 400 error.
---

## Beginner

A **token budget** is an explicit allocation of how many tokens each part of an LLM request—system instructions, tool definitions, chat history, retrieved RAG context, and reserved output—is allowed to consume.

**Analogy:** Packing a carry-on suitcase with a strict 20 kg weight limit works best when you reserve space for essentials first (passport and clothes), then add optional items (extra shoes, books) until you hit the cap—rather than stuffing everything in and getting stopped at the gate.

```mermaid
flowchart TD
  Total["Model limit (e.g. 16k tokens)"] --> Out["Reserve output (e.g. 2k)"]
  Total --> Sys["System + tools (fixed 1.5k)"]
  Total --> User["Current query (up to 2k)"]
  Total --> Rag["RAG chunks (up to 6k, top-ranked)"]
  Total --> Hist["History (remaining ~4k, newest first)"]
```

### When to enforce token budgets
- **Every production RAG or chat app:** Unbounded history and retrieval eventually overflow context windows or cause runaway token bills.
- **Multi-tenant SaaS:** Budgets prevent one noisy tenant from consuming 10x the expected spend per request.

### When simple caps are enough
- **Single-turn classification or extraction:** A fixed prompt template with a max input length check is often sufficient without complex dynamic packing.

## Intermediate

Token budgets sit at the intersection of **reliability** (never hitting `context_length_exceeded`), **quality** (keeping high-signal context while trimming noise), and **unit economics** (predictable cost per request).

### Trade-offs and failure modes
- **Under-counting framing overhead:** Chat templates add special role tokens (`<|im_start|>`, tool JSON wrappers) per message; forgetting this margin causes off-by-100 overflow errors.
- **Character-heuristic drift:** `chars / 4` breaks down on code, tables, non-Latin scripts, and UUIDs, where density can approach 1–2 chars/token.
- **Starving output tokens:** Filling 98% of the window with RAG chunks leaves too little room for `max_tokens`, truncating answers mid-sentence (or mid-JSON).
- **Truncating the wrong end:** Naive FIFO truncation can accidentally drop the system prompt or the current user question instead of old middle turns.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Output reservation (`max_tokens`) | `512–4,096` | Guarantees room for complete answers and valid JSON |
| Framing safety margin | `5%–10%` or `200–500 tokens` | Absorbs chat-template and tokenizer estimation variance |
| RAG context share | `30%–60%` of input budget | Balances grounding evidence against history and cost |
| Per-request cost ceiling | Application-specific | Caps worst-case spend on long-context models |

### Common mistakes
- **Only capping total input without per-slot caps:** A huge user paste can crowd out all RAG chunks, causing hallucinations even though total tokens stayed under the model limit.
- **Forgetting tool-call payloads:** In agent loops, tool results (like raw HTML or SQL rows) are often the fastest-growing token consumer and must have their own strict cap.
- **Ignoring reasoning-token overhead:** For reasoning models, failing to budget extra `max_completion_tokens` causes empty responses when thinking consumes the cap.
