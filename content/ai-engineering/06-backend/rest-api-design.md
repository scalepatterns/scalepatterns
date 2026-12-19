---
slug: rest-api-design
number: 246
title: REST API Design
track: ai-backend
summary: >-
  Consistent resource naming, filtering, idempotent semantics, and
  backward-compatible evolution.
prerequisites:
  - rest-apis
  - http-and-status-codes
related:
  - pagination
  - idempotency
  - input-validation-pydantic
quiz:
  beginner:
    - question: >-
        Which URL structure follows consistent RESTful resource-naming
        conventions?
      options:
        - GET /v1/assistants/asst_1/threads
        - POST /v1/createAssistantThread
        - DELETE /v1/deleteThreadById?id=5
        - GET /v1/Thread_List
      answer: 0
      explanation: >-
        Use lowercase plural nouns (`/v1/assistants/{id}/threads`) and let HTTP
        methods (`GET`, `POST`, `PATCH`, `DELETE`) express the action.
    - question: >-
        How should filtering and sorting be passed to a collection endpoint like
        `GET /v1/documents`?
      options:
        - Inside a `GET` request JSON body
        - 'As query parameters (e.g., `?status=ready&sort=-created_at`)'
        - In custom HTTP methods like `SEARCH`
        - By creating a new URL path for every filter combination
      answer: 1
      explanation: >-
        Query parameters keep `GET` requests cacheable, bookmarkable, and
        compliant with HTTP proxies (many proxies reject or ignore bodies on
        `GET`).
    - question: >-
        Which change to an existing JSON response is backward-compatible for
        existing clients?
      options:
        - Renaming `created_at` to `createdAt`
        - Changing `tokens` from an integer to a string
        - Adding a new optional field such as `cached_tokens`
        - Removing the `id` field
      answer: 2
      explanation: >-
        Adding optional fields is additive and non-breaking for well-behaved
        clients, whereas renaming, removing, or changing types breaks existing
        parsers.
  intermediate:
    - question: >-
        Why should mutating `POST` endpoints (like starting a paid batch job or
        deducting credits) support an `Idempotency-Key` header?
      options:
        - It encrypts the payload with TLS
        - It converts `POST` into `GET`
        - It bypasses authentication
        - >-
          If a client retries after a network timeout, the server recognizes the
          key and returns the original result instead of executing the mutation
          twice
      answer: 3
      explanation: >-
        An `Idempotency-Key` stored with the request hash and cached response
        makes `POST` safely retryable over unreliable networks.
    - question: >-
        When does URL nesting like
        `/v1/orgs/{org_id}/projects/{proj_id}/docs/{doc_id}/chunks/{chunk_id}`
        become a design smell?
      options:
        - >-
          When nesting exceeds 2 levels and IDs are already globally unique
          (e.g., UUIDs), forcing clients to know every ancestor ID just to fetch
          a chunk
        - Never; deeper nesting is always better
        - Whenever UUIDs are used
        - Only on `DELETE` endpoints
      answer: 0
      explanation: >-
        Keep nesting shallow (max 1–2 levels, like `/v1/documents/{id}/chunks`),
        and expose top-level routes (`/v1/chunks/{chunk_id}`) when resource IDs
        are globally unique.
    - question: >-
        How should you handle a breaking API change that cannot be made
        additively?
      options:
        - Silently overwrite `/v1/` in place on Friday afternoon
        - >-
          Introduce a new version prefix (`/v2/`), keep `/v1/` running during a
          documented deprecation window, and emit `Deprecation` / `Sunset`
          headers
        - Return HTTP 200 with a warning string inside a number field
        - Block all old clients immediately with 500
      answer: 1
      explanation: >-
        Running `/v1/` and `/v2/` side-by-side with clear `Deprecation` and
        `Sunset` headers gives integrators time to migrate safely.
