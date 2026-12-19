---
slug: checkpoint-pruning
number: 236
title: Checkpoint Pruning
track: ai-agents
summary: >-
  Expiring old agent checkpoints to bound database growth while retaining active
  threads.
prerequisites:
  - state-and-checkpoints
  - langgraph
related:
  - time-aware-memory
  - database-indexing
  - context-compaction
quiz:
  beginner:
    - question: Why do stateful agent frameworks need checkpoint pruning?
      options:
        - >-
          Because every step of every agent run writes a state snapshot, which
          grows storage rapidly over time
        - Because LLMs cannot run if a database has more than 10 rows
        - To delete active user sessions mid-conversation
        - To disable crash recovery
      answer: 0
      explanation: >-
        Checkpointing every graph node or tool step creates many state snapshots
        per conversation. Without pruning, checkpoint tables grow unboundedly
        and slow down queries and backups.
    - question: Which checkpoints should NEVER be pruned prematurely?
      options:
        - Completed threads from 2 years ago
        - >-
          Active threads and threads paused waiting for human-in-the-loop
          approval
        - Temporary debug runs from last month
        - Intermediate step snapshots of closed threads
      answer: 1
      explanation: >-
        Active runs and paused human-in-the-loop workflows still need their
        latest checkpoint to resume execution cleanly.
    - question: >-
        What is the difference between pruning intermediate step checkpoints and
        deleting a thread's final state?
      options:
        - Deleting intermediate steps breaks SQL indexes
        - There is no difference
        - >-
          You can prune intermediate step-by-step snapshots soon after a run
          finishes while keeping the latest checkpoint longer for follow-up
          turns
        - Keeping intermediate steps reduces disk usage
      answer: 2
      explanation: >-
        A 12-step agent run creates 12 checkpoints; once it finishes, you rarely
        need steps 1–11 for normal resume—only step 12 (the latest state).
  intermediate:
    - question: >-
        What database performance issue happens when a `checkpoints` table grows
        to tens of millions of unpruned JSONB/blob rows?
      options:
        - Prompt caching stops working on the LLM API
        - Vector cosine similarity turns negative
        - Python `asyncio` stops scheduling coroutines
        - >-
          Index bloat, slower `ORDER BY step DESC LIMIT 1` lookups, and
          expensive vacuum/backup times
      answer: 3
      explanation: >-
        Large unpruned checkpoint tables bloat B-tree indexes and heap pages,
        degrading checkpoint read/write latency on active threads.
    - question: >-
        Why is batched deletion (e.g., deleting 5,000 expired rows per batch)
        preferred over a single massive `DELETE FROM checkpoints` query?
      options:
        - >-
          A single giant `DELETE` holds long locks, spikes WAL/replication lag,
          and can stall live agent writes
        - SQL databases do not support `WHERE` clauses on `DELETE`
        - Batched deletes bypass primary keys
        - Single deletes are faster on 100M rows without locks
      answer: 0
      explanation: >-
        Deleting in small indexed batches with brief pauses keeps lock
        contention, I/O spikes, and replication lag low in production.
    - question: >-
        How should you handle checkpoint retention when a workflow has
        compliance or replay audit requirements?
      options:
        - Delete everything immediately after the turn
        - >-
          Compact or archive finished run traces to cold object storage (S3)
          before pruning hot database checkpoints
        - Store all checkpoints in browser cookies
        - Disable checkpointing altogether
      answer: 1
      explanation: >-
        Exporting completed run logs to cheap object storage (S3) satisfies
        audit/debugging needs while keeping the hot Postgres checkpoint table
        small and fast.
scenario:
  prompt: |
    Your LangGraph-based support agent saves a checkpoint at every node
    transition in PostgreSQL. After 4 months in production, the `checkpoints`
    table has grown to 450 GB, causing slow checkpoint reads and autovacuum
    pressure. About 85% of rows are intermediate step snapshots from threads
    that finished weeks ago, while 2% of threads are paused waiting on
    human-in-the-loop approvals that can take up to 14 days.

    Design a checkpoint pruning strategy that reclaims space safely without
    breaking active or paused workflows.
  hints:
    - >-
      Separate retention rules for intermediate snapshots vs. latest thread
      checkpoints vs. paused HITL threads.
    - >-
      Use indexed expiration or batched deletes, and optionally archive before
      pruning.
  answer: |
    1. **Tiered retention policy:**
       - **Intermediate snapshots** (`step < latest_step` on completed threads):
         prune after **24–72 hours** (keeping only the latest checkpoint per
         thread for continuation).
       - **Completed threads' latest checkpoint:** prune after **30 days** of
         inactivity (after archiving final summary/trace to S3 if needed).
       - **Paused HITL threads** (`status = 'waiting_approval'`): exempt from
         short TTLs; retain for at least **30 days** (longer than the 14-day
         approval window) before expiring with a clean cancellation notice.
    2. **Index for pruning:** Add a partial or composite index on
       `(status, updated_at)` so cleanup queries do not full-scan 450 GB.
    3. **Batched deletes:** Run a scheduled background job deleting in small
       batches (e.g., `LIMIT 5000` per transaction) during off-peak hours to
       avoid table locks and WAL spikes.
