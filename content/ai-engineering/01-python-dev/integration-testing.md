---
slug: integration-testing
number: 118
title: Integration Testing
track: ai-python-dev
summary: >-
  Verifying interactions across databases, vector stores, queues, and API
  boundaries.
prerequisites:
  - unit-testing-pytest
related:
  - docker-compose
  - fastapi
  - pgvector
quiz:
  beginner:
    - question: What is the primary goal of an integration test?
      options:
        - To test a single pure function with all dependencies mocked
        - To replace all unit tests in a repository
        - >-
          To verify that multiple components (such as an API handler, database,
          or queue) work together correctly
        - To measure production user traffic
      answer: 2
      explanation: >-
        Integration tests exercise real boundaries—like FastAPI routes talking
        to PostgreSQL or Redis—to catch SQL, serialization, and wiring bugs that
        unit tests miss.
    - question: >-
        Why should you avoid mocking PostgreSQL with an in-memory Python dict in
        an integration test?
      options:
        - Python dicts cannot store strings
        - pytest forbids dicts inside fixtures
        - PostgreSQL is faster than a Python dict
        - >-
          A dict does not test real SQL syntax, transactions, constraints, or
          vector index queries
      answer: 3
      explanation: >-
        Mocking the database defeats the purpose of integration testing; SQL
        constraint errors, migrations, and pgvector queries only get verified
        against a real database engine.
    - question: >-
        How can you test a FastAPI endpoint cleanly without starting an external
        Uvicorn process?
      options:
        - Use FastAPI TestClient or httpx.AsyncClient with ASGITransport
        - Parse the Python source file with regex
        - Call print() on the router object
        - Run curl against localhost in a loop without starting the app
      answer: 0
      explanation: >-
        TestClient (sync) and
        httpx.AsyncClient(transport=ASGITransport(app=app)) invoke the ASGI app
        in-process while exercising routing, Pydantic validation, and dependency
        injection.
  intermediate:
    - question: >-
        What is a common pitfall when testing SQLAlchemy code against SQLite in
        tests while deploying to PostgreSQL in production?
      options:
        - SQLite cannot run inside pytest
        - >-
          Dialect differences (JSONB, pgvector, locking, strict types) cause
          tests to pass on SQLite and fail in production
        - SQLite requires Docker Compose
        - SQLAlchemy does not support SQLite
      answer: 1
      explanation: >-
        SQLite lacks PostgreSQL-specific types and extensions like pgvector;
        running tests against a containerized Postgres instance catches real
        dialect and migration issues.
    - question: >-
        How do you keep database integration tests isolated when running
        multiple tests against one Postgres container?
      options:
        - Never delete rows so tests depend on each other's state
        - Restart the entire OS between tests
        - >-
          Wrap each test in a rolled-back transaction or truncate/reset tables
          between tests
        - Disable primary keys in the test schema
      answer: 2
      explanation: >-
        Transaction rollback per test or explicit table cleanup ensures test B
        never fails because of leftover rows from test A.
    - question: >-
        Why should third-party paid LLM APIs usually be stubbed at the HTTP
        boundary during CI integration tests?
      options:
        - HTTP clients cannot make HTTPS calls in Docker
        - CI runners block all TCP ports by default
        - FastAPI disables outbound HTTP during tests
        - >-
          Real LLM calls add cost, latency, and flakiness; stubbing HTTP with
          respx/VCR tests your serialization and error handling
          deterministically
      answer: 3
      explanation: >-
        You own the integration between your app and your database/Redis, so run
        those for real; for external paid LLM APIs, deterministic HTTP stubs
        (like respx) verify request payloads, headers, and 429/500 handling
        without flaky bills.
scenario:
  prompt: |
    All 120 unit tests in your RAG backend pass, yet a deployment fails in
    staging with `sqlalchemy.exc.ProgrammingError: operator does not exist:
    vector <=> double precision[]` and a FastAPI `422` validation mismatch on
    nested metadata filters.

    Your unit tests mocked both the database session and the FastAPI request
    parser. Design an integration testing strategy to catch these bugs in CI.
  hints:
    - >-
      Consider running a real Postgres + pgvector container in CI and exercising
      the FastAPI ASGI app end-to-end.
    - >-
      Decide which dependencies should be real containers versus deterministic
      HTTP stubs.
  answer: |
    1. **Run real Postgres + pgvector in CI:** Spin up the exact `pgvector`
       Docker image used in production (via Docker Compose or Testcontainers)
       and run Alembic migrations at the start of the test session.
    2. **Test through the ASGI boundary:** Send real HTTP payloads through
       `httpx.AsyncClient(transport=ASGITransport(app=app))` so FastAPI routing,
       Pydantic validation, and dependency wiring are exercised together.
    3. **Stub only external paid APIs:** Use `respx` (or a local fake HTTP
       server) at the `httpx` layer to simulate LLM/embedding responses and
       error codes (`429`, `504`) deterministically.
    4. **Isolate test state:** Clean up rows or roll back transactions between
       tests, and tag the suite with `@pytest.mark.integration` so fast unit
       tests and slower integration tests can run in separate CI steps.
