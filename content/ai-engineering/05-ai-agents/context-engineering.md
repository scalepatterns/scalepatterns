---
slug: context-engineering
number: 209
title: Context Engineering
track: ai-agents
summary: >-
  Curating the exact instructions, tools, memory, and retrieved facts sent to
  each model turn.
prerequisites:
  - system-prompts
  - context-windows
related:
  - context-compaction
  - cache-friendly-prompt-order
  - token-budgets
quiz:
  beginner:
    - question: What is "context engineering" in AI agent systems?
      options:
        - >-
          Designing the dynamic pipeline that selects, formats, and budgets
          everything placed in the model's context window on each turn
        - Re-training the base model's weights every morning
        - Compressing PNG images on a CDN
        - Writing CSS stylesheets for a chat widget
      answer: 0
      explanation: >-
        Prompt engineering crafts static instructions; context engineering
        manages the whole dynamic assembly—system rules, tool schemas, retrieved
        RAG chunks, memories, and recent turns—within token and latency budgets.
    - question: >-
        Why shouldn't you simply stuff every available document and past message
        into a 128k-token context window?
      options:
        - Models refuse any prompt longer than 500 tokens
        - >-
          Irrelevant or contradictory context distracts attention ("context
          rot"), increases latency/cost, and can miss key details in the middle
        - Larger prompts disable JSON parsing
        - Extra tokens are always free of charge
      answer: 1
      explanation: >-
        Even when a context window technically fits 100k+ tokens, stuffing noisy
        history and unused docs degrades reasoning accuracy and spikes TTFT and
        spend.
    - question: >-
        Why should static system instructions and tool definitions be placed at
        the very start of the prompt?
      options:
        - To prevent the user from seeing any response
        - Because JSON parsers only read the first line
        - >-
          So LLM providers can reuse KV/prefix cache across turns and users,
          cutting cost and TTFT
        - Because models ignore text placed after user messages
      answer: 2
      explanation: >-
        Prefix/prompt caching reuses attention states for identical leading
        tokens. Placing dynamic timestamps or user memories at the start busts
        the prefix cache on every request.
  intermediate:
    - question: >-
        An agent performs 10 tool calls in a single task, each returning 3,000
        tokens of raw JSON. How does context engineering prevent quality
        degradation on step 11?
      options:
        - Disable `tool_call_id` matching
        - Increase the model's temperature to 1.8
        - Duplicate the system prompt after every tool call
        - >-
          Project only needed fields from tool outputs, compact older turns, or
          offload large artifacts to scratchpad files/URIs
      answer: 3
      explanation: >-
        Unbounded tool observations quickly drown out instructions and user
        goals. Filtering, summarizing, or referencing large outputs by ID keeps
        working context sharp.
    - question: >-
        Where should untrusted external text (retrieved web pages, user emails,
        or RAG snippets) sit in the context structure?
      options:
        - >-
          Clearly delimited in user/tool messages after system
          instructions—never interpolated into the trusted system prompt
        - Inside the system prompt before security rules
        - Replaced with random base64 strings
        - Omitted from the prompt completely
      answer: 0
      explanation: >-
        Separating trusted system policy from clearly delimited untrusted data
        reduces prompt-injection risk and preserves cacheable system prefixes.
    - question: >-
        Which allocation strategy best prevents one noisy section (e.g., long
        chat history) from pushing out retrieved RAG facts or tool definitions?
      options:
        - Concatenating all strings and slicing from the front
        - >-
          Explicit per-slot token budgets (e.g., system/tools, memory, RAG,
          recent turns, output reserve)
        - Removing the system prompt whenever history grows
        - Setting `max_tokens=50`
      answer: 1
      explanation: >-
        Per-slot token budgeting guarantees reserved space for critical
        instructions, retrieved evidence, and model output while trimming lower-
        priority history first.
scenario:
  prompt: >
    Your coding/support agent's accuracy drops sharply after turn 6 of a
    conversation, and TTFT has climbed from 600 ms to 4.2 seconds.

    Inspecting the assembled prompt on turn 7 reveals:

    - The current UTC timestamp (`2026-12-01T18:45:12Z`) is injected at line 1
    of the system prompt.

    - All 22 tool schemas are always included.

    - Full 8 KB raw API responses from turns 2–6 remain verbatim in `messages`.

    - 15 retrieved knowledge-base chunks are appended without deduplication.


    List the context engineering changes you would make to restore accuracy and
    cut TTFT.
  hints:
    - >-
      Look at prefix caching order, tool scoping, tool-output projection, and
      retrieval budgets.
  answer: >
    1. **Fix prefix-cache order:** Move the dynamic timestamp and per-user
    memory out of the static system prompt into a late system/developer/context
    block so the static system rules + tool schemas form a stable, cacheable
    prefix.

    2. **Scope tools & RAG:** Load only the 5–8 tools relevant to the active
    route, and rerank/deduplicate RAG down to the top 3–5 chunks within a strict
    token cap.

    3. **Compact older tool outputs:** Project API responses to essential fields
    at capture time, and summarize or replace stale raw JSON from earlier turns
    with concise state notes.

    4. **Enforce per-slot token budgets:** Reserve explicit budgets for
    system/tools, retrieved evidence, recent turns, and output tokens so history
    never crowds out current evidence.
---

## Beginner

**Context engineering** is the practice of deciding *exactly* what information enters an LLM's context window on every turn—system instructions, tool schemas, retrieved documents, user memories, and conversation history—and in what order and format. If prompt engineering is writing clear instructions, context engineering is building the runtime system that assembles the right working memory at the right moment.

**Analogy:** A surgeon does not dump the entire hospital supply closet onto the operating table. Before each procedure, a surgical nurse lays out only the exact tools, patient chart notes, and scans needed right now, in a predictable order.

```mermaid
flowchart TD
  Sys["1. Static System Rules (cached prefix)"] --> Tools["2. Scoped Tool Schemas"]
  Tools --> Mem["3. Retrieved User Memories"]
  Mem --> RAG["4. Top-k Grounded Docs"]
  RAG --> Hist["5. Compacted History + Current Turn"]
  Hist --> LLM["LLM Call (within Token Budget)"]
```

### When context engineering matters most
- **Multi-turn agents with tools:** Tool outputs accumulate fast and will crowd out instructions if left unmanaged.
- **RAG + memory systems:** Balancing retrieved docs, long-term memory, and recent chat turns requires explicit slot budgets.

### When simple prompting is enough
- **Single-shot stateless tasks:** Classifying a short string or translating one paragraph has no dynamic state to assemble.

## Intermediate

Models perform best when their working context is **high-signal, non-contradictory, and ordered for prefix caching**. Every unnecessary token increases cost, slows Time to First Token (TTFT), and dilutes attention over relevant facts.

### Trade-offs and failure modes
- **Completeness vs. signal-to-noise:** Including 20 marginally relevant RAG chunks or full raw API payloads feels safe, but often buries the single key fact ("lost in the middle") and triggers conflicting interpretations.
- **Prefix cache friendliness vs. freshness:** Putting dynamic timestamps, session IDs, or user memories at the top of the prompt invalidates KV prefix caches on every request. Keep static instructions and tool schemas first, and append dynamic context later.
- **Stale vs. compacted state:** Keeping verbatim tool outputs from 10 turns ago wastes tokens; yet aggressively deleting them without keeping a structured summary causes the agent to re-run the same tools.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Static prefix order | System + tools first | Maximizes provider prefix/KV cache hits |
| RAG / memory slot cap | `1,000–4,000` tokens | Prevents retrieved text from starving conversation turns |
| Output token reserve | `1,000–4,000` tokens | Ensures room for reasoning and final response |
| Active tool count | `3–10` tools | Keeps selection crisp and schema token cost low |

### Common mistakes
- **Putting `datetime.now()` at line 1 of the system prompt:** Breaks prefix caching across all users and turns.
- **Interpolating untrusted user/web text into system prompts:** Weakens instruction hierarchy and invites prompt injection.
- **Truncating from the front blindly:** Slicing off the oldest tokens without preserving the system prompt or key task state breaks agent continuity.

## Worked Example

A deterministic `ContextAssembler` in Python that enforces per-slot token budgets and keeps the static prefix cache-friendly.

```python
def assemble_context(
    static_system: str,
    tools_budget_tokens: int,
    memories: list[str],
    rag_chunks: list[str],
    history: list[dict],
    max_input_tokens: int = 16_000,
) -> list[dict]:
    # 1. Static prefix (cacheable across requests)
    messages = [{"role": "system", "content": static_system}]
    used = estimate_tokens(static_system) + tools_budget_tokens

    # 2. Dynamic context block (placed AFTER static prefix to preserve KV cache hits)
    dynamic_parts = []
    if memories:
        mem_block = trim_lines_to_budget(memories, budget_tokens=800)
        dynamic_parts.append(f"<user_memory>\n{mem_block}\n</user_memory>")
    if rag_chunks:
        rag_block = trim_lines_to_budget(rag_chunks, budget_tokens=2_500)
        dynamic_parts.append(f"<retrieved_docs>\n{rag_block}\n</retrieved_docs>")

    if dynamic_parts:
        ctx_msg = "\n\n".join(dynamic_parts)
        used += estimate_tokens(ctx_msg)
        messages.append({"role": "user", "content": f"Reference context:\n{ctx_msg}"})

    # 3. Fill remaining budget with newest history turns first
    remaining = max(500, max_input_tokens - used)
    selected_history = take_recent_turns_within_budget(history, remaining)
    messages.extend(selected_history)
    return messages
```
