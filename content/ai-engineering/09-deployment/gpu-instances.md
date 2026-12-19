---
slug: gpu-instances
number: 312
title: GPU Instances
track: ai-deployment
summary: >-
  Sizing VRAM, tensor parallelism, and spot/reserved GPUs for self-hosted LLM
  inference.
prerequisites:
  - quantization
  - vllm-inference-serving
related:
  - cloud-deployment
  - gpu-vs-api-cost
  - paged-attention
quiz:
  beginner:
    - question: >-
        What is the primary hardware bottleneck when loading an open-weight LLM
        for inference?
      options:
        - Sound card bitrate
        - Keyboard polling rate
        - GPU VRAM capacity and memory bandwidth
        - Number of USB ports on the host
      answer: 2
      explanation: >-
        Model weights and the KV cache must fit in GPU VRAM, and autoregressive
        token generation is heavily bound by how fast weights can be read from
        VRAM.
    - question: >-
        Approximately how much VRAM do model weights alone require for a
        7B-parameter model in FP16/BF16 (2 bytes per parameter)?
      options:
        - ~1.4 GB
        - ~140 GB
        - ~70 GB
        - ~14 GB
      answer: 3
      explanation: >-
        7 billion parameters multiplied by 2 bytes per parameter equals ~14 GB
        just for the static weights, before adding KV cache and framework
        overhead.
    - question: Why do you need extra VRAM beyond the size of the model weights?
      options:
        - >-
          For the KV cache across concurrent requests, activations, and CUDA
          runtime overhead
        - To store the Linux kernel source code
        - Because GPUs reserve 90% of VRAM for display output
        - To back up the PostgreSQL database
      answer: 0
      explanation: >-
        Concurrent user requests and long context windows consume significant
        VRAM in the KV cache, on top of CUDA context and activation buffers.
  intermediate:
    - question: >-
        A 70B model in BF16 (~140 GB weights) does not fit on a single 80 GB
        GPU. Which technique splits each layer across 2 or 4 GPUs on the same
        node to serve it with low latency?
      options:
        - 'Increasing batch size to 1,000'
        - Tensor parallelism across GPUs connected via high-speed interconnect
        - Moving the weights to an S3 bucket during each token step
        - Disabling the KV cache
      answer: 1
      explanation: >-
        Tensor parallelism shards matrix multiplications across multiple GPUs on
        the same node, pooling their VRAM and compute for each forward pass.
    - question: >-
        Why are spot/preemptible GPU instances risky for primary interactive
        chat endpoints, yet great for offline batch inference?
      options:
        - Spot GPUs produce lower-precision floating-point math
        - Spot GPUs cannot run Docker containers
        - >-
          Cloud providers can reclaim spot GPUs with short notice, causing
          multi-minute cold starts if no warm capacity remains
        - Spot GPUs block outbound HTTPS connections
      answer: 2
      explanation: >-
        Preemption interrupts live user streams and forces slow weight reloads;
        checkpointed batch jobs tolerate interruption well in exchange for much
        lower hourly cost.
    - question: >-
        You want to run a small 3B embedding/classification model alongside a 7B
        model without dedicating a full 80 GB GPU to the tiny model. Which
        approach improves GPU utilization?
      options:
        - Running both on CPU only
        - Setting temperature to 2.0
        - Buying 8 more 80 GB GPUs
        - >-
          Partitioning the GPU with NVIDIA MIG or packing compatible workloads
          with explicit VRAM caps
      answer: 3
      explanation: >-
        MIG (Multi-Instance GPU) hardware partitioning or co-locating models
        with bounded `gpu_memory_utilization` prevents tiny models from
        stranding expensive VRAM.
scenario:
  prompt: >
    Your team plans to self-host a 14B-parameter open-weight model in BF16 for
    an internal RAG assistant supporting 32K context windows and ~20 concurrent
    requests.

    An engineer proposes:

    - One 24 GB VRAM GPU using spot pricing for production.

    - Downloading weights from Hugging Face on container startup every time the
    pod scales out.


    Identify the sizing, availability, and cold-start flaws in this proposal and
    recommend a concrete GPU instance setup.
  hints:
    - >-
      Calculate weight memory first (14B * 2 bytes) before even counting KV
      cache for 32K contexts.
    - >-
      Think about spot preemption and multi-gigabyte weight downloads during
      scale-out.
  answer: >
    1. **VRAM OOM:** A 14B model in BF16 needs `14B * 2 bytes ≈ 28 GB` for
    weights alone—it will not even load on a 24 GB GPU. Either use a **40–48+ GB
    GPU** (e.g., L40S 48 GB or A100 40/80 GB) or **quantize** (e.g.,
    INT4/AWQ/GPTQ at ~7–8 GB weights) and still leave generous headroom for
    32K-context KV cache across 20 concurrent requests.

    2. **Spot preemption risk:** Do not rely solely on spot GPUs for interactive
    prod traffic; keep a baseline of **on-demand or reserved** capacity and use
    spot only for overflow or offline batch jobs.

    3. **Slow cold starts:** Downloading 15–30 GB from the public internet on
    every scale-out adds minutes and risks external rate limits. Cache weights
    in a **regional object store / baked image / persistent volume** in the same
    region as the GPU node.
---

## Beginner

**GPU instances** are cloud virtual machines or bare-metal servers equipped with graphics processing units (such as NVIDIA L4, L40S, A100, or H100) designed for parallel matrix math. In AI deployment, sizing a GPU instance correctly means matching **VRAM capacity**, **memory bandwidth**, and **interconnect speed** to your model's size and concurrency.

