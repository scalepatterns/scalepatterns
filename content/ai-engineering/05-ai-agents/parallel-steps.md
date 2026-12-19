---
slug: parallel-steps
number: 221
title: Parallel Steps
track: ai-agents
summary: Executing independent tool calls or sub-agents concurrently to cut end-to-end latency.
prerequisites:
  - tool-calling
  - async-programming-python
related:
  - orchestrator-worker-pattern
  - provider-rate-limits
  - timeouts
quiz:
  beginner:
    - question: When can two agent steps or tool calls be executed in parallel?
      options:
        - Whenever Step B requires the output of Step A
        - When the steps are independent and neither depends on the other's result
        - Only when both tools write to the exact same database row without locks
        - Only when using a synchronous blocking loop
      answer: 1
      explanation: >-
        Parallel execution is safe and effective when steps have no data
        dependency between them, such as fetching user profile data and order
        history at the same time.
    - question: What is the primary benefit of running independent tool calls concurrently?
      options:
        - It reduces total input tokens to zero
        - It eliminates the need for error handling
        - It reduces wall-clock latency to roughly the slowest single call instead of the sum of all calls
        - It guarantees the LLM never hallucinates
      answer: 2
      explanation: >-
        If three API calls each take 400 ms, running them sequentially takes
        1,200 ms, whereas running them concurrently takes ~400 ms.
    - question: How do modern LLM tool-calling APIs support parallel steps?
      options:
        - By returning multiple tool_call objects in a single assistant turn
        - By requiring the user to open three browser tabs
        - By automatically converting Python into C++
        - By disabling JSON validation
      answer: 0
      explanation: >-
        Many LLMs support parallel tool calling, emitting a list of independent
        tool calls in one response that the runtime can execute concurrently
        before returning all tool results together.
  intermediate:
    - question: >-
        What happens to end-to-end latency when you fan out 10 parallel tool
        calls without per-call timeouts?
      options:
        - Latency equals the fastest call
        - Latency equals the p50 call
        - Tail latency is governed by the slowest straggler (or hangs if one socket stalls)
        - Rate limits are automatically bypassed
      answer: 2
      explanation: >-
        In a fan-out/fan-in barrier, `asyncio.gather` waits for every branch.
        One hanging HTTP call stalls the entire agent turn unless bounded by
        per-call timeouts.
    - question: Why is an `asyncio.Semaphore` important when parallelizing LLM or external API steps?
      options:
        - It converts async code into single-threaded blocking I/O
        - >-
          It caps in-flight concurrency so bursts do not trigger HTTP 429 rate
          limits or exhaust connection pools
        - It increases the model's temperature
        - It disables retries on transient 503 errors
      answer: 1
      explanation: >-
        Unbounded `asyncio.gather` over 50 items can instantly hit provider
        RPM/TPM limits or file-descriptor limits. A semaphore keeps concurrency
        within safe bounds.
    - question: >-
        Which bug occurs if two parallel tool calls mutate the same shared state
        or non-idempotent resource?
      options:
        - Prefix cache warming
        - Race conditions, lost updates, or duplicate side effects
        - Token count underestimation
        - Context compaction overflow
      answer: 1
      explanation: >-
        Concurrent writes to shared state or external APIs without locking or
        idempotency keys can overwrite each other or trigger duplicate actions.
scenario:
  prompt: |
    Your due-diligence agent checks 12 external data sources (company registry,
    sanctions list, SEC filings, news search, etc.) for each vendor onboarding
    request. Currently it runs them sequentially in a `for` loop, taking 18
    seconds per request. When a naive `asyncio.gather` was tested, 30% of
    requests failed with HTTP 429 rate limits from the news API.

    Design a parallel execution strategy that cuts latency while staying under
    upstream rate limits and handling slow sources.
  hints:
    - Combine bounded concurrency (semaphores) with per-tool timeouts.
    - Decide how to handle optional versus required data sources on partial failure.
  answer: |
    1. **Group by dependency and criticality:** Classify sources into required
       (e.g., sanctions check) and optional/best-effort (e.g., news search).
    2. **Bound concurrency:** Use `asyncio.Semaphore(4)` globally (and a tighter
       per-provider semaphore or token bucket for strict endpoints like the news
       API) so bursts stay below RPM limits.
    3. **Set per-call timeouts and retries:** Wrap each tool call in
       `asyncio.wait_for(..., timeout=4.0)` with jittered backoff on `429`/`503`.
    4. **Return partial results gracefully:** Use
       `asyncio.gather(..., return_exceptions=True)` so an optional source
       timing out does not abort the whole onboarding check; record the missing
       source explicitly in the structured state returned to the LLM.
