---
slug: layered-architecture
number: 247
title: Layered Architecture
track: ai-backend
summary: >-
  Separating HTTP handlers, domain services, and repository/LLM adapters for
  testability.
prerequisites:
  - fastapi
  - clean-code
related:
  - sqlalchemy-orm
  - unit-testing-pytest
  - rest-api-design
quiz:
  beginner:
    - question: >-
        In a 3-layer backend architecture, what is the primary responsibility of
        the HTTP/Router layer?
      options:
        - Writing raw SQL queries and managing connection pools
        - Calling external LLM providers directly inside route functions
        - >-
          Parsing HTTP requests, validating DTOs, calling the service layer, and
          mapping domain outcomes to HTTP status codes
        - Running database schema migrations on every request
      answer: 2
      explanation: >-
        The transport/router layer translates HTTP into typed service calls and
        maps domain exceptions back to HTTP status codes, keeping business logic
        independent of FastAPI.
    - question: >-
        Why should the domain/service layer avoid importing
        `fastapi.HTTPException` or `Request`?
      options:
        - Python forbids importing FastAPI in more than one file
        - Pydantic models stop working without FastAPI imports
        - '`HTTPException` slows down SQL queries'
        - >-
          Coupling services to HTTP primitives makes it harder to reuse the same
          logic in background workers, CLI scripts, or fast unit tests
      answer: 3
      explanation: >-
        When services raise domain exceptions (like `DocumentNotFoundError` or
        `QuotaExceededError`), both FastAPI routes and background workers can
        call the same service cleanly.
    - question: What role does a Repository or Adapter layer play in an AI backend?
      options:
        - >-
          Encapsulating external I/O details such as SQLAlchemy queries, vector
          DB calls, and LLM provider SDKs behind clean interfaces
        - Rendering HTML templates for the browser
        - Replacing unit tests with manual QA
        - Storing secrets in source control
      answer: 0
      explanation: >-
        Repositories and adapters isolate SQLAlchemy, `pgvector`, S3, and LLM
        SDKs so business logic depends on stable interfaces rather than vendor
        APIs.
  intermediate:
    - question: >-
        How does defining a Python `typing.Protocol` for an LLM client or
        repository improve unit testing?
      options:
        - It automatically spins up a Docker Postgres container per test
        - >-
          Tests can pass a lightweight in-memory fake implementing the Protocol
          to test service logic in milliseconds without network or DB I/O
        - It disables type checking in mypy
        - It caches all production responses in Redis
      answer: 1
      explanation: >-
        Depending on a `Protocol` (dependency inversion) lets unit tests inject
        fast, deterministic fakes while production injects the real SQLAlchemy
        and `httpx` adapters.
    - question: >-
        Where should database transaction boundaries (`commit` / `rollback`)
        typically live in a layered FastAPI service?
      options:
        - Inside every individual repository `get_by_id` method
        - Inside Pydantic `BaseModel` validators
        - >-
          At the service/unit-of-work boundary (or request dependency) so
          multi-repository operations commit or roll back atomically
        - Inside the `Dockerfile`
      answer: 2
      explanation: >-
        If each repository method commits on its own, a service calling two
        repositories cannot roll back the first write when the second fails.
        Managing the transaction at the service or request boundary preserves
        atomicity.
    - question: What is the "anemic pass-through" anti-pattern in layered architecture?
      options:
        - Using `async def` in FastAPI
        - Using Pydantic for API schemas
        - Separating unit tests from integration tests
        - >-
          Adding boilerplate service and repository classes that do nothing but
          forward every call 1:1 with zero business logic, validation, or
          abstraction value
      answer: 3
      explanation: >-
        Layers should earn their keep. For a trivial CRUD lookup, keep it lean
        rather than creating five files of pure pass-through wrappers, while
        still keeping SQL and HTTP concerns separated.
scenario:
  prompt: >
    A team's `/v1/chat` FastAPI route is 220 lines long. Inside the route
    handler, it:

    - Validates JWTs and checks tenant token quotas in raw SQLAlchemy queries

    - Embeds the user's question via OpenAI, queries `pgvector`, builds the
    prompt, and calls Anthropic

    - Inserts usage rows and commits the DB session

    - Raises `HTTPException` from helper functions scattered across three files


    They cannot unit-test the quota/prompt logic without a live Postgres DB and
    live API keys, and their background worker needs the exact same RAG logic.

    Refactor this into a clean layered architecture.
  hints:
    - >-
      Split into Router (HTTP), Service (orchestration + domain errors), and
      Adapters/Repositories (DB + LLM/Vector clients).
    - >-
      Use `Protocol` interfaces so the service can be tested with in-memory
      fakes.
  answer: >
    1. **Router layer (`routers/chat.py`):** Accepts `ChatRequest`, resolves the
    current tenant and `ChatService` via `Depends`, calls `await
    service.answer_question(tenant_id, req.query)`, and maps domain errors
    (`QuotaExceededError -> 429`, `NotFoundError -> 404`) to HTTP responses.

    2. **Service layer (`services/chat_service.py`):** Contains no FastAPI or
    SQLAlchemy imports. Depends on `UsageRepository`, `Retriever`, and
    `LLMClient` `Protocol`s. Checks quota, retrieves chunks, builds the prompt,
    calls the LLM, and records usage within a unit-of-work boundary. Both the
    API and background worker can call `ChatService`.

    3. **Adapter/Repository layer (`adapters/`):** Implements `UsageRepository`
    (SQLAlchemy), `PgVectorRetriever`, and `AnthropicClient`
    (`httpx.AsyncClient`).

    4. **Testing:** Unit tests instantiate `ChatService` with fast in-memory
    fakes; integration tests verify the real SQLAlchemy/pgvector adapters
    separately.
