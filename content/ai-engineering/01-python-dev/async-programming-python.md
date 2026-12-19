---
slug: async-programming-python
number: 112
title: Async Programming
track: ai-python-dev
summary: >-
  Cooperative concurrency using asyncio event loops, coroutines, and await for
  I/O-bound AI workloads.
prerequisites: []
related:
  - blocking-calls-in-async
  - python-error-handling
  - fastapi
quiz:
  beginner:
    - question: What happens when a coroutine executes an await expression on an I/O call?
      options:
        - It spawns a new OS process for the remaining lines of code
        - It yields control back to the event loop so other tasks can run while waiting
        - It blocks all other coroutines until the network packet arrives
        - It converts the coroutine into a synchronous generator
      answer: 1
      explanation: >-
        await suspends the current coroutine and hands control back to the
        asyncio event loop, which schedules other ready tasks until the awaited
        I/O completes.
    - question: Which type of workload benefits most from Python asyncio?
      options:
        - High-concurrency I/O-bound work such as calling LLM APIs and vector databases
        - Pure CPU-bound matrix multiplication in a single Python loop
        - Video encoding without C extensions
        - Single-threaded integer factorization
      answer: 0
      explanation: >-
        asyncio excels at I/O-bound concurrency where tasks spend most of their
        time waiting on network sockets, whereas CPU-bound Python code still
        needs multiprocessing or native extensions.
    - question: What is the difference between calling an async def function directly and awaiting it?
      options:
        - Calling it directly executes the body immediately and returns None
        - Calling it directly returns a coroutine object without running the body until awaited or scheduled
        - Calling it directly raises a SyntaxError outside a class
        - Awaiting it runs the function in a separate thread automatically
      answer: 1
      explanation: >-
        Invoking an async def function creates a coroutine object; the body only
        runs when you await it or schedule it as a Task on an event loop.
  intermediate:
    - question: >-
        Why is asyncio.TaskGroup (Python 3.11+) often preferred over
        asyncio.gather() for structured concurrency?
      options:
        - TaskGroup runs coroutines across multiple CPU cores automatically
        - >-
          TaskGroup cancels remaining sibling tasks and waits for them to finish
          if one task raises an exception
        - TaskGroup disables exception propagation so failures are silently ignored
        - TaskGroup does not require an active event loop
      answer: 1
      explanation: >-
        TaskGroup enforces structured concurrency: if any child task fails,
        remaining tasks are canceled and awaited before raising an ExceptionGroup,
        preventing orphaned background tasks.
    - question: >-
        What happens if you create an asyncio.Task with asyncio.create_task()
        and do not store a reference to it?
      options:
        - The event loop holds a strong reference until Python exits
        - The garbage collector may destroy the pending task mid-execution
        - The task automatically converts into a daemon thread
        - Python raises a RuntimeError immediately at creation time
      answer: 1
      explanation: >-
        The event loop only keeps weak references to tasks; without a strong
        reference (such as a set or TaskGroup), a running task can be garbage
        collected before completion.
    - question: >-
        How should you bound concurrency when fanning out 500 async LLM API
        requests?
      options:
        - Wrap each request in time.sleep(0.1)
        - Launch all 500 at once with no limit and catch MemoryError
        - Use an asyncio.Semaphore to cap the number of in-flight coroutines
        - Call asyncio.run() inside each coroutine
      answer: 2
      explanation: >-
        An asyncio.Semaphore limits how many coroutines enter the API call
        simultaneously, protecting connection pools and upstream rate limits.
scenario:
  prompt: |
    Your RAG service fetches embeddings for 50 document chunks and then queries
    three downstream microservices sequentially for each user request.
    Average request latency is 4.2 seconds, even though each network call takes
    ~150 ms.

    You inspect the code and see:
    - Each embedding call and microservice call is awaited one by one in a `for` loop.
    - No concurrency limit or timeout is configured.

    Explain how to refactor this with `asyncio` to cut latency safely without
    overwhelming downstream APIs.
  hints:
    - >-
      Distinguish independent I/O calls that can run concurrently from dependent
      steps that must remain sequential.
    - >-
      Consider how to bound concurrent API calls and enforce per-call or
      overall deadlines.
  answer: |
    1. **Run independent I/O concurrently:** Replace sequential `await` loops
       with `asyncio.TaskGroup` (or `asyncio.gather`) for the 50 embedding calls
       and the 3 independent microservice calls so they overlap on the event loop.
    2. **Bound concurrency with `asyncio.Semaphore`:** Cap in-flight embedding
       requests (e.g., `asyncio.Semaphore(10)`) so a burst of user requests does
       not exhaust sockets or trigger upstream `429` rate limits.
    3. **Enforce timeouts with `asyncio.timeout`:** Wrap outbound calls in
       `async with asyncio.timeout(5.0):` so a hung downstream socket cannot
       stall the entire request indefinitely.
    4. **Reuse a shared HTTP client:** Keep a single `httpx.AsyncClient` (or
       `aiohttp.ClientSession`) across requests to reuse TCP/TLS connections
       instead of opening 50 new handshakes per request.
