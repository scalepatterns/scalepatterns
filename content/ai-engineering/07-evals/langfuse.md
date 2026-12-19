---
slug: langfuse
number: 264
title: Langfuse
track: ai-evals
summary: >-
  Open-source LLM engineering platform for tracing, prompt management, and eval
  scoring.
prerequisites:
  - distributed-tracing
related:
  - opik
  - opentelemetry-for-llms
  - golden-datasets
  - cost-per-request
quiz:
  beginner:
    - question: What are the core capabilities of Langfuse?
      options:
        - GPU kernel compilation and CUDA memory allocation
        - Relational database migrations and S3 presigned uploads
        - >-
          LLM trace/span observability, versioned prompt management, datasets,
          and evaluation scoring
        - Browser CSS rendering and DOM diffing
      answer: 2
      explanation: >-
        Langfuse is an open-source LLM engineering platform that captures nested
        traces (retrieval, tool calls, LLM generations), manages versioned
        prompts, stores eval datasets, and records evaluation scores.
    - question: >-
        In Langfuse's data model, how are a multi-step agent request and its
        individual LLM or retrieval calls represented?
      options:
        - As CSS stylesheets
        - As unlinked plaintext lines in stdout
        - As separate Git commits per user message
        - >-
          As a parent Trace containing nested Spans (for retrieval/tools) and
          Generation observations (for LLM calls)
      answer: 3
      explanation: >-
        A Trace represents the full end-to-end execution, while Spans and
        Generations capture each step's inputs, outputs, latency, tokens, and
        cost in a tree hierarchy.
    - question: Why does Langfuse support linking prompt versions directly to traces?
      options:
        - >-
          So you can compare latency, cost, and user feedback across exact
          prompt versions in production
        - Because LLMs cannot run without a web UI
        - To encrypt TLS certificates
        - To replace Python type hints
      answer: 0
      explanation: >-
        Attaching the prompt name and version to each generation trace lets you
        slice production quality and cost metrics by prompt release.
  intermediate:
    - question: >-
        Why should Langfuse trace ingestion happen asynchronously in the
        background rather than blocking the API response?
      options:
        - Synchronous tracing is forbidden in Python
        - >-
          Asynchronous batching ensures observability network calls add zero
          latency to user-facing TTFT and never crash the request if the tracing
          server is temporarily slow
        - Async ingestion automatically doubles LLM temperature
        - Batching removes the need for API keys
      answer: 1
      explanation: >-
        Langfuse SDKs buffer events in memory and flush them asynchronously in
        background threads/tasks so tracing overhead stays minimal and
        resilient.
    - question: >-
        How do you avoid PII leakage when sending production traces to Langfuse
        (or any observability platform)?
      options:
        - Disable authentication on the Langfuse UI
        - Log raw credit card numbers in trace metadata for easier search
        - >-
          Mask/redact sensitive fields before SDK emission (or use self-hosted
          deployment within your VPC with strict retention policies)
        - Store API keys inside prompt templates
      answer: 2
      explanation: >-
        Applying PII redaction/masking hooks before trace export—and
        self-hosting Langfuse inside your own infrastructure when
        required—prevents sensitive data from leaving compliance boundaries.
    - question: >-
        How can teams turn production failures captured in Langfuse into
        regression tests?
      options:
        - Disable scoring on failed traces
        - Delete all traces older than 1 minute
        - >-
          Re-run production traffic directly against the database without
          datasets
        - >-
          Filter low-scoring or thumbs-down traces, redact/curate them, and add
          them directly to a Langfuse Dataset for CI/offline eval runs
      answer: 3
      explanation: >-
        Promoting real failed traces into versioned datasets closes the
        observability-to-evaluation loop so production bugs become permanent
        regression checks.
scenario:
  prompt: >
    Your RAG + tool-calling agent runs in production on FastAPI, but when users
    report wrong answers, engineers have no visibility into which retrieved
    chunks, tool outputs, or prompt versions produced the bad response. Also,
    prompt edits currently require full code redeploys.


    Design an observability and prompt-evaluation workflow using Langfuse that
    gives full trace visibility without adding latency to user responses.
  hints:
    - >-
      Use nested traces (parent Trace -> retrieval Span -> tool Span -> LLM
      Generation) with async background flushing and PII masking.
    - >-
      Link versioned prompts and attach both user-feedback scores and async
      LLM-judge scores to trace IDs.
  answer: >
    1. **Instrument nested traces:** Wrap each FastAPI request in a Langfuse
    Trace (`user_id`, `session_id`, `tags`), logging child Spans for vector
    retrieval and tool calls and Generation observations for LLM calls
    (recording model, tokens, and cost).

    2. **Keep tracing non-blocking & safe:** Rely on async background batching
    and configure a masking callback to strip PII (emails, tokens, SSNs) before
    events leave the service; call `flush()` on graceful shutdown.

    3. **Decouple & version prompts:** Store system prompts in Langfuse Prompt
    Management with `production` / `staging` labels and client-side caching,
    linking the fetched prompt version to each Generation trace.

    4. **Close the eval loop:** Attach user thumbs-up/down scores via
    `trace_id`, run async LLM-as-a-judge evaluators on sampled traces, and
    promote low-scoring traces into a versioned Langfuse Dataset for CI
    regression runs.
