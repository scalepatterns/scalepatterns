---
slug: blocking-calls-in-async
number: 124
title: Blocking Calls in Async Code
track: ai-python-dev
summary: >-
  How synchronous CPU or I/O calls stall an asyncio event loop and how to
  offload them safely.
prerequisites:
  - async-programming-python
related:
  - fastapi
  - background-jobs
  - p99-latency
quiz:
  beginner:
    - question: >-
        What happens when you call time.sleep(5) inside an async def FastAPI
        endpoint?
      options:
        - >-
          The entire asyncio event loop freezes for 5 seconds, stalling all
          concurrent requests on that worker
        - Only that single request pauses while other requests continue normally
        - FastAPI automatically converts time.sleep into asyncio.sleep
        - Python raises a SyntaxError
      answer: 0
      explanation: >-
        time.sleep() blocks the OS thread running the event loop, preventing any
        other coroutine on that worker from running until it returns.
    - question: >-
        Which standard-library function runs a blocking synchronous function on
        a worker thread from async code?
      options:
        - asyncio.create_task()
        - 'await asyncio.to_thread(fn, *args)'
        - asyncio.sleep(0)
        - await fn()
      answer: 1
      explanation: >-
        asyncio.to_thread() (Python 3.9+) schedules the synchronous function on
        the default ThreadPoolExecutor and awaits its result without freezing
        the event loop.
    - question: >-
        Which library choice avoids blocking the event loop when making HTTP
        calls inside async def functions?
      options:
        - requests.get() directly inside the coroutine
        - urllib.request.urlopen() directly inside the coroutine
        - httpx.AsyncClient or aiohttp awaited with await
        - time.sleep() followed by requests.get()
      answer: 2
      explanation: >-
        requests and urllib.request perform blocking socket I/O; async services
        should use native async clients like httpx.AsyncClient.
  intermediate:
    - question: >-
        Why does asyncio.to_thread() still fall short for heavy CPU-bound Python
        work (like parsing huge PDFs or pure-Python loops)?
      options:
        - asyncio.to_thread() runs on the same thread as the event loop
        - Threads cannot run in Linux containers
        - asyncio.to_thread() cannot return values
        - >-
          Due to the GIL, pure-Python CPU work in threads still competes for CPU
          time; ProcessPoolExecutor or external workers are needed for true
          parallelism
      answer: 3
      explanation: >-
        asyncio.to_thread() frees the event loop for blocking I/O and C
        extensions that release the GIL, but pure-Python CPU saturation needs
        ProcessPoolExecutor or a background job queue.
    - question: How can you detect blocking calls during local development in asyncio?
      options:
        - >-
          Enable asyncio debug mode (PYTHONASYNCIODEBUG=1) to log callbacks that
          block the loop longer than ~100 ms
        - Disable all logging
        - Set max_concurrency=1
        - Run ruff format
      answer: 0
      explanation: >-
        PYTHONASYNCIODEBUG=1 (or loop.set_debug(True)) warns whenever a task or
        callback holds the event loop thread past loop.slow_callback_duration
        (default 0.1s).
    - question: >-
        What happens if you offload blocking I/O with asyncio.to_thread() under
        high traffic without bounding thread pool usage or timeouts?
      options:
        - Python spawns unlimited processes
        - >-
          The default ThreadPoolExecutor queues tasks once its worker threads
          are saturated, driving up tail latency
        - The event loop shuts down immediately
        - Threads automatically bypass upstream rate limits
      answer: 1
      explanation: >-
        The default ThreadPoolExecutor has a bounded number of threads; if slow
        blocking calls pile up, subsequent to_thread() calls wait in a queue.
scenario:
  prompt: >
    Your async FastAPI service streams LLM responses cleanly under low load, but

    whenever one user uploads a 10 MB PDF for text extraction, *all* other

    users' streaming responses freeze for 3 seconds—even health checks
    (`/health`)

    time out.


    You inspect the upload endpoint (`async def upload_pdf(...)`) and find it

    calls `pypdf.PdfReader(data)` directly inside the coroutine, and another

    helper calls `requests.post(...)` to fetch metadata.


    Diagnose why the whole worker stalls and explain how to fix both calls.
  hints:
    - >-
      Distinguish blocking synchronous HTTP I/O from CPU-heavy PDF parsing on
      the event loop thread.
    - >-
      Consider `httpx.AsyncClient`, `asyncio.to_thread()`,
      `ProcessPoolExecutor`, and background job queues.
  answer: |
    1. **Why it stalls:** Both `requests.post()` (blocking socket I/O) and
       `pypdf.PdfReader` (synchronous CPU work) run directly on the single
       event-loop thread inside `async def`, preventing `/health` and SSE streams
       from being scheduled until they finish.
    2. **Fix the HTTP call:** Replace `requests.post()` with an awaited
       `httpx.AsyncClient` call so socket waits yield to the event loop.
    3. **Offload PDF parsing:** For small/moderate synchronous work, offload via
       `await asyncio.to_thread(...)` (or `ProcessPoolExecutor` via
       `loop.run_in_executor` for heavy CPU-bound parsing so the GIL does not
       slow down the event loop). For large 10 MB+ ingestion jobs, enqueue the
       work to a **background job worker** and return `202 Accepted` immediately.
    4. **Enable detection in dev:** Run with `PYTHONASYNCIODEBUG=1` to catch
       any remaining slow callbacks (>100 ms) during testing.