scenario:
  prompt: >
    You are reviewing a PR for a new AI evaluation service API:

    - `POST /v1/runEval` (no idempotency support; triggers a $20 LLM eval run)

    - `GET
    /v1/orgs/{org_id}/workspaces/{ws_id}/datasets/{ds_id}/runs/{run_id}/items/{item_id}`

    - `GET /v1/evals` expects a JSON body `{"status": "failed"}` to filter
    results.


    Identify the three design flaws and propose clean REST API improvements.
  hints:
    - Check verb-based naming and retry safety on the $20 `POST`.
    - Check nesting depth and `GET` request bodies.
  answer: >
    1. **Resource naming & idempotency:** Replace `POST /v1/runEval` with `POST
    /v1/eval-runs` and require/support an `Idempotency-Key` header so client
    retries after timeouts do not trigger duplicate $20 eval runs.

    2. **Shallow nesting:** Replace the 5-level nested URL with
    top-level/1-level routes using globally unique IDs: `GET
    /v1/eval-runs/{run_id}/items` and `GET /v1/eval-items/{item_id}`
    (authorizing tenant/workspace ownership via the caller's auth context).

    3. **Query parameters for `GET` filtering:** Replace the `GET` JSON body
    with query parameters: `GET /v1/eval-runs?status=failed`. Many HTTP clients,
    CDNs, and proxies strip or reject bodies on `GET` requests.
---

## Beginner

**REST API Design** is the discipline of turning product requirements into predictable, consistent HTTP endpoints. Good API design means a developer who has used one endpoint (like `/v1/documents`) can immediately guess how `/v1/evaluations` works—same naming style, same pagination envelope, same error format, and same filtering conventions.

**Analogy:** Well-designed APIs are like standardized road signs across a country. Once you learn what a red octagon and a highway exit number mean in one city, you can drive safely in any other city without re-reading the manual.

```mermaid
flowchart LR
  Noun["Plural Nouns: /v1/eval-runs"] --> Query["Query Params: ?status=failed&limit=20"]
  Noun --> Idem["Idempotency-Key on POST"]
  Noun --> Ver["Additive Evolution or /v2/"]
```

### Core design principles
- **Plural nouns, shallow nesting:** `/v1/documents`, `/v1/documents/{id}/chunks`. Avoid 4-level paths when IDs are unique.
- **Query params for read filters:** `?status=ready&model=gpt-4o-mini&sort=-created_at`.
- **Consistent envelopes:** Use the same JSON error structure and pagination wrapper across every endpoint.

### Additive-first evolution
- Prefer adding new optional fields over renaming or deleting existing ones so older clients continue working without code changes.

## Intermediate

API design decisions are hard to reverse once external clients, SDKs, or agent tools depend on them. Designing for **idempotency**, **evolvability**, and **bounded payloads** upfront prevents painful migrations later.

### Trade-offs and failure modes
- **Opaque vs sequential integer IDs:** Auto-increment integers (`1, 2, 3`) leak business volume and invite ID enumeration if authorization checks are missed. Prefixed random IDs (`doc_01J9...` via UUIDv7 or ULID) are globally unique, sort chronologically, and make debugging logs effortless.
- **Non-idempotent `POST` retries:** For expensive or billable AI operations (`POST /v1/batch-jobs`), network timeouts leave clients unsure if the job started. Supporting an `Idempotency-Key` header lets clients retry safely.
- **Breaking changes without a deprecation path:** Renaming a field or changing `"score": "0.9"` to `0.9` breaks strict consumers. When breaking changes are unavoidable, bump the major version (`/v2/`) and serve `/v1/` with `Deprecation` and `Sunset` headers during migration.

### REST API design checklist

| Area | Recommended convention | Avoid |
| --- | --- | --- |
| Paths | `/v1/documents/{id}` (kebab-case/plural) | `/v1/getDocumentById` |
| IDs | Prefixed UUIDv7/ULID (`doc_...`) | Sequential integers exposed publicly |
| Filtering | `?status=ready&limit=20` | JSON body on `GET` requests |
| Safe `POST` retries | `Idempotency-Key` header | Duplicate side effects on timeout retry |
| Errors | `{"error": {"code", "message", "request_id"}}` | `200 OK` with `{"ok": false}` |

### Common mistakes
- **Leaky internal schema:** Exposing raw database column names or ORM structures directly makes every schema refactor a breaking API change. Map to dedicated request/response schemas.
- **Unbounded list endpoints:** Never return an entire table from `GET /v1/items`; enforce pagination with a sensible default and hard `max_limit`.

## Worked Example

Here is a clean, consistent FastAPI router specification for an AI document-indexing resource showing resource naming, filtering, idempotency header support, and additive-safe schemas.

```python
from typing import Literal
from fastapi import APIRouter, Header, Query, status
from pydantic import BaseModel, Field

router = APIRouter(prefix="/v1/documents", tags=["documents"])


class CreateDocumentRequest(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    s3_key: str = Field(min_length=5, max_length=512)


class DocumentOut(BaseModel):
    id: str
    title: str
    status: Literal["queued", "processing", "ready", "failed"]


class DocumentListOut(BaseModel):
    items: list[DocumentOut]
    next_cursor: str | None = None


@router.post("", response_model=DocumentOut, status_code=status.HTTP_202_ACCEPTED)
async def create_document(
    payload: CreateDocumentRequest,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
) -> DocumentOut:
    # Look up (tenant_id, idempotency_key) in DB/Redis before creating a duplicate job
    _ = idempotency_key
    return DocumentOut(id="doc_01J9XYZ", title=payload.title, status="queued")


@router.get("", response_model=DocumentListOut)
async def list_documents(
    status_filter: Literal["queued", "processing", "ready", "failed"] | None = Query(
        default=None, alias="status"
    ),
    limit: int = Query(default=20, ge=1, le=100),
    cursor: str | None = None,
) -> DocumentListOut:
    _ = (status_filter, limit, cursor)
    return DocumentListOut(items=[], next_cursor=None)
```
