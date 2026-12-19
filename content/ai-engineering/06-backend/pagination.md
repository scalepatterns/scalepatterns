---
slug: pagination
number: 249
title: Pagination
track: ai-backend
summary: >-
  Offset versus keyset/cursor pagination for stable, fast traversal over large
  datasets.
prerequisites:
  - sql-fundamentals
  - rest-api-design
related:
  - database-indexing
  - sqlalchemy-orm
  - fastapi
quiz:
  beginner:
    - question: >-
        Why should list endpoints like `GET /v1/messages` always enforce
        pagination with a maximum `limit`?
      options:
        - JSON does not support arrays larger than 100 items
        - PostgreSQL refuses queries without `LIMIT`
        - >-
          Returning unbounded rows can exhaust API memory, saturate network
          bandwidth, and cause database timeouts
        - Clients prefer making 100 requests for 1 row each
      answer: 2
      explanation: >-
        An unpaginated endpoint works in dev with 20 rows and crashes in
        production when a tenant accumulates 500,000 rows.
    - question: >-
        What happens to `OFFSET` pagination (`LIMIT 20 OFFSET 100000`) as the
        page number grows large?
      options:
        - It gets faster because the database caches every offset
        - It returns rows in random order
        - It automatically switches to keyset pagination
        - >-
          The database still scans and discards the first 100,000 matching rows,
          causing latency to degrade linearly
      answer: 3
      explanation: >-
        `OFFSET N` forces the database to walk past `N` index or table entries
        before returning the next `limit` rows, making deep pages slow.
    - question: What is a "page drift" bug in `OFFSET` pagination on a live feed?
      options:
        - >-
          When new items are inserted at the top while a user pages forward,
          already-seen items shift down and appear again on the next page
        - CSS styles shift on mobile browsers
        - The database deletes old rows automatically
        - Cursors expire after 1 millisecond
      answer: 0
      explanation: >-
        Because `OFFSET` counts row positions from the start, inserting a new
        row shifts every subsequent row's position by 1, causing duplicates (or
        skips on delete).
  intermediate:
    - question: >-
        When implementing keyset (cursor) pagination sorted by `created_at
        DESC`, why must you include a unique tie-breaker column like `id DESC`
        in both `ORDER BY` and the `WHERE` predicate?
      options:
        - PostgreSQL forbids `ORDER BY` on timestamps alone
        - >-
          Multiple rows can share the exact same `created_at` timestamp; without
          a unique tie-breaker, rows sharing that timestamp can be skipped
          between pages
        - Adding `id` doubles the page size
        - It disables index usage
      answer: 1
      explanation: >-
        Tuple comparison `(created_at, id) < (:cursor_ts, :cursor_id)` with a
        matching composite index `(created_at DESC, id DESC)` guarantees a
        strict total ordering with zero skipped rows.
    - question: >-
        How can a cursor-paginated API determine `has_more` without running an
        expensive `SELECT COUNT(*)` query?
      options:
        - Guess based on the current hour
        - Always set `has_more = True`
        - >-
          Fetch `limit + 1` rows; if `limit + 1` rows come back, set `has_more =
          True` and return only the first `limit` rows
        - Run `EXPLAIN` on every request
      answer: 2
      explanation: >-
        The `limit + 1` trick costs one extra row in the index scan and avoids a
        full `COUNT(*)` scan over millions of rows.
    - question: >-
        Why should cursors returned to API clients be opaque (e.g.,
        Base64-encoded) rather than exposing raw SQL column values directly?
      options:
        - Base64 encrypts the cursor with AES-256
        - Browsers reject unencoded query parameters
        - JSON cannot represent strings with timestamps
        - >-
          Opaque cursors discourage clients from manually constructing or
          tampering with internal sort keys and allow changing the cursor
          encoding later
      answer: 3
      explanation: >-
        Encoding the `(created_at, id)` pair as an opaque token (and validating
        it with Pydantic) keeps your internal schema flexible—though remember
        Base64 is encoding, not encryption, so never put secrets in cursors.
scenario:
  prompt: >
    Your RAG platform's `GET /v1/audit-logs?page=500&limit=50` endpoint uses
    `OFFSET 24950 LIMIT 50` plus `SELECT COUNT(*) FROM audit_logs WHERE
    tenant_id = $1`.

    As tenants grow past 1 million audit logs:

    1. Deep page requests take 4+ seconds and spike Postgres CPU.

    2. Users exporting logs complain about duplicate rows when new events arrive
    mid-export.


    Redesign this endpoint with keyset pagination, including the required
    PostgreSQL index.
  hints:
    - 'Replace `OFFSET` with a `(created_at, id)` tuple comparison.'
    - Use `limit + 1` to avoid `SELECT COUNT(*)`.
  answer: >
    1. **Add a composite index:**
       ```sql
       CREATE INDEX idx_audit_logs_tenant_created_id
         ON audit_logs (tenant_id, created_at DESC, id DESC);
       ```
    2. **Switch to keyset (cursor) pagination:**
       ```sql
       SELECT id, action, created_at
       FROM audit_logs
       WHERE tenant_id = $1
         AND (created_at, id) < ($2, $3)  -- omitted on first page
       ORDER BY created_at DESC, id DESC
       LIMIT $4;  -- pass limit + 1
       ```
    3. **Return `next_cursor` and `has_more`:** Fetch `limit + 1` rows (removing
    `SELECT COUNT(*)`). If `len(rows) > limit`, slice to `rows[:limit]`, set
    `has_more = True`, and encode the last row's `(created_at, id)` as an opaque
    `next_cursor`. This gives $O(\log N)$ index seeks at any depth and
    eliminates duplicate rows when new logs arrive.
