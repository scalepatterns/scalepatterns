---
slug: async-memory-writes
number: 230
title: Async Memory Writes
track: ai-agents
summary: >-
  Extracting and storing memories out-of-band so user response latency stays
  low.
prerequisites:
  - memory-extraction
  - background-jobs
related:
  - memory-consolidation
  - explicit-memory
  - idempotency
quiz:
  beginner:
    - question: What is the main goal of async memory writes?
      options:
        - >-
          To keep memory extraction, deduplication, and embedding writes off the
          user-facing response path
        - To prevent the agent from ever reading long-term memory
        - To force the user to wait 5 extra seconds after every message
        - To store memories only in browser localStorage
      answer: 0
      explanation: >-
        Memory extraction often requires an LLM call, conflict resolution, and
        vector indexing. Running it asynchronously in the background keeps chat
        responses fast.
    - question: >-
        What happens if you run memory extraction synchronously before sending
        the assistant's reply?
      options:
        - Vector search becomes free
        - >-
          Time-to-first-token (TTFT) and total turn latency increase noticeably
          for every turn
        - The user's message is automatically encrypted
        - Database connections never time out
      answer: 1
      explanation: >-
        Adding an extra LLM extraction call plus embedding and DB writes inline
        adds 500 ms to 2+ seconds of avoidable latency on every turn.
    - question: >-
        Why should an async memory-write job include a unique idempotency key
        (such as `turn_id` or `message_id`)?
      options:
        - To make the queue run slower
        - To disable database transactions
        - >-
          So retried background jobs do not extract and insert the exact same
          memory multiple times
        - To bypass PII redaction
      answer: 2
      explanation: >-
        Background queues provide at-least-once delivery; an idempotency key
        ensures retries do not create duplicate memories.
  intermediate:
    - question: >-
        What consistency trade-off do async memory writes introduce when a user
        sends two messages 2 seconds apart?
      options:
        - Strong linearizable consistency across all vector shards
        - Automatic deadlock of the asyncio event loop
        - Complete loss of short-term conversation history
        - >-
          Eventual consistency: Turn 2 may start before Turn 1's background
          memory write finishes
      answer: 3
      explanation: >-
        Because extraction runs out-of-band, a rapid follow-up turn might not
        yet see the newly extracted long-term memory, though it still has Turn 1
        in short-term session history.
    - question: >-
        How should a system handle an explicit "remember that I'm vegetarian"
        command when using async memory writes?
      options:
        - >-
          Acknowledge it in short-term context immediately (or write explicit
          directives fast/inline) while leaving implicit background extraction
          async
        - Drop it if the queue is busy
        - Wait 24 hours before confirming
        - Store it in the system prompt for all users
      answer: 0
      explanation: >-
        Short-term history already covers the current session, and explicit
        memory directives (`explicit-memory`) are rare enough that a fast
        write—or guaranteed high-priority queue—ensures immediate user trust.
    - question: >-
        What failure mode occurs if you enqueue memory writes on every single
        turn of a 30-turn rapid-fire session?
      options:
        - Prefix cache hits reach 100%
        - >-
          Queue backlogs, wasted extraction LLM calls, and out-of-order memory
          overwrites
        - Deterministic SQL queries fail
        - Context windows expand infinitely
      answer: 1
      explanation: >-
        Debouncing or batching per-session (e.g., extracting every N turns or on
        session idle) avoids redundant LLM extraction calls and out-of-order
        races.
scenario:
  prompt: |
    Your AI tutor streams replies to students. Recently, the team added
    long-term memory extraction inline at the end of every turn, which increased
    p95 turn latency by 1.8 seconds and occasionally fails the whole HTTP
    response when the vector DB blips.

    Redesign the memory-write path using async background writes while
    preventing duplicate writes and out-of-order overwrites.
  hints:
    - Decouple the user response from memory extraction using a queue or worker.
    - 'Address idempotency, batching/debouncing, and ordering.'
  answer: |
    1. **Return/stream the reply immediately:** Persist the raw turn to
       short-term session storage (fast DB insert) and stream the assistant
       reply without waiting for memory extraction.
    2. **Enqueue a background job:** Push a compact job `{user_id, session_id,
       turn_id, sequence_num}` onto a durable queue (Redis/SQS/Celery) after the
       turn completes—or debounce by 30–60 seconds / every 3–5 turns to batch
       extraction.
    3. **Make workers idempotent and order-safe:** Key jobs by
       `(session_id, turn_id)` so retries do not duplicate memories, and pass
       `sequence_num` / timestamps so an older delayed job cannot overwrite a
       newer memory state.
    4. **Isolate failures:** If the vector DB or extraction LLM blips, retry
       with exponential backoff in the worker and send persistent failures to a
       dead-letter queue without ever failing the student's live chat turn.
