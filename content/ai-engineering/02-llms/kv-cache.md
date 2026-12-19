---
slug: kv-cache
number: 142
title: KV Cache
track: ai-llms
summary: >-
  Caching past Key and Value attention tensors during autoregressive decoding to
  avoid recomputation.
prerequisites:
  - self-attention
  - transformer-architecture
related:
  - prompt-caching
  - prefix-caching
  - paged-attention
quiz:
  beginner:
    - question: What does the KV cache store during LLM text generation?
      options:
        - The user's API key and billing tier
        - A compressed copy of the training dataset
        - >-
          The computed Key and Value vectors for previously processed tokens so
          they do not need to be recomputed on every new token
        - Only the final output text as a string
      answer: 2
      explanation: >-
        During autoregressive decoding, each new token attends to all earlier
        tokens. Caching past Key and Value tensors avoids recomputing them at
        every step.
    - question: >-
        How does the KV cache change the computational cost of generating N
        tokens?
      options:
        - It makes prefill slower than decode
        - It eliminates matrix multiplication completely
        - It reduces GPU memory usage to zero
        - >-
          It turns per-step attention work from recomputing the full prefix
          every time into computing only the new token's projections and
          attending over cached K/V
      answer: 3
      explanation: >-
        Without a KV cache, generating token t requires recomputing Keys and
        Values for all t-1 prior tokens. With the cache, only the new token's Q,
        K, and V are computed and appended.
    - question: >-
        What is the main resource cost of maintaining a KV cache during
        inference?
      options:
        - GPU VRAM (memory capacity and memory bandwidth)
        - Disk I/O bandwidth
        - DNS lookup latency
        - CPU branch misprediction
      answer: 0
      explanation: >-
        KV caches grow linearly with sequence length and batch size, making GPU
        VRAM capacity and HBM bandwidth the primary bottlenecks during decoding.
  intermediate:
    - question: >-
        Which architectural technique reduces KV cache memory footprint by
        sharing Key and Value heads across multiple Query heads?
      options:
        - Byte-Pair Encoding (BPE)
        - Grouped-Query Attention (GQA)
        - Greedy decoding
        - Dropout regularization
      answer: 1
      explanation: >-
        GQA (and Multi-Query Attention as the extreme case) uses fewer KV heads
        than Query heads, directly shrinking the KV cache size per token by the
        grouping factor.
    - question: >-
        For a transformer with L layers, n_kv KV heads, head dimension d_head,
        sequence length S, batch size B, and 2 bytes per element (FP16/BF16),
        what is the KV cache memory formula?
      options:
        - L * d_head * S * 2
        - B * S * 2 bytes
        - 2 * L * n_kv * d_head * S * B * 2 bytes
        - L * n_kv * 2 bytes
      answer: 2
      explanation: >-
        There are 2 tensors (Key and Value) per layer, each of shape [B, n_kv,
        S, d_head], stored in 2 bytes for FP16/BF16: 2 * L * n_kv * d_head * S *
        B * 2 bytes.
    - question: >-
        Why is the decode phase of LLM inference typically memory-bandwidth
        bound rather than compute bound?
      options:
        - Decode only processes one layer of the transformer
        - Decode runs on the CPU instead of the GPU
        - Decode disables tensor cores
        - >-
          Each generated token reads the entire model weights and the growing KV
          cache from GPU HBM while performing relatively few FLOPs per byte
          loaded
      answer: 3
      explanation: >-
        With batch size 1 or small batches, generating one token has low
        arithmetic intensity: the GPU spends most of its time streaming weights
        and KV cache tensors from memory.
