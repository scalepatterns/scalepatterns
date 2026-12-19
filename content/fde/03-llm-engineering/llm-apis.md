---
slug: llm-apis
number: 356
title: LLM APIs
track: fde-llm-engineering
summary: >-
  Integrating commercial and open-weight LLM APIs with streaming, timeouts,
  rate-limit backoff, token accounting, and provider abstraction.
verifiedAt: "2026-12-04"
sources:
  - title: OpenAI API Documentation — Chat & Responses
    org: OpenAI
    url: https://platform.openai.com/docs/guides/text
    type: official-doc
    verifiedAt: "2026-12-04"
  - title: Anthropic Messages API Overview
    org: Anthropic
    url: https://docs.anthropic.com/en/api/messages
    type: official-doc
    verifiedAt: "2026-12-04"
prerequisites:
  - rest-apis
  - async-programming-python
related:
  - prompt-engineering
  - structured-outputs
  - provider-rate-limits
quiz:
  beginner:
    - question: Why do production LLM applications enable streaming (SSE) for user-facing chat responses?
      options:
        - Streaming eliminates all token costs
        - Streaming lowers perceived latency by sending tokens as they are generated instead of waiting for the full completion
        - Streaming bypasses provider rate limits
        - Streaming guarantees zero hallucinations
      answer: 1
      explanation: >-
        Streaming improves Time to First Token (TTFT) so users see progress in
        hundreds of milliseconds rather than staring at a spinner for 10+ seconds.
    - question: Which HTTP status code indicates an LLM provider is throttling your requests?
      options:
        - 200 OK
        - 401 Unauthorized
        - 429 Too Many Requests
        - 404 Not Found
      answer: 2
      explanation: >-
        429 Too Many Requests signals RPM/TPM quota exhaustion; clients should
        respect Retry-After headers and apply exponential backoff with jitter.
    - question: Why should you always set explicit request timeouts on LLM API calls?
      options:
        - To prevent hung upstream sockets from exhausting worker threads and connection pools
        - To make prompts shorter automatically
        - To disable TLS verification
        - To force deterministic outputs
      answer: 0
      explanation: >-
        Without timeouts, stalled model provider connections tie up async workers
        and cause cascading service timeouts.
  intermediate:
    - question: How should an FDE wrap LLM SDK calls to avoid vendor lock-in across customer deployments?
      options:
        - Hardcode provider-specific response parsing in every route handler
        - Define a thin internal gateway or Protocol interface that normalizes messages, usage metadata, and errors
        - Disable structured outputs across all providers
        - Store API keys inside client-side JavaScript
      answer: 1
      explanation: >-
        An internal adapter/gateway lets you swap models (e.g., cloud API to
        VPC-hosted Bedrock/Vertex/vLLM) without rewriting business logic.
    - question: What two dimensions are typically rate-limited by LLM APIs?
      options:
        - CPU cores and disk IOPS
        - Requests Per Minute (RPM) and Tokens Per Minute (TPM)
        - SQL rows and HTTP headers
        - DNS lookups and TLS handshakes
      answer: 1
      explanation: >-
        Providers enforce both request-count (RPM) and token-throughput (TPM)
        quotas, so large prompts can trigger 429s even at low request rates.
    - question: Why should you log `usage.input_tokens`, `usage.output_tokens`, and `model` on every LLM call?
      options:
        - It is required for HTML rendering
        - It enables per-tenant cost attribution, token-budget enforcement, and latency/cost regression tracking
        - It automatically fine-tunes the model
        - It doubles API throughput
      answer: 1
      explanation: >-
        Capturing token usage per request is essential for unit economics,
        detecting prompt bloat, and enforcing customer spend caps.
scenario:
  prompt: >-
    During a customer pilot, batch document summarization jobs spike at 9 AM,
    triggering 429 errors from the LLM provider and causing interactive user chat
    requests to fail as well.
  hints:
    - Separate interactive traffic from background batch traffic.
    - Consider retries with backoff/jitter, provider rate limits, and priority queues.
  answer: >-
    Route batch jobs through a separate queue with concurrency limits and
    exponential backoff + jitter (honoring Retry-After), reserve a dedicated
    TPM/RPM budget or fallback model for interactive user traffic, and log
    per-workflow token usage.
---

## Beginner

Modern LLM applications consume models over HTTPS APIs rather than hosting weights directly. For a Forward Deployed Engineer, integrating an LLM API reliably means treating it like any critical external dependency—with timeouts, retries, streaming, and cost tracking.

### Anatomy of an LLM API Call

- **Messages Array**: Structured turns (`system` instructions, `user` input, `assistant` prior turns, and `tool` results).
- **Model & Parameters**: `model` identifier, `max_tokens` cap (to bound cost and latency), and `temperature` (lower for extraction/classification, higher for creative drafting).
- **Streaming (SSE)**: Server-Sent Events deliver incremental token deltas so users see the first words quickly (low TTFT) instead of waiting for the entire generation to finish.
- **Usage Metadata**: Every response reports input and output token counts for billing, latency attribution, and observability.

## Intermediate

### Production Integration Patterns

1. **Timeouts & Retries**: Set separate connect and read timeouts. Retry only transient failures (`429`, `500`, `502`, `503`, `504`) with exponential backoff and full jitter; never retry `400` bad-request errors. When a provider returns a `Retry-After` header, honor it before re-queuing.
2. **Traffic Isolation**: Never let background batch jobs share the same unthrottled concurrency pool as interactive user chat—otherwise batch spikes will exhaust TPM quotas and starve live users. Use separate API keys or token-bucket rate limiters per workload tier.
3. **Provider Abstraction**: Wrap SDKs behind a small internal `LLMClient` interface so a customer requiring AWS Bedrock, Azure OpenAI, or self-hosted vLLM can switch via config without rewriting route handlers or prompt logic.
4. **Prompt Caching & Token Caps**: Place static system instructions and few-shot examples at the front of the prompt to maximize provider prefix/prompt caching, and cap `max_tokens` to prevent runaway generation and unexpected cost spikes.
5. **Fallback Routing**: Define secondary model routes (for example, falling back to a faster or regional model) when primary endpoints hit sustained `5xx` or quota exhaustion.

## Worked Example

```python
import asyncio
import random
from dataclasses import dataclass


@dataclass(frozen=True)
class LLMResponse:
    text: str
    input_tokens: int
    output_tokens: int


class TransientLLMError(Exception):
    def __init__(self, status_code: int, retry_after: float | None = None) -> None:
        super().__init__(f"Transient LLM error: {status_code}")
        self.status_code = status_code
        self.retry_after = retry_after


async def call_with_backoff(
    fn,
    *,
    max_attempts: int = 4,
    base_delay: float = 0.5,
) -> LLMResponse:
    for attempt in range(1, max_attempts + 1):
        try:
            return await asyncio.wait_for(fn(), timeout=30.0)
        except TransientLLMError as err:
            if attempt == max_attempts:
                raise
            jitter = random.uniform(0, base_delay * (2 ** (attempt - 1)))
            delay = err.retry_after if err.retry_after is not None else jitter
            await asyncio.sleep(delay)
    raise RuntimeError("Unreachable")
```
