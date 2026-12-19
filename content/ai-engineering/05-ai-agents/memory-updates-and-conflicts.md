---
slug: memory-updates-and-conflicts
number: 214
title: Memory Updates and Conflicts
track: ai-agents
summary: >-
  Reconciling contradicting facts over time using upsert, versioning, or
  superseding edges.
prerequisites:
  - memory-extraction
related:
  - long-term-memory
  - time-aware-memory
  - memory-consolidation
quiz:
  beginner:
    - question: Why do conflicts happen in long-term agent memory?
      options:
        - JSON keys cannot be updated in Python
        - Vector databases automatically duplicate every row daily
        - >-
          User preferences, roles, and circumstances change over time, so new
          facts contradict older stored memories
        - LLMs forget how to read timestamps
      answer: 2
      explanation: >-
        A user who lived in Austin last year may move to Seattle this year.
        Without conflict reconciliation, both facts stay active and confuse the
        agent.
    - question: >-
        What happens if you only ever `INSERT` new memories without checking
        existing ones?
      options:
        - Embeddings become 100% accurate
        - Database queries become infinitely fast
        - Old memories automatically delete themselves after 1 second
        - >-
          Contradictory and duplicate memories accumulate, causing the agent to
          give inconsistent or outdated answers
      answer: 3
      explanation: >-
        Append-only memory stores eventually retrieve both `"Lives in Austin"`
        and `"Lives in Seattle"` together, leaving the model to guess which is
        current.
    - question: >-
        What is the difference between overwriting a memory in place (`UPDATE`)
        and marking it superseded (`is_active = false`)?
      options:
        - >-
          Superseding preserves an audit history of when the fact changed,
          whereas overwriting replaces the old value directly
        - Overwriting requires a GPU; superseding does not
        - Superseding deletes the entire database
        - They are identical
      answer: 0
      explanation: >-
        Soft-superseding (`valid_to` / `is_active=false` + `superseded_by`)
        keeps active retrieval clean while preserving auditability and rollback
        history.
  intermediate:
    - question: >-
        Before writing a newly extracted fact `"User switched from MySQL to
        PostgreSQL"`, what is the standard reconciliation workflow?
      options:
        - Delete all memories for that user and insert the new one
        - >-
          Retrieve the top-k similar existing memories for that user and let a
          reconciler classify `ADD`, `UPDATE`, `DELETE`, or `NOOP`
        - Append the new fact with a lower confidence score
        - Ask the user to edit PostgreSQL rows manually via SQL
      answer: 1
      explanation: >-
        Retrieve-then-reconcile compares the candidate fact against its closest
        existing neighbors so duplicates become `NOOP`, refinements become
        `UPDATE`, and contradictions supersede the old record.
    - question: >-
        How do you distinguish a genuine contradiction (`"Moved to Seattle"`)
        from a temporary override (`"I'm in Tokyo for a 3-day conference"`)?
      options:
        - Never store location facts
        - Overwrite the home city immediately on any city mention
        - >-
          Avoid overwriting permanent profile facts with short-lived
          travel/session context, or attach an expiration TTL to temporary facts
        - Disable timestamps on all records
      answer: 2
      explanation: >-
        Treating temporary context as a permanent replacement corrupts the
        user's profile. Modeling temporal scope (`permanent` vs. `ttl`
        temporary) prevents false overwrites.
    - question: >-
        Why can concurrent async memory-extraction jobs for the same user cause
        race conditions during conflict updates?
      options:
        - Embeddings change randomly every millisecond
        - Async jobs cannot connect to PostgreSQL
        - Python forbids two coroutines from reading JSON
        - >-
          Two workers running simultaneously may both read the same old state
          and insert duplicate or conflicting versions
      answer: 3
      explanation: >-
        Serializing memory reconciliation per `user_id` (via queue partitioning
        or a per-user lock/optimistic version check) prevents lost updates and
        duplicate inserts.
scenario:
  prompt: >
    Your assistant currently appends every extracted memory directly to
    `agent_memories`.

    A long-time user recently switched from `npm` to `pnpm`, and also mentioned
    they are on vacation in Lisbon this week.

    Now the agent retrieves:

    - `"User uses npm"` (from 6 months ago)

    - `"User prefers pnpm"` (from yesterday)

    - `"User lives in Berlin"` (from 1 year ago)

    - `"User is in Lisbon"` (from yesterday)


    As a result, the agent generates `npm` commands and gives Lisbon local-tax
    advice as if the user moved there permanently.

    Design a memory update and conflict-resolution pipeline to fix this.
  hints:
    - >-
      Use retrieve-then-reconcile (`ADD`/`UPDATE`/`SUPERSEDE`/`NOOP`), track
      `is_active` + `valid_at` timestamps, and separate temporary events from
      permanent facts.
  answer: >
    1. **Retrieve-then-reconcile pipeline:** Before inserting a new fact, fetch
    the top `5` semantically similar active memories for that `user_id`. Ask a
    small structured-output reconciler to decide per existing match: `NOOP`
    (already known), `SUPERSEDE` (contradicts old fact -> mark old `is_active =
    false`, `superseded_by = new_id`), `UPDATE` (merges/refines), or `ADD`
    (orthogonal).

    2. **Temporal scoping:** Classify extracted facts with `durability`:
    `"permanent"` vs. `"temporary"` (with `expires_at`). `"In Lisbon this week"`
    gets a 7-day TTL and does *not* supersede `"Lives in Berlin"`.

    3. **Per-user serialization:** Serialize reconciliation jobs per `user_id`
    so concurrent turns do not race and create duplicates.
