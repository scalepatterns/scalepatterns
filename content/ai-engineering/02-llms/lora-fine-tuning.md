---
slug: lora-fine-tuning
number: 148
title: Fine-tuning with LoRA
track: ai-llms
summary: >-
  Low-Rank Adaptation trains small adapter matrices instead of all model
  weights.
prerequisites:
  - transformer-architecture
  - self-attention
related:
  - qlora
  - rag-vs-fine-tuning
  - distillation
quiz:
  beginner:
    - question: How does LoRA reduce the memory and cost of fine-tuning an LLM?
      options:
        - It deletes half of the transformer layers permanently
        - It runs training on the CPU without gradients
        - >-
          It freezes the original pretrained weights and trains only small
          low-rank adapter matrices added to target layers
        - It converts all text into numbers between 0 and 10
      answer: 2
      explanation: >-
        Instead of updating billions of base parameters (and storing optimizer
        states for all of them), LoRA freezes the base weights and trains tiny
        decomposition matrices A and B.
    - question: >-
        What is a practical deployment benefit of LoRA adapters when serving
        multiple customers or tasks?
      options:
        - Adapters cannot be saved to disk
        - LoRA doubles the context window automatically
        - LoRA eliminates the need for a tokenizer
        - >-
          You can keep one shared base model in GPU memory and swap or route
          lightweight per-task LoRA adapters on top
      answer: 3
      explanation: >-
        Because a LoRA adapter is typically tens of megabytes instead of tens of
        gigabytes, one base model can serve many specialized tasks or tenants.
    - question: When is LoRA fine-tuning a better fit than RAG?
      options:
        - >-
          When you want to teach the model a consistent tone, domain style, or
          specialized output format rather than inject constantly changing facts
        - When you need real-time stock prices or yesterday's support tickets
        - When you have zero training examples
        - When you want to avoid evaluating outputs
      answer: 0
      explanation: >-
        Fine-tuning excels at steering behavior, style, and format; RAG excels
        at injecting fresh, verifiable, or frequently changing facts.
  intermediate:
    - question: >-
        In LoRA, a weight update ΔW of shape (d x k) is factorized as B * A. If
        rank r = 16 and d = k = 4096, roughly how do trainable parameters
        compare to full fine-tuning of that matrix?
      options:
        - Trainable parameters increase by 16x
        - >-
          Trainable parameters drop from 16,777,216 (d*k) to 131,072 (r*(d+k)),
          less than 1% of the original matrix
        - Trainable parameters stay identical
        - Trainable parameters drop to exactly r = 16 numbers
      answer: 1
      explanation: >-
        A has shape (r x k) and B has shape (d x r), giving r * (d + k) = 16 *
        8192 = 131,072 parameters instead of 4096 * 4096 = 16,777,216.
    - question: >-
        How are LoRA matrices A and B initialized at the start of training so
        the base model's behavior is preserved at step 0?
      options:
        - Both A and B are initialized to large random integers
        - Both A and B are initialized to ones
        - >-
          A is initialized with random Gaussian values and B is initialized to
          zeros, so B * A = 0 initially
        - A and B are copied from the tokenizer vocabulary
      answer: 2
      explanation: >-
        Initializing B = 0 ensures ΔW = B * A = 0 at step 0, so the model starts
        from the exact pretrained baseline without initial noise.
    - question: What does the LoRA hyperparameter lora_alpha control?
      options:
        - The maximum sequence length of the dataset
        - The learning rate decay schedule of AdamW
        - The number of GPUs used in data parallelism
        - >-
          The scaling factor (alpha / r) applied to the adapter output B * A * x
          before adding it to the base layer output
      answer: 3
      explanation: >-
        LoRA scales the adapter's contribution by alpha / r, controlling how
        strongly the learned low-rank update influences the frozen base weights.
scenario:
  prompt: |
    Your team wants a 8B open-weight model to convert natural-language analytics
    questions into your company's custom internal query DSL.
    - You have 3,000 curated `(question, dsl_query)` pairs.
    - Prompting with few-shot examples works ~78% of the time, but the model
      often invents invalid operators or exceeds your prompt token budget.
    - You also have a second task: summarizing customer calls in a strict
      markdown template.

    Explain why LoRA is a strong fit here, which target modules and
    hyperparameters you would start with, and how you would deploy both tasks
    efficiently.
  hints:
    - >-
      Consider teaching a consistent DSL syntax vs. injecting live data, and how
      adapter weights can be served or merged.
    - >-
      Think about rank r, target modules (attention + MLP projections), and
      evaluating against a held-out DSL parser.
  answer: |
    1. **Why LoRA fits:** Generating a custom DSL and adhering to a strict
       template are *behavioral/format* skills with 3,000 clean examples. LoRA
       internalizes the DSL grammar so you no longer need huge few-shot
       prompts on every request.
    2. **Starting LoRA configuration:**
       - Freeze the 8B base model.
       - Target attention and MLP linear layers (`q_proj`, `k_proj`, `v_proj`,
         `o_proj`, `gate_proj`, `up_proj`, `down_proj`).
       - Start with rank `r = 16`, `lora_alpha = 32`, `lora_dropout = 0.05`.
    3. **Evaluation:** Hold out 10–15% of pairs and measure exact DSL syntax
       validity (via your parser) and execution equivalence—not just training
       loss.
    4. **Deployment:** Train one LoRA adapter for the DSL task and a second
       LoRA adapter for call summarization. Serve both from a single shared 8B
       base model in vLLM (multi-LoRA serving), or merge the adapter weights
       (`W + (alpha/r) * B * A`) if each task gets its own dedicated endpoint
       for zero extra inference latency.
