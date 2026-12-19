---
slug: crud-apis
number: 355
title: CRUD APIs
track: fde-backend
summary: >-
  Designing resource-oriented Create, Read, Update, and Delete endpoints with
  proper HTTP semantics, pagination, filtering, and optimistic concurrency.
verifiedAt: "2026-12-04"
sources:
  - title: RFC 9110 — HTTP Semantics (Methods & Status Codes)
    org: IETF RFC Editor
    url: https://www.rfc-editor.org/info/rfc9110
    type: standard
    verifiedAt: "2026-12-04"
  - title: FastAPI Path Operations Tutorial
    org: FastAPI
    url: https://fastapi.tiangolo.com/tutorial/first-steps/
    type: official-doc
    verifiedAt: "2026-12-04"
prerequisites:
  - rest-apis
  - http-and-status-codes
related:
  - fastapi
  - input-validation-pydantic
  - pagination
quiz:
  beginner:
    - question: Which HTTP method is typically used for a partial update to an existing resource?
      options:
        - GET
        - POST
        - PATCH
        - DELETE
      answer: 2
      explanation: >-
        PATCH applies partial modifications to a resource, whereas PUT replaces
        the target representation and POST typically creates a new resource.
    - question: What status code should a POST endpoint return when it successfully creates a new resource?
      options:
        - 200 OK or 201 Created (with Location header)
        - 204 No Content
        - 304 Not Modified
        - 404 Not Found
      answer: 0
      explanation: >-
        201 Created is the standard HTTP status for resource creation,
        optionally including a Location header pointing to the new resource URI.
    - question: Why must collection GET endpoints enforce pagination?
      options:
        - To make URLs longer
        - To bound memory, database query time, and response payload size as tables grow
        - Because HTTP forbids returning arrays
        - To disable browser caching
      answer: 1
      explanation: >-
        Unbounded SELECT * endpoints can exhaust server memory and time out as
        soon as a customer table grows to hundreds of thousands of rows.
  intermediate:
    - question: How do you prevent lost updates when two users edit the same record concurrently via PATCH/PUT?
      options:
        - Disable caching headers
        - Require an ETag / If-Match header or a version column check and return 409 Conflict / 412 Precondition Failed on mismatch
        - Use GET instead of PATCH
        - Retry the write in a loop without checking versions
      answer: 1
      explanation: >-
        Optimistic concurrency control (via version numbers or HTTP ETag +
        If-Match) detects stale writes instead of silently overwriting newer data.
    - question: Why are separate Create, Update, and Response schemas important in FastAPI CRUD APIs?
      options:
        - To double the codebase size
        - To prevent mass-assignment vulnerabilities (e.g., users setting is_admin or id) and hide internal fields
        - Because Pydantic only supports one field per model
        - To bypass OpenAPI documentation generation
      answer: 1
      explanation: >-
        Dedicated input/output schemas prevent callers from injecting privileged
        fields and keep internal database columns out of API responses.
    - question: When is keyset (cursor) pagination preferred over OFFSET/LIMIT pagination?
      options:
        - Only for tables with fewer than 10 rows
        - On large or frequently updated tables where high OFFSET values scan and discard many rows
        - When random page jumping (e.g., page 500) is the primary requirement
        - When sorting is not needed
      answer: 1
      explanation: >-
        OFFSET N still scans and discards N rows and drifts when rows are
        inserted; cursor pagination uses an indexed WHERE (created_at, id) < ...
        for consistent O(log n) performance.
scenario:
  prompt: >-
    A customer reports that when two operators edit the same workflow rule
    simultaneously, the second save silently overwrites the first operator's
    changes, and listing rules times out when a tenant has 150,000 rules.
  hints:
    - Address concurrent updates with optimistic concurrency (version / ETag).
    - Address large list timeouts with bounded pagination and indexed filters.
  answer: >-
    Add a `version` column (or ETag/If-Match) checked in the UPDATE WHERE clause,
    returning 409 Conflict if the version changed; enforce cursor-based
    pagination with a capped `limit` (e.g., max 100) and an indexed sort key on
    the list endpoint.
