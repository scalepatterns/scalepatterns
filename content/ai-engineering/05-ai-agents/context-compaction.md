---
slug: context-compaction
number: 210
title: Context Compaction
track: ai-agents
summary: >-
  Summarizing or pruning older tool outputs and turns to preserve working
  context.
prerequisites:
  - context-engineering
  - context-window-management
related:
  - token-budgets
  - short-term-memory
  - memory-consolidation
quiz:
  beginner:
    - question: What is context compaction in an AI agent?
      options:
        - Increasing the model's temperature to 2.0
        - Deleting the user's database table after every turn
        - >-
          Shrinking older conversation turns or bulky tool outputs into concise
          summaries or pruned placeholders so the agent stays within token
          limits
        - Converting text prompts into MP3 audio
      answer: 2
      explanation: >-
        Compaction keeps the active context window lean by replacing verbose
        historical turns and raw tool payloads with compact summaries while
        preserving recent turns verbatim.
    - question: >-
        What happens if you drop old messages without summarizing key facts or
        tool outcomes?
      options:
        - The context window expands to infinity
        - The model automatically downloads the deleted messages from DNS
        - Token cost becomes negative
        - >-
          The agent forgets constraints or earlier discoveries and may repeat
          tool calls it already ran
      answer: 3
      explanation: >-
        Naive sliding-window truncation erases earlier decisions and user
        constraints. Summarizing before pruning retains essential state.
    - question: >-
        Which part of an agent's history is usually the biggest and safest
        candidate for early compaction?
      options:
        - >-
          Large raw tool outputs (like search results or file dumps) from
          earlier completed steps
        - The current user's latest question
        - The system prompt's core safety rules
        - The active tool schemas needed for the next step
      answer: 0
      explanation: >-
        Old tool outputs often make up 70–90% of agent tokens even after the
        model has already extracted the needed fact from them.
  intermediate:
    - question: >-
        Why should compaction preserve `tool_call` and `tool` result pairs as
        atomic units when pruning message history?
      options:
        - Python lists cannot slice odd-numbered indices
        - >-
          Leaving an orphaned `tool` message without its preceding `assistant`
          `tool_calls` message (or vice versa) causes provider API 400
          validation errors
        - Provider APIs charge 10x more for even message counts
        - Orphaned messages automatically trigger fine-tuning
      answer: 1
      explanation: >-
        Chat completion APIs enforce strict pairing between assistant
        `tool_calls` and `tool` responses. Pruning must remove or summarize the
        entire tool-turn group together.
    - question: >-
        When running an LLM-based rolling summary to compact older turns, what
        is the main risk across multiple compaction cycles?
      options:
        - Summarization disables streaming on all future turns
        - Summaries always use more tokens than the original raw HTML
        - >-
          Cumulative "telephone game" drift where exact IDs, numbers, or
          constraints are gradually softened or lost
        - KV caches automatically persist across different providers
      answer: 2
      explanation: >-
        Re-summarizing a summary repeatedly can erode exact details like
        `order_id` or file paths. Keeping structured key-value state (e.g.,
        pinned facts/IDs) alongside prose summaries prevents drift.
    - question: >-
        Why do many production agents trigger compaction proactively at ~70–80%
        of the token budget instead of waiting for a hard context-overflow
        error?
      options:
        - Proactive compaction eliminates the need for checkpoints
        - Models cannot generate text above 80% context usage
        - Tokenizers stop working at 85% capacity
        - >-
          Proactive compaction leaves headroom for the compaction call itself,
          upcoming tool outputs, and model output tokens
      answer: 3
      explanation: >-
        Waiting until 100% full risks failing mid-turn when a tool returns a
        large payload. A 70–80% watermark ensures smooth compaction without
        crashing.
