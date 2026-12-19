---
slug: cost-per-request
number: 266
title: Cost per Request
track: ai-evals
summary: 'Tracking end-to-end token, embedding, reranker, and tool cost per user task.'
prerequisites:
  - token-pricing
related:
  - ab-testing-models
  - model-routing
  - langfuse
  - cost-optimization
quiz:
  beginner:
    - question: >-
        Why does tracking only the final LLM completion's token price
        underestimate true cost per request?
      options:
        - Because HTTP headers cost $0.01 per byte
        - Because input tokens are always free
        - >-
          A single user task may also include query rewriting, embeddings,
          reranking, retries, multiple agent turns, and external tool API fees
        - Because JSON responses double GPU clock speed
      answer: 2
      explanation: >-
        In RAG and agentic workflows, the visible final answer is often one of
        several billable calls. True unit economics must sum every step in the
        request trace.
    - question: >-
        Why are output tokens typically weighted more heavily than input tokens
        in LLM cost calculations?
      options:
        - Providers only charge for output tokens on weekends
        - Input tokens are never tokenized
        - Output tokens cannot be streamed
        - >-
          Output tokens are generated sequentially (memory-bandwidth bound) and
          are usually priced 3x–10x higher per million tokens than input tokens
      answer: 3
      explanation: >-
        Autoregressive decoding generates one token per forward pass, making
        output tokens much more expensive to serve and priced higher by
        providers.
    - question: >-
        What is the benefit of tracking cost per *completed task* alongside cost
        per *API call*?
      options:
        - >-
          A cheap model that needs 5 agent turns and 2 retries can cost more per
          task than a stronger model that solves it in 1 turn
        - Cost per API call is impossible to log
        - Completed tasks never use output tokens
        - It eliminates the need for rate limiting
      answer: 0
      explanation: >-
        Multi-turn loops and repair retries multiply token usage. Measuring cost
        at the trace/task level reveals the true unit cost of solving a user's
        problem.
  intermediate:
    - question: >-
        How do reasoning models or verbose chain-of-thought prompts affect cost
        per request?
      options:
        - Reasoning tokens are always free
        - >-
          Internal reasoning/thinking tokens are billed at output-token rates,
          which can multiply per-request cost even when the visible answer is
          short
        - Reasoning tokens reduce input token counts to zero
        - Providers exclude reasoning tokens from TPM quotas
      answer: 1
      explanation: >-
        Even if a user sees a 20-word answer, 2,000 hidden reasoning tokens
        billed as output tokens dramatically raise cost per request.
    - question: >-
        Why should you inspect p95 and p99 cost per request in addition to mean
        cost?
      options:
        - p99 cost ignores output tokens
        - Mean cost is always zero
        - >-
          Runaway agent loops, huge retrieved contexts, or long tool outputs
          create heavy-tailed cost spikes that averages hide
        - Providers only bill based on p99
      answer: 2
      explanation: >-
        A small percentage of unbounded agent loops (e.g., 15 turns with growing
        history) can dominate your monthly bill while barely nudging the median.
    - question: How does prefix/prompt caching change cost-per-request accounting?
      options:
        - Prompt caching disables tracing
        - Prompt caching increases output token prices by 5x
        - Cached tokens are billed as reasoning tokens
        - >-
          Cached input tokens are billed at a discounted rate, so cost tracking
          must distinguish cached vs. uncached input tokens from provider usage
          metadata
      answer: 3
      explanation: >-
        Calculating cost with a flat input rate ignores cache savings. Reading
        exact `cached_tokens` from provider usage fields keeps cost telemetry
        accurate.
