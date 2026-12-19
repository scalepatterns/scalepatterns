---
slug: context-windows
number: 129
title: Context Windows
track: ai-llms
summary: >-
  Maximum token capacity a model can process at once, balancing recall, latency,
  and cost.
prerequisites:
  - tokenization
related:
  - token-estimation
  - prompt-caching
  - token-pricing
quiz:
  beginner:
    - question: What does a model's context window represent?
      options:
        - >-
          The maximum total tokens (input plus output) the model can attend to
          in a single call
        - The maximum number of requests allowed per minute
        - The number of parameters stored in GPU VRAM
        - The maximum size of a JSON file on disk
      answer: 0
      explanation: >-
        A context window is the model's total working memory for one request,
        encompassing system instructions, conversation history, retrieved
        documents, tool schemas, and the generated output.
    - question: >-
        Why does stuffing an entire 100-page manual into a 128k context window
        often hurt answer quality?
      options:
        - 'Models refuse to read more than 1,000 tokens'
        - >-
          Relevant facts buried in the middle of long noisy prompts suffer lower
          recall ("lost in the middle")
        - Context windows automatically delete the system prompt
        - Larger prompts force temperature to 0
      answer: 1
      explanation: >-
        Empirical studies show LLM accuracy often degrades when relevant
        information is surrounded by large amounts of irrelevant text,
        especially in the middle of a long context.
    - question: >-
        What happens if `input_tokens + max_output_tokens` exceeds the model's
        context window?
      options:
        - The provider silently upgrades the model to a larger tier
        - The model compresses the prompt using gzip
        - >-
          The API rejects the request with a validation error or truncates the
          output
        - Latency drops by 50%
      answer: 2
      explanation: >-
        Providers enforce the context limit strictly on the sum of input and
        generated tokens, returning a 400 error if the prompt plus requested
        output exceeds the window.
  intermediate:
    - question: >-
        How does doubling the input prompt length typically affect prefill
        latency (TTFT) and input cost?
      options:
        - Both remain constant
        - Output token speed doubles
        - Cost drops by half due to bulk discounts
        - >-
          Input token cost doubles linearly, while attention prefill compute
          scales up to quadratically at very long lengths
      answer: 3
      explanation: >-
        Providers bill input tokens linearly, but self-attention's `O(N^2)`
        pairwise interactions make prefill compute and Time to First Token grow
        super-linearly as sequences become very long.
    - question: >-
        What is the difference between a model's advertised context length and
        its "effective context length"?
      options:
        - >-
          Effective context length is the range where the model maintains high
          retrieval and reasoning accuracy without degradation
        - >-
          Advertised length counts words while effective length counts
          characters
        - Effective context length excludes system prompts
        - There is no difference; accuracy is flat up to the maximum limit
      answer: 0
      explanation: >-
        A model may accept 128k tokens technically, yet its accuracy on
        multi-hop reasoning or needle-in-a-haystack tasks can drop noticeably
        well before the hard limit.
    - question: >-
        Which strategy best preserves important instructions when a multi-turn
        conversation approaches the context limit?
      options:
        - Dropping the system prompt first
        - >-
          Keeping the system prompt pinned, summarizing older turns, and
          trimming verbose tool outputs
        - Randomly deleting every second message
        - Switching to a higher temperature
      answer: 1
      explanation: >-
        Pinning system instructions while compacting or sliding older
        conversation turns and bulky tool payloads keeps working memory focused
        without losing core rules.