---

## Beginner

**Layered architecture** organizes a backend into distinct horizontal responsibilities so each part of the system has one clear job:
1. **API / Router layer:** Handles HTTP requests, Pydantic validation, auth extraction, and status codes.
2. **Service / Domain layer:** Enforces business rules, quotas, and workflow orchestration (e.g., RAG retrieval + prompt assembly + usage accounting).
3. **Repository / Adapter layer:** Talks to PostgreSQL, Redis, S3, vector stores, and external LLM APIs.

**Analogy:** A restaurant separates the **front-of-house host** (HTTP router greeting guests and checking reservations), the **head chef** (service layer coordinating the recipe), and the **pantry/suppliers** (repositories fetching ingredients). If you switch vegetable suppliers, the host does not need to learn a new menu.

```mermaid
flowchart TD
  Router["API Router Layer - FastAPI + Pydantic"] --> Service["Service Layer - Business Logic"]
  Service --> Repo["Repository - SQLAlchemy / Postgres"]
  Service --> LLM["LLM Adapter - httpx / Provider SDK"]
```

### When layered architecture pays off
- **Shared logic across API and workers:** When both an HTTP endpoint and a background job need the same ingestion or RAG pipeline.
- **Fast unit testing:** Testing quota rules, prompt construction, and fallback logic without booting Postgres or spending LLM tokens.

### Keep dependencies pointing inward
- Routers call Services; Services call Repositories/Adapters (ideally via `Protocol` interfaces). Repositories never import FastAPI routers.

## Intermediate

The goal of layering is **controlled coupling**, not ceremony. In AI backends—where LLM SDKs, vector stores, and pricing models evolve rapidly—isolating external I/O behind thin adapters protects your core domain logic from vendor churn.

### Trade-offs and failure modes
- **Pass-through bloat:** Creating `UserController -> UserService -> UserRepo` for a trivial one-line lookup adds indirection without value. Keep simple reads pragmatic, and invest in service boundaries where real orchestration, transactions, or external APIs live.
- **Leaking ORM models into API responses:** Returning SQLAlchemy models directly from routes couples your database schema to your public JSON contract and risks lazy-loading errors. Map to Pydantic response schemas at the boundary.
- **Fragmented transactions:** Committing inside every repository method breaks atomicity when a service updates two tables. Manage `AsyncSession` transaction scope at the service/unit-of-work level.

### Layer responsibilities at a glance

| Layer | Allowed imports | Forbidden imports | Tested with |
| --- | --- | --- | --- |
| Router (`api/`) | FastAPI, Pydantic, Service | Raw SQL, `httpx` LLM calls | `TestClient` / `AsyncClient` |
| Service (`services/`) | Domain models, `Protocol`s | FastAPI `Request`/`HTTPException` | Fast unit tests + fakes |
| Repository (`adapters/`) | SQLAlchemy, `httpx`, `boto3` | FastAPI routers | Integration tests (DB/containers) |

### Common mistakes
- **Global singletons in services:** Importing a global `db_session` or `openai_client` inside service functions makes parallel testing painful; pass dependencies into `__init__` or method arguments.
- **Raising `HTTPException` from services:** Raise domain exceptions (`QuotaExceededError`) and translate them in FastAPI exception handlers.

## Worked Example

This example shows a `ChatService` decoupled from both FastAPI and SQLAlchemy using `typing.Protocol`, making it trivial to unit-test and reuse in a background worker.

```python
from typing import Protocol
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel


# --- Domain / Service Layer (no FastAPI or SQLAlchemy imports) ---
class QuotaExceededError(Exception):
    pass


class LLMClient(Protocol):
    async def complete(self, prompt: str) -> str: ...


class UsageRepo(Protocol):
    async def remaining_credits(self, tenant_id: str) -> int: ...
    async def deduct_credit(self, tenant_id: str) -> None: ...


class ChatService:
    def __init__(self, llm: LLMClient, usage: UsageRepo) -> None:
        self._llm = llm
        self._usage = usage

    async def ask(self, tenant_id: str, question: str) -> str:
        if await self._usage.remaining_credits(tenant_id) <= 0:
            raise QuotaExceededError("No credits remaining")
        answer = await self._llm.complete(question)
        await self._usage.deduct_credit(tenant_id)
        return answer


# --- API Router Layer ---
router = APIRouter(prefix="/v1")


class AskRequest(BaseModel):
    question: str


def get_chat_service() -> ChatService:
    # In production, wired with real SQLAlchemy UsageRepo and httpx LLMClient
    raise NotImplementedError


@router.post("/ask")
async def ask_endpoint(
    payload: AskRequest,
    service: ChatService = Depends(get_chat_service),
) -> dict[str, str]:
    try:
        answer = await service.ask(tenant_id="ten_1", question=payload.question)
        return {"answer": answer}
    except QuotaExceededError as exc:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=str(exc))
```

In `pytest`, you can instantiate `ChatService(llm=FakeLLM(), usage=FakeUsageRepo(credits=0))` and verify `QuotaExceededError` in under a millisecond—no HTTP server or database required.
