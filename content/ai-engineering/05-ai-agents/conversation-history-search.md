---
slug: conversation-history-search
number: 233
title: Conversation History Search
track: ai-agents
summary: >-
  Indexing past chat turns for on-demand lookup without stuffing full
  transcripts into context.
prerequisites:
  - short-term-memory
  - hybrid-search
related:
  - context-compaction
  - long-term-memory
  - memory-retrieval
quiz:
  beginner:
    - question: What problem does conversation history search solve?
      options:
        - It replaces the LLM with a keyword regex
        - It permanently deletes all user messages after 1 turn
        - >-
          It lets an agent look up specific past messages on demand without
          loading thousands of old turns into every prompt
        - It removes the need for user authentication
      answer: 2
      explanation: >-
        Instead of paying for 100k tokens of old chat history on every turn, the
        agent keeps only recent turns in working context and searches older
        transcripts when needed.
    - question: >-
        How does conversation history search differ from extracted long-term
        memory?
      options:
        - There is no difference
        - History search can only search images
        - Long-term memory cannot be queried
        - >-
          History search indexes raw past messages/turns for verbatim recall,
          while long-term memory stores distilled facts and preferences
      answer: 3
      explanation: >-
        Distilled memory might record "User works on billing-api," whereas
        history search can retrieve the exact error stack trace or code snippet
        discussed three weeks ago.
    - question: >-
        What metadata filter is mandatory on every conversation history search
        query?
      options:
        - >-
          Authenticated `user_id` (and `tenant_id`) so users never see another
          user's messages
        - Browser font size
        - Model temperature
        - Tokenization speed
      answer: 0
      explanation: >-
        Strict tenant and user isolation at query time prevents catastrophic
        cross-user data leakage.
  intermediate:
    - question: >-
        Why is hybrid search (BM25 + dense vectors) particularly effective for
        searching past conversations?
      options:
        - Because BM25 only works on images
        - >-
          Users often search for exact error codes, filenames, or UUIDs (where
          BM25 excels) as well as paraphrased topics (where dense embeddings
          excel)
        - Hybrid search eliminates the need for a database
        - Dense vectors cannot be filtered by `user_id`
      answer: 1
      explanation: >-
        Chat transcripts mix conceptual discussions with exact identifiers like
        `ERR_CONN_RESET` or `PR #412`, making hybrid retrieval much more
        reliable than vectors alone.
    - question: >-
        Why should conversation history search return a small window of
        surrounding turns rather than a single isolated message?
      options:
        - To maximize token spend
        - Databases cannot return single rows
        - >-
          Single messages often lack the question or answer that gives them
          meaning
        - To disable prompt caching
      answer: 2
      explanation: >-
        A matching assistant reply ("Yes, use 5432") makes no sense without the
        preceding user question ("Which port for staging Postgres?"). Returning
        the surrounding turn pair/window preserves meaning.
    - question: >-
        When should conversation history search be exposed as an agent tool vs.
        run automatically on every turn?
      options:
        - Always run it synchronously even for "hello"
        - Only run it after the session ends
        - Never expose it as a tool
        - >-
          Expose it as an on-demand tool (`search_past_chats`) when the user
          references prior discussions, avoiding extra latency on normal turns
      answer: 3
      explanation: >-
        Most turns only need recent context plus a small set of core memories.
        On-demand tool lookup avoids adding retrieval latency and noisy old
        snippets to every turn.
scenario:
  prompt: |
    Your coding assistant has users with 6 months of chat threads. Users
    frequently ask things like "Remember that regex or SQL query we wrote last
    month for deduplicating events?" Currently you only keep the last 10 turns
    in context and store 20 distilled profile facts, so the agent cannot find
    specific past snippets.

    Design a conversation history search capability that solves this without
    bloating normal turns or leaking data across users.
  hints:
    - >-
      Index turns as searchable chunks (user + assistant turn pairs) with strict
      `user_id` filtering.
    - Expose a bounded tool with date/keyword/semantic filters.
  answer: >
    1. **Index turn pairs:** Store each `(user_msg, assistant_msg)` turn pair
       (or small sliding window) in Postgres with `pgvector` + full-text
       `tsvector` (BM25/FTS), tagged with `user_id`, `session_id`, and
       `created_at`.
    2. **On-demand tool (`search_chat_history`):** Give the agent a tool
       accepting `query`, optional `days_back`, and `limit` (capped at `<= 5`).
    3. **Hybrid retrieval + strict ACL:** Enforce `WHERE user_id =
    :session_user_id`
       as a mandatory pre-filter, combine lexical FTS and vector similarity, and
       return concise snippets with `[YYYY-MM-DD]` timestamps and `session_id`
       links.
    4. **Zero overhead on normal turns:** Normal turns only load the last 10
       messages + core profile memories; history search runs only when the
       agent needs past specifics.