---

## Beginner

**Pagination** splits large query results into small, bounded pages so an API never tries to load and serialize 500,000 database rows in a single HTTP response.

There are two main approaches:
1. **Offset pagination (`?limit=20&offset=40`):** Simple to build and supports jumping to "Page 5," but gets slower on deep pages and can duplicate or skip rows when data changes.
2. **Keyset (cursor) pagination (`?limit=20&cursor=...`):** Uses the last seen item's sort key (e.g., `(created_at, id)`) to jump straight to the next slice via an index—staying fast even at row 10,000,000.

**Analogy:** Offset pagination is like telling someone "walk past the first 5,000 books on the shelf and hand me the next 20." Keyset pagination is like using a bookmark: "open directly to *this* book ID and hand me the next 20."

```mermaid
flowchart LR
  Client["Client: GET /v1/logs?limit=20"] --> First["Fetch limit + 1 rows"]
  First --> Page1["Return 20 items + next_cursor"]
  Page1 --> Next["Client: GET /v1/logs?limit=20&cursor=abc"]
  Next --> Seek["Index Seek: created_at, id < cursor"]
```

### When offset pagination is fine
- Small, bounded tables (e.g., `< 5,000` rows per tenant) or admin dashboards that genuinely need "Jump to Page 7."

### When keyset pagination is essential
- **High-volume, append-heavy feeds:** Audit logs, chat message history, LLM trace lists, and background job tables.

## Intermediate

Keyset pagination relies on a **deterministic total order** and a **matching composite index**. Without both, cursor pagination either falls back to slow scans or silently drops rows.

### Trade-offs and failure modes
- **Tie-breaker omission:** Two rows created in the same microsecond share `created_at`. Always include a unique column (`id`) as a tie-breaker: `ORDER BY created_at DESC, id DESC` and `(created_at, id) < (:ts, :id)`.
- **Missing composite index:** If your query filters by `tenant_id` and sorts by `(created_at DESC, id DESC)`, you need an index on `(tenant_id, created_at DESC, id DESC)` so Postgres performs an index seek instead of sorting all tenant rows.
- **Expensive `COUNT(*)`:** Computing `total_count` on every page forces Postgres to count all matching rows even when the user only reads page 1. Use `limit + 1` to compute `has_more` cheaply.
- **Base64 is not encryption:** If you Base64-encode a cursor, clients can decode it. Never embed sensitive data in cursors, and always validate decoded cursor values before querying.

### Offset vs Keyset comparison

| Dimension | Offset (`LIMIT / OFFSET`) | Keyset / Cursor |
| --- | --- | --- |
| Deep page performance | $O(\text{offset} + \text{limit})$ — degrades | $O(\log N + \text{limit})$ — constant |
| Live insert stability | Duplicates/skips rows | Stable; no drift |
| Jump to arbitrary page | Yes (`?page=12`) | No (Next / Previous only) |
| Implementation effort | Minimal | Moderate (composite key + cursor codec) |

### Common mistakes
- **Not clamping `limit`:** A client passing `?limit=9999999` can OOM your API pod; enforce `ge=1, le=100` in Pydantic/FastAPI `Query`.
- **Inconsistent sort direction:** Mixing `created_at DESC` with `id ASC` can prevent tuple comparison `(created_at, id) < (...)` from using a single index scan cleanly. Keep both `DESC` (or both `ASC`).

## Worked Example

This Python + SQLAlchemy 2.0 snippet implements stable keyset pagination using `(created_at, id)` tuple comparison, an opaque Base64 cursor, and the `limit + 1` `has_more` check.

```python
import base64
import json
from datetime import datetime
from fastapi import HTTPException, status
from sqlalchemy import Select, select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession


def encode_cursor(created_at: datetime, row_id: int) -> str:
    payload = json.dumps({"ts": created_at.isoformat(), "id": row_id}).encode()
    return base64.urlsafe_b64encode(payload).decode()


def decode_cursor(cursor: str) -> tuple[datetime, int]:
    try:
        data = json.loads(base64.urlsafe_b64decode(cursor.encode()).decode())
        return datetime.fromisoformat(data["ts"]), int(data["id"])
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid pagination cursor"
        ) from exc


async def paginate_logs(
    session: AsyncSession,
    LogModel,
    tenant_id: str,
    limit: int = 20,
    cursor: str | None = None,
) -> dict:
    stmt: Select = (
        select(LogModel)
        .where(LogModel.tenant_id == tenant_id)
        .order_by(LogModel.created_at.desc(), LogModel.id.desc())
        .limit(limit + 1)
    )
    if cursor is not None:
        ts, row_id = decode_cursor(cursor)
        stmt = stmt.where(tuple_(LogModel.created_at, LogModel.id) < (ts, row_id))

    rows = list((await session.scalars(stmt)).all())
    has_more = len(rows) > limit
    items = rows[:limit]
    next_cursor = (
        encode_cursor(items[-1].created_at, items[-1].id) if has_more and items else None
    )
    return {"items": items, "has_more": has_more, "next_cursor": next_cursor}
```
