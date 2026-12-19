---
slug: memory-retrieval
number: 215
title: Memory Retrieval
track: ai-agents
summary: 'Fetching relevant memories using recency, importance, and semantic similarity.'
prerequisites:
  - long-term-memory
  - vector-databases
related:
  - time-aware-memory
  - context-engineering
  - hybrid-search
quiz:
  beginner:
    - question: >-
        Why shouldn't an agent retrieve long-term memories by semantic
        similarity alone?
      options:
        - >-
          A very old or trivial memory might match a keyword while a recent,
          critical preference ranks lower unless recency and importance are also
          weighted
        - 'Cosine similarity only works on numbers, not text'
        - Vector databases cannot store timestamps
        - Semantic similarity always returns 0 results
      answer: 0
      explanation: >-
        Combining semantic relevance with recency (time decay) and importance
        ensures fresh, high-priority memories beat stale or trivial matches.
    - question: What is a "similarity threshold" in memory retrieval?
      options:
        - The maximum number of users allowed in PostgreSQL
        - >-
          A minimum relevance score below which retrieved memories are discarded
          instead of injected into the prompt
        - The model's temperature parameter
        - The length of the user's password
      answer: 1
      explanation: >-
        If a user asks `"What is 2 + 2?"`, top-k vector search without a
        threshold will still return the `k` closest unrelated memories, adding
        irrelevant noise to the prompt.
    - question: Which metadata filter is mandatory on every memory retrieval query?
      options:
        - Filtering by browser user-agent
        - Sorting alphabetically by first name
        - >-
          `user_id` (and `tenant_id` in multi-tenant apps) plus `is_active =
          true`
        - Filtering by GPU model name
      answer: 2
      explanation: >-
        Strict pre-filtering by tenant, user, and active status prevents
        cross-user data leaks and excludes superseded/expired memories.
  intermediate:
    - question: >-
        In a composite memory-ranking formula `score = w_rel * relevance + w_rec
        * recency + w_imp * importance`, why is exponential decay commonly used
        for `recency`?
      options:
        - Exponential decay disables cosine similarity
        - Exponential decay makes SQL indexes 100x smaller
        - Linear decay cannot be computed in Python
        - >-
          Exponential decay (`exp(-lambda * age_hours)`) smoothly down-weights
          older memories without abruptly dropping them to zero
      answer: 3
      explanation: >-
        Smooth exponential decay favors recent context while still allowing a
        very relevant or high-importance older memory to surface when strongly
        matched.
    - question: >-
        How can an agent retrieve exact identifiers (like project codenames or
        error codes) from memory when dense embeddings miss exact matches?
      options:
        - >-
          Use hybrid retrieval (BM25/full-text + dense vector search with
          Reciprocal Rank Fusion) before applying recency/importance rescoring
        - Increase the embedding model's temperature
        - Store memories as PNG screenshots
        - Remove all punctuation from user queries
      answer: 0
      explanation: >-
        Dense embeddings can blur rare acronyms or project IDs (`PROJ-409`).
        Hybrid lexical + vector retrieval catches exact terms and semantic
        meaning together.
    - question: >-
        Why do many systems split memory retrieval into "always-pinned core
        profile" plus "top-k dynamic recall"?
      options:
        - Dynamic recall cannot return strings shorter than 50 words
        - >-
          Core constraints (like language or allergies) are always present
          reliably, while situational memories are fetched only when relevant to
          the current query
        - Pinned profiles are free of token cost
        - Splitting disables database transactions
      answer: 1
      explanation: >-
        Critical standing rules should not depend on embedding similarity to the
        current message; pinning a tiny core profile (< 200 tokens) and
        dynamically retrieving `3–5` situational memories gives the best of
        both.