**Analogy:** Choosing a GPU instance is like renting a warehouse: the floor space (VRAM) must hold all your inventory (model weights) *plus* the active packing tables (KV cache), and the loading-dock width (memory bandwidth) determines how fast you can ship each token.

```mermaid
flowchart TD
  Req["Model Size + Context + Concurrency"] --> Mem["Estimate Total VRAM"]
  Mem --> Fits{"Fits on 1 GPU?"}
  Fits -- "Yes" --> Single["Single GPU (e.g., L4 24GB or L40S 48GB)"]
  Fits -- "No (Weights or KV too large)" --> Multi{"Quantize or Multi-GPU?"}
  Multi -- "Quantize (INT8 / INT4)" --> Single
  Multi -- "Keep BF16" --> TP["Multi-GPU Node with Tensor Parallelism"]
```

### When to provision GPU instances
- **Self-hosted open-weight LLMs:** When privacy, data residency, custom fine-tunes, or high steady volume make dedicated GPUs cheaper than per-token APIs.
- **High-throughput embeddings or rerankers:** Running local cross-encoders or embedding models at scale.

### When not to provision GPU instances
- **Low or spiky prototype traffic:** Paying hourly for an idle GPU costs far more than pay-per-token APIs or serverless endpoints.

## Intermediate

Sizing GPU instances requires budgeting both **static memory** (weights) and **dynamic memory** (KV cache), then choosing the right purchasing and parallelism model.

### Trade-offs and failure modes
- **VRAM math (weights + KV cache + overhead):**
  - **Weights:** $\text{Params} \times \text{Bytes per param}$ (FP16/BF16 = 2 bytes, INT8 = 1 byte, INT4 = 0.5 bytes). A 70B BF16 model needs ~140 GB for weights alone.
  - **KV cache:** Grows linearly with `batch_size * sequence_length * num_layers`. Long 32K–128K contexts can consume more VRAM than the weights themselves during high concurrency.
  - **Overhead:** Reserve 10%–15% VRAM for CUDA context, activations, and fragmentation (though PagedAttention reduces fragmentation).
- **Single large GPU vs. multi-GPU tensor parallelism:** Splitting a model across 4 GPUs with tensor parallelism adds inter-GPU communication (`all-reduce`) on every layer. On nodes without fast interconnects (e.g., NVLink), PCIe overhead degrades latency. Prefer fitting the model on one GPU (via quantization if acceptable) before scaling across GPUs.
- **Spot vs. on-demand vs. reserved:** Spot GPUs save 50%–70% but can be reclaimed anytime—ideal for offline batch inference or training with checkpoints, risky for user-facing SLAs. Reserved instances cut costs for steady 24/7 baselines.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Weight precision | `BF16` (2B), `FP8/INT8` (1B), `INT4` (0.5B) | Trades slight quality impact for 2x–4x smaller VRAM footprint |
| `tensor_parallel_size` | `1, 2, 4, 8` (powers of 2) | Shards a large model across GPUs on one node |
| `gpu_memory_utilization` (vLLM) | `0.85–0.92` | Reserves VRAM for KV cache while leaving CUDA headroom |
| `max_model_len` | `4096–32768` | Caps worst-case per-request KV cache allocation |

### Common mistakes
- **Sizing VRAM for weights only:** A 7B BF16 model (~14 GB) on a 16 GB GPU leaves almost no room for KV cache, causing immediate OOM or tiny batch sizes.
- **Pulling weights from public hubs on every autoscale:** Store weights in regional cloud storage or pre-baked volumes so new replicas start quickly and reliably.
- **Scaling GPU replicas on CPU %:** GPUs can be at 100% VRAM or compute saturation while host CPU sits at 10%; autoscale on **request queue depth**, **KV cache utilization**, or **TTFT**.

## Worked Example

A quick capacity-planning calculation before choosing a cloud GPU instance for a **7B BF16 model** serving **8K max context**:

```text
1. Weight memory:
   7B parameters * 2 bytes (BF16) = 14.0 GB

2. CUDA + PyTorch + activation overhead (~15%):
   ~2.5 GB

3. Remaining VRAM on a 24 GB GPU (e.g., NVIDIA L4 / A10G):
   24.0 GB - 14.0 GB - 2.5 GB = 7.5 GB available for KV cache

4. Remaining VRAM on a 48 GB GPU (e.g., NVIDIA L40S):
   48.0 GB - 14.0 GB - 2.5 GB = 31.5 GB available for KV cache
```

And a corresponding Docker Compose / container launch pattern using explicit memory utilization and tensor parallelism if scaling up to a 2-GPU node:

```yaml
services:
  vllm:
    image: vllm/vllm-openai:latest
    command:
      - --model=/models/qwen-7b-instruct
      - --dtype=bfloat16
      - --max-model-len=8192
      - --gpu-memory-utilization=0.90
    volumes:
      - /mnt/regional-models:/models:ro
    deploy:
      resources:
        reservations:
          devices:
            - driver: nvidia
              count: 1
              capabilities: [gpu]
```

By reading weights from a pre-synced regional mount (`/models`) and capping `--max-model-len=8192` and `--gpu-memory-utilization=0.90`, the server avoids cold-start hub downloads and prevents long prompts from triggering out-of-memory crashes.