---

## Beginner

**Async programming** in Python uses `asyncio` to run multiple I/O-bound tasks concurrently on a single thread. Instead of waiting idly for a network response from an LLM API or database, a coroutine yields control back to the **event loop** using `await`, allowing other tasks to make progress until the data arrives.

**Analogy:** Think of a single chef preparing several dishes at once. While soup simmers on the stove, the chef chops vegetables for a salad instead of staring at the pot. One person handles many tasks efficiently by switching whenever a step is waiting.

```mermaid
flowchart TD
  Start["Event loop runs Task A"] --> Wait["Task A hits await HTTP call"]
  Wait --> Switch["Event loop suspends Task A and runs Task B"]
  Switch --> Ready["Task A network response arrives"]
  Ready --> Resume["Event loop resumes Task A"]
```

### When to use async programming
- **Concurrent API calls:** Querying an LLM provider, a vector database, and a cache in parallel for a single user request.
- **High-concurrency web services:** Serving thousands of open HTTP or SSE streaming connections in frameworks like FastAPI.
- **Agent tool fan-out:** Running multiple independent search or retrieval tools at the same time.

### When not to use async programming
- **CPU-heavy loops:** Pure Python number crunching, image resizing, or local tokenization does not yield at `await` and will stall the event loop.
- **Simple sequential scripts:** Short CLI tools that make two or three sequential calls are easier to read and debug as standard synchronous code.

## Intermediate

Python's `asyncio` implements **cooperative multitasking**: tasks only switch at explicit `await` points (or `async with` / `async for`). Because there is no preemptive thread switching between `await` statements, shared in-memory state within a single coroutine step is safe from data races, but any unawaited blocking call freezes every task on that loop.

### Trade-offs and failure modes
- **Unbounded fan-out:** Launching thousands of coroutines at once via `asyncio.gather(*items)` can exhaust file descriptors, saturate connection pools, and trigger `429 Too Many Requests` errors from LLM providers.
- **Orphaned background tasks:** Calling `asyncio.create_task()` without keeping a reference lets Python's garbage collector cancel or destroy the task before completion, and unhandled exceptions inside fire-and-forget tasks may go unnoticed.
- **Partial failure cleanup:** With `asyncio.gather()`, one failing task does not automatically cancel sibling tasks unless you handle cancellation explicitly; `asyncio.TaskGroup` (Python 3.11+) solves this by canceling siblings and raising an `ExceptionGroup`.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Concurrency limit (`Semaphore`) | `5–50` per worker | Caps concurrent outbound API or DB calls |
| Request timeout (`asyncio.timeout`) | `2s–30s` | Prevents hung sockets from leaking tasks |
| HTTP client connection pool | `20–100` connections | Reuses TLS sessions across async tasks |
| Event loop tasks per worker | `100–2,000` | Keeps scheduling overhead low per process |

### Common mistakes
- **Forgetting `await`:** Calling `fetch_embedding(text)` without `await` creates a coroutine object that never runs and emits a `RuntimeWarning: coroutine was never awaited`.
- **Calling `asyncio.run()` inside an active loop:** Nested `asyncio.run()` calls raise `RuntimeError: asyncio.run() cannot be called from a running event loop`.
- **Creating a new `httpx.AsyncClient` per call:** Opening a fresh client inside every coroutine disables connection pooling and slows down TLS handshakes.

## Worked Example

Below is a bounded concurrent fetcher using `asyncio.TaskGroup`, `asyncio.Semaphore`, and `asyncio.timeout` (Python 3.11+). Each chunk waits for a semaphore slot before making its async call, and any timeout or exception cancels sibling tasks cleanly.

```python
import asyncio
import httpx


async def fetch_embedding(
    client: httpx.AsyncClient,
    sem: asyncio.Semaphore,
    text: str,
) -> list[float]:
    async with sem:
        async with asyncio.timeout(5.0):
            resp = await client.post(
                "https://api.example.com/embeddings",
                json={"input": text},
            )
            resp.raise_for_status()
            return resp.json()["embedding"]


async def embed_batch(chunks: list[str], max_concurrency: int = 10) -> list[list[float]]:
    sem = asyncio.Semaphore(max_concurrency)
    async with httpx.AsyncClient() as client:
        async with asyncio.TaskGroup() as tg:
            tasks = [tg.create_task(fetch_embedding(client, sem, c)) for c in chunks]
    return [t.result() for t in tasks]


if __name__ == "__main__":
    vectors = asyncio.run(embed_batch(["chunk one", "chunk two", "chunk three"]))
    print(f"Fetched {len(vectors)} embeddings")
```