---

## Beginner

**Langfuse** is an open-source LLM engineering platform (available self-hosted or cloud) for **tracing**, **prompt management**, **datasets**, and **evaluation scoring**. It helps teams inspect what happened inside multi-step AI workflows and measure quality over time.

**Analogy:** If an AI application is an airplane, Langfuse is the flight data recorder ("black box") combined with the maintenance log—recording every sensor reading, control input, and fuel burn per flight so engineers can diagnose issues after landing.

```mermaid
flowchart TD
  App["FastAPI AI App"] --> Trace["Langfuse Trace (request_id, session_id)"]
  Trace --> Ret["Span: Vector Retrieval"]
  Trace --> Tool["Span: External Tool Call"]
  Trace --> Gen["Generation: LLM Call + Prompt Version"]
  Gen --> Async["Async Background Flush"]
  Async --> UI["Langfuse: Scores, Cost & Datasets"]
```

### When to use Langfuse
- **Multi-step RAG and agent debugging:** When a single user query triggers query rewriting, vector search, reranking, tool calls, and final generation, nested traces show exactly which step failed.
- **Closing the feedback-to-eval loop:** Collecting user feedback scores and promoting failed production traces into regression datasets.

### When simpler logging is enough
- **Tiny prototypes:** A single local script with one prompt call may only need structured JSON logs until you move toward multi-step workflows or team collaboration.

## Intermediate

Using Langfuse effectively in production requires attention to **async overhead**, **PII hygiene**, **sampling**, and **score attribution**.

### Trade-offs and failure modes
- **Trace verbosity vs. storage/noise:** Logging massive raw PDFs inside every retrieval span inflates payload sizes and slows UI queries. Store chunk IDs, scores, and compact excerpts—or redact sensitive fields—while keeping full inputs only where needed for debugging.
- **Sync flushing vs. async batching:** Blocking an HTTP response to wait for trace ingestion adds tail latency and couples app availability to observability uptime. Always use async background flushing, with `flush()` reserved for serverless/short-lived worker shutdowns.
- **Prompt caching vs. dynamic prompt fetches:** Fetching prompts from an external API on every request adds latency and a failure point. Use local in-memory TTL caching with a fallback default prompt in code.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Trace sample rate | `100%` (low vol) / `5%–20%` (high vol) | Controls ingestion cost at scale |
| Prompt cache TTL | `60–300` seconds | Prevents per-request network calls for prompt templates |
| PII masking hook | Enabled on all prod traces | Redacts emails, keys, and tokens before export |
| Async judge sample | `5%–25%` of prod traces | Balances continuous quality monitoring against judge cost |

### Common mistakes
- **Forgetting `trace_id` propagation:** If user thumbs-up/down endpoints do not receive the `trace_id`, you cannot link user feedback back to the exact retrieval chunks and prompt version.
- **Calling `flush()` on every FastAPI request:** Blocks the event loop or worker thread unnecessarily; only flush on shutdown or in short-lived serverless functions.

## Worked Example

Here is a clean Python pattern showing nested tracing, prompt version linking, and attaching an evaluation score to a `trace_id`:

```python
from langfuse import Langfuse

langfuse = Langfuse()  # Reads LANGFUSE_PUBLIC_KEY, LANGFUSE_SECRET_KEY, LANGFUSE_HOST

def handle_rag_query(user_id: str, query: str, retriever, llm) -> dict:
    # 1. Start parent trace for the request
    trace = langfuse.trace(name="rag-qa", user_id=user_id, input={"query": query})

    # 2. Record retrieval span
    ret_span = trace.span(name="vector-retrieval", input={"query": query, "top_k": 4})
    chunks = retriever.search(query, top_k=4)
    ret_span.end(output={"chunk_ids": [c.id for c in chunks]})

    # 3. Fetch cached versioned prompt and record LLM generation
    prompt = langfuse.get_prompt("support-rag", label="production")
    compiled = prompt.compile(context="\n".join(c.text for c in chunks), query=query)

    gen = trace.generation(
        name="answer-generation",
        model="gpt-4o-mini",
        prompt=prompt,
        input=compiled,
    )
    resp = llm.generate(compiled)
    gen.end(
        output=resp.text,
        usage={"input": resp.input_tokens, "output": resp.output_tokens},
    )

    trace.update(output={"answer": resp.text})
    return {"answer": resp.text, "trace_id": trace.id}

def record_user_feedback(trace_id: str, thumbs_up: bool) -> None:
    langfuse.score(
        trace_id=trace_id,
        name="user_thumbs",
        value=1.0 if thumbs_up else 0.0,
    )
```

Returning `trace_id` to the client lets your `/feedback` endpoint attach user ratings directly to the exact trace, retrieval chunks, and prompt version that produced the answer.
