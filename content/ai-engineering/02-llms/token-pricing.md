---
slug: token-pricing
number: 137
title: Token Pricing
track: ai-llms
summary: >-
  Understanding input, output, cached, and reasoning token billing across LLM
  providers.
prerequisites:
  - tokenization
related:
  - prompt-caching
  - token-estimation
  - context-windows
quiz:
  beginner:
    - question: >-
        Why do LLM API providers typically charge significantly more per output
        token than per input token?
      options:
        - >-
          Input tokens are processed in parallel during prefill, whereas output
          tokens require sequential, memory-bandwidth-bound decode steps
        - Output tokens use larger fonts
        - Output tokens are encrypted twice
        - Input tokens are free on all providers
      answer: 0
      explanation: >-
        Prefill processes all input tokens simultaneously in efficient matrix
        multiplications, while autoregressive decoding generates one output
        token at a time—occupying GPU memory and KV cache much longer per token.
    - question: >-
        Which token category is billed at the lowest rate per million tokens on
        providers that support prefix caching?
      options:
        - Output tokens
        - Cached input (cache-read) tokens
        - Reasoning tokens
        - Uncached input tokens
      answer: 1
      explanation: >-
        Cached input tokens reuse precomputed KV states, so providers pass those
        compute savings on as a 50%–90% discount compared to uncached input
        tokens.
    - question: >-
        How are hidden "reasoning tokens" (internal chain-of-thought) on
        reasoning models typically billed?
      options:
        - They are completely free
        - They are billed at the cached input rate
        - >-
          They are billed at the output token rate, even when not shown in the
          final visible answer
        - They only count toward storage quotas
      answer: 2
      explanation: >-
        Even if internal reasoning tokens are hidden or summarized in the API
        response, the model still had to autoregressively decode every one of
        them, so they are billed as output tokens.
  intermediate:
    - question: >-
        In a multi-turn agent loop of 8 steps where each step appends 500 tokens
        to the conversation, how does total uncached input token consumption
        scale across the 8 steps?
      options:
        - 'Linearly (8 * 500 = 4,000 tokens)'
        - Logarithmically
        - Constant (500 tokens total)
        - >-
          Quadratically (re-sending the growing history on every turn: ~18,000+
          input tokens)
      answer: 3
      explanation: >-
        Stateless chat APIs require sending the full conversation history on
        each turn. Without prompt caching or compaction, Turn 1 + Turn 2 + ... +
        Turn 8 grows as O(T^2) in total billed input tokens.
    - question: >-
        Which combination of optimizations yields the largest cost reduction for
        an offline document classification job of 50,000 documents?
      options:
        - >-
          Using a smaller/mini model, batch API (async 50% discount), and prompt
          caching for shared instructions
        - Raising temperature to 1.2 and using a frontier reasoning model
        - Padding every prompt to 128k tokens
        - Disabling `max_tokens`
      answer: 0
      explanation: >-
        Matching task complexity to a smaller model often cuts unit price by
        10x+, Batch APIs cut another ~50% for async workloads, and prefix
        caching discounts repeated instructions.
    - question: >-
        What is a common hidden cost trap when switching a high-volume
        classification endpoint to a reasoning model?
      options:
        - Input tokens become 100x more expensive
        - >-
          The model may generate thousands of hidden reasoning tokens before
          emitting a 5-token label, multiplying output cost and latency
        - Reasoning models disable JSON parsing
        - Cached tokens are billed as output tokens
      answer: 1
      explanation: >-
        For simple classification, a model that spends 1,500 internal reasoning
        tokens to output `"BUG"` multiplies output billing by ~300x compared to
        a standard non-reasoning model.