---

## Beginner

**Fine-tuning with LoRA (Low-Rank Adaptation)** is a parameter-efficient fine-tuning (PEFT) technique that adapts a pretrained LLM to a specific task or style without updating all of its billions of weights. Instead, LoRA freezes the original model and trains tiny "adapter" matrices attached to key layers.

**Analogy:** Instead of rewriting an entire 1,000-page textbook from scratch to adapt it for a regional course, you keep the printed textbook untouched and slip in a thin, 10-page addendum booklet that adjusts the terminology and examples.

```mermaid
flowchart LR
  X["Input activations x"] --> W["Frozen base weights W"]
  X --> A["Trainable matrix A: d to r"]
  A --> B["Trainable matrix B: r to d"]
  W --> Add(("+"))
  B -- "Scale by alpha / r" --> Add
  Add --> Out["Layer output"]
```

### When to use LoRA
- **Consistent style, tone, or custom syntax:** Teaching a model an internal DSL, strict JSON/XML formatting, or domain-specific phrasing where few-shot prompts fall short or use too many tokens.
- **Multi-task serving:** Hosting one base model in VRAM with multiple small task-specific adapters loaded on demand.

### When not to use LoRA
- **Adding fresh or changing facts:** Fine-tuning is a poor database; use RAG when answers depend on live inventory, recent docs, or per-user permissions.

## Intermediate

Full fine-tuning of a large model requires storing weights, gradients, and optimizer states (such as AdamW momentum and variance) for every parameter—often consuming 4x or more memory than the weights alone. LoRA exploits the observation that task-specific weight updates $\Delta W$ have low intrinsic rank.

For a frozen linear layer $W \in \mathbb{R}^{d \times k}$, LoRA parameterizes the update as:
$$W' = W + \frac{\alpha}{r} B A$$
where $A \in \mathbb{R}^{r \times k}$ (Gaussian-initialized), $B \in \mathbb{R}^{d \times r}$ (zero-initialized so $\Delta W = 0$ at step 0), and rank $r \ll \min(d, k)$.

### Trade-offs and failure modes
- **Memory & training speed vs. capacity:** Lower rank ($r=4$ or $8$) uses minimal VRAM and trains fast, while higher rank ($r=32$ or $64$) gives more capacity for complex domains at slightly higher memory cost.
- **Target modules matter:** Applying LoRA only to `q_proj` and `v_proj` uses fewer parameters, but including all attention and MLP linear layers (`gate_proj`, `up_proj`, `down_proj`) generally yields stronger task accuracy.
- **Catastrophic forgetting / overfitting:** Training too many epochs on a small or narrow dataset can make the model lose general instruction-following ability or memorize training examples.
- **Merge vs. runtime adapter:** Merging $\Delta W$ into $W$ offline gives zero inference overhead, whereas keeping adapters separate enables multi-tenant dynamic routing at a small per-request compute cost.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Rank (`r`) | `8–64` | Controls adapter capacity and trainable parameter count |
| Scaling (`lora_alpha`) | `r` to `2 * r` | Scales adapter update magnitude ($\alpha / r$) |
| Target modules | Attention + MLP projections | Determines which linear layers receive adapters |
| Learning rate | `1e-4` to `3e-4` | Typically higher than full fine-tuning due to fewer parameters |
| Dropout (`lora_dropout`) | `0.0–0.1` | Regularizes small datasets against overfitting |

### Common mistakes
- **Training on noisy or unverified data:** LoRA amplifies whatever patterns are in your training set; 500 clean, diverse examples beat 50,000 noisy ones.
- **Optimizing training loss instead of task evals:** Always evaluate checkpoints on a held-out golden dataset using task metrics (e.g., parser validity, exact match, or rubric score).
- **Expecting LoRA to inject new knowledge reliably:** For factual recall over changing documents, combine RAG with LoRA rather than relying on weights alone.

## Worked Example

Below is a standard Hugging Face `peft` configuration showing how LoRA wraps a frozen base model and how few parameters remain trainable.

```python
from peft import LoraConfig, TaskType, get_peft_model

lora_config = LoraConfig(
    task_type=TaskType.CAUSAL_LM,
    r=16,
    lora_alpha=32,
    lora_dropout=0.05,
    # Targeting both attention and MLP projections gives strong adaptation.
    target_modules=[
        "q_proj",
        "k_proj",
        "v_proj",
        "o_proj",
        "gate_proj",
        "up_proj",
        "down_proj",
    ],
    bias="none",
)

# model = AutoModelForCausalLM.from_pretrained("...", torch_dtype=torch.bfloat16)
# peft_model = get_peft_model(model, lora_config)
# peft_model.print_trainable_parameters()
# -> Typically ~0.5% - 1.5% of total parameters are trainable.
```

After training, you can either save just the small adapter directory (`peft_model.save_pretrained(...)`) for multi-LoRA serving, or call `peft_model.merge_and_unload()` to fold the adapter directly into the base weights for zero-overhead inference.
