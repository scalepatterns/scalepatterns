---
slug: speculative-decoding
number: 191
title: Speculative Decoding
track: ai-system-design
summary: >-
  Using a fast draft model to propose multiple tokens verified in parallel by
  the target model.
prerequisites:
  - self-attention
  - kv-cache
related:
  - time-to-first-token
  - continuous-batching
  - distillation
quiz:
  beginner:
    - question: What is the core idea behind speculative decoding?
      options:
        - >-
          A small fast draft model proposes K tokens, and the large target model
          verifies all K tokens in a single parallel forward pass
        - The target model skips the attention layer to run faster
        - The model guesses the user's question before they type it
        - Output quality is permanently degraded to save memory
      answer: 0
      explanation: >-
        Because verifying K draft tokens in one forward pass costs nearly the
        same memory-bandwidth time as generating 1 token on the large model,
        accepting multiple draft tokens per step cuts per-token latency.
    - question: >-
        Does standard lossless speculative decoding change the output
        probability distribution of the target model?
      options:
        - Yes—it always produces outputs identical to the tiny draft model
        - >-
          No—its rejection sampling scheme preserves the exact mathematical
          output distribution of the target model
        - Yes—it forces temperature to 10.0
        - 'No, because it never actually runs the target model'
      answer: 1
      explanation: >-
        Speculative decoding uses rejection sampling against the target model's
        probabilities (and resamples on the first rejected token), guaranteeing
        mathematically identical output distributions.
    - question: Which latency metric does speculative decoding primarily improve?
      options:
        - Vector database indexing speed
        - DNS lookup latency
        - Time Per Output Token (TPOT) and total generation time
        - Docker image pull time
      answer: 2
      explanation: >-
        By accepting 2–4+ tokens per large-model forward pass, speculative
        decoding accelerates autoregressive token generation (TPOT).
  intermediate:
    - question: >-
        Why does speculative decoding lose its speedup (or even slow down) at
        very high batch sizes?
      options:
        - High batch sizes delete the draft model's tokenizer
        - Large batches disable rejection sampling
        - Draft models cannot run when batch size > 1
        - >-
          At high batch sizes the GPU is already compute-bound rather than
          memory-bandwidth-bound, so verifying K extra tokens per sequence adds
          real compute delay
      answer: 3
      explanation: >-
        Speculative decoding exploits spare compute during
        memory-bandwidth-bound decoding (low-to-medium batch sizes). When
        batches are already compute-saturated, extra verification tokens compete
        for tensor cores.
    - question: What determines the actual speedup of speculative decoding?
      options:
        - >-
          The token acceptance rate between draft and target models, the
          speculation length K, and the draft model's relative speed
        - Only the number of HTTP headers
        - Only the size of the system prompt
        - Whether the client uses Chrome or Firefox
      answer: 0
      explanation: >-
        If the draft model's acceptance rate is low (e.g., creative poetry) or
        the draft model itself is too slow, verification rejects most tokens and
        overhead outweighs the gain.
    - question: >-
        What is a practical alternative to maintaining a separate smaller draft
        model for speculative decoding?
      options:
        - Running two copies of the 70B model
        - >-
          Prompt/n-gram lookup (matching repeated substrings from the
          prompt/context) or lightweight speculative heads (like Medusa/Eagle)
        - Turning off the KV cache
        - Reducing the context window to 10 tokens
      answer: 1
      explanation: >-
        N-gram / prompt-lookup speculation works great for code editing and RAG
        where exact spans repeat from context, and Eagle/Medusa heads avoid
        managing a separate draft model checkpoint.
scenario:
  prompt: |
    You serve a 70B coding assistant with low concurrency (1–8 simultaneous
    users per GPU node) where users demand fast streaming TPOT for code
    completions and refactors. Currently TPOT is ~45 ms/token.
    You are considering speculative decoding with a 1B draft model from the
    same model family (`K = 5` draft tokens per step).
    Explain why this workload is a strong fit, what acceptance rate you need
    for a meaningful speedup, and when you should disable speculation.
  hints:
    - >-
      Connect low concurrency (memory-bandwidth-bound decode) and structured
      code syntax (high acceptance rate) to speculative decoding economics.
    - >-
      Note what happens if concurrency spikes and the GPU becomes compute-bound,
      or if the draft model uses a different tokenizer.
  answer: >
    1. **Why this workload fits well:**
       - At batch size 1–8, 70B decode is heavily **memory-bandwidth-bound**, so verifying 5 draft tokens in one forward pass costs almost the same time as generating 1 token.
       - Code refactoring and boilerplate have high predictability and often repeat identifiers from the prompt, yielding high draft-token acceptance rates (often 70–85%+).
    2. **Ensure compatibility:** Use a draft model from the **exact same model
    family and tokenizer** (mismatching tokenizers break token-by-token
    verification). Tune `K` (typically `3–5`) so `draft_time + verify_time`
    stays well below `expected_accepted_tokens * baseline_tpot`.

    3. **When to disable / adapt:** If traffic spikes to high batch concurrency
    (e.g., 64+ active sequences) and the GPU turns **compute-bound**,
    dynamically disable speculation (or lower `K`) so verification FLOPs do not
    slow down the whole batch.
