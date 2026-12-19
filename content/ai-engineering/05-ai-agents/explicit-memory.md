---
slug: explicit-memory
number: 231
title: Explicit Memory
track: ai-agents
summary: >-
  User-triggered 'remember this' directives stored with high priority and
  editability.
prerequisites:
  - long-term-memory
  - memory-extraction
related:
  - validate-memory-before-saving
  - memory-updates-and-conflicts
  - async-memory-writes
quiz:
  beginner:
    - question: What distinguishes explicit memory from implicit (inferred) memory?
      options:
        - Implicit memory can never be deleted
        - Explicit memory is stored only in GPU VRAM
        - >-
          Explicit memory is intentionally requested or edited by the user,
          rather than silently inferred by the model
        - Explicit memory cannot hold text strings
      answer: 2
      explanation: >-
        Explicit memory captures deliberate user directives—such as "Remember
        that I prefer TypeScript" or editing a saved-memories panel—giving the
        user visibility and control.
    - question: 'Why should users be able to view, edit, and delete explicit memories?'
      options:
        - Because databases require manual SQL edits from end users
        - To disable authentication
        - To increase prompt token usage
        - >-
          To build user trust, fix stale or wrong facts immediately, and support
          privacy/deletion requests
      answer: 3
      explanation: >-
        Editable memories let users correct misunderstandings ("I switched
        jobs") and remove sensitive items without fighting hidden model state.
    - question: >-
        How should explicit memories be prioritized relative to inferred
        observations?
      options:
        - >-
          Higher priority and durability, because the user explicitly asked for
          them to be remembered
        - Lower priority than random chat guesses
        - Ignored unless repeated 10 times
        - Deleted after 5 minutes
      answer: 0
      explanation: >-
        When a user explicitly states a rule or preference, it carries higher
        confidence and should override weaker implicit inferences.
  intermediate:
    - question: >-
        What UX and correctness issue occurs if an explicit "Remember X" tool
        succeeds silently without confirming what was saved?
      options:
        - Prefix cache hits increase
        - >-
          The user does not know whether the agent actually saved the rule or
          misinterpreted what "X" referred to
        - Vector dimensions double
        - JSON parsing becomes impossible
      answer: 1
      explanation: >-
        Showing a concise confirmation ("Saved: Always respond in concise bullet
        points") lets the user spot misinterpretations right away.
    - question: >-
        How should an agent handle a user directive like "Remember my API key is
        sk-live-123" or "Remember my SSN"?
      options:
        - Store it in plain text in the shared vector index
        - Copy it into the global system prompt
        - >-
          Reject or redact secrets and sensitive credentials before saving,
          explaining why they should not be stored in conversational memory
        - Log it to public metrics
      answer: 2
      explanation: >-
        Explicit memory stores are not secret vaults; validation must block
        credentials and high-risk PII (`validate-memory-before-saving`).
    - question: >-
        What happens if a user accumulates 200 explicit "remember this" rules
        and you inject all of them into every system prompt?
      options:
        - Latency drops to zero
        - Rate limits disappear
        - The model automatically merges them into LoRA weights
        - >-
          Prompt bloat, conflicting instructions, and degraded instruction
          following; you need a budget, categories, or selective retrieval
      answer: 3
      explanation: >-
        Even explicit memories need a bounded token budget, conflict checking,
        and periodic user-approved cleanup.
scenario:
  prompt: |
    You are adding a "Remember this" feature to a workplace AI assistant so
    users can say things like "Remember to always format my weekly reports as
    markdown tables" or "Forget that I'm on the mobile team." Users also want a
    Settings UI to inspect and delete saved rules.

    Design the data model, agent tool interface, and conflict/safety handling
    for explicit memory.
  hints:
    - >-
      Model explicit memory as CRUD tools (`save_memory`, `update_memory`,
      `delete_memory`) backed by a relational table.
    - Include validation against secrets and a bounded prompt budget.
  answer: |
    1. **Dedicated relational table:** Store explicit memories in PostgreSQL
       with `(id, user_id, content, source="explicit", priority="high",
       created_at, updated_at)` so the Settings UI can list, edit, and delete
       them deterministically.
    2. **Explicit memory tools:** Expose `save_explicit_memory(fact)`,
       `update_explicit_memory(id, new_fact)`, and `delete_explicit_memory(id)`
       to the agent so "Forget X" maps directly to a deterministic delete/archive
       rather than adding a contradictory "User does NOT want X" note.
    3. **Safety & capacity guardrails:** Validate against secrets/API keys
       before saving, cap total active explicit rules per user (e.g., 50 items
       or 1,500 tokens), and return a clear confirmation in the reply showing
       exactly what was saved or removed.
---

## Beginner

**Explicit memory** is long-term memory that the user deliberately asks the agent to store, update, or forget—either in conversation ("Remember that I prefer metric units") or through a dedicated UI panel. Unlike implicit memory, which the system infers quietly in the background, explicit memory is transparent, user-controlled, and high priority.

**Analogy:** Implicit memory is a friend quietly noticing you always order black coffee. Explicit memory is you handing them a written note that says "Please always book me an aisle seat" and being able to cross it out later if you change your mind.

```mermaid
flowchart TD
  User["User: 'Remember I prefer Python 3.12'"] --> Agent["Agent calls save_explicit_memory"]
  Agent --> Valid{"Passes secret/policy check?"}
  Valid -- "No" --> Reject["Refuse and explain why"]
  Valid -- "Yes" --> DB["Save with source='explicit', priority='high'"]
  DB --> Confirm["Confirm exact saved text to user"]
  UI["Settings UI: View / Edit / Delete"] <--> DB
```

### When to use explicit memory
- **Standing user preferences:** Formatting rules, tone, preferred languages, dietary restrictions, or recurring project conventions.
- **Compliance and user trust:** Giving users direct visibility and a one-click "Forget" control over what the assistant knows about them.

### When not to use explicit memory
- **Secrets and credentials:** Passwords, API keys, and payment details belong in a secrets manager, never in prompt-injected memory.
- **One-off task context:** Temporary constraints ("Make this email extra short") should stay in short-term session history, not permanent memory.

## Intermediate

Explicit memory trades **small UX and tool complexity** for **high user trust and crisp, high-signal personalization**. Because users can both add and delete rules, explicit memory works best when backed by a relational source of truth rather than an append-only vector store.

### Trade-offs and failure modes
- **"Forget X" stored as an append-only note:** If a user says "Forget I live in Seattle" and the system appends a new memory "User no longer lives in Seattle" instead of deleting the old row, both rows may surface in retrieval and confuse the model. Always support true delete or hard supersede on explicit forget requests.
- **Contradictory standing rules:** A user might save "Always be brief" in January and "Always include detailed code examples" in March. Detect conflicts on write (`memory-updates-and-conflicts`) and ask or replace cleanly.
- **Unbounded prompt stuffing:** Injecting every explicit memory unconditionally into the system prompt works for 10 items, but fails at 200 items. Enforce a per-user cap or separate always-on core rules from topic-retrieved memories.
- **Secret leakage:** Users frequently try "Remember my staging DB password is...". Run regex and entropy/secret detectors before persisting (`validate-memory-before-saving`).

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Max explicit memories per user | `25–100` items | Prevents unbounded prompt growth |
| Prompt injection budget | `500–1,500` tokens | Bounds context cost per turn |
| Priority weight | `1.5x–2.0x` over implicit | Ensures explicit rules win ties |
| Confirmation UX | Inline badge or summary | Lets users catch misinterpretations immediately |

### Common mistakes
- **Only exposing `save_memory` without `delete_memory`:** Users need an equally reliable way to remove or correct saved facts.
- **Storing explicit memories only as unindexed blobs:** Store structured IDs and timestamps so the UI and agent tools can target exact records.

## Worked Example

This Python tool set gives an agent deterministic `save_explicit_memory` and `forget_explicit_memory` tools with secret rejection, capacity limits, and clean confirmation messages.

```python
import re

SECRET_PATTERN = re.compile(r"(sk-[a-zA-Z0-9]{16,}|AKIA[0-9A-Z]{16}|-----BEGIN .* KEY-----)")
MAX_EXPLICIT_MEMORIES = 50


async def save_explicit_memory(user_id: str, fact: str) -> str:
    cleaned = fact.strip()
    if len(cleaned) < 4 or len(cleaned) > 300:
        return "Memory must be between 4 and 300 characters."
    if SECRET_PATTERN.search(cleaned):
        return "Refused: cannot store API keys, tokens, or private keys in memory."

    count = await memory_db.count_explicit(user_id)
    if count >= MAX_EXPLICIT_MEMORIES:
        return f"Memory limit ({MAX_EXPLICIT_MEMORIES}) reached. Please delete an old rule first."

    mem_id = await memory_db.insert(
        user_id=user_id, content=cleaned, source="explicit", priority="high"
    )
    return f"Saved explicit memory [{mem_id}]: {cleaned}"


async def forget_explicit_memory(user_id: str, memory_id: str) -> str:
    deleted = await memory_db.delete_owned(user_id=user_id, memory_id=memory_id)
    if not deleted:
        return f"No explicit memory found with id {memory_id}."
    return f"Deleted memory [{memory_id}]."
```
