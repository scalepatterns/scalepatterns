---
slug: fastapi
number: 238
title: FastAPI
track: ai-backend
summary: >-
  Async Python web framework using type hints and Pydantic for validation and
  OpenAPI docs.
prerequisites:
  - rest-apis
  - async-programming-python
  - type-hints
related:
  - input-validation-pydantic
  - blocking-calls-in-async
  - layered-architecture
quiz:
  beginner:
    - question: >-
        Which two libraries form the core foundation of FastAPI for ASGI routing
        and data validation?
      options:
        - Starlette and Pydantic
        - Django and Marshmallow
        - Flask and SQLite
        - Celery and Redis
      answer: 0
      explanation: >-
        FastAPI builds on Starlette for the ASGI web layer (routing, middleware,
        WebSockets) and Pydantic for request/response validation, serialization,
        and OpenAPI schema generation.
    - question: >-
        What happens when you define a FastAPI route with `def` (synchronous)
        instead of `async def`?
      options:
        - FastAPI rejects the route at startup
        - >-
          FastAPI runs the function in an external AnyIO threadpool so it does
          not block the main asyncio event loop
        - FastAPI converts the function's bytecode into async coroutines
        - The route can only accept GET requests
      answer: 1
      explanation: >-
        FastAPI dispatches regular `def` path operations to an AnyIO worker
        threadpool, whereas `async def` functions run directly on the event
        loop.
    - question: What does `Depends(...)` provide in a FastAPI endpoint signature?
      options:
        - Automatic SQL table creation
        - Client-side browser caching
        - >-
          Declarative dependency injection for shared logic like DB sessions,
          auth, and config
        - Background worker scheduling across machines
      answer: 2
      explanation: >-
        `Depends` resolves reusable callables (and `yield` generators for
        setup/teardown) per request and makes dependencies easy to override in
        tests via `app.dependency_overrides`.
  intermediate:
    - question: >-
        An `async def` FastAPI endpoint calls `requests.post(...)` (a
        synchronous HTTP library) to query an LLM API. What is the impact under
        concurrent load?
      options:
        - Requests run in parallel across CPU cores automatically
        - Only the health-check endpoint is affected
        - FastAPI automatically rewrites `requests` calls to `httpx.AsyncClient`
        - >-
          The synchronous socket wait blocks the single asyncio event loop,
          stalling all other concurrent requests on that worker
      answer: 3
      explanation: >-
        An `async def` route executes directly on the event loop thread. Any
        blocking I/O inside it freezes the entire worker until the call returns;
        use `httpx.AsyncClient` or `def` / `anyio.to_thread.run_sync`.
    - question: >-
        Why should shared clients like `httpx.AsyncClient` or an async database
        engine be initialized in FastAPI's `lifespan` context manager instead of
        inside each route?
      options:
        - >-
          Creating clients per request wastes TCP/TLS handshakes and leaks
          connection pools, whereas `lifespan` creates them once at startup and
          closes them cleanly on shutdown
        - FastAPI forbids importing `httpx` inside route files
        - '`lifespan` automatically scales workers across multiple hosts'
        - Routes cannot return JSON without `lifespan`
      answer: 0
      explanation: >-
        Initializing connection pools in `lifespan` reuses keep-alive
        connections across requests and guarantees graceful `aclose()` /
        `dispose()` on shutdown.
    - question: >-
        How does specifying `response_model=UserPublic` on a FastAPI route help
        prevent data leaks?
      options:
        - It encrypts the database column on disk
        - >-
          FastAPI filters and validates outgoing data against `UserPublic`,
          stripping extra internal fields such as `hashed_password`
        - It blocks all `POST` requests to the endpoint
        - It disables OpenAPI documentation for the route
      answer: 1
      explanation: >-
        Even if your service returns a full ORM object or dict containing
        internal fields, `response_model` serializes only the fields declared on
        the response schema.
scenario:
  prompt: >
    Your FastAPI service handles `/v1/chat` requests. Under 50 concurrent users,
    p99 latency spikes to 18 seconds and `/health` starts timing out.

    You inspect the code:

    ```python

    @router.post("/v1/chat")

    async def chat(req: ChatRequest):
        resp = requests.post("https://api.llm-provider.example/v1/chat", json=req.model_dump(), timeout=15)
        return resp.json()
    ```

    Identify the root cause and describe two clean fixes.
  hints:
    - >-
      Look at the combination of `async def` and the synchronous `requests`
      library.
    - Consider connection reuse across requests as well.
  answer: >
    **Root cause:**

    `chat` is declared `async def`, so FastAPI runs it directly on the asyncio
    event loop. Calling the synchronous `requests.post(...)` blocks the entire
    event loop thread for up to 15 seconds per call, starving `/health` and all
    other concurrent requests on that worker.


    **Fixes:**

    1. **Use an async HTTP client (`httpx.AsyncClient`):** Store a shared
    `httpx.AsyncClient` on `app.state` via FastAPI's `lifespan` context manager
    and `await client.post(...)` inside `async def chat(...)`. This frees the
    event loop while waiting on the LLM network response and reuses TLS
    connections.

    2. **Or offload blocking code:** If a synchronous SDK must be used, either
    change the route to `def chat(...)` (so FastAPI runs it in the AnyIO
    threadpool) or wrap the call with `await anyio.to_thread.run_sync(...)`,
    ensuring the threadpool size is tuned appropriately.