---

## Beginner

**Checkpoint pruning** is the scheduled cleanup of old or intermediate agent state snapshots from your database. Stateful agents save a checkpoint after every step so they can recover from crashes or pause for human input—but if you never expire old checkpoints, your database fills up with millions of dead snapshots.

**Analogy:** Video games auto-save at every room so you do not lose progress if the console crashes. Once you finish the level, you do not need to keep 400 room-by-room auto-saves from three months ago—you keep only your latest save (or archive it) and clear out the old intermediate ones.

```mermaid
flowchart TD
  Table["Checkpoints Table"] --> Classify{"Thread & Step Status?"}
  Classify -- "Active or Paused HITL" --> Keep["Retain all needed state"]
  Classify -- "Completed > 24h: intermediate steps" --> PruneInt["Prune older steps (keep latest)"]
  Classify -- "Inactive > 30d: whole thread" --> Archive["Optional archive to S3 -> Batched Delete"]
```

### When to use checkpoint pruning
- **Any checkpointed agent in production:** LangGraph, Temporal, or custom state machines that persist per-step JSONB/blob state.
- **High-turn-count workflows:** Coding or research agents taking 10–30 steps per run generate 10x–30x more checkpoint rows than user messages.

### When not to prune aggressively
- **Active or paused human-in-the-loop threads:** Never expire a thread that is still waiting on a human approval or async webhook.

## Intermediate

Checkpoint pruning balances **storage cost and database query speed** against **time-travel debugging and thread resumption**. Most production bloat comes not from active users, but from retaining every intermediate step of completed runs forever.

### Trade-offs and failure modes
- **Pruning paused HITL workflows:** If a naive cron deletes all checkpoints older than 7 days, a workflow paused for a 10-day manager approval crashes when the manager finally clicks "Approve." Always key pruning off `thread_status` and `last_activity_at`, not just `created_at`.
- **Large `DELETE` lock & WAL spikes:** Running `DELETE FROM checkpoints WHERE created_at < ...` across millions of rows locks pages, bloats dead tuples, and spikes replication lag. Always delete in small indexed batches (`LIMIT 1,000–5,000`).
- **Losing debugging traces:** If you prune intermediate checkpoints after 24 hours, you lose step-by-step replay for older incidents unless you ship lightweight execution traces (`opentelemetry-for-llms` / S3) separately from hot database state.
- **Orphaned child rows:** Checkpointing systems often use multiple tables (`checkpoints`, `checkpoint_writes`, `blobs`). Prune in dependency order or use cascading cleanup so orphaned blobs do not leak storage.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Intermediate step retention | `1–7` days post-completion | Reclaims 80%+ of rows quickly while preserving recent replay |
| Latest-checkpoint retention | `14–90` days inactive | Allows users to resume recent conversations |
| Paused HITL grace period | `>= 2x` max approval SLA | Prevents breaking long-lived human approvals |
| Delete batch size | `1,000–5,000` rows | Keeps locks, I/O, and WAL lag minimal |

### Common mistakes
- **No index on `(status, updated_at)`:** Causes every nightly pruning job to sequentially scan a huge table.
- **Storing huge raw tool outputs inside every checkpoint:** Compact or externalize large blobs (e.g., to S3) before checkpointing (`context-compaction`) so each row stays small in the first place.

## Worked Example

This PostgreSQL batched-pruning query safely removes intermediate checkpoints for completed threads older than 48 hours without touching active or paused `waiting_approval` threads.

```sql
-- 1. Supporting index for fast, non-blocking batch selection
CREATE INDEX IF NOT EXISTS idx_checkpoints_prune
ON checkpoints (status, updated_at)
WHERE status = 'completed';

-- 2. Batched delete: prune intermediate steps of completed runs older than 48h,
-- keeping only the latest step per thread (and never touching active/paused runs).
WITH to_delete AS (
  SELECT c.checkpoint_id
  FROM checkpoints c
  WHERE c.status = 'completed'
    AND c.updated_at < NOW() - INTERVAL '48 hours'
    AND c.step_num < (
      SELECT MAX(c2.step_num)
      FROM checkpoints c2
      WHERE c2.thread_id = c.thread_id
    )
  ORDER BY c.updated_at ASC
  LIMIT 2000
)
DELETE FROM checkpoints
WHERE checkpoint_id IN (SELECT checkpoint_id FROM to_delete);
```
