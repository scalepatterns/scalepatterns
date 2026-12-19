---
slug: time-to-first-token
number: 175
title: Time to First Token
track: ai-system-design
summary: >-
  Latency from request submission until the first generated token arrives at the
  client.
prerequisites:
  - kv-cache
  - streaming-responses
related:
  - prefix-caching
  - continuous-batching
  - p99-latency
quiz:
  beginner:
    - question: What does Time to First Token (TTFT) measure?
      options:
        - The total time from request submission until the final token finishes
        - The time it takes to tokenize a dataset offline
        - >-
          The time from sending a request until the first generated token
          arrives
        - The average time between the 10th and 11th output tokens
      answer: 2
      explanation: >-
        TTFT captures network transit, queuing, and prompt prefill up to the
        moment the first output token reaches the caller.
    - question: >-
        Which phase of LLM inference dominates TTFT for a request with a
        30,000-token prompt?
      options:
        - Autoregressive decode of the 100th output token
        - Closing the TCP socket
        - Browser CSS layout
        - 'Prefill computation over the 30,000 input tokens'
      answer: 3
      explanation: >-
        Before generating the first token, the model must run a forward pass
        (prefill) across all 30,000 input tokens to populate the KV cache, which
        is compute-bound and scales with prompt length.
    - question: How does TTFT differ from Time Per Output Token (TPOT)?
      options:
        - >-
          TTFT measures wait time before output starts; TPOT measures the pace
          of subsequent tokens
        - TTFT applies only to image models; TPOT applies only to text models
        - TTFT is measured in dollars; TPOT is measured in bytes
        - They are two names for the exact same metric
      answer: 0
      explanation: >-
        TTFT governs how fast the response begins appearing, while TPOT (or
        inter-token latency) governs how smoothly the remaining tokens stream.
  intermediate:
    - question: >-
        Why can a burst of long-context prefill requests spike TTFT for short
        requests sharing the same GPU?
      options:
        - Long prefills disable TCP keepalive
        - >-
          Long prefills saturate GPU tensor cores and monopolize forward-pass
          steps if not chunked
        - Short requests automatically switch to CPU execution
        - Long prefills clear the model weights from disk
      answer: 1
      explanation: >-
        Prefill is compute-bound; a large 32k-token prefill scheduled in one
        step stalls other queued or decoding requests unless chunked prefill or
        disaggregated prefill/decode is used.
    - question: >-
        Which optimization directly reduces TTFT when thousands of requests
        share the same 8,000-token system prompt and tool definitions?
      options:
        - Increasing temperature from 0.2 to 1.0
        - Disabling streaming responses
        - Prefix caching (reusing precomputed KV blocks for the shared prefix)
        - Switching from HTTP/2 to HTTP/1.0
      answer: 2
      explanation: >-
        Prefix caching skips recomputing the KV tensors for the identical
        leading tokens, cutting prefill compute and lowering TTFT.
    - question: What is the role of chunked prefill in an inference engine?
      options:
        - It moves the model from GPU to SSD
        - It deletes half of the user's prompt to save VRAM
        - It compresses output tokens with gzip before sampling
        - >-
          It splits a huge prompt prefill into smaller token slices so decode
          steps can interleave without long stalls
      answer: 3
      explanation: >-
        Chunked prefill caps the number of prefill tokens processed per engine
        step, preventing huge prompts from blocking interactive decode latency
        and keeping TTFT/TPOT balanced.
