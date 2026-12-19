---
slug: continuous-batching
number: 189
title: Continuous Batching
track: ai-system-design
summary: >-
  Iteration-level scheduling that inserts new requests as soon as any sequence
  finishes.
prerequisites:
  - throughput
  - kv-cache
related:
  - vllm-inference-serving
  - paged-attention
  - time-to-first-token
quiz:
  beginner:
    - question: >-
        What is the main inefficiency of static (request-level) batching in LLM
        inference?
      options:
        - >-
          Fast short responses sit idle waiting for the slowest longest response
          in the batch to finish before new requests can enter
        - Static batching only works on CPU
        - Static batching refuses to process more than 1 token per minute
        - Static batching deletes the KV cache after every token
      answer: 0
      explanation: >-
        In static batching, all sequences in a batch must finish before the next
        batch starts, leaving GPU slots idle whenever one sequence generates
        1,000 tokens while others finished at 50 tokens.
    - question: >-
        How does continuous batching (iteration-level scheduling) fix that
        inefficiency?
      options:
        - It forces every request to output the exact same number of tokens
        - >-
          The scheduler checks at every single token-generation step (iteration)
          and immediately swaps finished sequences out for waiting requests
        - It disables batching completely
        - It runs each request on a separate physical server
      answer: 1
      explanation: >-
        Iteration-level scheduling admits new requests and evicts completed ones
        on every forward-pass step, keeping GPU slots packed and raising
        throughput dramatically.
    - question: Why do LLM decode steps benefit so much from batching?
      options:
        - Batching skips the attention layer
        - Batching makes model weights smaller on disk
        - >-
          Autoregressive decoding is memory-bandwidth-bound (reading model
          weights from VRAM), so processing 32 sequences together amortizes that
          weight read across 32 tokens
        - Batching converts JSON into binary
      answer: 2
      explanation: >-
        During decode, loading gigabytes of weights from HBM takes nearly the
        same time for batch size 1 as for batch size 32; batching turns wasted
        memory bandwidth into useful tokens per second.
  intermediate:
    - question: >-
        Why can combining a 10,000-token prefill with active decode steps in the
        same iteration still hurt TPOT if prefill is not chunked?
      options:
        - Decode users automatically restart from token 0
        - Prefill and decode cannot run on the same GPU architecture
        - Prefill deletes the KV cache of decoding users
        - >-
          The 10,000-token prefill makes that single iteration take much longer,
          delaying the next token for all decoding users in the batch
      answer: 3
      explanation: >-
        Even with continuous batching, a huge unchunked prefill stretches one
        step from ~20 ms to hundreds of milliseconds; chunked prefill (or
        prefill-decode disaggregation) keeps step times smooth.
    - question: >-
        What happens to Time Per Output Token (TPOT) as batch size in continuous
        batching grows very large?
      options:
        - >-
          Total system throughput rises, but per-request TPOT eventually slows
          down as the step transitions from memory-bandwidth-bound to
          compute-bound
        - 'TPOT drops to 0 ms at batch size 10,000'
        - Model accuracy increases linearly with batch size
        - VRAM usage drops to zero
      answer: 0
      explanation: >-
        Batching improves throughput up to the GPU's compute/VRAM saturation
        point; beyond that, larger batches increase attention and GEMM compute
        per step, trading higher throughput for slower per-user TPOT.
    - question: >-
        Why did continuous batching require PagedAttention to reach high batch
        sizes in practice?
      options:
        - PagedAttention is a Python web framework required for HTTP
        - >-
          Contiguous pre-allocated KV buffers wasted ~60–80% of VRAM on unused
          max-length padding, limiting how many sequences could fit in a batch
        - Contiguous buffers cannot store float16 numbers
        - >-
          Continuous batching only works with 1-token context windows without
          PagedAttention
      answer: 1
      explanation: >-
        Continuous batching wants to pack many dynamic-length sequences into
        VRAM simultaneously; PagedAttention eliminates contiguous padding waste
        so far more sequences fit concurrently.
