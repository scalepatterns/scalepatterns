---
slug: paged-attention
number: 190
title: PagedAttention
track: ai-system-design
summary: >-
  Managing KV cache memory in non-contiguous fixed-size pages to eliminate
  fragmentation.
prerequisites:
  - kv-cache
related:
  - vllm-inference-serving
  - continuous-batching
  - prefix-caching
quiz:
  beginner:
    - question: What problem in LLM GPU memory management did PagedAttention solve?
      options:
        - Network packet loss over Wi-Fi
        - Model weights being stored in JPEG format
        - >-
          Internal and external fragmentation caused by pre-allocating large
          contiguous KV-cache buffers for each request's maximum possible length
        - Slow Python JSON serialization
      answer: 2
      explanation: >-
        Before PagedAttention, engines reserved a contiguous VRAM block for the
        entire `max_model_len` upfront—wasting most of that memory when
        responses finished early and preventing other sequences from using it.
    - question: What operating-system concept inspired PagedAttention?
      options:
        - Cron job scheduling
        - BIOS bootloaders
        - File extension associations
        - >-
          Virtual memory and paging (mapping logical sequence blocks to
          non-contiguous physical memory pages via a block table)
      answer: 3
      explanation: >-
        Just as an OS maps a process's virtual address space onto scattered
        physical RAM pages, PagedAttention maps each request's logical KV tokens
        onto fixed-size physical VRAM blocks via a block table.
    - question: How does PagedAttention enable zero-copy prefix sharing across requests?
      options:
        - >-
          Multiple requests' block tables can point to the exact same physical
          KV blocks for shared leading tokens (using copy-on-write when they
          diverge)
        - It copies the entire GPU VRAM to S3 on every token
        - It merges all users' prompts into one giant string
        - 'It disables the attention mechanism for the first 1,000 tokens'
      answer: 0
      explanation: >-
        Because KV blocks are addressed indirectly through block tables, two
        requests sharing a system prompt can reference the same physical KV
        pages in VRAM without duplicating memory.
  intermediate:
    - question: >-
        Why does eliminating KV-cache fragmentation directly increase LLM
        serving throughput?
      options:
        - It reduces the number of transformer layers in the model
        - >-
          More sequences' KV caches fit in the same GPU VRAM simultaneously,
          allowing larger continuous batches
        - It increases PCIe Gen4 clock speed
        - It skips tokenization on the CPU
      answer: 1
      explanation: >-
        Memory capacity for KV cache is often the primary cap on batch size;
        reclaiming wasted fragmentation lets vLLM run 2x–4x more concurrent
        sequences in the same VRAM.
    - question: >-
        What is the trade-off when choosing the KV block size (for example, 16
        tokens vs. 128 tokens per page)?
      options:
        - Smaller blocks disable tensor parallelism
        - Larger blocks double the model's parameter count
        - >-
          Larger blocks reduce block-table metadata overhead, while smaller
          blocks reduce internal fragmentation waste at the tail of each
          sequence and enable finer prefix sharing
        - Block size has no effect on memory or prefix caching
      answer: 2
      explanation: >-
        On average, the last page of a sequence is half-empty (`block_size / 2`
        wasted slots); 16-token blocks keep tail waste tiny and allow
        fine-grained prefix cache hits without excessive page-table lookup
        overhead.
    - question: >-
        How does PagedAttention handle beam search or parallel sampling (`n > 1`
        completions from one prompt)?
      options:
        - It stores beam branches in browser cookies
        - It runs `n` completely separate copies of the entire prompt prefill
        - It disables sampling temperature
        - >-
          All candidate branches share the prompt's physical KV blocks with
          reference counting and only allocate new blocks (copy-on-write) as
          branches diverge
      answer: 3
      explanation: >-
        Shared block tables with reference counts let `n=4` parallel completions
        share 100% of the prompt's KV cache, allocating new pages only for the
        diverging generated tokens.
scenario:
  prompt: |
    Your team is migrating a custom PyTorch inference server to an engine with
    PagedAttention. Currently, your custom server pre-allocates a contiguous
    KV-cache tensor of `max_seq_len = 8192` per incoming request, even though
    average total length (input + output) is only 1,100 tokens.
    On an 80 GB GPU with 40 GB free for KV cache (and ~0.5 MB KV per token),
    calculate roughly how many concurrent requests fit under contiguous
    pre-allocation vs. PagedAttention (block size 16), and explain why
    throughput improves.
  hints:
    - >-
      Compute KV memory reserved per request under contiguous `8192`-token
      allocation vs. actual `1100`-token allocation.
    - >-
      Remember that higher concurrency amortizes weight reads during
      autoregressive decode.
  answer: >
    1. **Contiguous pre-allocation:**
       - Each request reserves `8,192 * 0.5 MB = 4,096 MB (~4 GB)` upfront.
       - With 40 GB free for KV cache, at most `40 GB / 4 GB = 10` concurrent requests fit—even though ~86% of that reserved VRAM sits empty!
    2. **PagedAttention (16-token blocks):**
       - Each 1,100-token request uses `ceil(1100 / 16) = 69` blocks (`~1,104` token slots = `~552 MB` average, with `< 8` tokens average tail waste).
       - With 40 GB free, roughly `40,000 MB / 552 MB ≈ 72` concurrent requests fit (over 7x higher concurrency).
    3. **Why throughput jumps:** Because decode is memory-bandwidth-bound
    (reading model weights from HBM on every token step), increasing batch
    concurrency from ~10 to ~50–70 amortizes each weight read across far more
    tokens, multiplying tokens/sec without adding GPUs.
