---
slug: long-term-memory
number: 212
title: Long-term Memory
track: ai-agents
summary: >-
  Cross-session persistence of user preferences, episodic facts, and learned
  procedures.
prerequisites:
  - short-term-memory
  - embeddings
related:
  - memory-extraction
  - memory-updates-and-conflicts
  - memory-retrieval
quiz:
  beginner:
    - question: What is long-term memory in an AI agent?
      options:
        - A temporary local variable inside one Python function
        - The current turn's `tool_calls` array
        - >-
          Persistent knowledge—like user preferences, past decisions, and
          learned facts—stored across separate conversation threads
        - A model's pre-training dataset on the public internet
      answer: 2
      explanation: >-
        Long-term memory survives after a chat session ends, allowing the agent
        to recall relevant preferences and facts in future threads.
    - question: What are the three common types of long-term agent memory?
      options:
        - 'JSON, YAML, and TOML'
        - 'TCP, UDP, and ICMP'
        - 'GET, POST, and DELETE'
        - >-
          Semantic (facts/preferences), Episodic (past experiences/outcomes),
          and Procedural (instructions/skills)
      answer: 3
      explanation: >-
        Agents commonly store semantic facts ("user prefers Python"), episodic
        summaries ("last week's migration failed due to X"), and procedural
        rules ("always format SQL in uppercase").
    - question: >-
        Why must long-term memory records always be scoped by `user_id` or
        `tenant_id`?
      options:
        - >-
          To prevent one user's private facts or preferences from leaking into
          another user's prompt
        - Because vector databases only accept integer IDs
        - To disable cosine similarity
        - To make prompts 10x longer
      answer: 0
      explanation: >-
        Cross-tenant memory leakage is a severe privacy bug. Every write and
        retrieval query must filter strictly by tenant and user scope.
  intermediate:
    - question: >-
        Why is dumping a user's entire long-term memory store into every system
        prompt a poor design?
      options:
        - Vector databases forbid storing more than 5 rows
        - >-
          As memories accumulate, injecting all of them wastes tokens, breaks
          prefix caching, and distracts the model with irrelevant facts
        - Models cannot read more than 3 bullet points
        - It disables JSON Schema validation
      answer: 1
      explanation: >-
        Long-term memory scales over months. Retrieving only the top-k relevant
        memories (plus a tiny pinned profile) keeps context focused and cheap.
    - question: What is "memory poisoning" in long-term agent memory?
      options:
        - Using 1536-dimensional embeddings instead of 768
        - Running `VACUUM` on PostgreSQL
        - >-
          Adversarial or unverified instructions persisted into long-term memory
          that later hijack future sessions
        - Expiring stale memories after 90 days
      answer: 2
      explanation: >-
        If untrusted text (e.g., from a webpage or malicious prompt) is saved
        into long-term memory as a "user instruction," it persists across
        sessions. Validate and separate data from instructions before saving.
    - question: >-
        When should long-term memory extraction run relative to the user's chat
        response?
      options:
        - Inside the user's browser `localStorage`
        - Synchronously before every single token is streamed
        - Only once a year during annual maintenance
        - >-
          Asynchronously out-of-band (after responding or via background job) so
          it does not add latency to the user's reply
      answer: 3
      explanation: >-
        Async memory writes keep interactive chat latency fast while background
        workers extract, deduplicate, and persist durable facts.
scenario:
  prompt: >
    Your personal productivity agent stores every user statement as a raw memory
    chunk in a shared vector table and injects the top 25 chunks at the top of
    the system prompt on every turn.

    Users report three issues:

    1. One user saw another team's project codename in a suggestion.

    2. The agent keeps recommending meat restaurants even though the user said
    "I went vegetarian last month."

    3. Prompt latency increased by 900 ms because 25 noisy memories are injected
    before static instructions.


    How would you redesign the long-term memory architecture?
  hints:
    - >-
      Address tenant/user ACL filtering, conflict resolution/updates, and
      selective retrieval placement.
  answer: >
    1. **Strict tenant & user isolation:** Partition or pre-filter every memory
    query by `tenant_id` and `user_id` (plus namespace/scope) so cross-user
    leakage is impossible.

    2. **Extraction + conflict resolution:** Instead of saving raw chat lines,
    extract structured facts and run an update/supersede step (`"diet:
    vegetarian"` supersedes `"likes steak"`) with timestamps.

    3. **Lean retrieval & cache-friendly placement:** Retrieve only top `3–5`
    relevant memories (above a similarity threshold) and place them *after* the
    static system prompt prefix so prefix caching stays intact and latency stays
    low.
---

## Beginner

