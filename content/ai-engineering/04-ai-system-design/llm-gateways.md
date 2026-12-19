---
slug: llm-gateways
number: 183
title: LLM Gateways
track: ai-system-design
summary: >-
  Centralized proxy for unified provider APIs, key management, routing, retries,
  and spend tracking.
prerequisites:
  - api-gateways
  - reverse-proxies
related:
  - model-routing
  - model-fallbacks
  - provider-rate-limits
quiz:
  beginner:
    - question: >-
        What is the primary role of an LLM gateway in an organization's AI
        architecture?
      options:
        - >-
          A centralized proxy sitting between applications and LLM providers to
          unify APIs, manage keys, enforce budgets, and route/fallback traffic
        - A replacement for vector databases in RAG pipelines
        - A browser extension that translates HTML into Python
        - A GPU driver for training foundation models
      answer: 0
      explanation: >-
        An LLM gateway acts like an AI-aware API gateway, normalizing different
        provider schemas while centralizing auth, rate limits, fallbacks,
        caching, and token-cost observability.
    - question: >-
        Why is storing upstream LLM provider API keys inside the gateway better
        than distributing them to every microservice?
      options:
        - It eliminates the need for TLS encryption
        - >-
          It centralizes key rotation, limits blast radius, and lets services
          authenticate with scoped internal virtual keys
        - It makes prompts 10x shorter automatically
        - It forces all providers to use the same model weights
      answer: 1
      explanation: >-
        Virtual keys issued by the gateway let teams rotate upstream provider
        secrets in one place, revoke compromised app keys instantly, and
        attribute spend per service or team.
    - question: >-
        Which AI-specific metric does an LLM gateway track that a traditional
        HTTP reverse proxy does not?
      options:
        - Disk sector fragmentation
        - CSS grid layout time
        - >-
          Input/output token counts, cached tokens, TTFT, and estimated USD
          spend per request
        - CPU fan RPM
      answer: 2
      explanation: >-
        Standard HTTP proxies only see bytes and status codes; an LLM gateway
        understands streaming token chunks, usage metadata, and model pricing
        tables.
  intermediate:
    - question: >-
        What is the main operational risk of routing all AI traffic through a
        single centralized LLM gateway?
      options:
        - Token prices double automatically
        - Providers ban requests that pass through a proxy
        - JSON payloads cannot cross a reverse proxy
        - >-
          The gateway itself becomes a single point of failure and a latency
          bottleneck if not deployed with high availability and low-overhead
          streaming
      answer: 3
      explanation: >-
        Every LLM call flows through the gateway, so it must be stateless,
        horizontally scaled across availability zones, and engineered to stream
        SSE chunks without buffering or heavy blocking I/O.
    - question: >-
        Why can schema translation inside an LLM gateway cause subtle bugs
        during cross-provider fallbacks?
      options:
        - >-
          Providers differ in tool-calling formats, system-role placement,
          reasoning parameters, and streaming chunk structures
        - Gateways always strip the system prompt before forwarding
        - HTTP headers cannot carry UTF-8 characters
        - TLS handshakes fail when translating JSON
      answer: 0
      explanation: >-
        While basic chat completions translate cleanly, advanced features like
        parallel tool calls, structured JSON schemas, and prompt-cache markers
        have provider-specific semantics that can silently degrade if mapped
        naively.
    - question: >-
        How does an LLM gateway enforce a monthly spend cap for an internal
        team?
      options:
        - By shutting down the team's Kubernetes cluster
        - >-
          By issuing a virtual key tied to a budget counter that increments on
          each response's token usage and rejects calls with 429/402 once
          exhausted
        - By truncating every model response to 1 token
        - By deleting the team's Git repository
      answer: 1
      explanation: >-
        The gateway tracks real-time token spend per virtual key in a fast store
        (e.g., Redis) and enforces soft alerts or hard blocks when budgets are
        reached.
scenario:
  prompt: |
    Your company has 6 product teams calling 3 different LLM providers directly
    from their own microservices. Currently:
    - Provider API keys are copied into 14 different `.env` and secret files.
    - Nobody knows which feature caused last month's $18,000 token spike.
    - When Provider A throttles with 429s, each team's custom retry code
      behaves differently (some have no backoff at all).
    Design an LLM gateway architecture to solve these problems without adding
    noticeable TTFT or creating a single point of failure.
  hints:
    - >-
      Address virtual keys, unified OpenAI-compatible schema, centralized
      fallback/rate-limiting, and streaming-safe HA deployment.
  answer: >
    1. **Centralize secrets with virtual keys:** Store real provider API keys
    only in the gateway's secret manager. Issue each of the 6 teams/services a
    scoped virtual key with per-key RPM/TPM limits and monthly USD budget caps.

    2. **Unified API + centralized resilience:** Expose one OpenAI-compatible
    `/v1/chat/completions` endpoint. Configure consistent timeouts, circuit
    breakers, and ordered fallback chains (same-model multi-region first, then
    validated cross-provider backup) in one place.

    3. **Cost & TTFT observability:** Parse usage chunks from every response
    (and stream) to emit metrics tagged by `team`, `feature`, `model`,
    `ttft_ms`, and `cost_usd` to Prometheus/OpenTelemetry.

    4. **Keep the gateway fast and HA:** Deploy stateless gateway replicas
    across multiple AZs behind an ALB, use async non-blocking HTTP clients with
    `proxy_buffering off` for SSE streaming, and keep Redis budget checks
    asynchronous/pipelined so gateway overhead stays under ~10–15 ms.