scenario:
  prompt: >
    Your assistant retrieves the top 8 memories via pure cosine similarity on
    every user message.

    Users notice two frustrating behaviors:

    1. When they say `"Hello!"` or ask a generic math question, the agent still
    receives 8 unrelated memories (like their dog's name and a 4-month-old bug),
    occasionally weaving them awkwardly into replies.

    2. When they mention `"deployment"`, an outdated note from 8 months ago
    outranks a critical deployment rule they set yesterday.


    Redesign the memory retrieval and ranking step to fix both issues.
  hints:
    - >-
      Add a minimum relevance threshold (or skip retrieval on trivial turns) and
      combine relevance with recency/importance rescoring.
  answer: >
    1. **Minimum relevance gate & intent skip:** Skip memory retrieval on
    trivial greetings, and apply a minimum similarity threshold (e.g., cosine
    similarity `>= 0.65`) so unrelated memories are dropped rather than forced
    into top-k.

    2. **Composite rescoring (relevance + recency + importance):** Fetch top
    `20` active candidates filtered by `(tenant_id, user_id, is_active = true)`,
    then rerank using weighted semantic similarity, exponential time decay
    (`recency`), and explicit/extracted `importance` (keeping top `3–5`).

    3. **Pinned standing rules:** Store high-importance standing
    preferences/rules in a tiny pinned block (or give them an `importance`
    boost) so critical rules set yesterday are never outranked by stale trivia.
---

## Beginner

**Memory retrieval** is how an AI agent searches its long-term memory store at the start of a turn—or via an explicit tool call—to pull in only the few memories that actually help with the user's current request. Good retrieval balances **relevance** (matches what we are talking about), **recency** (happened recently), and **importance** (a critical rule vs. casual trivia).

**Analogy:** When a friend asks you `"Where should we eat tonight?"`, you do not recite every fact you know about them since high school. Your brain quickly surfaces the most relevant and recent facts: *"They went vegetarian last month"* and *"They live near downtown."*

```mermaid
flowchart TD
  Q["User Query"] --> Filter["Pre-filter: tenant_id, user_id, is_active=true"]
  Filter --> Search["Fetch top-N candidates (hybrid / vector)"]
  Search --> Threshold{"Relevance >= min_score?"}
  Threshold -- "No" --> Empty["Return [] (avoid noise)"]
  Threshold -- "Yes" --> Rank["Rescore: relevance + recency + importance"]
  Rank --> TopK["Inject top 3-5 memories into context"]
```

### When to retrieve automatically vs. via tool call
- **Automatic pre-turn retrieval:** Great for personal preferences and standing context that should shape the very first response without an extra tool round-trip.
- **On-demand memory tool (`search_memory`):** Better when deep historical lookup is only needed occasionally, keeping normal turns fast and clean.

### When to skip retrieval
- **Trivial turns:** Greetings (`"hi"`, `"thanks"`) or pure calculations do not benefit from memory injection.

## Intermediate

Naive `ORDER BY embedding <=> query LIMIT 5` retrieval suffers from two classic production bugs: **forced-k noise** (returning 5 unrelated memories when nothing matches) and **temporal blindness** (an 8-month-old note outranking yesterday's preference).

### Trade-offs and failure modes
- **Top-k size vs. precision:** Retrieving 10–15 memories feels thorough, but irrelevant entries distract the LLM and burn input tokens. Fetching 20 candidates, filtering by a minimum similarity threshold, and keeping the top `3–5` after rescoring yields much cleaner prompts.
- **Pre-turn injection vs. tool-triggered retrieval:** Pre-turn injection adds ~20–80 ms (embedding + DB query) to every turn, whereas tool-triggered retrieval adds a full LLM round-trip only when the model decides to search—at the risk that the model forgets to check memory.
- **Dense-only vs. hybrid search:** Adding lexical/BM25 matching alongside embeddings helps when users reference exact project codes, filenames, or names.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Candidate pool `N` | `15–30` rows | Gives rescoring enough candidates before final cut |
| Final `k` injected | `3–5` memories | Keeps dynamic memory slot compact and high-signal |
| Min similarity threshold | `0.60–0.75` cosine | Drops unrelated matches on generic queries |
| Recency half-life | `14–60 days` | Smoothly favors recent context without erasing durable facts |

### Common mistakes
- **No similarity floor:** Forces unrelated memories into `"hello"` or math queries.
- **Retrieving expired or superseded rows:** Always include `is_active = TRUE AND (expires_at IS NULL OR expires_at > NOW())` in the SQL `WHERE` clause.
- **Mutating the static system prefix with retrieved memories:** Place retrieved memories in a dynamic context block *after* static instructions so prefix caching still works.

## Worked Example

This Python retriever fetches active, non-expired candidates for `(tenant_id, user_id)`, enforces a minimum similarity floor, and rescores them by semantic relevance, exponential recency decay, and importance.

```python
import math
from datetime import datetime, timezone

async def retrieve_ranked_memories(
    db,
    tenant_id: str,
    user_id: str,
    query_vec: list[float],
    min_similarity: float = 0.65,
    top_k: int = 5,
) -> list[dict]:
    rows = await db.fetch(
        """
        SELECT id, content, importance, updated_at,
               1 - (embedding <=> $3) AS similarity
        FROM agent_memories
        WHERE tenant_id = $1
          AND user_id = $2
          AND is_active = TRUE
          AND (expires_at IS NULL OR expires_at > NOW())
        ORDER BY embedding <=> $3
        LIMIT 25
        """,
        tenant_id,
        user_id,
        query_vec,
    )

    now = datetime.now(timezone.utc)
    scored = []
    for r in rows:
        sim = float(r["similarity"])
        if sim < min_similarity:
            continue
        age_days = max(0.0, (now - r["updated_at"]).total_seconds() / 86400.0)
        recency = math.exp(-0.03 * age_days)  # ~23-day half-life
        importance = float(r["importance"])    # Normalized 0.0 - 1.0
        final_score = 0.60 * sim + 0.25 * recency + 0.15 * importance
        scored.append({"id": r["id"], "content": r["content"], "score": round(final_score, 4)})

    scored.sort(key=lambda x: x["score"], reverse=True)
    return scored[:top_k]
```
