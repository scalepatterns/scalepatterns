---
slug: qlora
number: 149
title: QLoRA
track: ai-llms
summary: >-
  Combining 4-bit base model quantization with LoRA adapters to fine-tune large
  models on single GPUs.
prerequisites:
  - lora-fine-tuning
  - quantization
related:
  - lora-fine-tuning
  - quantization
  - open-vs-closed-models
quiz:
  beginner:
    - question: What is the core idea behind QLoRA?
      options:
        - >-
          Storing the frozen base model in 4-bit quantized format while training
          16-bit LoRA adapters on top
        - Training all model weights in 4-bit precision without adapters
        - Compressing training text files with ZIP before tokenizing
        - Running inference only on CPUs
      answer: 0
      explanation: >-
        QLoRA quantizes the frozen base weights to 4 bits to slash VRAM usage,
        then backpropagates gradients only through 16-bit (BF16/FP16) LoRA
        adapters.
    - question: Why was QLoRA a breakthrough for smaller teams and researchers?
      options:
        - It eliminated the need for training datasets
        - >-
          It made fine-tuning large models (such as 30B–70B parameters) feasible
          on a single 24 GB or 48 GB GPU instead of a multi-GPU cluster
        - It made models generate text 100x faster during inference
        - It removed the transformer attention mechanism
      answer: 1
      explanation: >-
        By shrinking base model weights to ~0.5 bytes per parameter plus small
        adapter/optimizer memory, QLoRA unlocked large-model fine-tuning on
        consumer or single-node GPUs.
    - question: >-
        In QLoRA, which weights are actually updated by the optimizer during
        training?
      options:
        - The 4-bit base model weights
        - Only the embedding table
        - The 16-bit LoRA adapter matrices (A and B)
        - No weights are updated
      answer: 2
      explanation: >-
        The 4-bit base weights remain frozen; they are dequantized on the fly to
        BF16/FP16 during forward and backward passes to compute gradients for
        the LoRA adapters.
  intermediate:
    - question: What is NF4 (4-bit NormalFloat) in QLoRA?
      options:
        - A lossy audio codec for multimodal prompts
        - A distributed training network protocol
        - A floating-point format with 4 exponent bytes
        - >-
          An information-theoretically optimal 4-bit data type designed for
          normally distributed pretrained neural network weights
      answer: 3
      explanation: >-
        Pretrained weights tend to follow a zero-mean normal distribution; NF4
        places quantization bins at equal-probability quantiles of a standard
        normal distribution to minimize quantization error.
    - question: What are "double quantization" and "paged optimizers" in QLoRA?
      options:
        - >-
          Double quantization quantizes the quantization constants themselves to
          save extra memory, while paged optimizers offload optimizer spikes to
          CPU RAM via unified memory
        - Running two training jobs on the same dataset simultaneously
        - Double quantization trains two LoRA adapters in parallel
        - Paged optimizers refer to HTML pagination in dataset viewers
      answer: 0
      explanation: >-
        Double quantization trims per-parameter metadata overhead (~0.37 bits
        per parameter saved), and paged optimizers prevent OOM crashes during
        long-sequence gradient spikes.
    - question: >-
        Why is QLoRA training typically slower per step than standard 16-bit
        LoRA on a GPU that has enough VRAM for 16-bit?
      options:
        - QLoRA disables GPU tensor cores
        - >-
          Weights must be dequantized from 4-bit NF4 to 16-bit compute precision
          during each forward and backward pass
        - QLoRA writes every gradient to SSD on every step
        - QLoRA doubles the sequence length of every batch
      answer: 1
      explanation: >-
        QLoRA trades extra compute (on-the-fly dequantization) for massive VRAM
        savings. If your model already fits comfortably in BF16 LoRA, standard
        LoRA trains faster.
scenario:
  prompt: >
    You need to fine-tune a 14B parameter open-weight model on a single 24 GB

    VRAM GPU (e.g., RTX 4090 or L4) for a domain-specific classification and

    extraction task.


    Standard BF16 weights alone take ~28 GB, immediately causing an
    out-of-memory

    error before even loading a batch or optimizer state. How do you configure

    QLoRA to fit and train reliably on this 24 GB GPU?
  hints:
    - >-
      Consider 4-bit NF4 loading, double quantization, gradient checkpointing,
      and paged optimizers.
    - >-
      Think about micro-batch size + gradient accumulation to control activation
      memory.
  answer: |
    1. **Load base model in 4-bit NF4 with double quantization:** Shrinking 14B
       weights from 16-bit (~28 GB) to 4-bit (~7–8 GB) brings the base model
       comfortably inside 24 GB.
    2. **Attach BF16/FP16 LoRA adapters:** Train only `r = 16` adapters on
       attention and MLP projections so optimizer states take minimal VRAM.
    3. **Control activation and optimizer spikes:**
       - Enable **gradient checkpointing** to trade a bit of recomputation for
         much lower activation VRAM.
       - Use a **paged 8-bit / paged AdamW optimizer** so temporary memory
         spikes page to CPU RAM instead of crashing with OOM.
       - Keep **micro-batch size small** (e.g., `1` or `2`) and use **gradient
         accumulation** (e.g., `8–16` steps) to maintain an effective batch size.
---

## Beginner

