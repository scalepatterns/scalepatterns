---
slug: state-and-checkpoints
number: 207
title: State and Checkpoints
track: ai-agents
summary: >-
  Persisting agent graph state at each step for crash recovery, replay, and
  pause/resume.
prerequisites:
  - the-agent-loop
related:
  - langgraph
  - human-in-the-loop
  - checkpoint-pruning
quiz:
  beginner:
    - question: What is an agent "checkpoint"?
      options:
        - >-
          A saved snapshot of the agent's full state at a specific step in a
          thread
        - A unit test that checks prompt spelling
        - An SSL certificate stored in DNS
        - A GPU hardware overclocking profile
      answer: 0
      explanation: >-
        A checkpoint captures the agent's messages, variables, and next-step
        pointer at a point in time so execution can resume or be inspected
        later.
    - question: Why do multi-step agents need persistent checkpoints in production?
      options:
        - To avoid ever writing SQL queries
        - >-
          To recover from worker crashes, support multi-turn threads across
          servers, and enable async human approvals
        - To make LLM inference 10x faster per token
        - To bypass authentication on user accounts
      answer: 1
      explanation: >-
        Without persistence, any container restart, timeout, or multi-hour
        approval pause wipes out intermediate tool outputs and progress.
    - question: >-
        What key is typically used to look up and isolate a user's checkpointed
        conversation?
      options:
        - The LLM's temperature setting
        - The server's MAC address
        - A `thread_id` (plus tenant/user ownership check)
        - A hardcoded global string `"default"`
      answer: 2
      explanation: >-
        Each conversation or workflow run gets a unique `thread_id`, and the
        backend must verify the authenticated user owns that `thread_id`.
  intermediate:
    - question: >-
        If an agent crashes at step 4 after executing a `charge_card` tool at
        step 3, how do checkpoints prevent double-charging on resume?
      options:
        - Checkpoints delete the database table
        - Checkpoints automatically refund credit cards on crash
        - Checkpoints disable all network calls permanently
        - >-
          Resuming from the step-3 checkpoint replays from after `charge_card`
          instead of re-running steps 1–3 from scratch
      answer: 3
      explanation: >-
        Step-level checkpointing records that step 3 already completed with its
        tool result, so recovery resumes at step 4 (paired with idempotency keys
        for in-flight crashes during step 3 itself).
    - question: >-
        What happens to database storage if you save full `State` snapshots
        (including growing message lists) at every step of 100,000 agent runs
        without pruning?
      options:
        - >-
          Checkpoint tables grow quadratically with conversation length,
          inflating storage cost and backup times
        - PostgreSQL automatically deletes old rows every 5 minutes
        - JSONB columns shrink to 0 bytes after 24 hours
        - LLM latency drops to zero
      answer: 0
      explanation: >-
        Because each checkpoint snapshots accumulating state, long threads
        generate large write amplification and storage growth unless pruned or
        archived via TTL policies.
    - question: >-
        Why is "time-travel" (replaying from an earlier `checkpoint_id`) useful
        for debugging agents?
      options:
        - It lets users edit past timestamps on bank transfers
        - >-
          Engineers can fork from a specific past step, tweak a prompt or tool
          fix, and re-run without repeating earlier steps
        - It disables Pydantic validation
        - It converts open-weight models into closed APIs
      answer: 1
      explanation: >-
        Checkpoints record an immutable history of `(thread_id, checkpoint_id)`
        states, making deterministic replay and root-cause debugging practical.
scenario:
  prompt: >
    Your background document-processing agent runs 8-step workflows and stores a
    full JSON checkpoint in PostgreSQL after every step.

    After 2 months in production:

    - The `checkpoints` table has grown to 180 GB because each step stores raw
    200 KB extracted PDF text inside `state["raw_text"]`.

    - When a pod restarts mid-step, a `send_webhook` tool occasionally fires
    twice.


    How would you fix both the storage bloat and the duplicate webhook risk?
  hints:
    - >-
      Keep large blobs out of state (store in S3/object storage with a URI
      reference) and add checkpoint pruning.
    - Pair checkpointing with idempotency keys for side-effecting steps.
  answer: >
    1. **Slim down state payloads:** Store the 200 KB extracted PDF text in
    object storage (S3) or a dedicated artifact table, and keep only the
    `s3_uri` and short summary in agent `State`.

    2. **Checkpoint retention / pruning:** Add a background pruning job (TTL or
    keep-latest-N checkpoints after a thread completes) so finished workflows do
    not retain 8 full snapshots forever.

    3. **Idempotent side effects:** Checkpointing only protects *completed*
    steps; if a pod dies mid-step after `send_webhook` succeeds but before the
    checkpoint commits, replay will re-run that step. Attach a deterministic
    idempotency key (`f"{thread_id}:{step_name}"`) to `send_webhook` so retries
    are safe.