---

## Beginner

**FastAPI** is a modern, high-performance Python web framework built on **Starlette** (for ASGI routing, middleware, and streaming) and **Pydantic** (for data validation). By reading standard Python type hints on your route parameters and return models, FastAPI automatically validates incoming JSON, serializes responses, and generates interactive **OpenAPI** (`/docs`) documentation.

**Analogy:** FastAPI acts like a strict, helpful airport check-in desk. You declare the exact passport fields required (`BaseModel`), and FastAPI automatically rejects invalid forms (`422`), hands your handler clean typed objects, and prints a live instruction manual (`/docs`) for every traveler.

```mermaid
flowchart TD
  Req["HTTP Request"] --> ASGI["Uvicorn ASGI Server"]
  ASGI --> Router["FastAPI Router + Pydantic Validation"]
  Router -- "Invalid payload" --> Err422["422 Unprocessable Content"]
  Router -- "Valid" --> Deps["Resolve Depends - Auth, DB"]
  Deps --> Handler["Route Handler"]
  Handler --> Resp["Filter via response_model -> JSON"]
```

### When to choose FastAPI
- **AI backends and gateways:** Native `async/await` fits I/O-bound calls to LLM APIs, vector databases, and Redis without spawning one OS thread per connection.
- **Typed API contracts:** Shared Pydantic models keep request schemas, response schemas, and OpenAPI docs in sync.

### When another tool may fit better
- **Admin-heavy CRUD monoliths:** Django's built-in admin, auth, and ORM batteries can ship internal back-office tools faster.

## Intermediate

FastAPI's concurrency model hinges on **ASGI** and Python's `asyncio` event loop. An `async def` endpoint runs directly on the event loop, while a plain `def` endpoint is automatically dispatched to Starlette/AnyIO's worker threadpool. Mixing blocking calls into `async def` is the single most common production outage pattern in FastAPI services.

### Trade-offs and failure modes
- **Event loop starvation:** Calling `time.sleep()`, `requests.get()`, or a synchronous SQL driver inside `async def` stalls every coroutine on that Uvicorn worker—including `/health` probes.
- **Per-request client creation:** Instantiating `httpx.AsyncClient()` or `AsyncOpenAI()` inside a route opens and tears down TCP/TLS connections on every request. Manage shared clients in FastAPI's `lifespan` async context manager.
- **In-process `BackgroundTasks` loss:** FastAPI's `BackgroundTasks` runs after the response is sent in the same worker process. If the pod restarts or OOM-kills, those tasks vanish—use a durable queue for critical work.

### Key FastAPI configuration knobs

| Knob | Typical value | Purpose |
| --- | --- | --- |
| Uvicorn workers (`--workers`) | `1` per container (K8s) or `2–4` on VMs | Isolates CPU work across processes |
| Request timeout (`httpx.Timeout`) | `10s–60s` (higher for streaming) | Prevents hung upstream LLM connections |
| `response_model` | Explicit output `BaseModel` | Prevents accidental leakage of internal fields |
| `lifespan` context manager | Startup + shutdown cleanup | Reuses DB/HTTP pools cleanly |

### Common mistakes
- **Using `@app.on_event("startup")`:** Deprecated in favor of `lifespan`, which guarantees paired startup and shutdown cleanup.
- **Returning raw ORM objects without `response_model`:** Risks exposing sensitive columns or triggering lazy-load errors outside the session.
- **Swallowing `HTTPException` inside broad `except Exception`:** Re-raise `HTTPException` or register a dedicated exception handler so `4xx` errors do not turn into `500`s.

## Worked Example

This minimal FastAPI application demonstrates `lifespan` resource management, `Depends` with `yield` cleanup, Pydantic v2 validation, and an async route.

```python
from contextlib import asynccontextmanager
from typing import Annotated

import httpx
from fastapi import APIRouter, Depends, FastAPI, HTTPException, status
from pydantic import BaseModel, Field


class SummarizeRequest(BaseModel):
    text: str = Field(min_length=10, max_length=20_000)


class SummarizeResponse(BaseModel):
    summary: str
    model: str


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Created once at startup; reused across all requests
    app.state.http = httpx.AsyncClient(timeout=httpx.Timeout(15.0))
    yield
    await app.state.http.aclose()


def get_http_client(request_app: FastAPI = Depends(lambda: app)) -> httpx.AsyncClient:
    return request_app.state.http


router = APIRouter(prefix="/v1", tags=["summarize"])


@router.post(
    "/summarize",
    response_model=SummarizeResponse,
    status_code=status.HTTP_200_OK,
)
async def summarize(
    payload: SummarizeRequest,
    http: Annotated[httpx.AsyncClient, Depends(get_http_client)],
) -> SummarizeResponse:
    if not payload.text.strip():
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Blank text")
    # Non-blocking async I/O keeps the event loop responsive
    _ = http  # Use http.post(...) to call upstream inference service
    return SummarizeResponse(summary=payload.text[:120], model="gpt-4o-mini")


app = FastAPI(title="AI Backend", lifespan=lifespan)
app.include_router(router)
```

In production, `get_http_client` typically takes `request: Request` and returns `request.app.state.http` so routers remain decoupled from the `app` instance and easy to test with `app.dependency_overrides`.