**QLoRA (Quantized LoRA)** combines **4-bit quantization** with **LoRA** so you can fine-tune very large language models on a single GPU without losing the accuracy of 16-bit fine-tuning. The frozen base model is compressed into 4-bit memory, while small 16-bit LoRA adapters are trained on top.

**Analogy:** Imagine renovating a huge historic mansion when you only have a small workshop. Instead of moving the entire stone building into your workshop (16-bit full weights), you keep a compact 3D blueprint of the mansion (4-bit quantized base) and only craft the new custom fixtures (16-bit LoRA adapters) at full precision.

```mermaid
flowchart LR
  Base4["Frozen 4-bit NF4 base weights"] --> Deq["Dequantize on the fly to BF16"]
  Deq --> Add(("+"))
  LoRA16["Trainable 16-bit LoRA A and B"] --> Add
  Add --> Loss["Compute loss and update only LoRA"]
```

### When to use QLoRA
- **VRAM-constrained fine-tuning:** When a 7B–70B model will not fit in BF16 alongside activations and optimizer states on your available GPU(s).
- **Cost-effective experimentation:** Running fine-tuning jobs on a single 24 GB or 48 GB GPU rather than renting multi-GPU nodes.

### When not to use QLoRA
- **When BF16 LoRA already fits:** If you have plenty of VRAM, standard 16-bit LoRA avoids dequantization overhead and trains faster per step.

## Intermediate

QLoRA (introduced by Dettmers et al.) introduced three specific innovations to compress memory without degrading fine-tuning quality:

1. **4-bit NormalFloat (NF4):** Pretrained neural network weights typically follow a zero-mean normal distribution. NF4 spaces its 16 quantization levels at equal-probability quantiles of a standard normal distribution, preserving more precision where weights cluster.
2. **Double quantization:** Blockwise 4-bit quantization stores a 32-bit scaling constant per small block of weights (e.g., 64 weights). Double quantization quantizes those scaling constants themselves to 8 bits, saving additional memory per parameter.
3. **Paged optimizers:** Using NVIDIA unified memory, optimizer states are automatically paged to CPU RAM during occasional memory spikes (such as unusually long sequences), avoiding out-of-memory crashes.

### Trade-offs and failure modes
- **VRAM vs. training throughput:** Because 4-bit weights are dequantized to BF16/FP16 during each forward and backward pass, QLoRA has lower step throughput than native BF16 LoRA.
- **Merging caveats:** Merging 16-bit LoRA weights directly into a 4-bit quantized base model can introduce rounding error. For best inference quality, either dequantize/merge into a 16-bit base checkpoint before re-quantizing for serving (e.g., AWQ/GPTQ), or serve the adapter separately.
- **Activation memory still scales with sequence length:** Quantizing weights shrinks *weight* memory, not *activation* memory. Long context sequences still require gradient checkpointing and small micro-batches.

### Tunable knobs

| Knob | Typical value | Purpose |
| --- | --- | --- |
| `bnb_4bit_quant_type` | `"nf4"` | Optimal 4-bit bin placement for normal weights |
| `bnb_4bit_use_double_quant` | `True` | Quantizes blockwise scale factors to save extra VRAM |
| `bnb_4bit_compute_dtype` | `bfloat16` (Ampere+) | Precision used after dequantization for matmuls |
| Optimizer | `paged_adamw_8bit` / `paged_adamw_32bit` | Prevents OOM on gradient memory spikes |
| `gradient_checkpointing` | `True` | Cuts activation VRAM at ~20–30% extra compute cost |

### Common mistakes
- **Using `float16` compute dtype on Ampere+ GPUs when `bfloat16` is available:** `bfloat16` has the same exponent range as `float32`, avoiding overflow/underflow NaNs during training.
- **Forgetting to adjust micro-batch size for long sequences:** Even with 4-bit weights, a 4,096-token batch size of 8 can OOM on activations.
- **Merging directly into 4-bit weights:** Always merge LoRA adapters into the original 16-bit base model if you plan to export a standalone merged checkpoint.

## Worked Example

Below is a complete `BitsAndBytesConfig` + `LoraConfig` setup for loading a 4-bit NF4 base model and preparing it for QLoRA fine-tuning.

```python
import torch
from peft import LoraConfig, prepare_model_for_kbit_training, get_peft_model
from transformers import AutoModelForCausalLM, BitsAndBytesConfig

bnb_config = BitsAndBytesConfig(
    load_in_4bit=True,
    bnb_4bit_quant_type="nf4",
    bnb_4bit_use_double_quant=True,
    bnb_4bit_compute_dtype=torch.bfloat16,
)

# Load frozen base model in 4-bit NF4
model = AutoModelForCausalLM.from_pretrained(
    "example/base-model-14b",
    quantization_config=bnb_config,
    device_map="auto",
)

# Cast layer norms/outputs appropriately and enable gradient checkpointing
model = prepare_model_for_kbit_training(model, use_gradient_checkpointing=True)

lora_config = LoraConfig(
    r=16,
    lora_alpha=32,
    lora_dropout=0.05,
    target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
    bias="none",
    task_type="CAUSAL_LM",
)

qlora_model = get_peft_model(model, lora_config)
```

Pairing this with `per_device_train_batch_size=1`, `gradient_accumulation_steps=16`, and `optim="paged_adamw_8bit"` keeps VRAM stable on a single 24 GB GPU.