scenario:
  prompt: |
    Your team launched an internal email-triage pipeline processing 100,000
    emails/day. Each email is ~600 input tokens, paired with a 2,000-token
    instruction + few-shot prompt, returning a 50-token JSON classification.

    Monthly API spend came in 10x higher than projected. Reviewing the usage
    logs, you see:
    1. The team used a frontier reasoning model (`reasoning_effort = high`)
       averaging 1,800 hidden reasoning tokens per email.
    2. Requests are sent one-by-one synchronously despite being an overnight
       batch job.
    3. A dynamic timestamp at line 1 of the system prompt prevented prompt
       caching.

    Identify the three cost multipliers and estimate how to cut spend by >90%
    without hurting triage quality.
  hints:
    - >-
      Look at model tier + reasoning tokens, synchronous vs. batch API pricing,
      and prompt caching.
  answer: |
    - **Three cost multipliers:**
      1. **Reasoning model overkill:** Generating 1,800 hidden reasoning tokens
         (billed at output rates) to produce a 50-token JSON label inflates
         output tokens by 37x on an expensive frontier tier.
      2. **Missed prompt caching:** Re-paying full input price for the
         2,000-token static instructions on all 100,000 daily calls due to the
         line-1 timestamp.
      3. **Synchronous pricing for an async job:** Paying standard real-time
         rates instead of Batch API rates (typically ~50% off).

    **How to cut spend by >90%**
    1. **Downgrade to a fast, non-reasoning mini/small model** (validated on a
       golden triage eval set) to eliminate reasoning-token overhead and drop
       per-token rates dramatically.
    2. **Remove the line-1 timestamp** so the 2,000-token prefix hits prompt
       caching across all 100k emails.
    3. **Submit via the provider's Batch Inference API** for overnight triage
       to capture the ~50% batch discount.
---

## Beginner

**Token pricing** is how LLM providers meter API usage: you pay per million tokens, with separate rates for **input tokens**, **cached input tokens**, and **output tokens** (including hidden reasoning tokens). Understanding how these buckets differ is essential for predicting production AI bills before launch.

**Analogy:** Think of LLM pricing like printing a custom book. Reading your existing manuscript into memory (input tokens) is cheap, keeping a shared template open on the press (cached input tokens) is even cheaper, and typesetting new pages one letter at a time (output tokens) is the most expensive part.

```mermaid
flowchart LR
  Req["API Request"] --> Cached["Cached Input Prefix (Cheapest: ~50-90% off)"]
  Req --> Uncached["Uncached Input Suffix (Standard Input Rate)"]
  Req --> Gen["Generated Output + Reasoning Tokens (Highest Rate: ~3-5x Input)"]
  Cached --> Bill["Total Request Cost"]
  Uncached --> Bill
  Gen --> Bill
```

### When input costs dominate
- **RAG & long-document Q&A:** Sending 10k–50k tokens of context to get a 200-token answer means input tokens drive most of the bill—making **prompt caching** and **tighter retrieval** your top cost levers.

### When output costs dominate
- **Code generation, long summaries, & reasoning models:** Generating thousands of output or internal reasoning tokens can easily exceed input cost because output rates are typically **3x–5x higher** than input rates.

## Intermediate

Total cost for a single LLM call is:

$$\text{Cost} = \frac{N_{\text{uncached}}}{10^6} P_{\text{in}} + \frac{N_{\text{cached}}}{10^6} P_{\text{cache}} + \frac{N_{\text{out}} + N_{\text{reason}}}{10^6} P_{\text{out}}$$

Because multi-turn agents resend the growing conversation history on every step, uncached input tokens grow **quadratically** with the number of turns ($O(T^2)$) unless prefix caching and context compaction are active.

### Trade-offs and cost levers
- **Model tiering & routing:** Frontier models can cost 10x–30x more per token than small/mini models. Routing simple classification, extraction, and summarization to smaller models (verified via evals) yields the biggest single savings.
- **Batch APIs:** Asynchronous batch endpoints typically offer a **50% discount** on both input and output tokens in exchange for a 24-hour completion SLA.
- **Concise outputs & stop sequences:** Asking for verbose explanations when you only need a JSON decision wastes expensive output tokens and slows down end-to-end latency.

### Billing categories at a glance

| Token type | Relative cost | Key optimization |
| --- | --- | --- |
| Cached input (read) | Lowest (`~0.1x – 0.5x` input) | Static prefix ordering + deterministic serialization |
| Uncached input | Baseline (`1x`) | Rerank RAG chunks, trim history, compact tool outputs |
| Output (visible) | High (`~3x – 5x` input) | Concise schemas, `max_tokens` caps, stop sequences |
| Reasoning (internal) | High (`~3x – 5x` input) | Tune `reasoning_effort`; avoid reasoning models on trivial tasks |

### Common mistakes
- **Estimating cost from visible text only:** Forgetting hidden reasoning tokens or multi-turn history re-sends causes 5x–20x budget surprises.
- **Ignoring output token caps:** Leaving `max_tokens` unset allows runaway loops or overly chatty responses to burn output budget.
- **Using a single frontier model for every endpoint:** Always benchmark a smaller model on your golden eval set—often it matches accuracy at a fraction of the price.