---

## Beginner

An **LLM gateway** is a centralized proxy layer that sits between your applications and one or more LLM providers (cloud APIs or self-hosted vLLM endpoints). It gives every service one consistent API while handling authentication, routing, fallbacks, rate limiting, caching, and cost tracking in one place.

**Analogy:** Instead of every employee in a company carrying the corporate credit card and negotiating directly with different airlines, everyone books through one travel desk. The desk enforces budgets, switches airlines when a flight is canceled, and produces one clean expense report.

```mermaid
flowchart LR
  App1["Support App"] --> GW["LLM Gateway (virtual keys, budgets, routing)"]
  App2["Coding Copilot"] --> GW
  GW --> P1["Provider A (Primary)"]
  GW --> P2["Provider B (Fallback)"]
  GW --> VLLM["Self-hosted vLLM"]
  GW --> Obs["Metrics + Cost Ledger"]
```

### When to use an LLM gateway
- **Multiple teams, models, or providers:** When you want one SDK/API contract, centralized key rotation, and per-team spend attribution.
- **Production reliability:** When you need unified circuit breakers, model fallbacks, and rate-limit management without duplicating logic in every service.

### When not to use one
- **Single small prototype:** Calling one provider SDK directly is simpler while validating product-market fit.

## Intermediate

An LLM gateway sits on the **hot path of every inference call**, meaning its latency, streaming fidelity, and availability directly govern your entire AI platform.

### Trade-offs and failure modes
- **Single point of failure (SPOF):** If the gateway goes down or its Redis store stalls, *all* AI features fail at once. Mitigate with multi-AZ stateless replicas, fail-open options for non-critical telemetry, and direct emergency bypasses if needed.
- **Streaming overhead:** Logging or inspecting every SSE chunk synchronously (or running heavy regex PII redaction per chunk) can add jitter to TPOT and spike gateway CPU.
- **Lowest-common-denominator API trap:** Normalizing every provider into one schema works well for plain text, but provider-specific features (prompt caching hints, reasoning effort, native structured outputs) require explicit passthroughs.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Gateway overhead budget | `< 10–20 ms` | Keeps proxy latency invisible relative to model TTFT |
| Per-virtual-key budget | Team/app-specific USD/day | Stops runaway loops from draining company quota |
| Health-check interval | `5–15 s` | Detects degraded upstream regions quickly |
| Telemetry flush mode | Async batched (`1–5 s`) | Prevents logging/DB writes from blocking token streams |

### Common mistakes
- **Buffering full streams in the gateway to count tokens:** Read the final `usage` SSE event (or count tokens asynchronously) instead of holding back chunks from the user.
- **Sharing one global rate limit across all virtual keys without priority:** Always reserve quota or priority lanes for interactive user traffic over background jobs.
- **Putting complex business logic in the gateway:** Keep RAG, prompt assembly, and agent loops in application services; keep the gateway focused on transport, routing, keys, and telemetry.

## Worked Example

Below is a declarative gateway configuration (similar to LiteLLM / Envoy AI gateway configs) showing virtual-key budgets, ordered fallbacks, and latency-aware routing:

```yaml
model_list:
  - model_name: chat-default
    litellm_params:
      model: provider-a/model-pro-us-east
      api_key: os.environ/PROVIDER_A_KEY
      rpm: 1000
      tpm: 500000
      timeout: 5.0
  - model_name: chat-default
    litellm_params:
      model: provider-a/model-pro-eu-west
      api_key: os.environ/PROVIDER_A_EU_KEY
      rpm: 800
      tpm: 400000
      timeout: 5.0
  - model_name: chat-backup
    litellm_params:
      model: provider-b/model-compatible
      api_key: os.environ/PROVIDER_B_KEY
      timeout: 8.0

router_settings:
  routing_strategy: latency-based-routing
  num_retries: 1
  allowed_fails: 3
  cooldown_time: 60          # Circuit-breaker cooldown in seconds
  fallbacks:
    - chat-default: [chat-backup]

virtual_keys:
  support-bot:
    max_budget_usd: 500
    budget_duration: "30d"
    rpm_limit: 300
```

Notice how the application simply calls `model="chat-default"` with its `support-bot` virtual key: the gateway handles multi-region load balancing, 60-second circuit-breaker cooldowns, cross-provider fallback, and monthly spend enforcement.
