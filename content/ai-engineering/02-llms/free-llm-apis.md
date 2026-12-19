---
slug: free-llm-apis
number: 147
title: Free LLM APIs
track: ai-llms
summary: >-
  Using free-tier and local inference endpoints for prototyping while accounting
  for rate and privacy limits.
prerequisites:
  - model-selection
  - open-vs-closed-models
related:
  - provider-rate-limits
  - data-privacy
  - model-fallbacks
quiz:
  beginner:
    - question: What is the best use case for free-tier hosted LLM APIs?
      options:
        - >-
          Prototyping, learning, local development, and low-volume personal
          projects
        - High-traffic production billing systems with strict SLAs
        - Processing regulated patient health records without a privacy contract
        - 'Running 10,000 concurrent load-test requests per minute'
      answer: 0
      explanation: >-
        Free-tier APIs let you experiment and validate ideas at zero dollar
        cost, but their strict rate limits and lack of uptime SLAs make them
        unsuitable for production workloads.
    - question: What privacy catch often applies to free-tier hosted LLM endpoints?
      options:
        - They delete all responses before returning them
        - >-
          Providers may log prompts and outputs for abuse monitoring or model
          training unless explicitly opted out
        - Free tiers automatically encrypt prompts with your local SSH key
        - Free tiers only accept synthetic gibberish text
      answer: 1
      explanation: >-
        Many free tiers subsidize compute by retaining data for product
        improvement or model training; never send confidential or customer PII
        to a free endpoint without checking its data policy.
    - question: >-
        How can you run an LLM at zero per-token API cost with full data privacy
        on your own machine?
      options:
        - Disable Wi-Fi while calling a cloud API
        - Send requests without an Authorization header
        - >-
          Run a local inference server (such as Ollama or llama.cpp) with a
          quantized open-weight model on local hardware
        - Use a browser incognito tab
      answer: 2
      explanation: >-
        Local inference tools execute open-weight models directly on your CPU or
        GPU, keeping all data on-device with zero per-token charges.
  intermediate:
    - question: >-
        Which rate-limit dimension most commonly throttles free-tier LLM APIs
        during automated test runs?
      options:
        - DNS TTL expiration
        - TLS handshake cipher suite
        - Maximum JSON nesting depth
        - >-
          Low Requests Per Minute (RPM), Requests Per Day (RPD), and Tokens Per
          Minute (TPM) quotas
      answer: 3
      explanation: >-
        Free tiers enforce tight RPM, RPD, and TPM caps; running an eval suite
        or loop without throttling quickly triggers HTTP 429 errors.
    - question: >-
        Why should your application code talk to an OpenAI-compatible or
        abstracted client interface even when prototyping on a free API?
      options:
        - >-
          It lets you swap from a free endpoint or local Ollama server to a paid
          production provider by changing configuration rather than rewriting
          application logic
        - It doubles the free tier's daily token quota
        - It bypasses HTTP 429 rate-limit headers
        - It converts Python code into Rust automatically
      answer: 0
      explanation: >-
        Using a clean provider abstraction (via base URL, model name, and API
        key config) makes migrating from prototype to production seamless.
    - question: >-
        What is a key risk of building a production feature that relies on
        rotating multiple free-tier API keys to evade rate limits?
      options:
        - It makes KV caching 10x faster
        - >-
          It violates provider terms of service, risks sudden account bans, and
          leaves you with no uptime SLA or support
        - It improves structured output accuracy
        - It reduces token counts per prompt
      answer: 1
      explanation: >-
        Key rotation to bypass free quotas is brittle and against terms of
        service; production systems should use paid tiers with explicit quotas
        and fallbacks.
scenario:
  prompt: |
    A developer on your team built an internal PR-review bot using a free-tier
    hosted LLM API. It worked fine during initial testing, but now that 40
    engineers use it daily:
    - Half the PRs fail with `429 Too Many Requests`.
    - Proprietary source code is being sent to a free endpoint whose terms allow
      prompt logging for training.

    How do you remediate both the reliability and privacy issues without
    breaking the existing bot code?
  hints:
    - >-
      Check how the client connects to the model endpoint and what alternatives
      exist for private/production traffic.
    - >-
      Consider adding a rate-limit-aware retry/fallback layer and redacting or
      scoping what gets sent.
  answer: |
    1. **Stop sending proprietary code to the free tier immediately:** Switch
       the base URL and API key via config to either a paid enterprise API with
       zero-data-retention (ZDR) or a self-hosted open-weight model inside your
       private network (e.g., vLLM or Ollama on an internal GPU box).
    2. **Keep an OpenAI-compatible client abstraction:** Because most local and
       hosted endpoints share the chat-completions interface, swapping the
       provider requires only environment variable changes.
    3. **Add proper rate-limit handling:** Implement exponential backoff with
       jitter respecting `Retry-After` headers, queue PR reviews asynchronously,
       and trim diffs to changed hunks so you stay well within TPM limits.
---

## Beginner

