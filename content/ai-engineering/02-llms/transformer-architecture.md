---
slug: transformer-architecture
number: 127
title: Transformer Architecture
track: ai-llms
summary: >-
  Encoder/decoder blocks combining multi-head attention, feed-forward layers,
  and residual connections.
prerequisites:
  - tokenization
related:
  - self-attention
  - context-windows
  - kv-cache
quiz:
  beginner:
    - question: >-
        What key advantage did the Transformer architecture introduce over
        recurrent neural networks (RNNs)?
      options:
        - It eliminates the need for matrix multiplication
        - It requires zero GPU memory during inference
        - >-
          It processes all input tokens in parallel during training instead of
          strictly one step at a time
        - It stores training data inside an external SQL database
      answer: 2
      explanation: >-
        RNNs process sequences step-by-step, creating a sequential bottleneck.
        Transformers use self-attention to relate all tokens in parallel during
        training and prefill.
    - question: >-
        Why do Transformers add positional encodings or rotary embeddings (RoPE)
        to token representations?
      options:
        - To encrypt user prompts before attention
        - To count how many API requests a user has sent
        - To compress 64-bit floats into 4-bit integers
        - >-
          Because self-attention itself is permutation-equivariant and has no
          built-in sense of token order
      answer: 3
      explanation: >-
        Without positional information, self-attention treats a sequence as an
        unordered set of tokens. Positional encodings inject order so the model
        distinguishes "dog bites man" from "man bites dog".
    - question: >-
        Which Transformer variant do most modern autoregressive LLMs (like GPT,
        Llama, and Claude) use?
      options:
        - Decoder-only architecture with causal masking
        - Encoder-only architecture
        - Convolutional-only architecture without attention
        - Decision-tree ensemble
      answer: 0
      explanation: >-
        Decoder-only Transformers apply causal masking so each token can only
        attend to itself and earlier tokens, enabling efficient next-token
        prediction.
  intermediate:
    - question: >-
        What is the primary role of residual (skip) connections around attention
        and feed-forward sublayers?
      options:
        - They double the vocabulary size at every layer
        - >-
          They allow gradients to flow directly through deep networks and
          preserve token representations across layers
        - They prevent the model from generating stop tokens
        - They convert causal attention into bidirectional attention
      answer: 1
      explanation: >-
        Residual connections (`x + Sublayer(Norm(x))`) mitigate vanishing
        gradients in deep stacks of layers and let each block refine the
        residual stream rather than rebuilding it from scratch.
    - question: >-
        Why do modern LLMs commonly use Pre-LN (LayerNorm/RMSNorm before the
        sublayer) instead of Post-LN?
      options:
        - Post-LN cannot be executed on GPUs
        - Pre-LN removes the need for feed-forward networks
        - >-
          Pre-LN stabilizes gradient magnitudes during early training and
          reduces sensitivity to learning-rate warmup
        - Pre-LN halves the sequence length automatically
      answer: 2
      explanation: >-
        Normalizing inputs before attention and MLP blocks keeps residual stream
        activations well-behaved, making deep Transformer training far more
        stable than the original Post-LN formulation.
    - question: >-
        In a standard Transformer block, where is most of the model's parameter
        count typically concentrated?
      options:
        - Positional embedding tables
        - LayerNorm scale parameters
        - Tokenizer merge rules
        - Feed-forward (MLP) layers and attention projection matrices
      answer: 3
      explanation: >-
        The feed-forward network (expanding `d_model` to an intermediate size
        like `4 * d_model` or `~2.67 * d_model` in SwiGLU) plus the Q/K/V/O
        attention projections account for the vast majority of weights in each
        layer.
scenario:
  prompt: |
    A teammate is designing a custom Transformer service and asks why inference
    latency behaves so differently between the first token (prefill) and
    subsequent tokens (decode), even though both run through the exact same
    stacked Transformer blocks.

    Explain how the Transformer architecture behaves differently during prefill
    versus autoregressive decode, and what bottleneck dominates each phase.
  hints:
    - >-
      Think about how many tokens enter the Transformer blocks at once during
      prefill vs. decode.
    - >-
      Compare compute-bound matrix-matrix multiplications with
      memory-bandwidth-bound weight loading.
  answer: >
    - **Prefill (compute-bound):** All prompt tokens are processed in parallel
      in a single forward pass through every Transformer layer. Multiplying large
      matrices across the full prompt saturates GPU tensor cores, so latency
      scales with prompt length (and quadratically with attention over long
      sequences).
    - **Decode (memory-bandwidth-bound):** Autoregressive generation produces
    one
      new token per step. Each step must stream all model weights (and the
      accumulated KV cache) from GPU HBM into SRAM just to compute vectors for
      one token, leaving compute units mostly idle unless requests are batched.
    - **Architectural takeaway:** Because both phases share the same stacked
      attention + MLP blocks, systems optimize them differently—using prefix/KV
      caching to shrink prefill work and continuous batching to amortize weight
      reads during decode.
---

## Beginner

The **Transformer architecture** is a neural network design introduced in *"Attention Is All You Need"* (2017) that models sequences by stacking repeated layers of **self-attention** and **feed-forward networks (MLPs)**. Unlike older recurrent networks that read one word at a time, Transformers process all input tokens in parallel and have become the foundation of modern LLMs.