---

## Beginner

**Parallel steps** execute two or more independent tool calls, retrieval queries, or sub-agent tasks at the same time instead of waiting for each one to finish before starting the next. Because agent workflows spend most of their wall-clock time waiting on network I/O (LLM APIs, databases, web search), concurrency can cut latency dramatically.

**Analogy:** When cooking dinner, you do not wait for the pasta water to finish boiling before you start chopping vegetables. You put the pot on the stove and chop at the same time, because those two tasks do not depend on each other.

```mermaid
flowchart TD
  Turn["LLM emits 3 independent tool calls"] --> FanOut["Dispatch concurrently"]
  FanOut --> T1["Get Weather"]
  FanOut --> T2["Get Calendar"]
  FanOut --> T3["Get Flight Status"]
  T1 --> Join["Collect all tool results"]
  T2 --> Join
  T3 --> Join
  Join --> Next["Return results to LLM in one turn"]
```

### When to use parallel steps
- **Independent reads:** Fetching user profile, billing status, and recent tickets in a single turn.
- **Multi-source retrieval:** Running BM25, dense vector search, and metadata lookups concurrently (`hybrid-search`).
- **Batch item processing:** Summarizing or classifying 10 independent documents before a final synthesis step.

### When not to use parallel steps
- **Sequential data dependencies:** You cannot query a customer's invoices before the first call resolves their `customer_id`.
- **Conflicting writes:** Never parallelize two calls that mutate the same record or depend on strict ordering.

## Intermediate

Parallelism trades **higher peak concurrency and burst load** for **lower end-to-end wall-clock latency**. Naive `asyncio.gather` works in prototypes, but production systems must manage rate limits, tail latency, and partial failures.

### Trade-offs and failure modes
- **Tail-latency amplification:** Waiting for $N$ parallel calls means your latency is the maximum of all $N$ calls. One slow downstream API drags down the entire turn unless every call has a strict timeout.
- **Rate-limit bursts (`429`):** Firing 20 LLM or search calls simultaneously can trip per-second RPM/TPM quotas (`provider-rate-limits`) even if your average traffic is low.
- **All-or-nothing failure:** Default `asyncio.gather` raises on the first exception, discarding results from the other 9 calls that already succeeded and cost money.
- **Shared mutable state races:** Parallel tool handlers mutating a shared dictionary or database row without synchronization can corrupt state.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Concurrency limit (`Semaphore`) | `3–10` per workflow | Prevents 429 bursts and socket exhaustion |
| Per-step timeout | `3–15 s` | Stops one straggler from stalling the fan-in barrier |
| `return_exceptions` | `True` | Preserves successful branches when one optional step fails |
| Parallel tool calls | Enabled for read tools | Lets the model batch independent lookups in one turn |

### Common mistakes
- **Calling blocking I/O inside `async` tools:** Using `requests.get` or synchronous database drivers inside `asyncio.gather` silently serializes execution on the event loop (`blocking-calls-in-async`).
- **Ignoring tool-call order when returning results:** Always pair each tool result with its exact `tool_call_id` so the LLM matches answers to the right call.
- **Unbounded fan-out:** Cap the maximum number of parallel items a model can request in a single turn.

## Worked Example

This Python helper executes parallel tool calls from a single LLM response with a bounded semaphore, per-call timeouts, and `return_exceptions=True` so partial failures are reported cleanly back to the model.

```python
import asyncio
import json


async def execute_tool_calls_parallel(
    tool_calls: list[dict],
    max_concurrency: int = 5,
    timeout_s: float = 8.0,
) -> list[dict]:
    sem = asyncio.Semaphore(max_concurrency)

    async def run_one(call: dict) -> dict:
        async with sem:
            try:
                result = await asyncio.wait_for(
                    dispatch_tool(call["name"], call["arguments"]),
                    timeout=timeout_s,
                )
                payload = json.dumps(result)
            except asyncio.TimeoutError:
                payload = json.dumps({"error": f"Tool {call['name']} timed out"})
            except Exception as exc:
                payload = json.dumps({"error": str(exc)})

            return {
                "role": "tool",
                "tool_call_id": call["id"],
                "content": payload,
            }

    return await asyncio.gather(*(run_one(tc) for tc in tool_calls))
```