---

## Beginner

In Python's `asyncio`, a single thread runs an event loop that switches between tasks only at `await` points. A **blocking call** is any synchronous operation—like `time.sleep()`, `requests.get()`, `psycopg2` queries, or heavy CPU loops—that does not yield with `await`. While it runs, *every* other coroutine on that event loop is frozen.

**Analogy:** Imagine one air-traffic controller handling 50 planes by taking quick radio updates from each. If one pilot starts reading a 5-minute manual over the radio without pausing, no other plane can get landing clearance until that pilot finishes.

```mermaid
flowchart TD
  Bad["async def calls requests.get()"] --> Freeze["Event loop thread blocks for 2s"]
  Freeze --> Stall["Health checks and other users stall"]
  Good["async def uses httpx.AsyncClient or asyncio.to_thread()"] --> Yield["Event loop keeps serving other requests"]
```

### Common blocking culprits in AI services
- **Synchronous HTTP/DB clients:** `requests`, `urllib`, `sqlite3`, or sync `psycopg2` called inside `async def`.
- **File and PDF parsing:** Reading large files synchronously or running `pypdf` / `tiktoken` on megabytes of text on the request thread.
- **Accidental `time.sleep()`:** Often hidden inside third-party retry wrappers.

### When a sync call is harmless
- **Microseconds of work:** Checking an in-memory dict, formatting a short string, or logging a small JSON line does not measurably delay the event loop.

## Intermediate

Fixing blocking calls depends on whether the work is **I/O-bound** (waiting on a socket or disk) or **CPU-bound** (crunching bytes in Python).

### Trade-offs and failure modes
- **`asyncio.to_thread()` for sync I/O:** Offloads blocking libraries (like a sync SDK with no async version) to Python's `ThreadPoolExecutor`. It frees the event loop, though the default thread pool is bounded and threads still share the GIL.
- **`ProcessPoolExecutor` for CPU-bound work:** True CPU-heavy Python parsing or embeddings should run via `loop.run_in_executor(process_pool, ...)`—or better yet, in a separate background worker process—so the GIL cannot starve the web server's event loop.
- **FastAPI `def` vs `async def` trap:** FastAPI runs plain `def` endpoints in a threadpool automatically, but runs `async def` endpoints directly on the event loop. Putting sync code inside `async def` is the classic way teams accidentally stall their server.

### Choosing the right fix

| Blocking work | Best fix | Notes |
| --- | --- | --- |
| Sync HTTP (`requests`) | Switch to `httpx.AsyncClient` | Native async, zero thread overhead |
| Sync SDK / driver with no async API | `await asyncio.to_thread(fn, ...)` | Watch threadpool saturation under load |
| Heavy CPU parsing (10 MB PDF) | `ProcessPoolExecutor` or job queue | Avoids GIL contention on API workers |
| `time.sleep(n)` | `await asyncio.sleep(n)` | Yields cleanly to event loop |

### Common mistakes
- **Assuming `async def` makes code non-blocking:** Adding `async` to a function signature does nothing unless you `await` non-blocking operations inside it.
- **Calling `loop.run_until_complete()` or `asyncio.run()` inside a thread/loop:** Always use `await` when already inside an async function.
- **Never testing under concurrent load:** A blocking call looks fast when tested by one developer (`curl` once), and only collapses when two requests overlap.

## Worked Example

This example shows how `asyncio.to_thread()` keeps a concurrent heartbeat task running smoothly while a legacy synchronous function sleeps, and how `PYTHONASYNCIODEBUG=1` flags blocking calls.

```python
import asyncio
import time


def legacy_blocking_parse(payload: str) -> int:
    # Simulates a synchronous library call (e.g., sync SDK or disk read)
    time.sleep(0.3)
    return len(payload)


async def heartbeat() -> None:
    for i in range(4):
        print(f"heartbeat {i}")
        await asyncio.sleep(0.1)


async def main() -> None:
    # Run blocking function on a worker thread so heartbeat is not stalled
    hb_task = asyncio.create_task(heartbeat())
    size = await asyncio.to_thread(legacy_blocking_parse, "document text")
    await hb_task
    print(f"Parsed {size} bytes")


if __name__ == "__main__":
    # Tip: run with PYTHONASYNCIODEBUG=1 to warn on callbacks > 100ms
    asyncio.run(main())
```
