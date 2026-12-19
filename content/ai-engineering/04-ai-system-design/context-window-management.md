---
slug: context-window-management
number: 177
title: Context Window Management
track: ai-system-design
summary: >-
  Sliding windows, summarization, and priority truncation when conversations
  exceed model limits.
prerequisites:
  - context-windows
  - token-budgets
related:
  - context-compaction
  - conversation-history-search
  - prefix-caching
quiz:
  beginner:
    - question: >-
        What is the simplest strategy for keeping a long chat within a model's
        context window?
      options:
        - >-
          Sliding window truncation that keeps the system prompt and the most
          recent N turns
        - Deleting the system prompt after turn 3
        - Converting the entire chat history into an image
        - Asking the user to start a new account every 5 messages
      answer: 0
      explanation: >-
        A sliding window preserves the system instructions and the most recent
        messages while dropping the oldest turns once the budget fills.
    - question: >-
        What is the main drawback of plain sliding-window truncation in a long
        conversation?
      options:
        - It increases GPU VRAM usage to infinity
        - >-
          Important facts or decisions mentioned early in the conversation are
          permanently forgotten
        - It disables streaming responses
        - It doubles the token price of the system prompt
      answer: 1
      explanation: >-
        Once early turns fall out of the sliding window, the model loses all
        visibility into constraints or preferences stated at the start of the
        session.
    - question: How does rolling summarization improve on a plain sliding window?
      options:
        - It guarantees zero latency on every turn
        - It removes the need for a system prompt
        - >-
          It compresses older turns into a short summary while keeping recent
          turns verbatim
        - It turns off autoregressive decoding
      answer: 2
      explanation: >-
        Rolling summarization condenses aged-out turns into a compact summary
        block so key facts survive without paying the full token cost of raw
        transcripts.
  intermediate:
    - question: >-
        Why does mutating a rolling summary on every single turn hurt
        prefix-cache hit rates?
      options:
        - Prefix caches reject prompts shorter than 100 tokens
        - Prefix caches only work when temperature is 0
        - Summarization deletes the vector database index
        - >-
          Changing early tokens in the prompt invalidates the cached KV prefix
          for all subsequent turns
      answer: 3
      explanation: >-
        Prefix caching requires an exact byte/token match from the start of the
        prompt; rewriting an early summary block on every turn busts the cache,
        so compaction should happen in periodic batches rather than every turn.
    - question: >-
        In an agent workflow, what is the highest-leverage target for context
        compaction before summarizing user messages?
      options:
        - >-
          Verbose raw tool outputs (such as large JSON blobs, logs, or web page
          dumps) from completed steps
        - The tool schema definitions
        - The user's final question
        - The model's stop sequences
      answer: 0
      explanation: >-
        Completed tool outputs often account for 70–90% of agent context bloat;
        pruning or replacing old tool payloads with compact summaries preserves
        reasoning continuity at a fraction of the tokens.
    - question: >-
        What is the "lost in the middle" risk when managing large context
        windows?
      options:
        - The middle 50% of tokens are never billed
        - >-
          Models often recall information at the start and end of a long prompt
          better than details buried in the middle
        - Network packets drop the middle of HTTP requests
        - Models refuse to read prompts with an odd number of tokens
      answer: 1
      explanation: >-
        Even when a model supports 128k+ tokens, placing critical facts in the
        middle of noisy history reduces recall, making active curation better
        than stuffing everything in.