---

## Beginner

**Conversation history search** indexes past chat messages so an agent can search and retrieve specific old discussions on demand—without stuffing entire months of transcripts into every prompt.

**Analogy:** You do not carry every notebook you ever filled to every meeting. You bring today's notebook, and when someone asks "What did we decide about the database port last month?", you search your archived notebooks by keyword or date and flip to that exact page.

```mermaid
flowchart TD
  Turn["User: 'Find that SQL query from last month'"] --> Agent["Agent decides history lookup is needed"]
  Agent --> Tool["Call search_chat_history(query, days_back=45)"]
  Tool --> Filter["Pre-filter: user_id = current_user"]
  Filter --> Hybrid["Hybrid search: Keyword FTS + Vector"]
  Hybrid --> Window["Return top-3 turn pairs with dates"]
  Window --> Agent
```

### When to use conversation history search
- **Verbatim recall:** Recovering exact code snippets, error messages, decisions, or URLs discussed weeks ago that distilled profile memories would omit.
- **Long-running workspaces:** Multi-month assistants where keeping full transcripts in context is impossible or too expensive.

### When not to use conversation history search
- **User preferences and rules:** Use `long-term-memory` / `explicit-memory` for standing preferences ("Always use pytest"), rather than forcing the agent to search old chats every turn.

## Intermediate

Conversation history search complements distilled long-term memory: **distilled memory** gives high-level facts upfront, while **history search** provides deep, on-demand episodic recall.

### Trade-offs and failure modes
- **Isolated single-message hits:** Indexing individual messages often returns fragments like "Yes, that worked!" without the question or code block above it. Index **turn pairs** (user prompt + assistant reply) or include `+-1` adjacent turns on retrieval.
- **Cross-user data leakage:** Never rely on post-filtering after vector search; enforce `user_id` / `tenant_id` in the database `WHERE` clause or vector namespace (`access-control-in-rag`).
- **Stale advice resurfacing:** A buggy snippet from 4 months ago might match a query better than today's fixed code. Include timestamps in every returned result and support optional date filters (`days_back`).
- **Tool-result bloat:** Returning 10 full 2,000-token turns can blow up the active context window. Cap `limit` and truncate long code blocks or summarize snippets.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Index unit | `1–2` turn pairs | Preserves question + answer context |
| `top_k` results | `3–5` matches | Keeps retrieved history compact |
| Per-match char cap | `1,000–2,000` chars | Prevents one huge old paste from flooding context |
| Search mode | Hybrid (FTS + vector) | Catches both exact error codes and paraphrased topics |

### Common mistakes
- **Running history search unconditionally on every turn:** Adds latency and noisy false-positive matches to simple greetings or self-contained questions.
- **Forgetting to exclude the *current* session:** Filter out `session_id = current_session_id` (or recent turns already in context) so the agent does not retrieve messages it already sees.

## Worked Example

This PostgreSQL + `pgvector` query implements user-isolated hybrid search over indexed turn pairs, excluding the active session and formatting results with timestamps.

```sql
-- Indexed turn pairs table: chat_turns(id, user_id, session_id, turn_text, embedding, tsv, created_at)
WITH candidates AS (
  SELECT
    id,
    created_at,
    LEFT(turn_text, 1200) AS snippet,
    1 - (embedding <=> :query_vec) AS vec_score,
    ts_rank_cd(tsv, plainto_tsquery('english', :query_text)) AS lex_score
  FROM chat_turns
  WHERE user_id = :session_user_id
    AND session_id <> :current_session_id
    AND created_at >= NOW() - (:days_back || ' days')::interval
)
SELECT
  id,
  created_at,
  snippet,
  (0.65 * vec_score + 0.35 * LEAST(lex_score, 1.0)) AS score
FROM candidates
ORDER BY score DESC
LIMIT 4;
```
