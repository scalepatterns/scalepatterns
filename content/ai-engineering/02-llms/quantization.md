---
slug: quantization
number: 150
title: Quantization
track: ai-llms
summary: >-
  Reducing weight precision (FP16 to INT8/INT4) to shrink VRAM footprint and
  speed up inference.
prerequisites:
  - kv-cache
  - transformer-architecture
related:
  - qlora
  - open-vs-closed-models
  - vllm-inference-serving
quiz:
  beginner:
    - question: What does weight quantization do to an LLM?
      options:
        - Adds more layers to the transformer
        - Removes the attention mechanism completely
        - >-
          Represents model weights using fewer bits per number (e.g., from
          16-bit floats to 8-bit or 4-bit integers) to reduce memory and
          bandwidth needs
        - Doubles the size of the vocabulary
      answer: 2
      explanation: >-
        Quantization maps high-precision floating-point weights onto a smaller
        set of discrete levels, cutting VRAM usage by 2x to 4x.
    - question: >-
        Approximately how much VRAM do the weights of a 7B-parameter model take
        in FP16 vs. INT4?
      options:
        - ~7 GB in FP16 vs. ~7 GB in INT4
        - ~70 GB in FP16 vs. ~35 GB in INT4
        - ~1.4 GB in FP16 vs. ~14 GB in INT4
        - ~14 GB in FP16 vs. ~3.5–4 GB in INT4
      answer: 3
      explanation: >-
        FP16 uses 2 bytes per parameter (7B * 2 = 14 GB), while INT4 uses 0.5
        bytes per parameter (7B * 0.5 = 3.5 GB, plus small scale metadata).
    - question: >-
        Why can 4-bit weight quantization speed up single-user or small-batch
        LLM decoding?
      options:
        - >-
          Autoregressive decode is memory-bandwidth bound, so reading 4x fewer
          bytes per weight from GPU HBM speeds up token generation
        - Decoding is disk-bound
        - INT4 disables the need for a KV cache
        - INT4 skips prefill entirely
      answer: 0
      explanation: >-
        At small batch sizes, GPU speed is limited by how fast weights stream
        from VRAM; smaller weights mean less data moved per generated token.
  intermediate:
    - question: >-
        What is the difference between Post-Training Quantization (PTQ) and
        Quantization-Aware Training (QAT)?
      options:
        - 'PTQ only works on CPUs, while QAT only works on GPUs'
        - >-
          PTQ quantizes an already-trained model (often using a small
          calibration set), whereas QAT simulates quantization noise during
          training so weights adapt
        - QAT requires zero training data
        - PTQ increases bit width from 16 to 32
      answer: 1
      explanation: >-
        PTQ (such as GPTQ, AWQ, or GGUF) is fast and requires no full
        retraining, making it the standard for LLMs, while QAT trains with fake
        quantization to recover accuracy at ultra-low bit widths.
    - question: >-
        Why do naive round-to-nearest quantization schemes lose accuracy on
        large LLMs?
      options:
        - LLMs only use integer weights during pretraining
        - Tokenizers break when weights are rounded
        - >-
          A small fraction of outlier channels have much larger magnitudes than
          typical weights, stretching the quantization range and crushing normal
          values
        - Attention masks cannot be represented in FP16
      answer: 2
      explanation: >-
        Outlier features distort global min-max scaling; methods like AWQ
        (preserving salient channels) and GPTQ (second-order error compensation)
        protect those sensitive weights.
    - question: >-
        When choosing between FP8/INT8 and INT4 quantization for production
        serving, what trade-off should you evaluate?
      options:
        - INT4 always has higher accuracy than FP8
        - INT4 doubles the KV cache size
        - FP8 cannot run on GPUs
        - >-
          FP8/INT8 typically preserves near-FP16 accuracy with 2x memory
          savings, while INT4 saves ~4x memory at slightly higher risk of
          quality degradation on hard reasoning or code tasks
      answer: 3
      explanation: >-
        8-bit quantization is usually nearly lossless, whereas 4-bit gives
        maximum VRAM compression (fitting bigger models on fewer GPUs) and must
        be validated on your task evals.
scenario:
  prompt: |
    You want to self-host a 70B open-weight model for an internal coding
    assistant.
    - In BF16, the weights alone require ~140 GB of VRAM, which does not fit on
      a single 80 GB A100/H100 GPU (and leaves zero room for KV cache).
    - Your budget allows either 1x 80 GB GPU or 2x 80 GB GPUs.

    Compare your quantization options (INT4/AWQ/GPTQ on 1x 80 GB vs. FP8/INT8 on
    2x 80 GB) and explain how you would validate the choice before rollout.
  hints:
    - >-
      Calculate weight memory + KV cache headroom for 70B in INT4 (~35–40 GB)
      vs. FP8 (~70 GB).
    - Consider coding-task sensitivity to aggressive quantization.
  answer: |
    1. **Memory math:**
       - **INT4 (AWQ/GPTQ) on 1x 80 GB GPU:** 70B weights take ~35–40 GB,
         leaving ~40 GB for KV cache and activations. Single-GPU serving avoids
         inter-GPU tensor-parallel communication overhead.
       - **FP8/INT8 on 2x 80 GB GPUs:** 70B weights take ~70 GB (~35 GB per GPU
         with tensor parallelism), leaving ~90 GB total for high-concurrency KV
         caches and delivering near-BF16 fidelity.
    2. **Validation plan:** Run your internal coding benchmark (syntax
       validity, unit-test pass rate, and tool-calling accuracy) comparing the
       BF16 baseline, FP8, and INT4-AWQ.
    3. **Decision rule:** If INT4-AWQ matches BF16 within your acceptable error
       margin, deploy on 1x 80 GB for half the GPU cost. If coding accuracy
       drops noticeably on subtle edge cases, use FP8 on 2x 80 GB.
