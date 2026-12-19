---
slug: vllm-inference-serving
number: 188
title: Inference Serving with vLLM
track: ai-system-design
summary: >-
  High-throughput LLM serving engine combining continuous batching and
  PagedAttention.
prerequisites:
  - kv-cache
  - quantization
related:
  - continuous-batching
  - paged-attention
  - prefix-caching
quiz:
  beginner:
    - question: >-
        Which two core techniques give vLLM its high serving throughput compared
        to naive request-by-request inference?
      options:
        - Running models exclusively on CPU L1 cache
        - Converting all model weights to PNG images and using HTTP/1.0
        - >-
          Continuous (iteration-level) batching and PagedAttention for KV-cache
          memory management
        - Disabling the KV cache completely
      answer: 2
      explanation: >-
        vLLM combines continuous batching (so GPUs stay busy without waiting for
        the longest sequence in a static batch) with PagedAttention (so KV cache
        VRAM is allocated in small pages without fragmentation).
    - question: >-
        Why does vLLM expose an OpenAI-compatible HTTP API
        (`/v1/chat/completions`)?
      options:
        - To disable streaming responses
        - >-
          Because vLLM requires an active internet connection to OpenAI to run
          locally
        - Because HTTP only supports one endpoint path
        - >-
          So applications and gateways can switch between managed APIs and
          self-hosted open-weight models with minimal code changes
      answer: 3
      explanation: >-
        An OpenAI-compatible server interface makes vLLM a drop-in backend
        behind standard SDKs and LLM gateways.
    - question: >-
        What is the main resource bottleneck that limits how many concurrent
        users one vLLM GPU can serve?
      options:
        - Available GPU VRAM for model weights plus the growing KV cache
        - Disk read speed of the Linux kernel
        - The length of the model's YAML filename
        - Browser JavaScript heap size
      answer: 0
      explanation: >-
        After loading model weights into VRAM, the remaining VRAM determines how
        many KV-cache pages exist—and thus how many concurrent sequences and
        context lengths can be batched together.
  intermediate:
    - question: What does setting `--gpu-memory-utilization 0.90` in vLLM control?
      options:
        - The maximum CPU temperature in Celsius
        - >-
          The fraction of total GPU VRAM reserved for model weights and the
          pre-allocated PagedAttention KV-cache pool
        - The percentage of requests dropped by load shedding
        - The quantization bit width of weights
      answer: 1
      explanation: >-
        vLLM profiles peak activation memory at startup and allocates the
        remaining fraction up to `gpu_memory_utilization` as a contiguous pool
        of KV-cache blocks; setting it too high risks CUDA OOM if other
        processes share the GPU.
    - question: >-
        Why does increasing `--max-model-len` from 8,192 to 131,072 reduce safe
        concurrency if KV-cache VRAM is fixed?
      options:
        - Setting `max-model-len` disables continuous batching
        - Longer context windows double the number of model layers
        - >-
          Long sequences consume far more KV-cache blocks, and CUDA graph /
          activation profiling must accommodate larger contexts
        - It forces vLLM to run on FP64 precision
      answer: 2
      explanation: >-
        Each active 128k sequence needs 16x the KV blocks of an 8k sequence;
        capping `--max-model-len` to what your app actually needs leaves more
        VRAM headroom and prevents OOM or heavy preemptions.
    - question: >-
        What happens in vLLM when active requests exhaust all free KV-cache
        blocks in VRAM?
      options:
        - vLLM expands the physical GPU VRAM chip
        - vLLM immediately deletes the model weights from disk
        - vLLM silently returns empty strings as 200 OK
        - >-
          vLLM preempts lower-priority/recent sequences by swapping their KV
          blocks to CPU RAM or recomputing them later, spiking tail latency
      answer: 3
      explanation: >-
        Running out of KV-cache blocks triggers preemption (recomputation or CPU
        swap), which stalls throughput and causes sharp TPOT spikes unless
        `max_num_seqs` and admission control bound concurrency.
scenario:
  prompt: |
    You deployed a 70B open-weight model on a 4x80GB H100 node using vLLM
    (`--tensor-parallel-size 4`). During load testing with 8k-token prompts,
    throughput is great at 20 concurrent users, but at 60 concurrent users you
    see frequent `Preemption` warnings in logs, TPOT jumps 4x, and occasionally
    the container crashes with `CUDA out of memory`.
    Identify the configuration issues and how you would tune vLLM for stable
    production serving.
  hints:
    - >-
      Look at KV-cache exhaustion (`Preemption` warnings),
      `gpu-memory-utilization`, `max-model-len`, and `max-num-seqs`.
    - >-
      Consider chunked prefill and quantization (FP8/AWQ) if KV headroom is too
      tight.
  answer: >
    1. **Diagnose KV-cache exhaustion & OOM:** A 70B FP16 model uses ~140 GB
    across 4 GPUs (~35 GB/GPU), leaving ~45 GB/GPU for activations, CUDA graphs,
    and KV cache. At 60 concurrent 8k sequences, KV blocks fill up—triggering
    costly preemptions—and activation spikes can push total VRAM past 80 GB.

    2. **Tune memory & concurrency caps:**
       - Set `--gpu-memory-utilization 0.88` (leaving headroom against CUDA OOM spikes from other buffers).
       - Cap `--max-model-len` to your actual max needed context (e.g., `16384` instead of `131072`).
       - Tune `--max-num-seqs` (e.g., `32`–`48`) and `--max-num-batched-tokens` so admitted concurrency matches available KV blocks without preemption thrashing.
    3. **Enable efficiency features:** Turn on `--enable-prefix-caching` (if
    prompts share system/tool prefixes) and `--enable-chunked-prefill` to smooth
    TTFT/TPOT. If more KV headroom is needed, serve an FP8 or AWQ quantized
    checkpoint (~70 GB weights total instead of 140 GB).

    4. **Add upstream load shedding:** Reject or route overflow to another
    replica before vLLM's waiting queue grows unbounded.
