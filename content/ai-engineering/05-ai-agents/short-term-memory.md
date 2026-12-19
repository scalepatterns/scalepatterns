---
slug: short-term-memory
number: 211
title: Short-term Memory
track: ai-agents
summary: >-
  Session-scoped conversation state and scratchpad variables within a single
  thread.
prerequisites:
  - state-and-checkpoints
related:
  - long-term-memory
  - context-compaction
  - context-engineering
quiz:
  beginner:
    - question: What is short-term memory in an AI agent?
      options:
        - >-
          Thread-scoped state—such as recent messages and working scratchpad
          variables—for the current conversation or task
        - Permanent facts shared across every user in the company
        - The GPU's L1 hardware cache
        - Static Python source code in Git
      answer: 0
      explanation: >-
        Short-term memory holds the working context of a single active thread or
        session, like the dialogue turns, intermediate tool findings, and
        current task status.
    - question: How does short-term memory differ from long-term memory?
      options:
        - Short-term memory is stored on paper; long-term memory is in RAM
        - >-
          Short-term memory is scoped to one thread/session, while long-term
          memory persists across separate sessions over days or months
        - Short-term memory never uses a database
        - They are identical terms
      answer: 1
      explanation: >-
        Short-term memory tracks what is happening *right now* in a thread
        (often backed by checkpoints or Redis), whereas long-term memory carries
        durable user preferences and facts across sessions.
    - question: >-
        Why shouldn't short-term memory live only in a single server's Python
        dictionary in production?
      options:
        - Databases are slower than 10 seconds per lookup
        - Python dictionaries cannot store strings
        - >-
          Load-balanced requests may hit different replicas, and container
          restarts wipe in-memory dictionaries
        - In-memory dicts disable HTTPS
      answer: 2
      explanation: >-
        Stateless API servers scale horizontally and restart during deploys.
        Persisting thread state in PostgreSQL or Redis ensures any replica can
        serve the next turn.
  intermediate:
    - question: >-
        Why is separating structured scratchpad fields (like `selected_order_id`
        or `current_step`) from the raw `messages` list helpful in short-term
        memory?
      options:
        - It converts JSON into XML
        - It doubles the model's temperature
        - It removes the need for `thread_id`
        - >-
          Structured fields stay deterministic and easy to inspect or pin even
          when older chat messages are compacted
      answer: 3
      explanation: >-
        Keeping key working variables in explicit state fields prevents
        important session facts from getting lost when chat history is trimmed
        or summarized.
    - question: >-
        What security risk arises if short-term conversation history is stored
        only in the browser and sent back by the client on every turn?
      options:
        - >-
          A malicious client can tamper with prior assistant or tool messages to
          spoof authorization or inject fake context
        - Browsers cannot send JSON over POST
        - Server-side databases reject UTF-8 emojis
        - It disables CSS rendering
      answer: 0
      explanation: >-
        Never trust client-sent history. Store thread state server-side and
        verify `user_id` ownership on `thread_id` before loading it.
    - question: >-
        How should you bound short-term memory growth for very active chat
        threads?
      options:
        - Keep every message forever in a single 50 MB Redis string
        - >-
          Combine a recent-turn window + context compaction and apply a session
          TTL or archival policy
        - Delete the user's account after 10 messages
        - Disable checkpoints
      answer: 1
      explanation: >-
        Unbounded thread state slows down serialization and blows token budgets;
        compacting the model-facing window and expiring stale threads keeps
        storage and latency predictable.
scenario:
  prompt: >
    Your chat agent currently keeps `sessions[thread_id] = messages` in a Python
    in-memory dict on a single FastAPI worker, and also lets the frontend pass
    `history` in the request body as a backup.

    When you scale to 3 replicas behind a load balancer, users report that the
    agent "forgets" what they said 10 seconds ago, and a security audit flags
    client-supplied history tampering.


    Design the production short-term memory architecture.
  hints:
    - >-
      Move thread state to shared server-side storage (Redis/Postgres), remove
      client-trusted history, and add compaction + TTL.
  answer: >
    1. **Shared server-side store:** Store short-term thread state in PostgreSQL
    (or Redis with AOF/persistence for fast active sessions) keyed by
    `(tenant_id, user_id, thread_id)`.

    2. **Drop client-supplied history:** Accept only `{thread_id,
    new_user_message}` from the client; always authenticate the user and verify
    `thread_id` ownership server-side before loading state.

    3. **Structured scratchpad + bounded window:** Keep explicit working fields
    (e.g., `active_order_id`, `step_count`) alongside `messages`, compact older
    turns when approaching token budgets, and set a TTL/archival policy for
    inactive threads.