scenario:
  prompt: >
    Your RAG assistant streams answers with a smooth reading speed (TPOT ~25
    ms),

    but p95 TTFT has climbed from 450 ms to 3.8 seconds during peak hours.

    Looking at traces, you see:

    - Each request sends an 11,000-token prompt (4k system/tools + 7k retrieved
    chunks).

    - A few power users submit 40,000-token document summaries on the same GPU
    pool.

    - Queuing time at the inference server jumps during bursts.

    Propose concrete steps to bring p95 TTFT back under 700 ms.
  hints:
    - >-
      Separate what causes prefill work (prompt size, repeated prefixes) from
      what causes queuing/head-of-line blocking.
    - >-
      Consider prefix caching, prompt trimming/reranking, and chunked or
      disaggregated prefill.
  answer: >
    1. **Enable prefix caching + cache-friendly prompt ordering:** Keep the
    static 4k system prompt and tool schemas at the very beginning of the prompt
    so their KV states are cached and skipped on every request.

    2. **Trim RAG context:** Rerank retrieved chunks and tighten token budgets
    (e.g., 7k down to 2.5k high-signal tokens) to cut prefill FLOPs directly.

    3. **Eliminate head-of-line blocking:** Enable **chunked prefill** (or route
    40k-token batch summaries to a separate worker pool / disaggregated prefill
    instances) so huge prompts do not stall interactive chat requests.

    4. **Right-size concurrency & load shedding:** Cap max queued prefill tokens
    per GPU and autoscale or shed low-priority batch jobs when queue wait
    exceeds SLA.
---

## Beginner

**Time to First Token (TTFT)** is the elapsed time from when a client sends a request until the very first generated token is received. It is the single most noticeable latency metric in interactive streaming AI apps.

**Analogy:** When you order food at a restaurant, TTFT is how long you wait before the appetizer hits the table; Time Per Output Token (TPOT) is how fast the remaining courses arrive once eating starts.

```mermaid
flowchart LR
  Req["Client sends request"] --> Net["Network + API gateway"]
  Net --> Queue["Inference queue wait"]
  Queue --> Prefill["Prompt prefill (KV cache build)"]
  Prefill --> First["First token emitted (TTFT ends)"]
  First --> Decode["Remaining tokens (TPOT)"]
```

### When TTFT matters most
- **Interactive chat, search, and voice:** Users perceive responsiveness within the first 300–800 ms; long TTFT feels like the app is frozen.
- **Agent loops with multiple LLM turns:** If an agent makes 5 sequential calls, TTFT is paid 5 times, compounding total task latency.

### When TTFT matters less
- **Offline batch processing:** Overnight summarization or classification jobs care about total throughput and cost per million tokens, not when token #1 arrives.

## Intermediate

TTFT is the sum of **network/auth overhead**, **scheduler queue wait**, and **prompt prefill time**. Unlike token-by-token decoding (which is memory-bandwidth-bound), prefill processes all input tokens in parallel and is **compute-bound** (FLOPs scale with prompt length, and attention scales quadratically without optimizations).

### Trade-offs and failure modes
- **Throughput vs. TTFT:** Batching more requests together boosts GPU utilization, but large batches or unchunked prefills delay new arrivals in the queue, hurting p95/p99 TTFT.
- **Long-context head-of-line blocking:** A single 64k-token prefill can occupy GPU tensor cores for seconds, stalling dozens of short 500-token requests waiting behind it.
- **Hidden pre-LLM latency:** Embedding queries, vector search, reranking, and input guardrails all run *before* the LLM even starts prefill—and all count toward user-perceived TTFT.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Interactive TTFT SLO | `300–800 ms` | Sets acceptable ceiling for chat/copilot UX |
| Chunked prefill size | `512–2048 tokens` | Caps prefill work per step to avoid stalling other requests |
| Prompt token cap | `2k–8k tokens` | Bounds compute-heavy prefill time for interactive tiers |
| Prefix cache hit target | `> 70%` | Skips redundant prefill on shared system/tool prefixes |

### Common mistakes
- **Measuring only model-server TTFT:** Ignoring RAG retrieval, reranking, and guardrail latency hides half of what the user actually waits for.
- **Mixing batch and interactive traffic on one GPU:** Long batch prefills wreck interactive p99 TTFT; isolate workloads or use chunked/disaggregated prefill.
- **Putting dynamic timestamps at the start of the system prompt:** A single changing token at position 0 invalidates prefix caching and forces full prefill every time.
