---
slug: opentelemetry-for-llms
number: 277
title: OpenTelemetry for LLMs
track: ai-evals
summary: >-
  Using GenAI semantic conventions on spans to trace prompts, tokens, and tool
  calls.
prerequisites:
  - distributed-tracing
related:
  - langfuse
  - opik
  - cost-per-request
quiz:
  beginner:
    - question: >-
        Why use OpenTelemetry (OTel) for LLM observability instead of only
        ad-hoc print logs?
      options:
        - >-
          OTel correlates LLM calls, RAG retrieval, and tool executions into one
          vendor-neutral distributed trace
        - OTel automatically makes LLMs generate 10x faster
        - OTel replaces the need for Python exception handling
        - OTel compresses vector embeddings into PNG images
      answer: 0
      explanation: >-
        OpenTelemetry links HTTP ingress, vector DB queries, LLM completions,
        and tool calls under a shared trace ID, and exports to any
        OTel-compatible backend (Langfuse, Jaeger, Datadog, Grafana, etc.)
        without vendor lock-in.
    - question: >-
        What is the purpose of OpenTelemetry GenAI semantic conventions
        (`gen_ai.*`)?
      options:
        - To encrypt model weights on disk
        - >-
          To standardize attribute names like `gen_ai.request.model` and
          `gen_ai.usage.input_tokens` across libraries and backends
        - To replace JSON with XML
        - To disable retries in HTTP clients
      answer: 1
      explanation: >-
        Standardizing attribute names (`gen_ai.system`, `gen_ai.request.model`,
        `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`) lets
        dashboards, cost calculators, and eval tools work uniformly across
        providers and frameworks.
    - question: >-
        Why should raw prompt and completion text often be opt-in or redacted in
        OTel spans?
      options:
        - Logging prompts breaks TCP connections
        - OTel spans cannot store strings longer than 5 characters
        - >-
          Prompts and responses may contain PII, secrets, or proprietary data
          and can bloat trace storage
        - Token counts cannot be recorded if prompts are omitted
      answer: 2
      explanation: >-
        Capturing token counts, latency, and model metadata is low-risk and
        compact, whereas logging full prompt/completion bodies requires PII
        redaction, access controls, and sampling to manage privacy and cost.
  intermediate:
    - question: >-
        In an agentic RAG request, how should spans be structured to diagnose
        latency and cost accurately?
      options:
        - Put the entire request into a single flat log line
        - Only trace failed requests and drop all successful timings
        - Create a new unrelated trace ID for every tool call
        - >-
          Use a parent request/agent span with child spans for retrieval, each
          LLM call (`gen_ai.operation.name=chat`), and each tool execution
          (`execute_tool`)
      answer: 3
      explanation: >-
        A hierarchical span tree (parent agent turn -> child retrieval span, LLM
        generation spans, tool execution spans) reveals whether latency came
        from slow vector search, TTFT, or repeated tool retries.
    - question: >-
        Which GenAI semantic convention attributes are essential on an LLM span
        to compute accurate per-request cost and detect silent model switches?
      options:
        - >-
          `gen_ai.system`, `gen_ai.request.model`, `gen_ai.response.model`,
          `gen_ai.usage.input_tokens`, and `gen_ai.usage.output_tokens`
        - '`http.user_agent` and `net.peer.port` only'
        - '`db.statement` and `os.type`'
        - '`css.selector` and `dom.ready_ms`'
      answer: 0
      explanation: >-
        Recording both requested and resolved response models alongside input
        and output token counts enables exact cost attribution and reveals if a
        fallback or alias resolved to a different model.
    - question: >-
        How do OpenTelemetry traces connect production observability to offline
        evaluations?
      options:
        - By deleting traces after 10 seconds
        - >-
          By attaching trace/span IDs to eval scores and exporting failing
          production traces into golden datasets
        - By running unit tests inside the OTel Collector
        - By disabling span sampling
      answer: 1
      explanation: >-
        When traces carry `trace_id`, `prompt_version`, and eval score links,
        engineers can filter low-scoring production runs and curate them
        directly into regression datasets.
scenario:
  prompt: |
    Your AI platform runs a FastAPI backend calling an internal vector store,
    two different LLM providers, and three external REST tools. Latency spikes
    to 14 seconds intermittently, and finance asks why token spend jumped 40%
    this week.

    Currently, you only have plain text logs per service with no shared IDs
    and no standardized token fields.

    Outline how you would instrument this pipeline using OpenTelemetry and
    GenAI semantic conventions.
  hints:
    - >-
      Propagate a single trace context across FastAPI, retrieval, LLM calls, and
      tools.
    - >-
      Use standard `gen_ai.*` attributes and handle prompt/completion privacy
      safely.
  answer: >
    1. **Create a unified trace hierarchy:** Start a root span in FastAPI,
    propagate W3C `traceparent` across async tasks/services, and create child
    spans for `retrieve_context`, each LLM invocation, and each `execute_tool`
    call.

    2. **Attach standard `gen_ai.*` attributes on LLM spans:** Record
    `gen_ai.system`, `gen_ai.operation.name` (`chat` / `embeddings`),
    `gen_ai.request.model`, `gen_ai.response.model`,
    `gen_ai.request.temperature`, `gen_ai.usage.input_tokens`,
    `gen_ai.usage.output_tokens`, and `gen_ai.response.finish_reasons`.

    3. **Add app-specific context and privacy controls:** Attach
    `prompt.version` and `tenant.id`, and keep full prompt/completion bodies
    opt-in with PII redaction before exporting to your OTel Collector.

    4. **Query by span attributes:** Group token spend by
    `gen_ai.response.model` and `prompt.version`, and inspect waterfall charts
    to see whether the 14s spikes come from retrieval, LLM TTFT, or tool
    retries.