scenario:
  prompt: |
    Your RAG-powered legal assistant uses a model with a 128k-token context
    window. Initially, the team passed the top 50 retrieved document chunks
    (~60,000 tokens) into every request because "it fits in the window."

    Users now complain about 8-second Time to First Token (TTFT), high monthly
    API bills, and the model missing clauses that were clearly present in
    chunk #23.

    Diagnose all three symptoms and propose a concrete redesign.
  hints:
    - >-
      Connect 60k input tokens to prefill compute, linear token billing, and
      "lost in the middle" recall decay.
    - Consider retrieval precision (reranking) and strict token budgets.
  answer: |
    - **Diagnosis:**
      1. **8s TTFT:** Prefilling 60k tokens per request saturates compute with
         `O(N^2)` attention overhead before the first token can be decoded.
      2. **High cost:** Sending 60k input tokens on every query multiplies input
         spend by ~10x compared to sending 5–6k curated tokens.
      3. **Missed clause in chunk #23:** Flooding the prompt with 45+ loosely
         relevant chunks triggers "lost in the middle" degradation, distracting
         attention away from the key evidence.

    **Redesign**
    1. **Add a reranker and tighten `top_k`:** Retrieve 30–50 candidates via
       hybrid search, rerank with a cross-encoder, and pass only the top 5–8
       chunks (~4k–6k tokens).
    2. **Enforce a strict token budget:** Cap RAG context, conversation history,
       and output tokens explicitly rather than filling the entire 128k window.
    3. **Place high-signal chunks strategically:** Order the most relevant
       chunks cleanly with clear document IDs and structure so attention stays
       focused.
---

## Beginner

A **context window** is the maximum number of tokens an LLM can process in a single request, covering both the **input prompt** (system instructions, conversation history, retrieved documents, tool definitions) and the **generated output**. It acts as the model's short-term working memory—anything outside that window does not exist to the model during that call.

**Analogy:** Think of a context window like the surface area of a workbench. A bigger workbench lets you spread out more reference books at once, but if you pile 50 open binders on top of each other, it takes longer to find the right page and it is much easier to overlook a key detail buried in the middle.

```mermaid
flowchart LR
  Sys["System Prompt (1k)"] --> Sum["Total Context Window"]
  Tools["Tool Schemas (2k)"] --> Sum
  Hist["Chat History (6k)"] --> Sum
  RAG["Retrieved Docs (8k)"] --> Sum
  Out["Reserved Output (4k)"] --> Sum
  Sum --> Check{"Total <= Model Limit?"}
```

### When large context windows help
- **Whole-file or multi-document synthesis:** Analyzing a complete contract, codebase module, or transcript where splitting would break cross-references.
- **Rich few-shot examples:** Including several detailed input-output demonstrations alongside complex instructions.

### When smaller, focused contexts win
- **High-throughput Q&A and chat:** Keeping prompts lean (2k–8k tokens) cuts Time to First Token (TTFT), lowers API spend, and often improves accuracy by removing distracting noise.

## Intermediate

While frontier models advertise context windows from **32k to 1M+ tokens**, **capacity is not free**. Every token added to the prompt increases prefill compute, KV cache memory, input billing, and the risk of attention dilution.

### Trade-offs and failure modes
- **Lost in the middle:** Models reliably recall facts near the very beginning (system prompt) and very end (latest user turn) of a prompt, but accuracy often dips when key facts sit in the middle of tens of thousands of distracting tokens.
- **Prefill latency vs. context size:** Because self-attention compares every token to prior tokens, Time to First Token grows noticeably as prompts scale into tens of thousands of tokens.
- **Context rot in multi-turn agents:** Appending raw tool outputs (HTML pages, JSON blobs, stack traces) turn after turn rapidly fills the window with stale noise, degrading tool selection.

### Typical context budget allocation

| Component | Typical budget | Management strategy |
| --- | --- | --- |
| System prompt & tools | `500 – 4,000` tokens | Keep static at the prefix for prompt caching |
| Retrieved RAG context | `2,000 – 12,000` tokens | Rerank and pass only top-k relevant chunks |
| Conversation history | `2,000 – 16,000` tokens | Sliding window + periodic summarization |
| Output headroom (`max_tokens`) | `1,000 – 8,000` tokens | Reserve explicitly so inputs never crowd out answers |

### Common mistakes
- **Treating `context_window` as `max_input_tokens`:** Forgetting to reserve room for `max_output_tokens` (and any internal reasoning tokens) causes requests to fail or truncate mid-response.
- **Dumping raw documents instead of retrieving:** Passing everything into a 128k window costs more and often scores worse on accuracy than retrieving the top 5–10 relevant chunks.
- **Measuring context in words or bytes:** Always track budgets in actual tokens using the target model's tokenizer.
