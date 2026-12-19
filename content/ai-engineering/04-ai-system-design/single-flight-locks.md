---
slug: single-flight-locks
number: 187
title: Single-flight Locks
track: ai-system-design
summary: >-
  Coalescing concurrent identical requests so only one hits the upstream LLM or
  embedding model.
prerequisites:
  - caching
  - async-programming-python
related:
  - semantic-caching
  - provider-rate-limits
  - load-shedding
quiz:
  beginner:
    - question: What problem does a single-flight lock (request coalescing) solve?
      options:
        - >-
          When 50 identical requests arrive at the exact same moment on a cache
          miss, only one executes upstream while the other 49 share its result
        - It forces every user to wait in a single global queue for all queries
        - It encrypts database backups
        - It increases the temperature of an LLM to 1.5
      answer: 0
      explanation: >-
        Single-flight coalesces concurrent identical in-flight requests into a
        single upstream call, preventing cache-stampede spikes against expensive
        LLMs or embedding endpoints.
    - question: What is a "cache stampede" (thundering herd) in an AI pipeline?
      options:
        - A GPU overheating during model training
        - >-
          Hundreds of concurrent requests miss an expired or cold cache key at
          once and all stampede the LLM/embedding API simultaneously
        - Two users choosing the same username
        - A browser caching a CSS file for too long
      answer: 1
      explanation: >-
        When a popular cached item expires or a cold deploy starts, concurrent
        requests all see a cache miss and launch redundant identical LLM calls,
        triggering 429 rate limits.
    - question: >-
        In single-flight coalescing, what happens to the 49 waiting callers if
        the single leader request succeeds?
      options:
        - Each of the 49 still calls the LLM sequentially afterward
        - All 49 are permanently dropped with 404
        - >-
          All 49 receive the same resolved result without making additional
          upstream LLM calls
        - They receive 49 different random answers
      answer: 2
      explanation: >-
        The single-flight group fans out the leader's result (and error, if it
        fails) to all waiters sharing that key.
  intermediate:
    - question: >-
        Why must single-flight keys include user/tenant scope and model
        parameters (temperature, model ID, prompt version)?
      options:
        - To bypass Redis TTLs
        - Because Python dictionaries only accept tuples
        - 'To make the key longer than 1,000 bytes'
        - >-
          Otherwise two callers with different tenants, temperatures, or prompt
          versions could incorrectly share the same response
      answer: 3
      explanation: >-
        Coalescing is only valid when requests are semantically and security
        equivalent; omitting tenant ID or model parameters risks cross-tenant
        leaks or wrong-model responses.
    - question: >-
        What happens if the leader request in a single-flight group hangs
        forever or its caller disconnects?
      options:
        - >-
          All coalesced waiters hang unless the leader uses an independent
          bounded timeout and cleans up the in-flight map in a `finally` block
        - The waiters automatically promote themselves to leaders in 1 ms
        - Redis deletes all keys in the database
        - The OS kernel kills all Python processes
      answer: 0
      explanation: >-
        A hung leader blocks every coalesced waiter, and if the leader's
        cancellation aborts the shared work, every waiter fails; use a detached
        bounded timeout for the shared work and guaranteed cleanup.
    - question: >-
        When is single-flight coalescing MORE appropriate than semantic caching,
        and vice versa?
      options:
        - >-
          Single-flight works across 30 days; caching only works for 1
          millisecond
        - >-
          Single-flight deduplicates *concurrent in-flight* identical requests;
          caching deduplicates *across time* after a response is stored
        - Single-flight requires a vector database; caching does not
        - They cannot be used together
      answer: 1
      explanation: >-
        Single-flight and caching complement each other: caching serves future
        requests from stored results, while single-flight protects the
        cache-miss window when many identical requests arrive simultaneously.
scenario:
  prompt: |
    Every morning at 9:00 AM, 3,000 employees open your company dashboard,
    which automatically triggers an LLM "Daily Briefing Summary" for the same
    shared company metrics + system prompt.
    Your Redis cache has a 1-hour TTL that expires at 8:55 AM. At 9:00 AM sharp,
    400 concurrent requests miss Redis simultaneously and all 400 call the LLM
    API at once—blowing past your TPM rate limit with `429` errors.
    Explain how single-flight locks fix this and what edge cases you must guard
    against.
  hints:
    - >-
      Combine Redis cache lookup with an in-process (or distributed)
      single-flight coalescer keyed by `(tenant_id, briefing_key,
      prompt_version)`.
    - >-
      Think about what happens if the single leader fails or times out, or if
      you have multiple API replicas.
  answer: >
    1. **Add single-flight coalescing on cache miss:** Key the single-flight
    group by `f"briefing:{tenant_id}:{date}:{prompt_version}"`. When 400
    requests miss Redis simultaneously on a replica, 1 leader calls the LLM and
    populates Redis while the other 399 await the same future/promise.

    2. **Handle multi-replica clusters:** In-process single-flight collapses 400
    requests down to 1 per API pod (e.g., 5 pods = 5 calls, already 80x
    reduction). If you need strict 1-call-globally, use a short-lived Redis `SET
    NX EX` distributed lock where non-leaders poll/subscribe briefly for the
    cached result.

    3. **Guard against leader failure & hangs:** Wrap the leader call in a
    bounded timeout (e.g., 15 s) independent of any single client's disconnect,
    and always remove the key from the in-flight map in `finally` so a failed
    attempt does not poison future callers.

    4. **Optional proactive refresh:** For predictable 9:00 AM spikes, pair
    single-flight with a background pre-warmer at 8:58 AM so users hit warm
    cache immediately.