scenario:
  prompt: |
    You are running an open-weight 8B model for two workloads on the same GPU:
    - Short 50-token classification responses (80% of requests)
    - Long 1,200-token report generations (20% of requests)
    With static batching (batch size 16), GPU utilization averages 28% and
    queue wait spikes whenever a report request enters a batch.
    Explain how switching to continuous batching changes the scheduling
    behavior, and what knobs you must watch to keep both TTFT and TPOT healthy.
  hints:
    - >-
      Contrast request-level barrier waiting with iteration-level slot
      replacement.
    - >-
      Mention chunked prefill / `max_num_batched_tokens` and `max_num_seqs` to
      balance throughput vs. TPOT.
  answer: >
    1. **Eliminate the straggler barrier:** Under static batching, 15 short
    50-token requests finish in ~1 second and then sit idle for ~20 seconds
    waiting on the 1,200-token report before the next batch starts. With
    **continuous batching**, those 15 slots are immediately refilled on the very
    next token iteration—pushing GPU utilization and throughput up sharply.

    2. **Protect step time with chunked prefill:** Cap
    `--max-num-batched-tokens` (e.g., `2048`–`4096`) with chunked prefill
    enabled so new incoming prefills do not stall the 1,200-token report's
    ongoing decode steps.

    3. **Bound concurrency to protect TPOT & KV cache:** Set `--max-num-seqs`
    based on your TPOT SLO and available PagedAttention KV blocks so high
    concurrency does not cause KV preemptions or compute-bound TPOT degradation.
---

## Beginner

**Continuous batching** (also called **iteration-level scheduling**) is a GPU scheduling technique where the inference engine checks after *every single generated token* whether any request in the batch has finished—and if so, immediately inserts a waiting request into that open slot.

**Analogy:** Traditional static batching is a roller coaster that cannot dispatch the next ride until *every* rider finishes, even if some riders get off early. Continuous batching is a revolving door: the moment one person steps out, the next person in line steps right in without stopping the door.

```mermaid
flowchart LR
  subgraph Static["Static Batching (Wait for slowest)"]
    S1["Req A (50 tokens) + Req B (500 tokens)"] --> S2["A finishes early, slot sits idle"]
    S2 --> S3["B finishes -> Next batch starts"]
  end
  subgraph Continuous["Continuous Batching (Iteration-level)"]
    C1["Step t: A + B decode"] --> C2["A finishes at step 50"]
    C2 --> C3["Step 51: Req C enters A's slot immediately"]
  end
```

### When continuous batching shines
- **Variable-length outputs:** Real-world chat, RAG, and agent workloads where answers range from 10 tokens ("Yes") to 1,500 tokens (detailed code).
- **High-concurrency serving:** Maximizes tokens-per-second per GPU dollar.

### When it matters less
- **Batch size 1 (single-user local inference):** When only one request runs at a time, there are no other sequences to swap in or out.

## Intermediate

Autoregressive LLM decoding is **memory-bandwidth-bound**: for each generated token, the GPU must read all model weights from HBM memory. Batching amortizes that weight read across *N* sequences simultaneously—and continuous batching ensures *N* stays consistently high despite wildly varying output lengths.

### Trade-offs and failure modes
- **Throughput vs. TPOT:** As active batch size grows, total tokens/sec rises until the GPU shifts from memory-bandwidth-bound to compute-bound; beyond that point, each added sequence slows down per-user TPOT.
- **Prefill-induced jitter:** Inserting a brand-new 8k-token prefill into an active decode batch stretches that iteration's latency. Engines mitigate this with **chunked prefill** (splitting prefills across multiple iterations) or **prefill-decode disaggregation** (dedicated GPUs for prefill vs. decode).
- **KV-cache coupling:** Continuous batching only scales to large batches when paired with **PagedAttention**; static pre-allocation of max sequence lengths would exhaust VRAM long before compute saturates.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| `max_num_seqs` | `32–256` | Caps active sequences to protect TPOT and KV headroom |
| `max_num_batched_tokens` | `2,048–8,192` | Bounds total prefill + decode tokens per iteration |
| Scheduling policy | `FCFS` or `Priority` | Determines which waiting request fills freed slots |
| Chunked prefill | `Enabled` | Prevents long prefills from stalling active decode steps |

### Common mistakes
- **Assuming continuous batching alone fixes long-prompt TTFT spikes:** Without chunked prefill, a single massive prompt still stalls the batch for that step.
- **Setting `max_num_seqs` too high:** Over-admitting sequences triggers KV-cache preemption/swapping, destroying both throughput and tail latency.
- **Evaluating serving engines with fixed identical output lengths:** Synthetic fixed-length benchmarks hide the huge real-world gap between static and continuous batching.