---

## Beginner

**State and checkpoints** are how an AI agent remembers where it is during a multi-step task. **State** is the structured data passed between steps (messages, extracted facts, tool results, step counts). A **checkpoint** is a saved snapshot of that state written to storage after each step so the agent can recover from crashes, pause for human input, or continue a conversation later.

**Analogy:** Playing a video game with auto-save at every level. If the power goes out (a server crash), you do not restart the entire game from level 1—you reload the last auto-save (checkpoint) and keep going.

```mermaid
flowchart LR
  S1["Step 1: Plan"] -->|"Save CP-1"| DB[("Checkpoint Store")]
  S1 --> S2["Step 2: Tool Call"]
  S2 -->|"Save CP-2"| DB
  S2 --> Crash["Pod Crash!"]
  DB -->|"Reload CP-2"| S3["Step 3: Resume & Answer"]
```

### When to persist checkpoints
- **Multi-turn chat across stateless API replicas:** Any load-balanced backend where turn 2 may hit a different server than turn 1.
- **Long-running or human-approved workflows:** Multi-step jobs that must survive deploys, timeouts, or approval pauses.

### When in-memory state is enough
- **Single-request ephemeral loops:** A fast 2-step lookup that completes inside one HTTP request and has no follow-up turns.

## Intermediate

Checkpointing turns an ephemeral `while` loop into a **durable state machine**. Designing state schemas carefully is critical because every checkpoint serializes and writes state to your database.

### Trade-offs and failure modes
- **Checkpoint frequency vs. write amplification:** Saving after every step gives fine-grained recovery and time-travel debugging, but if `State` contains 50 KB of messages, a 10-step run writes ~500 KB of snapshots. Keeping large payloads in S3 (by reference) keeps checkpoints fast and small.
- **Crash-window duplicates:** A checkpoint is written *after* a node finishes. If a worker crashes *after* calling an external write API but *before* committing the checkpoint, resuming will re-execute that node—so side-effecting tools still require idempotency keys.
- **Authorization on `thread_id`:** Guessing or spoofing a `thread_id` must never load another user's checkpointed conversation; always scope queries by `(tenant_id, user_id, thread_id)`.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Checkpoint backend | PostgreSQL / Redis | Durable ACID storage vs. fast ephemeral TTL cache |
| Retention / TTL | `7–90 days` or latest-N | Bounds database growth via checkpoint pruning |
| Max state payload | `< 50–100 KB` | Offloads raw docs/images to S3 URIs |
| Write mode | Async / per-superstep | Balances durability against step-transition latency |

### Common mistakes
- **Storing non-JSON-serializable objects in state:** DB clients, sockets, or custom classes without serializers fail checkpoint persistence.
- **Never pruning completed threads:** Causes unbounded table growth and slow vacuuming/backups.
- **Trusting client-supplied state:** Clients should send only new user input and `thread_id`; the server loads prior state from its own checkpoint store.

## Worked Example

Below is a minimal PostgreSQL-backed checkpoint pattern in Python showing optimistic step persistence and `user_id` scoping so threads cannot be hijacked across users.

```python
import json
from dataclasses import dataclass

@dataclass
class Checkpoint:
    thread_id: str
    user_id: str
    step: int
    state: dict

async def save_checkpoint(db, cp: Checkpoint) -> None:
    await db.execute(
        """
        INSERT INTO agent_checkpoints (thread_id, user_id, step, state_json)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (thread_id, step) DO UPDATE SET state_json = EXCLUDED.state_json
        """,
        cp.thread_id,
        cp.user_id,
        cp.step,
        json.dumps(cp.state),
    )

async def load_latest_checkpoint(db, thread_id: str, user_id: str) -> Checkpoint | None:
    row = await db.fetchrow(
        """
        SELECT thread_id, user_id, step, state_json
        FROM agent_checkpoints
        WHERE thread_id = $1 AND user_id = $2
        ORDER BY step DESC
        LIMIT 1
        """,
        thread_id,
        user_id,
    )
    if not row:
        return None
    return Checkpoint(
        thread_id=row["thread_id"],
        user_id=row["user_id"],
        step=row["step"],
        state=json.loads(row["state_json"]),
    )
```
