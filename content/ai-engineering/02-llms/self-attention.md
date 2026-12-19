---
slug: self-attention
number: 128
title: Self-Attention
track: ai-llms
summary: Query-Key-Value mechanism letting each token weigh context from every other token in the sequence.
prerequisites:
  - tokenization
related:
  - transformer-architecture
  - context-windows
  - kv-cache
quiz:
  beginner:
    - question: In self-attention, what are the three vectors projected from each token's hidden state?
      options:
        - Input, Output, and Loss
        - Query, Key, and Value
        - Mean, Variance, and Bias
        - Prefix, Suffix, and Delimiter
      answer: 1
      explanation: >-
        Each token projects into a Query (what it is looking for), a Key (what
        it advertises), and a Value (the information it passes along when
        attended to).
    - question: What does causal masking do in a decoder-only LLM's self-attention layer?
      options:
        - It prevents tokens from attending to future tokens in the sequence
        - It deletes punctuation tokens before softmax
        - It limits attention to only the first 10 tokens of any prompt
        - It replaces softmax with argmax
      answer: 0
      explanation: >-
        During autoregressive training and generation, token t must not peek at
        tokens t+1, t+2, etc. Setting upper-triangular attention logits to
        -infinity forces their softmax weights to zero.
    - question: Why do Transformers use Multi-Head Attention instead of a single large attention head?
      options:
        - Single heads cannot multiply matrices on GPUs
        - Multiple heads let the model simultaneously attend to different relationships (syntax, coreference, formatting)
        - Multi-head attention removes the need for residual connections
        - Multiple heads reduce the vocabulary size
      answer: 1
      explanation: >-
        Splitting `d_model` into multiple heads gives each head its own Q/K/V
        projections, allowing one head to track pronoun references while another
        tracks local syntax or indentation.
  intermediate:
    - question: Why is the dot product `Q * K^T` divided by `sqrt(d_k)` in scaled dot-product attention?
      options:
        - To convert attention scores into integer token IDs
        - To keep dot-product variance near 1 so softmax does not saturate into tiny gradients
        - To make attention complexity linear instead of quadratic
        - To guarantee causal masking without an explicit mask tensor
      answer: 1
      explanation: >-
        As head dimension `d_k` grows, the variance of raw dot products grows
        proportionally to `d_k`. Large magnitudes push softmax into flat regions
        with near-zero gradients; dividing by `sqrt(d_k)` restores unit
        variance.
    - question: What is the time and memory complexity of naive standard self-attention with respect to sequence length `N`?
      options:
        - O(N) time and O(1) memory
        - O(N log N) time and O(N) memory
        - O(N^2) time and O(N^2) memory for the attention matrix
        - O(2^N) time
      answer: 2
      explanation: >-
        Computing `Q * K^T` produces an `N x N` score matrix for every head and
        batch item. FlashAttention avoids materializing the full `N x N` matrix
        in HBM, reducing memory to O(N) while still performing O(N^2) FLOPs.
    - question: How does Grouped-Query Attention (GQA) reduce memory overhead compared to standard Multi-Head Attention (MHA)?
      options:
        - It drops all Value vectors during inference
        - Multiple Query heads share a smaller number of Key and Value heads, shrinking the KV cache
        - It quantizes Query vectors to 1-bit integers
        - It only computes attention on the last layer
      answer: 1
      explanation: >-
        In MHA, each query head has its own K and V head. GQA groups several
        query heads to share one K/V head, cutting KV cache size by the group
        factor with minimal quality loss.
scenario:
  prompt: |
    An inference service running a 70B-class model with 128k context starts
    running out of GPU VRAM when serving concurrent 64k-token requests, even
    though the model weights easily fit in memory.

    Explain how self-attention drives this memory pressure and which
    architectural or system-level mechanisms address it.
  hints:
    - Distinguish between the `N x N` attention matrix during prefill and the per-token Key/Value tensors stored across layers.
    - Think about FlashAttention, GQA, and KV cache paging.
  answer: |
    - **Two sources of self-attention memory pressure:**
      1. **Attention score materialization (`O(N^2)`):** A naive attention
         implementation materializes an `N x N` float matrix per head during
         prefill, which explodes at 64k tokens.
      2. **KV cache growth (`O(N * L)`):** Every layer stores Key and Value
         vectors for all 64k tokens per active request so decode steps do not
         recompute them.

    **How to address it**
    1. **Use FlashAttention:** Computes exact attention in tiled GPU SRAM
       blocks without materializing the `N x N` matrix in HBM, cutting attention
       activation memory from `O(N^2)` to `O(N)`.
    2. **Leverage GQA / MQA models:** Models with Grouped-Query Attention share
       K/V heads across query heads, shrinking per-token KV cache size by 4x–8x.
    3. **Enable PagedAttention and KV quantization:** Store KV blocks in
       non-contiguous pages to eliminate fragmentation and optionally quantize
       KV cache to FP8/INT8 to fit more concurrent long-context requests.
---

## Beginner