scenario:
  prompt: |
    Your coding assistant supports long debugging sessions (30+ turns plus
    compiler logs and file reads). Users report two issues:
    1. After 15 turns, the assistant forgets the original architectural goal
       stated in turn 1.
    2. Even with a 128k-token model, latency and cost per turn keep climbing
       until turn 25, when the session hits context limits.
    Design a context window management strategy that preserves early goals,
    controls cost, and keeps prefix caching effective.
  hints:
    - >-
      Separate pinned/essential context from evictable history and bulky tool
      outputs.
    - >-
      Trigger compaction at high-water marks (e.g., 70% budget) rather than
      mutating the prefix every turn.
  answer: >
    1. **Pin essential state:** Keep the system prompt, tool definitions, and a
    pinned "session goal / working spec" block at the top so turn-1 requirements
    never scroll out.

    2. **Prune bulky tool outputs first:** Replace raw file dumps or stack
    traces older than 2–3 turns with short references or 1-line summaries (e.g.,
    "Read auth.py:40-120 — found missing await").

    3. **Periodic rolling compaction (high/low watermarks):** Only trigger
    conversation summarization when history reaches ~70% of the budget,
    compacting down to ~40%. Between compactions, append new turns at the end so
    the prompt prefix stays stable and prefix caching hits across turns.

    4. **On-demand retrieval:** Store full raw turns and tool logs in session
    storage so the assistant can search or re-fetch an older snippet if needed,
    instead of keeping all 30 turns in active context.
---

## Beginner

**Context window management** is the set of techniques—sliding windows, rolling summarization, priority truncation, and off-context retrieval—used to keep a growing conversation or agent session within a model's token limit without losing critical information.

**Analogy:** A chef working on a small prep counter does not leave every empty bowl and peel from the last three hours piled up. They keep the recipe card pinned up front, keep active ingredients within reach, and clear old scraps into a bin while jotting down what has already been prepped.

```mermaid
flowchart TD
  Turn["New turn arrives"] --> Check{"Total tokens > threshold?"}
  Check -- "No" --> Append["Append turn to active history"]
  Check -- "Yes" --> Prune["Prune old tool outputs"]
  Prune --> StillOver{"Still over budget?"}
  StillOver -- "Yes" --> Summarize["Summarize oldest turns into pinned summary"]
  StillOver -- "No" --> Send["Send to LLM"]
  Summarize --> Send
  Append --> Send
```

### When to use context window management
- **Multi-turn chat and support:** Conversations that routinely exceed 10–15 turns.
- **Long-running agents:** Coding, research, or troubleshooting loops that accumulate large tool outputs across steps.

### When not to use it
- **Stateless single-turn APIs:** Requests with no conversation history only need a static token budget.

## Intermediate

Even when a model advertises a 128k or 1M token context window, stuffing every past turn and tool output into the prompt degrades **cost**, **TTFT**, and **attention accuracy** ("lost in the middle"). Effective management balances information retention against token growth and cache friendliness.

### Trade-offs and failure modes
- **Sliding window vs. summarization:** Sliding windows are zero-cost and deterministic, but permanently lose early constraints. Summarization retains gist, but costs extra tokens/latency and can introduce summary drift (subtle errors compounding across repeated re-summarizations).
- **Prefix-cache invalidation:** Rewriting a summary block at the top of the prompt on every turn invalidates KV prefix caches. Using **high/low watermarks** (compact only when context hits 70%, shrinking to 40%) preserves prefix cache hits between compactions.
- **Tool-output bloat:** In agentic apps, a single `cat` or `SELECT *` output can consume 10x more tokens than all user messages combined; pruning old tool results yields the biggest savings.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Recent verbatim window | `4–10 turns` | Keeps immediate conversational tone and exact details intact |
| Compaction high-water mark | `65%–80%` of budget | Triggers summarization before hard overflow |
| Compaction target (low-water) | `35%–50%` of budget | Leaves headroom so prefix cache stays valid for several turns |
| Tool-output retention | `1–3 turns` | Drops bulky raw logs once the agent has acted on them |

### Common mistakes
- **Summarizing on every turn:** Wastes tokens, adds latency, and destroys prefix caching.
- **Letting summaries summarize summaries endlessly:** Repeated lossy compression blurs exact IDs, file paths, and numbers; extract structured facts or keep a pinned spec.
- **Truncating mid-tool-call pair:** Dropping an `assistant` tool-call message while leaving its `tool` result message (or vice versa) causes provider API 400 schema errors.