---

## Beginner

**Short-term memory** is an agent's session-scoped working memory: the recent conversation turns, tool outputs, and temporary scratchpad variables for the *current* thread. It lets the agent handle follow-up questions like `"What about the second one?"` without starting over on every message.

**Analogy:** Short-term memory is the whiteboard in a meeting room. While the meeting (thread) is active, everyone writes notes, numbers, and next steps on it. Once the meeting ends, the whiteboard is erased—only the important long-term decisions get filed into the company wiki (long-term memory).

```mermaid
flowchart LR
  User["User Turn (thread_id)"] --> Auth["Verify user owns thread_id"]
  Auth --> Load["Load Thread State (Postgres / Redis)"]
  Load --> Run["Run Agent Step + Update Scratchpad"]
  Run --> Save["Save Updated Thread State"]
  Save --> Reply["Return Response"]
```

### When short-term memory is enough
- **Single-session tasks:** Support chats, one-off troubleshooting, or document Q&A where each new thread starts fresh.

### When you also need long-term memory
- **Personalized ongoing assistants:** When users expect the agent to remember their preferences, role, or past projects weeks later in a brand-new thread.

## Intermediate

In a stateless, horizontally scaled backend, short-term memory is backed by a **server-side thread store** (typically PostgreSQL for durability or Redis for low-latency active sessions).

### Trade-offs and failure modes
- **Redis vs. PostgreSQL:** Redis gives sub-millisecond reads for hot chat threads with built-in TTL expiration, while PostgreSQL provides ACID durability, relational queries, and unified backups alongside checkpoints. Many teams use Postgres directly (with indexed `thread_id`) unless ultra-high QPS demands a Redis cache layer.
- **Client-side vs. server-side history:** Sending full history from the browser avoids server storage, but lets attackers forge prior assistant/tool turns (`never-trust-client-history`) and wastes upload bandwidth. Always store authoritative history server-side.
- **Raw transcript vs. structured working state:** Storing only a flat list of chat messages forces the LLM to re-extract `current_ticket_id` on every turn. Adding a small typed scratchpad dictionary keeps critical session variables intact even as old messages are compacted.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Active turn window | `6–20` recent messages | Balances conversational continuity against token cost |
| Session TTL / archive | `7–30 days` inactive | Bounds storage while preserving recent follow-ups |
| Scratchpad size | `< 2 KB` structured JSON | Holds pinned IDs/flags across compaction |
| Read/write timeout | `50–200 ms` | Keeps thread loading negligible relative to LLM TTFT |

### Common mistakes
- **In-process Python dicts:** Breaks immediately with >1 worker process or container restarts.
- **Missing `user_id` ownership check:** Knowing a `thread_id` UUID must never grant access to another user's thread.
- **Letting threads grow unbounded:** Without compaction, long-lived threads eventually hit context-window errors.

## Worked Example

A clean server-side `ShortTermMemoryStore` in Python backed by Redis (with TTL) that separates structured working state from the recent message window and scopes keys by `user_id`.

```python
import json
from pydantic import BaseModel, Field

class ThreadState(BaseModel):
    messages: list[dict] = Field(default_factory=list)
    scratchpad: dict[str, str] = Field(default_factory=dict)  # e.g., {"active_order_id": "ORD-42"}

class ShortTermMemoryStore:
    def __init__(self, redis_client, ttl_seconds: int = 7 * 86400, max_messages: int = 20):
        self.redis = redis_client
        self.ttl = ttl_seconds
        self.max_messages = max_messages

    def _key(self, user_id: str, thread_id: str) -> str:
        return f"stm:{user_id}:{thread_id}"

    async def load(self, user_id: str, thread_id: str) -> ThreadState:
        raw = await self.redis.get(self._key(user_id, thread_id))
        if not raw:
            return ThreadState()
        return ThreadState.model_validate_json(raw)

    async def save(self, user_id: str, thread_id: str, state: ThreadState) -> None:
        # Keep only the most recent window in fast short-term state
        state.messages = state.messages[-self.max_messages :]
        await self.redis.set(
            self._key(user_id, thread_id),
            state.model_dump_json(),
            ex=self.ttl,
        )
```