**Analogy:** Imagine a group of editors sitting around a table reviewing a draft. In each round (a Transformer layer), every editor first looks across the table to gather context from all other words (self-attention), then privately refines their own notes (feed-forward network), and passes the updated draft to the next round.

```mermaid
flowchart TD
  In["Token IDs"] --> Emb["Token Embeddings + Positional Encoding"]
  Emb --> L1["Layer 1: Norm -> Multi-Head Attention -> Residual"]
  L1 --> L2["Layer 1: Norm -> Feed-Forward MLP -> Residual"]
  L2 --> Stack["Repeat N Transformer Blocks"]
  Stack --> OutNorm["Final Normalization"]
  OutNorm --> Head["Linear Head + Softmax -> Next Token Probabilities"]
```

### When to use each Transformer variant
- **Decoder-only (causal):** Standard for text generation, chat, coding, and agentic reasoning where each token predicts the next token left-to-right.
- **Encoder-only (bidirectional):** Ideal for embeddings, classification, and cross-encoder reranking where the model inspects the full input at once without generating text.
- **Encoder-decoder:** Used in specialized translation or sequence-to-sequence models that encode a source input separately from generating a target sequence.

## Intermediate

A modern decoder-only Transformer (such as Llama-style architectures) refines the original 2017 design with **Pre-LN (RMSNorm)**, **Rotary Position Embeddings (RoPE)**, **Grouped-Query Attention (GQA)**, and **SwiGLU** feed-forward layers. Every token's hidden state flows up a central **residual stream**, with each block reading from and adding back into that stream.

### Trade-offs and failure modes
- **Depth vs. latency:** Stacking more layers (`L`) improves reasoning capacity, but every generated token must pass sequentially through all `L` layers, directly increasing per-token decode latency.
- **MLP width vs. memory bandwidth:** SwiGLU MLPs use three projection matrices (gate, up, down) instead of two, improving quality per parameter while increasing weight reads during single-batch decoding.
- **Context length vs. quadratic prefill:** Standard attention compares every token to every prior token, so doubling context length quadruples attention compute during prefill and doubles KV cache memory.

### Typical architectural knobs

| Parameter | Typical range (open-weight LLMs) | Role |
| --- | --- | --- |
| Layers (`n_layers`) | `24 – 80+` | Controls sequential depth and reasoning capacity |
| Hidden size (`d_model`) | `2,048 – 8,192+` | Width of the residual stream per token |
| Attention heads (`n_heads`) | `16 – 64+` | Parallel subspaces for tracking distinct relationships |
| KV heads (`n_kv_heads`) | `4 – 8` (with GQA) | Shares K/V projections across query heads to shrink KV cache |
| Context length | `8k – 128k+` tokens | Maximum sequence supported by positional embeddings |

### Common mistakes
- **Confusing parameter count with active compute:** Mixture-of-Experts (MoE) Transformers have large total parameter counts (e.g., 8x7B) but only activate a subset of MLP experts per token, yielding much lower FLOPs than a dense model of the same total size.
- **Assuming training and inference bottlenecks match:** Training and prefill are compute-bound, whereas single-stream token generation is memory-bandwidth-bound because every model weight is loaded for just one token.
- **Ignoring positional extrapolation limits:** Feeding a sequence longer than a model's trained RoPE context without proper scaling causes sharp quality degradation.

## Worked Example

Here is a minimal PyTorch-style walkthrough of a single **Pre-LN Decoder Transformer block** showing shapes at every step for a batch of `B = 2` sequences, length `T = 16` tokens, and hidden dimension `D = 512`:

```python
import torch
import torch.nn as nn

class DecoderBlock(nn.Module):
    def __init__(self, d_model: int = 512, n_heads: int = 8, mlp_dim: int = 2048):
        super().__init__()
        self.norm1 = nn.RMSNorm(d_model)
        self.attn = nn.MultiheadAttention(d_model, n_heads, batch_first=True)
        self.norm2 = nn.RMSNorm(d_model)
        self.mlp = nn.Sequential(
            nn.Linear(d_model, mlp_dim, bias=False),
            nn.SiLU(),
            nn.Linear(mlp_dim, d_model, bias=False),
        )

    def forward(self, x: torch.Tensor, causal_mask: torch.Tensor) -> torch.Tensor:
        # x shape: (B=2, T=16, D=512)
        h = self.norm1(x)
        # Self-attention with causal mask prevents attending to future tokens
        attn_out, _ = self.attn(h, h, h, attn_mask=causal_mask, is_causal=True)
        x = x + attn_out          # Residual connection 1: (2, 16, 512)

        # Position-wise feed-forward network applied independently per token
        x = x + self.mlp(self.norm2(x))  # Residual connection 2: (2, 16, 512)
        return x
```

Notice two critical properties in this block:
1. **The residual stream shape `(B, T, D)` never changes** from input to output, allowing dozens of identical blocks to be stacked cleanly.
2. **Causal masking** ensures token `t` can only read from positions `0..t`, while the **MLP** operates independently on each token's `D`-dimensional vector.