**Free LLM APIs**—including cloud free tiers and local inference servers—let developers prototype, run tutorials, and test ideas without paying per-token bills upfront. While they are great for learning and early experiments, they come with strict limits that matter as soon as real users or private data are involved.

**Analogy:** Free LLM APIs are like free gym day-passes or sample kiosks. They are perfect for trying out the equipment, but you cannot run a commercial fitness class out of a free trial pass without hitting capacity limits and house rules.

```mermaid
flowchart TD
  Dev["Prototyping or learning"] --> Data{"Contains private or customer data?"}
  Data -- "Yes" --> Local["Local open-weight model e.g. Ollama"]
  Data -- "No" --> Traffic{"Needs production SLA or high RPM?"}
  Traffic -- "No" --> FreeAPI["Hosted free-tier API"]
  Traffic -- "Yes" --> PaidAPI["Paid API with ZDR and higher quotas"]
```

### When to use free LLM APIs
- **Local development and CI smoke tests:** Testing prompt formatting, JSON parsing, and tool-calling wiring with synthetic data.
- **Hackathons and personal tools:** Low-volume scripts where occasional `429` throttling is acceptable.

### When not to use free LLM APIs
- **Proprietary code, PII, or customer data:** Free hosted tiers often log prompts and completions for model training or abuse review.
- **Production SLAs:** Free tiers offer no uptime guarantees and can throttle or deprecate models without notice.

## Intermediate

Free endpoints generally fall into two categories: **hosted free tiers** (rate-limited cloud APIs) and **local runtimes** (tools like Ollama or `llama.cpp` running open-weight models on your own CPU/GPU). Understanding their operational constraints prevents painful surprises during launch.

### Trade-offs and failure modes
- **Tight RPM, RPD, and TPM quotas:** Hosted free tiers commonly cap requests per minute (RPM), requests per day (RPD), and tokens per minute (TPM). Even a modest 20-case eval loop can exhaust RPM in seconds.
- **Data retention and training clauses:** Zero-cost hosted APIs frequently reserve the right to inspect or train on submitted prompts. Paid enterprise tiers or self-hosted local models are required for zero-data-retention (ZDR).
- **Local hardware limits:** Running models locally is free per token, but large models require substantial RAM/VRAM; a quantized 7B–8B model runs comfortably on many laptops, whereas 70B+ models need workstation or server GPUs.
- **No SLA or capacity guarantees:** Hosted free tiers are best-effort and are the first to shed load during peak global traffic.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Client concurrency | `1–2` workers on free tiers | Avoids bursting past strict RPM/TPM ceilings |
| `Retry-After` backoff | Honor header + jitter | Recovers cleanly from `429` without hammering the endpoint |
| Base URL / model env var | Config-driven | Switches between local Ollama, free tier, and paid prod API |
| Input payload size | Trim to relevant context | Preserves tight TPM and RPD budgets |

### Common mistakes
- **Rotating multiple free accounts in production:** Violates terms of service, creates fragile credential sprawl, and still lacks an uptime SLA.
- **Hardcoding a free-tier SDK:** Using an OpenAI-compatible client interface lets you switch from a local server or free tier to a production endpoint with a single config change.
- **Forgetting to scrub test fixtures:** Developers often paste real customer logs into local scripts pointed at a free cloud API—always use synthetic data on free hosted endpoints.

## Worked Example

Configuring your LLM client through environment variables lets you develop against a local server (like Ollama) or a free endpoint and promote to a paid zero-data-retention endpoint without changing code.

```python
import os
import time
from dataclasses import dataclass


@dataclass(frozen=True)
class LLMProviderConfig:
    base_url: str
    api_key: str
    model: str
    min_interval_seconds: float


def load_provider_config() -> LLMProviderConfig:
    """Switch between local, free-tier, and production endpoints via env vars."""
    env = os.getenv("APP_ENV", "local")
    if env == "production":
        return LLMProviderConfig(
            base_url=os.environ["PROD_LLM_BASE_URL"],
            api_key=os.environ["PROD_LLM_API_KEY"],
            model=os.getenv("PROD_LLM_MODEL", "prod-balanced-model"),
            min_interval_seconds=0.0,
        )
    # Local Ollama / llama.cpp OpenAI-compatible endpoint keeps data on-device.
    return LLMProviderConfig(
        base_url=os.getenv("LOCAL_LLM_BASE_URL", "http://localhost:11434/v1"),
        api_key="local-unused",
        model=os.getenv("LOCAL_LLM_MODEL", "llama3.1:8b"),
        min_interval_seconds=0.5,
    )


def throttle_if_needed(last_call_ts: float, cfg: LLMProviderConfig) -> float:
    """Simple client-side pacing for rate-limited dev/free endpoints."""
    elapsed = time.monotonic() - last_call_ts
    if elapsed < cfg.min_interval_seconds:
        time.sleep(cfg.min_interval_seconds - elapsed)
    return time.monotonic()
```

This pattern keeps sensitive data off free cloud tiers during development and lets you deploy to production with zero code changes.