**Self-attention** is the mechanism that lets every token in a sequence look at every other token and decide how much weight to give each one when building its contextual representation. It is how an LLM resolves pronouns like `"it"` or connects a closing `}` to its matching `{` dozens of lines earlier.

**Analogy:** Imagine searching a library where every word in your sentence holds a **Query** (a search request), every word also wears a **Key** (a label describing what it represents), and carries a **Value** (the actual information it can contribute). Self-attention matches your Query against everyone's Keys, turns the match scores into percentages, and blends their Values accordingly.

```mermaid
flowchart LR
  X["Token Hidden States (X)"] --> Q["Linear -> Queries (Q)"]
  X --> K["Linear -> Keys (K)"]
  X --> V["Linear -> Values (V)"]
  Q --> Score["Scaled Dot Product: Q * K^T / sqrt(d_k)"]
  K --> Score
  Score --> Mask["Apply Causal Mask"]
  Mask --> Softmax["Softmax Weights"]
  Softmax --> Out["Weighted Sum: Weights * V"]
  V --> Out
```

### When self-attention excels
- **Long-range dependencies:** Any token can directly attend to any earlier token in a single hop, regardless of how many words separate them.
- **Context-sensitive meaning:** The word `"bank"` receives a completely different representation when attending to `"river"` versus `"deposit"`.

## Intermediate

The standard **scaled dot-product attention** formula is:

$$\text{Attention}(Q, K, V) = \text{softmax}\left(\frac{QK^T}{\sqrt{d_k}} + M\right)V$$

where $d_k$ is the dimension of each head and $M$ is the causal mask (0 on allowed positions, $-\infty$ on future positions).

### Trade-offs and failure modes
- **Quadratic compute (`O(N^2)`):** Every token attends to all prior tokens, so doubling sequence length quadruples the number of pairwise comparisons during prefill.
- **HBM bandwidth bottleneck:** Standard attention repeatedly reads and writes the large $N \times N$ matrix to GPU High Bandwidth Memory (HBM). **FlashAttention** fuses tiling, softmax, and value multiplication inside fast on-chip SRAM to compute exact attention with $O(N)$ memory.
- **KV cache footprint:** During autoregressive generation, past $K$ and $V$ tensors are cached across all layers and heads. Without **Grouped-Query Attention (GQA)** or **Multi-Query Attention (MQA)**, KV cache memory can exceed model weight memory at long contexts or high batch sizes.

### Attention variants comparison

| Variant | K/V heads per Q head | KV cache size | Trade-off |
| --- | --- | --- | --- |
| Multi-Head Attention (MHA) | `1 : 1` | Largest (`1x`) | Highest expressiveness, heaviest memory footprint |
| Grouped-Query Attention (GQA) | `1 : G` (e.g., `1 : 4` or `1 : 8`) | `1/G` smaller | Near-MHA quality with much higher serving concurrency |
| Multi-Query Attention (MQA) | `1 : H` (all Q heads share 1 K/V) | Smallest (`1/H`) | Fastest decode, slight quality drop on complex tasks |

### Common mistakes
- **Assuming FlashAttention changes FLOPs:** FlashAttention computes the exact same mathematical result in $O(N^2)$ FLOPs; its massive speedup and memory savings come from avoiding HBM round-trips, not from asymptotic FLOP reduction.
- **Forgetting attention sinks / lost-in-the-middle effects:** Even when a token fits in the attention window, models often weigh the beginning and end of a prompt more heavily than dense facts buried in the middle.

## Worked Example

Let us trace scaled dot-product attention for `N = 3` tokens with head dimension `d_k = 4` in NumPy:

```python
import numpy as np

def softmax(x: np.ndarray) -> np.ndarray:
    e = np.exp(x - np.max(x, axis=-1, keepdims=True))
    return e / np.sum(e, axis=-1, keepdims=True)

# 3 tokens, head_dim d_k = 4
Q = np.array([
    [1.0, 0.0, 1.0, 0.0],  # Token 0
    [0.0, 1.0, 0.0, 1.0],  # Token 1
    [1.0, 1.0, 0.0, 0.0],  # Token 2
])
K = Q.copy()
V = np.array([
    [10.0, 0.0],  # Value of Token 0
    [0.0, 10.0],  # Value of Token 1
    [5.0,  5.0],  # Value of Token 2
])

d_k = Q.shape[-1]
scores = (Q @ K.T) / np.sqrt(d_k)  # Scale by sqrt(4) = 2.0

# Causal mask: prevent attending to future tokens (upper triangle = -inf)
mask = np.triu(np.full((3, 3), -1e9), k=1)
weights = softmax(scores + mask)
output = weights @ V

print("Attention weights:\n", np.round(weights, 3))
print("Output vectors:\n", np.round(output, 2))
```

Key observations from the trace:
1. **Row 0** has `[1.0, 0.0, 0.0]` because the causal mask blocks Tokens 1 and 2, so Token 0 only receives its own Value `[10.0, 0.0]`.
2. **Row 2** can attend to Tokens 0, 1, and 2, blending all three Values according to how strongly Token 2's Query aligns with each Key.
