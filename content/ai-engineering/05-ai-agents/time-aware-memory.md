---
slug: time-aware-memory
number: 232
title: Time-aware Memory
track: ai-agents
summary: >-
  Attaching timestamps, TTLs, and decay to memories so stale facts lose
  priority.
prerequisites:
  - long-term-memory
  - memory-retrieval
related:
  - memory-updates-and-conflicts
  - memory-consolidation
  - checkpoint-pruning
quiz:
  beginner:
    - question: Why do agent memory systems need timestamps and time-aware scoring?
      options:
        - >-
          Because facts change over time, and stale memories should not outweigh
          recent ones
        - Because vector embeddings automatically expire after 10 seconds
        - Because LLMs cannot read dates in ISO format
        - To increase database storage usage
      answer: 0
      explanation: >-
        A user's current role, active sprint goal, or travel city changes over
        time. Time-aware scoring ensures recent facts rank higher than outdated
        ones.
    - question: What is a TTL (Time-To-Live) on an episodic or temporary memory?
      options:
        - The maximum number of tokens in a system prompt
        - >-
          An expiration duration after which a temporary memory is automatically
          archived or deleted
        - The time it takes to fine-tune a model
        - The network latency of an HTTP call
      answer: 1
      explanation: >-
        Temporary facts like "I'm debugging checkout-service today" or "I'm in
        London this week" should carry a TTL so they expire instead of haunting
        the user months later.
    - question: >-
        What happens if a retrieval pipeline ranks memories purely by semantic
        similarity?
      options:
        - The database automatically deletes old rows
        - Only memories from today are ever returned
        - >-
          An old, detailed memory from last year can outrank a brief, newer
          update from yesterday
        - Cosine similarity becomes negative
      answer: 2
      explanation: >-
        Semantic similarity ignores when a memory was created. Without a recency
        term or TTL, stale facts frequently surface on matching queries.
  intermediate:
    - question: >-
        Why should durable profile facts (like "allergic to peanuts") use a
        different decay curve or TTL than situational facts ("working on Q3
        budget")?
      options:
        - Durable facts should never be stored in a database
        - Decay curves only work on integer columns
        - Situational facts never change
        - >-
          Applying aggressive time decay to permanent traits would cause the
          agent to forget critical long-term facts
      answer: 3
      explanation: >-
        A single decay rate fails for both: fast decay forgets core traits,
        while no decay keeps stale weekly tasks forever. Partition memories by
        durability tier (`permanent`, `medium`, `ephemeral`).
    - question: >-
        What is the difference between `created_at` (or `valid_from`) and
        `last_accessed_at` in time-aware retrieval?
      options:
        - >-
          `created_at`/`valid_from` tracks when a fact was true, while
          `last_accessed_at` tracks how recently it was useful (reinforcement)
        - They are always identical timestamps
        - '`last_accessed_at` deletes the row on read'
        - '`created_at` is only used for SQL indexes'
      answer: 0
      explanation: >-
        Tracking both lets you support temporal queries ("what was true in Q1?")
        and optionally boost frequently used memories while letting unused
        episodic notes decay.
    - question: >-
        When injecting retrieved memories into the prompt, why should you
        include human-readable timestamps alongside each memory?
      options:
        - To make the prompt longer for prompt caching
        - >-
          So the LLM can reason about relative recency and avoid treating a
          6-month-old note as happening today
        - Because JSON cannot serialize strings without dates
        - To disable tool calling
      answer: 1
      explanation: >-
        Showing `[2026-10-12] User started migrating to v2 API` gives the model
        crucial temporal grounding.
scenario:
  prompt: |
    A personal productivity agent remembers things users mention in chat. Six
    months ago, a user said "I'm preparing a board deck this week" and "I'm
    allergic to shellfish." Yesterday, the user asked "What should I focus on
    before dinner?" and the agent reminded them about the 6-month-old board
    deck—while forgetting their shellfish allergy because it had decayed below
    the threshold.

    Redesign the memory model with time-aware tiers, decay, and TTLs to fix
    both bugs.
  hints:
    - Separate ephemeral/situational memories from durable traits.
    - >-
      Combine semantic similarity with tier-appropriate recency scoring and
      explicit TTLs.
  answer: |
    1. **Classify durability at extraction time:** Tag each memory with a tier:
       - `ephemeral` (e.g., "preparing board deck this week"): assign an
         explicit `expires_at` (7–14 days) and fast recency decay.
       - `project` (e.g., "migrating to Postgres 16"): medium decay, 60–90 day
         review/refresh.
       - `durable` (e.g., "allergic to shellfish", explicit rules): no TTL
         expiration and minimal/zero time decay.
    2. **Filter expired rows before ranking:** Exclude `expires_at <= now()` at
       query time (and purge via background job).
    3. **Composite retrieval score:** Rank active memories using
       `w_sim * similarity + w_recency * recency_score(tier, age) + w_imp * importance`
       so durable high-importance facts stay retrievable even when old.
    4. **Timestamp in prompt:** Render each injected memory with its date so
       the LLM understands temporal context.
---

## Beginner

**Time-aware memory** attaches timestamps, expiration times (TTLs), and recency weighting to an agent's stored memories so that fresh facts naturally outrank stale ones and temporary notes expire automatically.

**Analogy:** A whiteboard in your office holds today's to-do list, which you erase at the end of the week. Meanwhile, your emergency contact card stays pinned to the wall all year. Time-aware memory knows the difference between a sticky note for this week and a permanent fact.

```mermaid
flowchart TD
  Extract["Extracted Fact"] --> Tier{"Durability Tier?"}
  Tier -- "Ephemeral: 'this week'" --> TTL["Set expires_at = +7 days, fast decay"]
  Tier -- "Project: 'Q4 launch'" --> Med["Set expires_at = +90 days, medium decay"]
  Tier -- "Durable: 'shellfish allergy'" --> Perm["No TTL, zero decay"]
  TTL --> Query["Retrieval: filter expired + score(similarity, recency, importance)"]
  Med --> Query
  Perm --> Query
```

### When to use time-aware memory
- **Episodic and task context:** Meetings, travel plans, active bugs, or current sprint priorities that become noise once they pass.
- **Evolving preferences:** User roles, tech stacks, or locations where newer statements should naturally outweigh older ones.

### When not to use time-aware memory
- **Immutable historical records:** Financial ledgers or audit logs should keep exact timestamps for lookup, not decay away.

## Intermediate

Pure vector similarity has no concept of time: a detailed paragraph from eight months ago can easily score higher cosine similarity than a short update from yesterday. Time-aware memory solves this by combining **filtering** (TTLs / validity windows) with **composite ranking**.

### Trade-offs and failure modes
- **Uniform decay destroys permanent traits:** Applying exponential time decay equally to *every* memory causes the agent to forget critical long-term facts (allergies, accessibility needs, explicit rules) just because they were mentioned months ago. Always separate durability tiers.
- **Clock & timezone ambiguity:** Relative phrases like "tomorrow" or "next Friday" extracted without resolving against the user's current date and timezone become meaningless later. Always resolve relative dates to absolute ISO timestamps at extraction time.
- **Forgetting *when* something was true:** If you overwrite `valid_from` or omit dates when formatting memories into the prompt, the model may treat a past event as current. Include `[YYYY-MM-DD]` prefixes in the injected context.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Ephemeral TTL | `3–14` days | Auto-expires short-term tasks and travel notes |
| Exponential decay half-life | `14–60` days (non-durable) | Smoothly lowers priority of aging situational facts |
| Recency weight ($w_{recency}$) | `0.15–0.35` of total score | Balances semantic match against freshness |
| Prompt date format | `[YYYY-MM-DD]` prefix | Gives LLM explicit temporal grounding |

### Common mistakes
- **Storing relative time strings ("next Tuesday"):** Always normalize to absolute dates (`2026-12-08`) during memory extraction.
- **Never purging expired TTL rows:** Filter `expires_at > now()` in queries *and* run a periodic cleanup job so dead rows do not bloat vector indexes.

## Worked Example

This Python scoring function filters out expired memories and ranks remaining candidates using a tier-aware composite of semantic similarity, exponential recency decay, and importance.

```python
import math
from datetime import datetime, timezone
from dataclasses import dataclass


@dataclass
class MemoryRecord:
    id: str
    content: str
    tier: str  # "ephemeral" | "project" | "durable"
    importance: float  # 0.0 to 1.0
    created_at: datetime
    expires_at: datetime | None
    similarity: float  # 0.0 to 1.0


HALF_LIFE_DAYS = {"ephemeral": 5.0, "project": 30.0}


def score_memory(mem: MemoryRecord, now: datetime) -> float | None:
    if mem.expires_at and mem.expires_at <= now:
        return None  # Expired TTL

    age_days = max(0.0, (now - mem.created_at).total_seconds() / 86400.0)
    if mem.tier == "durable":
        recency = 1.0  # Durable traits do not decay
    else:
        half_life = HALF_LIFE_DAYS.get(mem.tier, 30.0)
        recency = math.exp(-math.log(2) * age_days / half_life)

    return 0.55 * mem.similarity + 0.25 * recency + 0.20 * mem.importance


def rank_memories(candidates: list[MemoryRecord], top_k: int = 5) -> list[str]:
    now = datetime.now(timezone.utc)
    scored = []
    for m in candidates:
        s = score_memory(m, now)
        if s is not None:
            scored.append((s, m))
    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [f"[{m.created_at:%Y-%m-%d}] {m.content}" for _, m in scored[:top_k]]
```