scenario:
  prompt: >
    Your coding agent runs multi-step debugging sessions that frequently reach
    25+ turns.

    Recently, sessions hit the model's context limit mid-task, or the team's
    naive `messages[-10:]` slicer accidentally cut between an assistant
    `tool_calls` message and its `tool` response, causing HTTP 400 errors from
    the LLM API.


    Design a safe context compaction strategy for this agent.
  hints:
    - >-
      Compact at a proactive token watermark, preserve tool-call/result pairs
      atomically, and keep exact identifiers pinned.
  answer: >
    1. **Proactive watermark:** Trigger compaction when estimated context
    reaches ~75% of the target budget (e.g., 24k of 32k working budget) rather
    than waiting for overflow.

    2. **Two-tier compaction:**
       - *Cheap deterministic pass first:* Replace old, already-consumed `tool` outputs (older than the last 2–3 turns) with short stubs like `"[Compacted: read_file(app.py) returned 320 lines; key findings in summary]"`.
       - *Structured rolling summary:* Summarize older turns into a structured block preserving exact file paths, error codes, decisions, and pending tasks, while keeping the most recent 4–6 turns verbatim.
    3. **Atomic turn grouping:** Always slice/compact along complete
    user-assistant-tool turn boundaries so `tool_calls` and their `tool`
    responses are never orphaned.
---

## Beginner

**Context compaction** is the process of shrinking an agent's growing conversation history before it overflows the model's context window or becomes too slow and expensive. Instead of keeping every word and every raw tool output forever, compaction trims or summarizes older turns while keeping the most recent messages and critical facts intact.

**Analogy:** When taking notes during a long meeting, you do not keep a verbatim transcript of every side conversation on your desk. Every 30 minutes, you write a clean 5-bullet summary of decisions made so far and clear away the scratch paper so you have room to keep working.

```mermaid
flowchart TD
  Check{"Tokens > 75% budget?"} -- "No" --> Call["Call LLM normally"]
  Check -- "Yes" --> Stub["1. Stub out old raw tool outputs"]
  Stub --> Group["2. Group older turns atomically"]
  Group --> Sum["3. Summarize older turns + pin exact IDs"]
  Sum --> Keep["4. Keep recent turns verbatim"]
  Keep --> Call
```

### When to use context compaction
- **Long multi-turn or coding agents:** Sessions with 10–50+ steps where tool outputs (files, search results, logs) pile up rapidly.
- **Cost & latency control:** Keeping working context under ~16k–32k tokens even on 128k+ models often improves focus and lowers spend.

### When compaction is unnecessary
- **Short 1–3 turn Q&A:** Requests that finish well below the token budget do not need summarization overhead.

## Intermediate

Effective compaction balances **token savings** against **information fidelity**. Aggressive truncation saves tokens but causes the agent to forget constraints or re-run completed tools; over-eager LLM summarization adds latency and can blur exact identifiers.

### Trade-offs and failure modes
- **Tool-output stubbing vs. full LLM summarization:** Replacing old `tool` payloads with short stubs (`"[Compacted: search returned 12 results; top match ORD-99]"`) is deterministic, instant, and costs zero LLM tokens. Full LLM summarization captures nuance across prose turns but adds a 1–3 second pause when triggered.
- **Orphaned `tool_call_id` errors:** Slicing `messages[-N:]` blindly can split an assistant `tool_calls` message from its matching `tool` responses, causing immediate `400 Bad Request` API errors. Always group turns atomically before slicing.
- **Lossy detail drift:** Repeatedly summarizing summaries blurs exact numbers, file paths, and UUIDs. Store exact pinned facts (IDs, active plan, user constraints) in a structured state block separate from prose summaries.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Compaction watermark | `70%–80%` of working budget | Triggers compaction before hitting hard context limits |
| Verbatim recent window | Last `3–6` turns | Preserves immediate reasoning and exact recent tool outputs |
| Old tool-output retention | Keep last `1–3` tool turns | Reclaims 60–80% of tokens from stale search/file dumps |
| Summary max length | `300–800` tokens | Keeps compacted history crisp and scannable |

### Common mistakes
- **Compacting at 100% capacity:** Leaves no room for the summarization prompt or next tool output.
- **Slicing raw message arrays by index:** Breaks assistant/tool pairing and drops the system prompt if not pinned separately.
- **Overwriting original audit logs:** Compact only the *model input view*; keep the full uncompacted transcript in your database for debugging and evals.