---

## Beginner

**Quantization** reduces the numerical precision of a model's weights (and sometimes activations or KV cache) from 16-bit floating point (`FP16`/`BF16`) down to 8-bit (`FP8`/`INT8`) or 4-bit (`INT4`). Fewer bits per number means the model takes dramatically less GPU memory and loads faster from VRAM.

**Analogy:** Storing weights in `FP16` is like measuring every piece of furniture to the nearest hundredth of a millimeter. Rounding to the nearest millimeter (`INT8`) or centimeter (`INT4`) takes far less paper to write down, and for most rooms, the furniture still fits just fine.

```mermaid
flowchart LR
  FP16["FP16 weights: 2 bytes per param"] --> Cal["Calibration / scaling"]
  Cal --> INT8["INT8 / FP8: 1 byte per param, ~2x smaller"]
  Cal --> INT4["INT4 AWQ / GPTQ / GGUF: 0.5 byte per param, ~4x smaller"]
```

### When to use quantization
- **Fitting larger models on smaller GPUs:** Running a 70B model on one 80 GB GPU (4-bit) or an 8B model on a laptop (4-bit GGUF).
- **Speeding up memory-bound decoding:** Smaller weights reduce the bytes streamed from VRAM per generated token.

### When to be cautious with quantization
- **Ultra-low bit widths (2-bit / 3-bit) on complex reasoning:** Aggressive compression can noticeably degrade math, coding, and strict instruction following.

## Intermediate

Most LLM deployments use **Post-Training Quantization (PTQ)**, which converts an already-trained `BF16`/`FP16` checkpoint without full retraining. Because LLMs contain a small number of high-magnitude outlier weights/activations, modern PTQ algorithms use group-wise scaling and saliency protection rather than naive global rounding.

### Common quantization formats and trade-offs
- **FP8 / INT8 (2x compression):** Near-lossless quality across most benchmarks; `FP8` is natively accelerated on modern Hopper/Ada GPUs, boosting both memory capacity and compute throughput.
- **AWQ & GPTQ (4-bit GPU serving):**
  - *GPTQ* uses a small calibration dataset and approximate second-order (Hessian) updates to compensate for rounding error layer by layer.
  - *AWQ* (Activation-Aware Weight Quantization) identifies the ~1% most salient weight channels based on activation magnitudes and scales them to protect accuracy.
- **GGUF (`Q4_K_M`, `Q8_0`, etc.):** Popularized by `llama.cpp` for CPU, Apple Silicon, and hybrid CPU/GPU local inference, offering flexible mixed-precision per-tensor recipes.
- **KV cache quantization:** Separately quantizing cached Keys and Values to `FP8` or `INT8` halves KV cache VRAM consumption for long-context workloads.

### Tunable knobs

| Knob | Typical choice | Purpose |
| --- | --- | --- |
| Weight bit width | `FP8/INT8` or `INT4` | Balances 2x vs. 4x VRAM savings against accuracy retention |
| Group size | `64` or `128` weights | Smaller groups preserve accuracy better at slight metadata cost |
| Calibration dataset | `128–512` domain samples | Helps GPTQ/AWQ preserve accuracy on your actual input distribution |
| KV cache dtype | `auto` (`FP16`) vs. `fp8` | Cuts long-context KV cache memory in half when supported |

### Common mistakes
- **Skipping task-specific evals after quantizing:** Perplexity can look fine while JSON schema compliance or coding accuracy quietly drops; always test on your golden dataset.
- **Assuming INT4 always speeds up high-batch prefill:** At large batch sizes, inference becomes compute-bound, and dequantizing INT4 to FP16 can add overhead compared to native FP8 tensor cores.
- **Using mismatched calibration data:** Quantizing a code or non-English model using only generic English prose calibration can hurt domain accuracy.

## Worked Example

Estimating weight VRAM before deploying helps you decide which quantization level fits your target GPU while leaving enough headroom for the KV cache.

```python
def estimate_weight_vram_gb(
    params_billions: float,
    bits_per_weight: int,
    metadata_overhead: float = 1.10,
) -> float:
    """Estimate GPU VRAM needed for model weights including ~10% scale/zero-point overhead."""
    bytes_per_param = bits_per_weight / 8.0
    raw_gb = params_billions * bytes_per_param  # 1B * 1 byte ~= 1 GB (10^9 bytes)
    return round(raw_gb * metadata_overhead, 2)


for bits in (16, 8, 4):
    vram = estimate_weight_vram_gb(params_billions=70, bits_per_weight=bits)
    print(f"70B @ {bits}-bit: ~{vram} GB weights")
# 70B @ 16-bit: ~154.0 GB weights
# 70B @ 8-bit:  ~77.0 GB weights
# 70B @ 4-bit:  ~38.5 GB weights
```

Subtract the estimated weight VRAM from your GPU's total memory (e.g., 80 GB) to verify how much space remains for KV caches and activations at your target concurrency.