---

## Beginner

A **single-flight lock** (also called **request coalescing** or **deduplication**) ensures that if multiple identical requests arrive at the exact same time—for example, during a cold cache miss—only **one** request actually calls the upstream LLM or embedding model, while all other concurrent callers wait for and share that single result.

**Analogy:** If 20 people in a room all ask "What's the score of the game?" at the exact same second, one person checks the scoreboard and reads the answer aloud to everyone, instead of all 20 people crowding around the same phone screen at once.

```mermaid
flowchart TD
  R1["Req 1 (key K)"] --> Map{"In-flight map has K?"}
  R2["Req 2..N (key K)"] --> Map
  Map -- "No (Leader)" --> LLM["Call LLM once"]
  Map -- "Yes (Waiters)" --> Wait["Await leader future"]
  LLM --> Store["Populate cache + resolve future"]
  Store --> Wait
  Store --> Out1["Return result to Req 1"]
  Wait --> Out2["Return shared result to Req 2..N"]
```

### When to use single-flight locks
- **Shared dashboards, briefings, and document ingestion:** When many users or workers request the exact same embedding, summary, or classification concurrently.
- **Protecting cold caches:** Eliminates cache-stampede bursts against rate-limited LLM APIs.

### When not to use single-flight locks
- **Unique user prompts or non-deterministic creative generation:** If every request has a unique prompt or users explicitly expect independent random samples (`temperature > 0`), coalescing provides no benefit or reduces diversity.

## Intermediate

Single-flight is a lightweight concurrency primitive popularized by Go's `singleflight.Group` and widely used in AI gateways, embedding services, and RAG caches. While simple in concept, production implementations must handle **cancellation**, **multi-instance clusters**, and **key scoping**.

### Trade-offs and failure modes
- **Leader cancellation hazard:** If Caller 1 (the leader) disconnects after 200 ms and cancels the shared LLM task, Callers 2–50 all fail unnecessarily. Decouple the shared upstream call from individual caller cancellation (cancel only if *all* waiters disconnect, or let it finish within a bounded timeout).
- **In-process vs. distributed scope:** An in-memory dictionary/future only coalesces requests hitting the *same* API pod. Across 20 pods, up to 20 leaders can still fire unless you use a distributed Redis lock or consistent-hash routing.
- **Error amplification:** If the single leader fails with a transient 503, all coalesced waiters fail together—though that is usually still safer than slamming the failing upstream 50 times.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Leader execution timeout | `10–30 s` | Prevents one hung upstream call from stalling all waiters forever |
| Distributed lock TTL (if Redis) | `15–45 s` | Auto-releases lock if a leader pod crashes mid-flight |
| Waiter poll/pubsub timeout | `5–20 s` | Bounds how long secondary pods wait before falling back |
| Key components | `tenant + model + prompt_hash + temp` | Prevents invalid sharing across tenants or settings |

### Common mistakes
- **Forgetting `finally` cleanup:** If an exception leaves the key stuck in the in-flight map, every future request for that key awaits a dead future forever.
- **Coalescing streaming responses naively:** Streaming SSE chunks to 50 concurrent waiters requires fanning out chunks via a broadcast/pub-sub buffer, not a single-use async generator.
- **Omitting `tenant_id` from the single-flight key:** Just like caching, coalescing across tenants leaks private data.

## Worked Example

Below is a clean, async Python `SingleFlight` implementation with guaranteed cleanup and decoupled leader execution:

```python
import asyncio
from typing import Awaitable, Callable, Dict, TypeVar

T = TypeVar("T")

class SingleFlight:
    def __init__(self) -> None:
        self._inflight: Dict[str, asyncio.Task] = {}

    async def do(self, key: str, fn: Callable[[], Awaitable[T]], timeout_s: float = 20.0) -> T:
        task = self._inflight.get(key)
        if task is None:
            async def _run() -> T:
                try:
                    return await asyncio.wait_for(fn(), timeout=timeout_s)
                finally:
                    self._inflight.pop(key, None)

            task = asyncio.create_task(_run())
            self._inflight[key] = task

        # Shield so one waiter's cancellation does not cancel the shared leader
        return await asyncio.shield(task)

# Usage on cache miss
sf = SingleFlight()

async def get_embedding(tenant_id: str, text: str) -> list[float]:
    key = f"{tenant_id}:embed-v1:{hash(text)}"
    if cached := await redis.get(key):
        return cached
    vec = await sf.do(key, lambda: call_embedding_api(text))
    await redis.setex(key, 3600, vec)
    return vec
```

Using `asyncio.shield(task)` ensures that if the first caller disconnects, the shared task still completes for the remaining waiters, while `finally: self._inflight.pop(key, None)` guarantees the key is never leaked on error or timeout.
