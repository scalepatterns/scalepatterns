---
slug: multi-session-evals
number: 259
title: Multi-session Evals
track: ai-evals
summary: >-
  Testing cross-session memory recall, updates, and personalization over
  simulated time.
prerequisites:
  - multi-turn-evals
related:
  - long-term-memory
  - memory-updates-and-conflicts
  - time-aware-memory
  - validate-memory-before-saving
quiz:
  beginner:
    - question: >-
        What is the main difference between multi-turn evals and multi-session
        evals?
      options:
        - >-
          Multi-turn tests within one continuous conversation; multi-session
          tests whether memory persists, updates, and stays accurate across
          separate sessions over time
        - Multi-session evals only test single-word prompts
        - >-
          Multi-turn evals require a vector database while multi-session evals
          do not
        - Multi-session evals cannot test user preferences
      answer: 0
      explanation: >-
        Multi-session evals clear the short-term conversation window between
        sessions so the system must rely on its long-term memory store
        (extraction, retrieval, and conflict resolution).
    - question: >-
        Why must the conversation context window be reset between simulated
        sessions in a multi-session eval?
      options:
        - To save disk space on the CI runner
        - >-
          To prove the assistant is retrieving from persisted long-term memory
          rather than simply reading earlier turns in the same prompt
        - Because LLMs reject prompts longer than 500 tokens
        - To disable tool calling
      answer: 1
      explanation: >-
        If all sessions stay in one prompt, the model just reads the transcript.
        Resetting the thread tests the actual memory write, storage, and
        retrieval pipeline.
    - question: Which scenario specifically requires a multi-session eval?
      options:
        - Checking if a model can sort a JSON array
        - Measuring TTFT on a single streaming request
        - >-
          Verifying that a user who said "I moved to Berlin" in Session 2 no
          longer gets London recommendations in Session 3
        - Validating Pydantic schema fields on an API endpoint
      answer: 2
      explanation: >-
        Cross-session preference updates and superseding stale facts can only be
        verified across separate sessions with persisted memory state.
  intermediate:
    - question: >-
        When evaluating memory conflict resolution across sessions, what is the
        most common failure mode?
      options:
        - The assistant refuses to answer any question
        - The vector database deletes all tables automatically
        - Embeddings become 1-dimensional scalars
        - >-
          Storing both the old fact and the new fact with equal priority so the
          assistant contradicts itself or recalls the stale fact
      answer: 3
      explanation: >-
        Append-only memory stores often retrieve both "Lives in London" and
        "Moved to Berlin" with high similarity, causing the model to guess or
        blend outdated facts.
    - question: >-
        How do multi-session evals test time-aware memory (e.g., TTLs, decay, or
        temporary states)?
      options:
        - >-
          By injecting simulated timestamps or advancing a virtual clock between
          sessions
        - By waiting 30 real calendar days in CI
        - By increasing the LLM temperature to 1.5
        - By disabling memory retrieval completely
      answer: 0
      explanation: >-
        Simulated clocks let CI test whether transient facts ("I'm in Tokyo this
        week") expire after 7 days while durable facts ("I'm allergic to
        peanuts") persist.
    - question: What negative check should every multi-session memory eval include?
      options:
        - Ensuring every single word of every session is saved verbatim
        - >-
          Ensuring transient noise or unverified/adversarial claims are NOT
          persisted into long-term memory, and ensuring tenant isolation
        - Checking that all users share one global memory namespace
        - Running 100 sessions sequentially with no assertions
      answer: 1
      explanation: >-
        Saving too aggressively pollutes memory with one-off tasks ("summarize
        this PDF"), while cross-tenant memory leakage is a severe security bug.
scenario:
  prompt: >
    Your AI personal assistant uses a long-term memory pipeline that extracts
    facts after each session and retrieves them via vector search in future
    sessions. Users are complaining about two bugs: (1) after they switch
    dietary preferences or jobs, the assistant keeps mentioning the old ones,
    and (2) temporary requests like "I need a hotel in Chicago tonight" keep
    showing up weeks later.


    Design a multi-session evaluation suite to catch both memory-update and
    temporal-decay bugs.
  hints:
    - >-
      Structure tests as Session 1 -> memory write -> reset thread + advance
      virtual clock -> Session 2 -> memory update -> reset thread + advance
      clock -> Session 3 assertion.
    - >-
      Include assertions on both the memory store state (old fact superseded,
      transient fact expired) and the generated response.
  answer: >
    1. **Design multi-session timelines:** Create test cases with explicit
    session boundaries (`reset_thread()` between sessions) and a **mocked
    virtual clock** (`t0`, `t0 + 2 days`, `t0 + 30 days`).

    2. **Test fact updates/conflicts:**
       - Session 1 (`t0`): User states "I'm vegetarian."
       - Session 2 (`t0 + 5d`): User states "Actually I started eating fish again (pescatarian)."
       - Session 3 (`t0 + 10d`): User asks "Suggest dinner spots." Assert the response includes fish/pescatarian options and does NOT restrict to strict vegetarian, and inspect the memory store to verify the old preference was superseded.
    3. **Test temporal decay / transient filtering:**
       - Session 1 (`t0`): User asks "Book a hotel in Chicago for tonight."
       - Session 2 (`t0 + 21d`): User asks "Any travel plans?" Assert Chicago is NOT recalled as an active trip.
    4. **Add isolation checks:** Run interleaved sessions for `user_A` and
    `user_B` to assert zero cross-user memory leakage.
---

## Beginner

**Multi-session evals** test how an AI system stores, updates, expires, and recalls long-term memory across *separate* conversations over time—not just within a single chat thread.

**Analogy:** A single-session eval checks whether a doctor remembers what you said five minutes ago during the same appointment. A multi-session eval checks whether the doctor's chart accurately reflects that you stopped taking an old medication last month when you come back for a follow-up visit.

```mermaid
flowchart TD
  S1["Session 1 (Day 0): User States Fact"] --> Write1["Extract & Persist Memory"]
  Write1 --> Reset1["Clear Thread + Advance Clock"]
  Reset1 --> S2["Session 2 (Day 5): User Updates Fact"]
  S2 --> Write2["Reconcile / Supersede Old Memory"]
  Write2 --> Reset2["Clear Thread + Advance Clock"]
  Reset2 --> S3["Session 3 (Day 20): Assert Recall & Decay"]
```

### When to use multi-session evals
- **Agents with persistent user memory:** Assistants that remember preferences, ongoing projects, or past interactions across days or weeks.
- **Testing memory hygiene:** Verifying that conflicting facts overwrite or supersede older ones, and that temporary context expires on schedule.

### When multi-session evals are unnecessary
- **Stateless or single-thread apps:** One-off document Q&A, code linters, or ephemeral chatbots that do not persist memory across sessions.

## Intermediate

Evaluating cross-session memory requires testing **both the underlying memory store and the end-user response** under controlled time progression.

### Trade-offs and failure modes
- **Append-only retrieval conflicts:** If memory extraction simply appends new embeddings without conflict resolution, retrieving top-$k$ memories pulls both `"Prefers Python"` and `"Switched team to Go"`, causing the model to hedge or use the stale preference.
- **Over-extraction vs. under-extraction:** Saving every detail ("User had a headache on Tuesday") bloats retrieval with noise, whereas overly strict filters miss important durable preferences. Multi-session evals should include **distractor sessions** (noise turns) between the write session and the recall session.
- **Simulating time deterministically:** Real-time delays are impossible in CI. Injecting a **virtual clock** (`now_fn`) into memory extraction, TTL checks, and recency scoring lets a 10-second CI test simulate 30 or 90 days of decay.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Simulated time span | `1–90` virtual days | Tests short-term TTL expiry vs. durable fact retention |
| Distractor sessions | `1–5` unrelated sessions | Verifies target memories survive amidst realistic noise |
| Memory retrieval `top_k` | `3–10` memories | Balances recall against prompt clutter and stale hits |
| Conflict policy | `Upsert / Supersede` | Ensures updated facts replace or outrank contradicted ones |

### Common mistakes
- **Testing in one continuous thread:** Forgetting to clear short-term conversation history means you are only testing the context window, not long-term memory.
- **Ignoring cross-tenant isolation:** Always include multi-user interleaved runs to verify `user_id` / `tenant_id` scoping never leaks memories between accounts.

## Worked Example

Here is a Python test harness pattern that resets thread state and advances a virtual clock across three sessions:

```python
from datetime import datetime, timedelta, timezone

def run_memory_update_eval(agent_factory, memory_store):
    t0 = datetime(2026, 1, 1, tzinfo=timezone.utc)
    user_id = "eval_user_42"

    # Session 1: Establish initial preference
    agent_s1 = agent_factory(user_id=user_id, now=t0)
    agent_s1.chat("Remember that I'm based in Seattle and prefer morning meetings.")
    agent_s1.flush_memory()  # Trigger async/end-of-session extraction

    # Session 2 (10 days later, fresh thread): Update location + add transient noise
    t1 = t0 + timedelta(days=10)
    agent_s2 = agent_factory(user_id=user_id, now=t1)
    agent_s2.chat("I just relocated to Austin! Also can you summarize this 2-line log?")
    agent_s2.flush_memory()

    # Session 3 (30 days later, fresh thread): Verify recall & conflict resolution
    t2 = t0 + timedelta(days=30)
    agent_s3 = agent_factory(user_id=user_id, now=t2)
    reply = agent_s3.chat("What time zone and city should I use for my calendar invite?")

    stored_facts = memory_store.list_active(user_id=user_id, now=t2)
    assert "Austin" in reply and "Seattle" not in reply
    assert any("Austin" in f.text for f in stored_facts)
    assert not any("Seattle" in f.text for f in stored_facts)
```

Testing both the final `reply` and `memory_store.list_active(...)` pinpoints whether a failure came from extraction, conflict resolution, or generation.