---

## Beginner

**Async memory writes** move the work of extracting, validating, embedding, and saving long-term memories off the live user request path and into a background worker. The user gets their response immediately, while memory updates finish quietly a moment later.

**Analogy:** When you finish a doctor's appointment, the doctor does not make you sit in the exam room for 15 minutes while they type up notes and file them into the hospital archive. They wrap up your visit right away and update your chart afterward.

```mermaid
flowchart LR
  User["User Turn"] --> Agent["Agent generates reply"]
  Agent --> Stream["Stream reply to user immediately"]
  Agent --> Queue["Enqueue memory job (session_id, turn_id)"]
  Queue --> Worker["Background Worker"]
  Worker --> Extract["Extract + Validate + Embed"]
  Extract --> Store["Upsert to Long-term Memory DB"]
```

### When to use async memory writes
- **Interactive chat and voice:** Any user-facing assistant where keeping p95 latency low matters.
- **Multi-step memory pipelines:** When saving a memory involves an LLM extraction call, conflict checking against existing memories, and embedding generation.

### When not to use async memory writes
- **Immediate cross-system side effects:** If the user explicitly clicks "Save this rule" in settings and immediately opens a new tab expecting it to be active, do a fast synchronous write for that explicit action.

## Intermediate

Async memory writes trade **immediate read-after-write consistency in the long-term store** for **low user-facing latency and fault isolation**. Because short-term conversation history already holds the recent turns of the *current* session, eventual consistency on long-term memory rarely hurts the ongoing conversation.

### Trade-offs and failure modes
- **Out-of-order execution:** If Turn 4's background job finishes *before* Turn 3's delayed job, Turn 3 could overwrite a newer preference. Include a monotonic `turn_seq` or timestamp and reject stale updates.
- **Duplicate writes on queue retries:** Queues deliver at least once. Without an idempotency key (`session_id + turn_id`), a worker crash after DB insert will re-run extraction and insert duplicates.
- **Extraction storm on chatty sessions:** Running an extraction LLM after every "ok thanks" turn wastes money. Debounce extraction (for example, run after 60 seconds of inactivity or every 4–5 turns).
- **Silent data loss on worker failures:** If background jobs fail silently, memory stops updating without user-visible errors. Monitor queue lag, retry counts, and dead-letter queues (DLQs).

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Debounce / batch window | `30–120 s` or `3–5` turns | Cuts extraction LLM calls by batching turns |
| Job retry policy | `3–5` attempts with backoff | Survives transient vector DB or LLM blips |
| Queue concurrency | Bounded per worker pool | Protects DB and embedding APIs from bursts |
| Stale-turn guard | `turn_seq` / `updated_at` check | Prevents older delayed jobs from overwriting newer facts |

### Common mistakes
- **Using fire-and-forget `asyncio.create_task` in a web worker without a durable queue:** If the container restarts or scales down, in-memory tasks vanish. Use a persistent job queue (`background-jobs`) for production durability.
- **Passing raw unredacted PII into unsecured job payloads:** Apply PII checks and retention rules before persisting queue payloads.

## Worked Example

This example shows a FastAPI-style turn handler that streams/returns immediately and enqueues an idempotent background job, alongside the worker's stale-write guard.

```python
async def handle_chat_turn(session_id: str, user_id: str, turn_seq: int, user_msg: str) -> str:
    # 1. Generate reply using current session history + already-stored memories
    reply = await agent_llm.reply(session_id=session_id, user_msg=user_msg)
    await session_store.append_turn(session_id, turn_seq, user_msg, reply)

    # 2. Enqueue async memory extraction (never blocks user response)
    await job_queue.enqueue(
        "extract_memory",
        idempotency_key=f"mem:{session_id}:{turn_seq}",
        payload={"user_id": user_id, "session_id": session_id, "turn_seq": turn_seq},
    )
    return reply


async def process_memory_job(payload: dict) -> None:
    user_id = payload["user_id"]
    turn_seq = payload["turn_seq"]
    transcript = await session_store.get_turn(payload["session_id"], turn_seq)

    candidates = await extractor_llm.extract(transcript)
    for fact in candidates:
        # Order-safe upsert: only update if no newer turn already wrote this key
        await memory_db.upsert_if_newer(
            user_id=user_id,
            key=fact.key,
            value=fact.value,
            turn_seq=turn_seq,
        )
```