---

## Beginner

**OpenTelemetry for LLMs** applies the vendor-neutral OpenTelemetry (OTel) tracing standard—along with its **GenAI semantic conventions** (`gen_ai.*`)—to AI applications. Instead of scattering custom log formats across scripts, every retrieval step, LLM call, and tool execution is recorded as a structured span in one connected trace.

**Analogy:** Shipping packages without tracking numbers leaves you guessing where a delay happened. Standardizing on OpenTelemetry is like putting one unified barcode on the package so the warehouse, airline, and delivery truck all log scans in the exact same format.

```mermaid
flowchart TD
  Root["Parent Span: POST /chat"] --> Ret["Child Span: vector_search (45ms)"]
  Root --> LLM1["Child Span: gen_ai.chat (620ms, 1200 in / 85 out)"]
  Root --> Tool["Child Span: execute_tool get_order (190ms)"]
  Root --> LLM2["Child Span: gen_ai.chat (510ms, 1450 in / 140 out)"]
  LLM1 -.-> Export["OTel Collector -> Langfuse / Opik / Grafana"]
```

### When to adopt OpenTelemetry for LLMs
- **Multi-step RAG or agent pipelines:** When a single user request triggers embeddings, vector search, multiple LLM calls, and external tools.
- **Avoiding observability lock-in:** OTel lets you send the same instrumentation to Langfuse, Opik, Datadog, Grafana Tempo, or Jaeger.

### When lightweight logging is enough
- **Quick local prototypes:** A single-script experiment does not need a full OTel Collector setup until it moves toward shared staging or production.

## Intermediate

OpenTelemetry's **GenAI semantic conventions** define standard span names and attribute keys so any OTel-compatible backend can automatically parse model usage, latency, and errors. Instrumenting cleanly requires balancing **trace richness**, **privacy**, and **cardinality/storage cost**.

### Trade-offs and failure modes
- **Privacy vs. debuggability:** Recording `gen_ai.usage.input_tokens` and `gen_ai.request.model` is safe and tiny, whereas logging full prompt/completion payloads can leak PII or API keys. Keep content capture opt-in and scrub PII at the SDK or OTel Collector layer.
- **High-cardinality attributes:** Never put raw user prompts, timestamps, or unbounded UUIDs into *metric* labels (only on *trace spans*), or your metrics backend will blow up memory.
- **Async context loss in Python:** Using `asyncio.create_task` or thread pools without propagating OTel `context` breaks parent-child span links, turning one trace into disconnected fragments.
- **Streaming TTFT blind spots:** Recording only total span duration hides Time to First Token (TTFT); emit a span event (e.g., `first_token`) when the first stream chunk arrives.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Head/tail trace sampling | `10%–100%` (keep `100%` of errors) | Controls storage cost at high QPS |
| Content capture | `Off` or `Redacted opt-in` | Protects PII and reduces span payload size |
| Export batch delay | `1–5 seconds` | Avoids blocking request latency on telemetry I/O |
| Span attribute limits | `<= 4 KB` per attribute | Prevents collector drops on huge RAG contexts |

### Common mistakes
- **Logging only `request.model` without `response.model`:** If a gateway falls back to another model, you will miscalculate cost and misdiagnose quality drops.
- **Forgetting `prompt_version`:** Without a prompt version attribute on the span, you cannot tell which prompt deployment caused a token or latency spike.

## Worked Example

Here is a minimal Python example using the OpenTelemetry SDK with standard `gen_ai.*` span attributes for an LLM call:

```python
from opentelemetry import trace

tracer = trace.get_tracer("ai.assistant")

def call_llm_traced(client, model: str, messages: list[dict], prompt_version: str):
    with tracer.start_as_current_span(f"chat {model}") as span:
        span.set_attribute("gen_ai.system", "openai")
        span.set_attribute("gen_ai.operation.name", "chat")
        span.set_attribute("gen_ai.request.model", model)
        span.set_attribute("gen_ai.request.temperature", 0.2)
        span.set_attribute("app.prompt.version", prompt_version)

        resp = client.chat.completions.create(
            model=model,
            messages=messages,
            temperature=0.2,
        )

        # Record resolved model, token usage, and finish reason
        span.set_attribute("gen_ai.response.model", resp.model)
        span.set_attribute("gen_ai.usage.input_tokens", resp.usage.prompt_tokens)
        span.set_attribute("gen_ai.usage.output_tokens", resp.usage.completion_tokens)
        span.set_attribute(
            "gen_ai.response.finish_reasons",
            [c.finish_reason for c in resp.choices],
        )
        return resp
```

Every call now exports standardized token, model, and finish-reason metadata that any OTel-compatible LLM observability tool can aggregate into cost, latency, and error dashboards.