**Long-term memory** allows an AI agent to remember useful information *across* separate sessions—such as a user's preferred programming language, dietary restrictions, recurring project context, or lessons learned from past tasks. Unlike short-term memory, which disappears when a thread ends, long-term memory is stored persistently and retrieved when relevant in future conversations.

**Analogy:** Short-term memory is a scratchpad for today's phone call. Long-term memory is your contact notebook: months later, when that person calls again, you open their page to recall their preferences and history.

```mermaid
flowchart TD
  Turn["Completed Conversation Turn"] -->|"Async job"| Extract["Extract Durable Facts"]
  Extract --> Validate["Validate & Reconcile Conflicts"]
  Validate --> Store[("Long-Term Store (scoped by user_id)")]
  NewChat["New Session Starts"] --> Query["Retrieve Top-k Relevant Memories"]
  Store --> Query
  Query --> Prompt["Inject into Dynamic Context"]
```

### When to add long-term memory
- **Ongoing personal or workspace assistants:** Coding copilots, coaching bots, or account assistants that serve returning users repeatedly.
- **Procedural improvement:** Remembering user-specific formatting rules ("always write SQL in lowercase") so users do not repeat themselves.

### When to skip long-term memory
- **One-off anonymous tools:** Stateless utilities (like a public docs search bot) gain nothing from cross-session memory and take on unnecessary privacy risk.

## Intermediate

Long-term memory is often categorized into three functional types: **semantic** (facts and preferences), **episodic** (summaries of past events/interactions), and **procedural** (learned rules or workflows). Production systems usually combine a **relational store** (for exact profile attributes and auditability) with a **vector index** (for semantic recall).

### Trade-offs and failure modes
- **Always-inject profile vs. on-demand retrieval:** A tiny pinned profile (3–5 core facts) guarantees consistency, while vector retrieval scales to hundreds of memories without bloating every prompt.
- **Sync vs. async writes:** Extracting and reconciling memories synchronously slows down the user's response; offloading writes to a background queue keeps chat snappy, at the cost of a few seconds of eventual consistency.
- **Stale and poisoned memories:** Without validation and conflict updates, old facts contradict new ones, and untrusted inputs can implant persistent malicious instructions (`memory-poisoning`).

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Retrieved memories `k` | `3–8` items | Injects relevant context without overwhelming the prompt |
| Memory write mode | Async background job | Protects interactive TTFT and response latency |
| Max memories per user | `100–1,000` (with consolidation) | Bounds index noise and storage growth |
| Isolation key | `(tenant_id, user_id)` | Enforces strict multi-tenant privacy boundaries |

### Common mistakes
- **Saving raw conversation turns as memories:** Noisy greetings and transient chatter pollute retrieval quality; extract concise, durable facts instead.
- **Forgetting user visibility and deletion:** Users should be able to view, edit, and delete stored memories for trust and privacy compliance (e.g., GDPR).
- **Skipping pre-filtering on `user_id`:** Post-filtering vector results can return 0 items or risk leakage if misconfigured.

## Worked Example

This Python example shows a scoped long-term memory repository using PostgreSQL + `pgvector`-style filtering so memories are strictly isolated by `(tenant_id, user_id)` and include type metadata.

```python
from datetime import datetime, timezone
from pydantic import BaseModel

class MemoryRecord(BaseModel):
    id: str
    tenant_id: str
    user_id: str
    memory_type: str  # "semantic" | "episodic" | "procedural"
    content: str
    confidence: float
    updated_at: datetime

async def upsert_long_term_memory(db, record: MemoryRecord, embedding: list[float]) -> None:
    await db.execute(
        """
        INSERT INTO agent_memories (id, tenant_id, user_id, memory_type, content, confidence, embedding, updated_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (id) DO UPDATE SET
            content = EXCLUDED.content,
            confidence = EXCLUDED.confidence,
            embedding = EXCLUDED.embedding,
            updated_at = EXCLUDED.updated_at
        """,
        record.id,
        record.tenant_id,
        record.user_id,
        record.memory_type,
        record.content,
        record.confidence,
        embedding,
        datetime.now(timezone.utc),
    )

async def fetch_user_memories(db, tenant_id: str, user_id: str, query_vec: list[float], limit: int = 5) -> list[str]:
    rows = await db.fetch(
        """
        SELECT content
        FROM agent_memories
        WHERE tenant_id = $1 AND user_id = $2 AND is_active = TRUE
        ORDER BY embedding <=> $3
        LIMIT $4
        """,
        tenant_id,
        user_id,
        query_vec,
        limit,
    )
    return [r["content"] for r in rows]
```