---

## Beginner

CRUD (Create, Read, Update, Delete) APIs are the backbone of almost every customer-facing application. Clean CRUD design maps business entities to predictable HTTP methods, status codes, and validation schemas.

### HTTP Mapping

| Operation | Method | Path | Typical Success Status |
| :--- | :--- | :--- | :--- |
| **Create** | `POST` | `/v1/projects` | `201 Created` |
| **List** | `GET` | `/v1/projects?limit=20` | `200 OK` |
| **Read one** | `GET` | `/v1/projects/{id}` | `200 OK` (or `404`) |
| **Partial Update** | `PATCH` | `/v1/projects/{id}` | `200 OK` |
| **Delete** | `DELETE` | `/v1/projects/{id}` | `204 No Content` |

### Core Guardrails

- **Separate Input & Output Models**: Never bind your ORM table model directly to request bodies; use explicit `ProjectCreate`, `ProjectUpdate`, and `ProjectOut` schemas so callers cannot inject privileged fields such as `id`, `role`, or `is_admin`.
- **Scoped Queries**: Always filter by `tenant_id` or authenticated owner to prevent IDOR/BOLA vulnerabilities across customer workspaces.
- **Consistent Error Envelopes**: Return structured JSON error payloads (`code`, `message`, `request_id`) for `400`, `404`, `409`, and `422` responses so frontend clients and third-party integrators can handle failures deterministically without parsing HTML or stack traces.

## Intermediate

### Production CRUD Patterns

1. **Bounded Pagination**: Cap `limit` (e.g., default `20`, max `100`). Prefer cursor/keyset pagination (`?cursor=...`) over `OFFSET` on large, active tables, because `OFFSET` scans and discards skipped rows and produces duplicate or skipped items when new rows are inserted mid-scroll.
2. **Optimistic Concurrency**: Include a `version` integer (or `ETag` + `If-Match`). Update with `WHERE id = :id AND version = :expected_version`; if zero rows are updated, return `409 Conflict` so clients refresh stale state instead of silently overwriting a colleague's edits.
3. **Soft Delete vs Hard Delete**: Use `deleted_at` timestamps when audit trails or undo are required, while honoring retention/GDPR hard-delete policies and ensuring unique constraints account for soft-deleted rows.
4. **Idempotent Creation**: Support an `Idempotency-Key` header on `POST` endpoints that trigger billing or external side effects so client retries do not create duplicates.
5. **Filtering & Sorting Allowlists**: Validate `sort_by` and filter fields against explicit allowlists rather than interpolating user strings into dynamic SQL or ORM `getattr` calls, preventing injection and unexpected full-table scans.

## Worked Example

```python
from fastapi import FastAPI, HTTPException, Query
from pydantic import BaseModel, Field

app = FastAPI()


class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)


class TaskUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    version: int = Field(ge=1)


class TaskOut(BaseModel):
    id: int
    title: str
    version: int


TASKS: dict[int, TaskOut] = {}


@app.post("/v1/tasks", response_model=TaskOut, status_code=201)
def create_task(payload: TaskCreate) -> TaskOut:
    task_id = len(TASKS) + 1
    task = TaskOut(id=task_id, title=payload.title, version=1)
    TASKS[task_id] = task
    return task


@app.patch("/v1/tasks/{task_id}", response_model=TaskOut)
def update_task(task_id: int, payload: TaskUpdate) -> TaskOut:
    existing = TASKS.get(task_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Task not found")
    if existing.version != payload.version:
        raise HTTPException(status_code=409, detail="Version conflict; refresh and retry")
    updated = TaskOut(
        id=task_id,
        title=payload.title or existing.title,
        version=existing.version + 1,
    )
    TASKS[task_id] = updated
    return updated


@app.get("/v1/tasks", response_model=list[TaskOut])
def list_tasks(limit: int = Query(default=20, ge=1, le=100)) -> list[TaskOut]:
    return list(TASKS.values())[:limit]
```