---

## Beginner

**Integration testing** verifies that multiple parts of your system work together across real boundaries—such as your FastAPI routes, Pydantic schemas, SQLAlchemy models, PostgreSQL database, or Redis cache. While unit tests check isolated logic, integration tests prove the wiring, queries, and contracts actually match.

**Analogy:** If unit tests check that the engine, transmission, and wheels each spin properly on separate benches, an integration test bolts them onto the chassis and verifies that shifting into drive actually turns the tires.

```mermaid
flowchart LR
  Test["pytest + httpx ASGITransport"] --> API["FastAPI App"]
  API --> DB["Real Postgres / pgvector Container"]
  API --> Stub["HTTP Stub for External LLM API"]
```

### When to write integration tests
- **Database queries & migrations:** Verifying SQL joins, unique constraints, transactions, and `pgvector` similarity queries.
- **API request/response contracts:** Exercising FastAPI routing, status codes, dependency injection, and Pydantic validation.
- **Serialization & retry boundaries:** Confirming your `httpx` client handles `429` or malformed JSON from an HTTP stub.

### When not to overuse integration tests
- **Exhaustive edge-case permutations:** Testing 20 boundary conditions of a text splitter is much faster in a parametrized unit test.
- **Uncontrolled live third-party APIs:** Hitting a paid external LLM on every PR makes CI slow and flaky.

## Intermediate

A practical **testing pyramid** runs hundreds of millisecond unit tests on every save, a focused set of integration tests against containerized dependencies (Postgres, Redis) on every PR, and scheduled end-to-end or eval suites separately.

### Trade-offs and failure modes
- **Test-prod dialect drift:** Testing against SQLite when production runs PostgreSQL hides `JSONB`, array, locking, and `pgvector` operator errors.
- **Cross-test state pollution:** Leaving inserted rows in a shared test database causes tests to pass in one order and fail in another. Always truncate tables or wrap tests in rolled-back transactions.
- **Slow container startup:** Starting a fresh database per test is painfully slow; start one container per test session and reset data per test.

### Testing boundary choices

| Dependency | Recommended test double | Why |
| --- | --- | --- |
| PostgreSQL / pgvector | Real Docker container | Verifies SQL, indexes, and migrations |
| Redis / Queue | Real Docker container | Verifies TTLs, locks, and serialization |
| FastAPI app | `TestClient` / `ASGITransport` | Exercises real HTTP/Pydantic wiring |
| External LLM API | HTTP stub (`respx`) or fake | Avoids cost, latency, and rate-limit flakes |

### Common mistakes
- **Mocking the ORM session:** Mocking `session.execute()` only proves you called a mock; it never tests whether the SQL query is valid.
- **Hardcoding `localhost:5432`:** Conflicts with a developer's local Postgres instance; read `TEST_DATABASE_URL` from env or use dynamic ports.
- **Mixing unit and integration runs without markers:** Mark slower tests with `@pytest.mark.integration` so developers can run `pytest -m "not integration"` locally in under a second.

## Worked Example

This example tests a FastAPI endpoint end-to-end using `TestClient` and FastAPI's `dependency_overrides` to swap only the external LLM client while keeping real routing, validation, and status codes intact.

```python
from fastapi import FastAPI, Depends
from fastapi.testclient import TestClient
from pydantic import BaseModel

app = FastAPI()


class SummarizeRequest(BaseModel):
    text: str


class LLMClient:
    def summarize(self, text: str) -> str:
        raise NotImplementedError("Calls real external API")


def get_llm() -> LLMClient:
    return LLMClient()


@app.post("/summarize")
def summarize(req: SummarizeRequest, llm: LLMClient = Depends(get_llm)) -> dict[str, str]:
    return {"summary": llm.summarize(req.text)}


class StubLLM(LLMClient):
    def summarize(self, text: str) -> str:
        return text[:20]


def test_summarize_endpoint_integration() -> None:
    app.dependency_overrides[get_llm] = lambda: StubLLM()
    try:
        client = TestClient(app)
        resp = client.post("/summarize", json={"text": "Integration tests verify boundaries."})
        assert resp.status_code == 200
        assert resp.json() == {"summary": "Integration tests ve"}

        bad_resp = client.post("/summarize", json={})
        assert bad_resp.status_code == 422
    finally:
        app.dependency_overrides.clear()
```