---

## Beginner

**Memory updates and conflicts** happen when new information about a user changes, refines, or contradicts what the agent previously saved. If an agent only ever *adds* new memories without checking old ones, it will eventually hold both `"User prefers dark mode"` and `"User prefers light mode"` at the same time—and guess wrong.

**Analogy:** Updating a contact's phone number in your address book. You do not keep five outdated phone numbers marked active; you replace or archive the old number and mark the new one as current.

```mermaid
flowchart TD
  New["New Extracted Fact"] --> Search["Find top-k similar active memories"]
  Search --> Judge["Reconciler: ADD, UPDATE, SUPERSEDE, or NOOP?"]
  Judge -- "NOOP" --> Skip["Ignore duplicate"]
  Judge -- "ADD" --> Insert["Insert new active memory"]
  Judge -- "SUPERSEDE" --> Archive["Mark old is_active=false & insert new"]
  Judge -- "UPDATE" --> Merge["Update existing record + timestamp"]
```

### When conflict resolution is essential
- **Evolving preferences & project state:** Tech stacks, team roles, pricing tiers, and personal preferences change over weeks and months.
- **Multi-month assistants:** Any memory store that lives longer than a few sessions will accumulate duplicates and contradictions without reconciliation.

### When simple `UPSERT` by key is enough
- **Fixed profile attributes:** Fields like `preferred_language` or `timezone` in a relational user-settings table can use a plain SQL `ON CONFLICT DO UPDATE` without an LLM reconciler.

## Intermediate

Production memory systems use a **retrieve-then-reconcile** loop: for each candidate memory, fetch its closest existing neighbors for that `user_id` and decide whether to `ADD`, `UPDATE`, `SUPERSEDE`, or `NOOP`.

### Trade-offs and failure modes
- **In-place overwrite vs. append-with-supersede:** Overwriting the old row keeps the table tiny, while soft-superseding (`is_active = false`, `valid_to = now()`, `superseded_by = new_id`) preserves an audit trail and lets you answer `"What did the user use last year?"` or undo bad updates.
- **Permanent vs. temporary facts:** A user saying `"I'm in Tokyo until Friday"` is episodic/temporary, not a permanent relocation. Without a `ttl` / `expires_at` field, a naive reconciler may overwrite `"Lives in London"`.
- **Concurrent write races:** If two background extraction jobs for the same user run at once, both can read the same snapshot and insert duplicate facts. Partitioning worker queues by `user_id` or using DB row locks prevents races.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Candidate neighbors `k` | `5–10` similar memories | Gives the reconciler enough context to spot contradictions |
| Similarity threshold | `0.70–0.85` cosine | Avoids comparing completely unrelated memories |
| Temporary memory TTL | `1–14 days` | Automatically expires short-lived travel/task context |
| Concurrency control | 1 active writer per `user_id` | Prevents duplicate inserts from parallel turns |

### Common mistakes
- **Append-only memory tables:** Leads to contradictory prompts and wasted retrieval slots.
- **Deleting old facts silently without timestamps:** Makes debugging `"Why did the agent think X?"` very hard.
- **Ignoring `NOOP`:** Re-saving the same fact every time a user mentions it inflates the store with duplicates.

## Worked Example

This Python reconciler fetches similar active memories for a user and applies `ADD`, `NOOP`, or `SUPERSEDE` atomically inside a database transaction.

```python
from typing import Literal
from pydantic import BaseModel

class ReconcileAction(BaseModel):
    action: Literal["ADD", "NOOP", "SUPERSEDE"]
    target_memory_id: str | None = None  # Required when action == "SUPERSEDE"
    reason: str

async def reconcile_and_save(db, user_id: str, new_fact: str, new_vec: list[float]) -> str:
    neighbors = await db.fetch(
        """
        SELECT id, content, updated_at
        FROM agent_memories
        WHERE user_id = $1 AND is_active = TRUE
        ORDER BY embedding <=> $2
        LIMIT 5
        """,
        user_id,
        new_vec,
    )

    if not neighbors:
        await insert_active_memory(db, user_id, new_fact, new_vec)
        return "ADD"

    decision = await small_llm_structured(
        system=(
            "Compare candidate_fact against existing_memories. "
            "Return NOOP if already covered, SUPERSEDE with target_memory_id if it contradicts/replaces one, "
            "or ADD if it is a new non-conflicting fact."
        ),
        user={"candidate_fact": new_fact, "existing_memories": [dict(n) for n in neighbors]},
        schema=ReconcileAction,
        temperature=0.0,
    )

    if decision.action == "NOOP":
        return "NOOP"

    async with db.transaction():
        new_id = await insert_active_memory(db, user_id, new_fact, new_vec)
        if decision.action == "SUPERSEDE" and decision.target_memory_id:
            await db.execute(
                """
                UPDATE agent_memories
                SET is_active = FALSE, superseded_by = $1
                WHERE id = $2 AND user_id = $3
                """,
                new_id,
                decision.target_memory_id,
                user_id,
            )
    return decision.action
```