---

## Beginner

**Speculative decoding** speeds up LLM token generation by pairing a small, ultra-fast **draft model** (or n-gram predictor) with the large **target model**. The draft model guesses the next few tokens (say, 4–5 tokens), and the large target model verifies all of them in **one single parallel step**.

**Analogy:** A junior assistant quickly drafts a 5-word phrase, and a senior editor glances at all 5 words at once—approving the first 4 immediately and only correcting word #5. Checking 5 words in one glance is much faster than having the senior editor write every single word from scratch.

```mermaid
flowchart LR
  Draft["Fast Draft Model proposes K=4 tokens"] --> Verify["Large Target Model verifies all 4 in 1 pass"]
  Verify --> Accept{"Tokens accepted?"}
  Accept -- "3 accepted, 4th rejected" --> Emit["Emit 3 accepted + 1 resampled token (4 total!)"]
  Emit --> Draft
```

### When to use speculative decoding
- **Latency-sensitive, low-to-medium concurrency:** Code assistants, voice AI, or dedicated GPU endpoints where TPOT matters more than max batch size.
- **Predictable text:** Code, structured JSON, RAG summaries, and edits where a small model or n-gram matcher predicts many tokens accurately.

### When not to use speculative decoding
- **High-batch compute-saturated serving:** When GPUs already run batches of 64–128+ requests, extra draft verification tokens compete for compute and can actually hurt throughput.

## Intermediate

Speculative decoding exploits the **memory-bandwidth bottleneck** of autoregressive decoding: loading 70B weights from GPU HBM takes almost the same time whether the forward pass processes 1 token or 5 tokens. Crucially, standard speculative decoding uses **lossless rejection sampling**, meaning output quality is mathematically identical to running the target model alone.

### Trade-offs and failure modes
- **Tokenizer mismatch:** Draft and target models must share the exact same vocabulary and tokenization; otherwise token IDs cannot be verified directly.
- **Low acceptance on creative/high-entropy tasks:** If the target model rejects most draft tokens (high temperature, creative writing), you pay the draft model's latency plus verification overhead for only 1 accepted token—making generation *slower*.
- **Extra VRAM for draft KV cache:** Hosting a separate draft model consumes extra GPU memory for its weights and KV cache (though lightweight Eagle/Medusa heads or prompt-lookup speculation avoid this).

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Speculation length (`K`) | `3–6` tokens | Balances accepted tokens per step against wasted draft work |
| Draft model size | `0.5B–3B` (or Eagle/n-gram) | Keeps draft generation `< 10%–15%` of target step time |
| Concurrency cutoff | Disable above `16–32` active seqs | Avoids compute-bound slowdown under heavy batch load |
| Acceptance-rate monitor | Alert if `< 50%` | Signals when speculation is no longer paying off |

### Common mistakes
- **Assuming speculative decoding helps TTFT:** It accelerates *decode* (TPOT), not initial prompt prefill (TTFT).
- **Leaving speculation enabled during peak batch saturation:** Always benchmark across your actual production batch sizes, not just `batch_size=1`.
- **Pairing unrelated draft/target families:** Even slight tokenizer differences break lossless verification.

## Worked Example

Below is a simplified conceptual trace of one speculative decoding step (`K = 4`) illustrating how 4 tokens are produced from a single target-model forward pass:

```python
# Conceptual speculative decoding step (K = 4)
def speculative_step(prefix_tokens, draft_model, target_model, k=4):
    # 1. Fast draft model proposes 4 candidate tokens + their probabilities
    draft_tokens, draft_probs = draft_model.propose(prefix_tokens, k=k)
    # e.g. draft_tokens = ["return", " True", "\n", "def"]

    # 2. Target model scores ALL 4 candidate positions in ONE parallel forward pass
    target_probs = target_model.verify_parallel(prefix_tokens + draft_tokens)

    accepted = []
    for i, tok in enumerate(draft_tokens):
        # Acceptance ratio: min(1, p_target / p_draft)
        if accept_token(target_probs[i][tok], draft_probs[i][tok]):
            accepted.append(tok)
        else:
            # Resample corrected token from residual distribution and stop step
            corrected = sample_residual(target_probs[i], draft_probs[i])
            accepted.append(corrected)
            return accepted  # e.g. 3 draft tokens + 1 corrected = 4 tokens in 1 target pass!

    # If all K draft tokens were accepted, sample 1 bonus token from target_probs[k]
    bonus = sample(target_probs[k])
    accepted.append(bonus)
    return accepted
```

Even when token 4 is rejected, the system still outputs 4 valid tokens from **one** target-model pass—and if all 4 are accepted, it outputs **5 tokens** in a single pass, with zero change to the target model's exact distribution.