---

## Beginner

**PagedAttention** is a KV-cache memory management technique that breaks a request's Key-Value cache into small, fixed-size blocks ("pages") stored anywhere in GPU VRAM, instead of requiring one giant contiguous chunk of memory per request.

**Analogy:** Reserving a whole 50-seat banquet table for every party that walks in—just in case they invite 48 more friends—wastes almost the entire restaurant. PagedAttention instead uses small 4-seat tables anywhere in the room and gives each party a table map (a **block table**) as their group grows.

```mermaid
flowchart LR
  Seq["Logical Sequence (Tokens 0..35)"] --> BT["Block Table: [0->P7, 1->P2, 2->P9]"]
  BT --> P7["Physical KV Block 7 (Tokens 0..15)"]
  BT --> P2["Physical KV Block 2 (Tokens 16..31)"]
  BT --> P9["Physical KV Block 9 (Tokens 32..35)"]
```

### When PagedAttention matters
- **Variable-length LLM serving:** Whenever prompts and outputs vary from a few hundred tokens to tens of thousands of tokens.
- **Prefix sharing and parallel sampling:** When multiple requests share a system prompt or generate `n > 1` candidate answers from the same prompt.

### When it is already handled for you
- **Managed LLM APIs or vLLM/SGLang/TensorRT-LLM:** Modern serving engines implement paged KV management under the hood; you benefit by using them rather than naive Hugging Face `generate()` loops.

## Intermediate

Before PagedAttention (introduced by the vLLM paper), serving frameworks pre-allocated contiguous KV tensors sized to `max_seq_len`, losing **60–80% of KV memory** to internal fragmentation (unused reserved tail) and external fragmentation (gaps between variable-sized allocations).

### Trade-offs and failure modes
- **Virtual-to-physical indirection:** The attention kernel must read a per-sequence **block table** to gather non-contiguous KV pages during attention computation—a tiny kernel overhead that is vastly outweighed by 2x–5x higher batch concurrency.
- **Block-size trade-off:** Smaller blocks (e.g., 16 tokens) minimize internal fragmentation and allow finer prefix-cache sharing, while larger blocks slightly reduce block-table size and kernel indexing overhead.
- **Preemption when pool exhausts:** Even with paging, if active sequences grow longer than total physical pages, the engine must preempt (evict/recompute or swap to CPU RAM), causing latency spikes.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| `block_size` | `16` or `32` tokens | Balances tail fragmentation against block-table overhead |
| `gpu_memory_utilization` | `0.85–0.92` | Controls total physical KV pages pre-allocated at startup |
| `swap_space` (CPU RAM) | `4–16 GB` | Overflow buffer if preempted sequences swap instead of recomputing |
| `enable_prefix_caching` | `true` | Enables block-hash sharing of physical KV pages across requests |

### Common mistakes
- **Confusing PagedAttention with model weight quantization:** PagedAttention optimizes *KV-cache* memory allocation, not static model weights; you often combine both (e.g., FP8 weights + PagedAttention).
- **Setting `swap_space` to 0 without load shedding:** Forces full prefill recomputation on preemption, spiking tail latency.

## Worked Example

Conceptually, PagedAttention tracks a global pool of physical blocks and a per-request logical-to-physical block table with reference counts for shared prefixes:

```python
from dataclasses import dataclass, field

@dataclass
class PhysicalBlock:
    block_id: int
    ref_count: int = 0
    prefix_hash: int | None = None

class BlockAllocator:
    def __init__(self, num_blocks: int, block_size: int = 16) -> None:
        self.block_size = block_size
        self.free_blocks = [PhysicalBlock(i) for i in range(num_blocks)]
        self.prefix_index: dict[int, PhysicalBlock] = {}

    def allocate_for_sequence(self, token_blocks: list[int]) -> list[PhysicalBlock]:
        table: list[PhysicalBlock] = []
        for blk_hash in token_blocks:
            if blk_hash in self.prefix_index:
                # Zero-copy share: increment ref_count instead of allocating new VRAM
                blk = self.prefix_index[blk_hash]
                blk.ref_count += 1
            else:
                if not self.free_blocks:
                    raise RuntimeError("KV cache exhausted -> trigger preemption or load shed")
                blk = self.free_blocks.pop()
                blk.ref_count = 1
                blk.prefix_hash = blk_hash
                self.prefix_index[blk_hash] = blk
            table.append(blk)
        return table
```

When a request finishes, each block's `ref_count` is decremented, returning unreferenced blocks to `free_blocks` without ever leaving contiguous memory holes.