---

## Beginner

**vLLM** is an open-source LLM inference engine built to serve open-weight models at high throughput and low latency. It solves the biggest bottlenecks of naive PyTorch serving—idle GPU time and wasted GPU memory (**VRAM**)—by combining **continuous batching** (slotting new requests in as soon as another finishes, instead of waiting for the whole batch) and **PagedAttention** (storing each request's attention memory in small modular blocks so memory isn't fragmented or wasted).

**Analogy:** Serving LLMs with basic batching is like a bus that waits until all 50 seats are filled and refuses to let anyone new board until every single passenger reaches the final stop. vLLM runs a smart shuttle that picks up new passengers at every corner as soon as a seat opens up, and packs luggage into uniform modular bins so no trunk space is wasted.

```mermaid
flowchart TD
  Req["OpenAI-compatible API (/v1/chat/completions)"] --> Sched["Continuous Batching Scheduler"]
  Sched --> Prefill["Chunked Prefill + Prefix Cache"]
  Sched --> Decode["Decode Step (active batch)"]
  Prefill --> PA["PagedAttention KV Block Table"]
  Decode --> PA
  PA --> VRAM["GPU VRAM (Weights + KV Pages)"]
```

### When to use vLLM
- **Self-hosting open-weight models:** Serving Llama, Qwen, Mistral, or Gemma models on your own GPUs with high concurrency.
- **Drop-in gateway integration:** When you want an OpenAI-compatible `/v1/chat/completions` endpoint with streaming, tool calling, and Prometheus metrics.

### When not to use vLLM
- **Single-user laptop prototyping:** Lightweight local runners (like Ollama or llama.cpp) are simpler for one-off local testing on a laptop.
- **Low-volume spiky traffic:** If you only send a few thousand requests per day, paying for idle 24/7 GPUs costs far more than serverless per-token APIs.

## Intermediate

vLLM's performance comes from coordinating **tensor/pipeline parallelism**, **KV-cache block allocation**, and **iteration-level scheduling**. Tuning it in production is an exercise in balancing **VRAM headroom**, **TTFT**, and **TPOT**.

### Trade-offs and failure modes
- **KV-cache preemption thrashing:** When active sequences need more KV blocks than VRAM holds, vLLM preempts sequences (recomputing or swapping KV to CPU RAM). Frequent preemptions cause sudden TPOT spikes and wasted compute.
- **Tensor parallelism (TP) communication tax:** Splitting a model across 4 or 8 GPUs (`--tensor-parallel-size`) adds all-reduce synchronization on every layer. Use the smallest TP that fits weights + healthy KV cache over fast interconnects (NVLink).
- **Prefill vs. decode interference:** Without `--enable-chunked-prefill`, a sudden batch of long prompts stalls ongoing decode steps for every connected user.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| `--tensor-parallel-size` | `1, 2, 4, 8` | Splits weights across GPUs when 1 GPU lacks VRAM |
| `--gpu-memory-utilization` | `0.85–0.92` | Reserves VRAM for weights + PagedAttention KV pool |
| `--max-model-len` | Tight to app (`4k–32k`) | Prevents oversized contexts from starving concurrency |
| `--max-num-seqs` | `32–256` | Caps concurrent running sequences to avoid preemption |

### Common mistakes
- **Leaving `--max-model-len` at 128k when your app only uses 8k:** Wastes startup profiling budget and allows rare huge inputs to starve all other users.
- **Running without `--enable-prefix-caching` on agent workloads:** Recomputes identical system prompts and tool schemas on every turn.
- **Ignoring `/metrics` preemption counters:** Always alert on `vllm:num_preemptions_total` and `vllm:gpu_cache_usage_perc` so you scale out or shed load before latency collapses.

## Worked Example

Below is an annotated production `vllm serve` launch command for a 70B FP8 model across 4 GPUs with prefix caching and chunked prefill enabled:

```bash
vllm serve meta-llama/Llama-3.3-70B-Instruct-FP8 \
  --host 0.0.0.0 \
  --port 8000 \
  --tensor-parallel-size 4 \
  --gpu-memory-utilization 0.88 \
  --max-model-len 16384 \
  --max-num-seqs 64 \
  --max-num-batched-tokens 4096 \
  --enable-prefix-caching \
  --enable-chunked-prefill
```

Key production choices in this config:
- `--tensor-parallel-size 4` + FP8 weights leaves generous VRAM per GPU for KV blocks.
- `--max-model-len 16384` bounds worst-case single-request KV memory.
- `--enable-prefix-caching` shares KV blocks across repeated system/tool prefixes, while `--enable-chunked-prefill` with `--max-num-batched-tokens 4096` keeps long prompts from stalling active streaming users.