scenario:
  prompt: |
    You are deploying a 32-layer transformer (using FP16, 8 KV heads via GQA,
    head dimension 128) on an 80 GB A100 GPU. The model weights take ~16 GB of
    VRAM.

    Your product team wants to support 32,768-token context windows at a batch
    size of 16 concurrent requests. Calculate the KV cache VRAM needed and
    explain whether this fits, plus what levers you have if it does not.
  hints:
    - >-
      Use the KV cache formula: 2 (K and V) * layers * n_kv * d_head * seq_len *
      batch_size * bytes_per_elem.
    - Compare total memory (weights + KV cache + activations) against 80 GB.
  answer: >
    **KV cache calculation:**

    - Per token per sequence: `2 * 32 * 8 * 128 * 2 bytes = 131,072 bytes = 128
    KB`.

    - For 1 sequence of 32,768 tokens: `128 KB * 32,768 = 4,194,304 KB = 4 GB`.

    - For batch size 16: `4 GB * 16 = 64 GB` just for the KV cache.


    Add ~16 GB for model weights and you already hit **80 GB** with zero room

    for activations, CUDA workspace, or fragmentation—so it will OOM.


    **Levers to fix it:**

    1. **Reduce max concurrency or sequence length** (e.g., cap batch size or
       enforce tighter context budgets).
    2. **Use PagedAttention** (e.g., vLLM) so sequences only allocate KV blocks
       as needed rather than reserving 32K upfront.
    3. **Quantize the KV cache** (e.g., FP8/INT8 KV cache) to cut KV memory in
       half.
    4. **Enable prefix caching** if requests share a long common system prompt,
       or shard across multiple GPUs with tensor parallelism.
---

## Beginner

The **KV cache** (Key-Value cache) is an inference optimization that stores the computed Key and Value vectors for all previously processed tokens so a transformer does not have to recompute them every time it generates the next token. Without a KV cache, generating a 1,000-token response would require re-running attention over the growing prefix 1,000 separate times.

**Analogy:** Imagine reading a long mystery novel and taking summary index cards for each chapter. When you read chapter 10, you check your existing index cards instead of re-reading chapters 1 through 9 from scratch.

```mermaid
flowchart LR
  Prefill["Prefill: process prompt tokens"] --> Store["Save K and V tensors in cache"]
  Store --> Step["Decode: compute Q, K, V for 1 new token"]
  Step --> Attend["Attend over cached K, V + new K, V"]
  Attend --> Append["Append new K, V to cache"]
  Append --> Step
```

### When KV cache helps
- **Autoregressive decoding:** Every standard causal LLM relies on KV caching to keep token-by-token generation fast.
- **Prefix reuse:** When multiple requests share the same system prompt or documents, servers can reuse cached KV blocks across requests (prefix/prompt caching).

### When KV cache becomes a bottleneck
- **Long contexts and large batches:** Because cached tensors stay in GPU VRAM for the lifetime of a request, long prompts and high concurrency can exhaust GPU memory before compute is saturated.

## Intermediate

LLM inference splits into two distinct phases: **prefill** (processing all prompt tokens in parallel, which is compute-bound) and **decode** (generating one token at a time, which is memory-bandwidth bound). The KV cache bridges both phases.

### Trade-offs and failure modes
- **Memory vs. compute:** KV caching trades GPU VRAM capacity for dramatic compute savings. For a model with $L$ layers, $n_{kv}$ KV heads, head dimension $d_{head}$, sequence length $S$, batch size $B$, and precision $p$ bytes (2 for FP16/BF16):
  $$\text{KV Memory} = 2 \times L \times n_{kv} \times d_{head} \times S \times B \times p$$
- **Memory fragmentation:** Naively pre-allocating contiguous VRAM for the maximum possible context length wastes large amounts of memory when most requests are short. Engines like vLLM solve this with **PagedAttention**, allocating KV memory in fixed-size non-contiguous pages.
- **HBM bandwidth saturation:** During decode, the GPU must read both the model weights and the entire KV cache from high-bandwidth memory for each generated token, limiting tokens per second as contexts grow.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| KV cache precision | `BF16/FP16` or `FP8/INT8` | Halves KV memory and bandwidth when quantized to 8-bit |
| Max sequence length | `4K–128K` tokens | Caps worst-case per-request KV cache footprint |
| Max batch / concurrency | Tuned to free VRAM | Prevents OOM errors during traffic spikes |
| Attention variant (model-level) | `MHA` vs. `GQA` | GQA shares KV heads across query heads to shrink cache size |

### Common mistakes
- **Sizing GPUs by model weights alone:** A 16 GB model can easily need 40–60+ GB of additional VRAM for KV caches under concurrent long-context traffic.
- **Forgetting prompt-order stability:** Changing a single token early in a prompt invalidates shared prefix KV cache blocks for everything after it.
- **Ignoring KV cache eviction:** Under overload, long-running requests holding huge KV caches can starve short requests unless the serving engine supports preemption or swap/recompute policies.