scenario:
  prompt: >
    Your finance team is surprised that your AI support agent's monthly LLM bill
    is 3.2x higher than your back-of-the-envelope estimate (`avg_prompt_tokens *
    price`).


    Inspecting the system, each user question triggers: (1) query rewriting, (2)
    embedding + cross-encoder reranking, (3) an agent loop up to 8 turns with
    growing conversation history, and (4) an async LLM-as-a-judge eval on 100%
    of traffic.


    Explain where the hidden cost is coming from and how to instrument and
    reduce cost per request.
  hints:
    - >-
      Account for quadratic history growth across multi-turn agent loops,
      uncached prefixes, reranker/embedding/judge costs, and heavy-tail p95/p99
      loops.
    - >-
      Instrument trace-level cost attribution and apply caps, prompt caching,
      model routing, and judge sampling.
  answer: >
    - **Where the 3.2x gap comes from:**
      1. **Multi-turn context compounding:** An 8-turn agent loop re-sends the system prompt, tool schemas, and all prior tool outputs on every turn, multiplying input tokens quadratically.
      2. **Hidden pipeline steps:** Query rewriting, embeddings, rerankers, and **100% async LLM-as-a-judge** calls double or triple total spend per user task.
      3. **Heavy-tail outliers:** A few 8-turn loops or huge tool payloads skew total spend far above the median.

    **Instrumentation & optimization plan**

    1. **Trace-level cost attribution:** Log exact `input_tokens`,
    `cached_input_tokens`, `output_tokens`, `reasoning_tokens`, and external
    tool/reranker costs on every span, rolling them up to `trace.total_cost_usd`
    and tracking **mean, p50, and p95 cost per task**.

    2. **Cap & compact agent loops:** Set tighter `max_turns` / token budgets
    and summarize/truncate verbose tool outputs before appending to history.

    3. **Optimize prefix caching & routing:** Place static system instructions
    and tool schemas first for cache hits, route simple intents to smaller
    models, and sample async LLM judges (e.g., 10% instead of 100%).
---

## Beginner

**Cost per request** is the total financial cost required to fulfill a single user task end-to-end—summing every LLM call (input, cached input, output, and reasoning tokens), embedding, reranker, external tool API, and async evaluation attached to that request.

**Analogy:** Calculating a restaurant dish's cost by only looking at the price of the raw steak ignores the cooking oil, sides, delivery packaging, and kitchen waste. True unit economics counts every ingredient from order to table.

```mermaid
flowchart TD
  Req["User Request"] --> Embed["Embedding + Reranker Cost"]
  Req --> Loop["Agent Loop: Turn 1..N Tokens"]
  Req --> Tools["External Tool / Search APIs"]
  Req --> Eval["Async Judge Sample Cost"]
  Embed --> Total["Roll Up to Trace Cost per Task"]
  Loop --> Total
  Tools --> Total
  Eval --> Total
```

### When to track cost per request
- **Moving from prototype to production:** Before scaling traffic, you need to know unit cost per active user or resolved ticket so pricing and margins make sense.
- **Evaluating prompt, model, or RAG changes:** Every architecture change (adding a reranker, switching to a reasoning model, increasing `top_k`) shifts cost per task.

### When token estimates alone fail
- **Multi-turn agents and retries:** Re-sending growing context across 5–10 turns or retrying failed JSON outputs can quietly multiply cost by 4x–10x compared to a single-turn estimate.

## Intermediate

Accurate cost observability ties **provider usage metadata** to **trace-level rollups** so teams can optimize unit economics without hurting quality.

### Trade-offs and failure modes
- **Quadratic token growth in agent loops:** Each turn in a ReAct loop re-sends the system prompt, tool definitions, and all previous tool outputs. Without context compaction or tool-output truncation, turn 6 costs far more than turn 1.
- **Mean vs. tail cost (p95/p99):** Averages hide runaway loops and oversized document uploads. Tracking p95 cost per request exposes the 5% of traces driving a disproportionate share of your cloud bill.
- **Quality-cost Pareto frontier:** Blindly swapping to the cheapest model can *increase* total cost if it fails tool schemas more often and triggers extra retry/repair turns. Always evaluate **cost per *successful* task**.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Agent `max_turns` | `4–10` turns | Caps worst-case quadratic token blowup |
| Tool output truncation | `1,000–4,000` chars/tokens | Prevents giant API dumps from bloating subsequent turns |
| Prefix cache alignment | Static prefix first | Discounts repeated system/tool tokens across turns |
| Async eval sampling | `5%–20%` of prod traffic | Keeps monitoring cost a small fraction of serving cost |

### Common mistakes
- **Ignoring `cached_tokens` and `reasoning_tokens`:** Hardcoding `tokens * standard_rate` misreports actual spend on modern APIs that discount cached prefixes and bill hidden reasoning tokens as output.
- **Measuring cost per LLM call instead of cost per user task:** Splitting one task into 4 smaller calls looks cheaper per call while costing more overall.
