---
slug: external-api-integration
number: 203
title: External API Integration
track: ai-agents
summary: 'Wrapping third-party APIs as resilient, rate-limited, idempotent agent tools.'
prerequisites:
  - tool-design
  - tool-execution-workflows
related:
  - retries
  - idempotency
  - rate-limiting
quiz:
  beginner:
    - question: >-
        Why should you wrap a third-party REST API in a dedicated adapter before
        exposing it to an agent?
      options:
        - >-
          To handle authentication, timeouts, retries, and response trimming in
          deterministic code rather than relying on the LLM
        - To let the LLM store your secret API keys inside its system prompt
        - To remove all HTTP status code checks
        - To make every API call synchronous and blocking
      answer: 0
      explanation: >-
        Your backend adapter—not the LLM—should own secrets, auth headers,
        timeouts, rate limits, and payload filtering so the model only sees a
        clean, safe tool contract.
    - question: >-
        Where should third-party API keys and OAuth tokens live in an agent
        architecture?
      options:
        - >-
          Hardcoded in the system prompt so the model can pass them as tool
          arguments
        - >-
          In server-side secrets management or per-user token vaults, injected
          by the tool executor at call time
        - In the user's browser URL query string
        - Inside the JSON Schema `description` field
      answer: 1
      explanation: >-
        Never expose credentials to the LLM context or model arguments. The host
        runtime injects credentials securely when executing the tool.
    - question: >-
        What should a tool wrapper do when an external API returns `429 Too Many
        Requests`?
      options:
        - Return a fake `200 OK` success payload to the model
        - Hammer the API in an immediate `while True` loop
        - >-
          Honor `Retry-After` up to a small budget or return a clear rate-limit
          message so the agent backs off
        - Delete the user's session
      answer: 2
      explanation: >-
        Respecting `Retry-After` and bounding retries protects your upstream
        quota; if the limit persists, returning a clear error lets the agent
        inform the user gracefully.
  intermediate:
    - question: >-
        An agent calls `create_calendar_event`, the network drops before the
        HTTP response returns, and the tool retries. What prevents creating two
        duplicate events?
      options:
        - Switching from JSON to YAML
        - Increasing the HTTP read timeout to 10 minutes
        - Setting `temperature=0` on the LLM
        - >-
          Passing an idempotency key (or checking a deterministic external
          reference ID) on the write request
      answer: 3
      explanation: >-
        Idempotency keys allow the third-party API (or your wrapper's
        deduplication store) to recognize a retried write and return the
        original result without duplicating the side effect.
    - question: >-
        A third-party CRM API is down and returning `503` on 100% of calls.
        Which pattern stops the agent from wasting turns and quota hammering it?
      options:
        - >-
          Circuit breaker that trips open after consecutive failures and returns
          a fast "service unavailable" tool error
        - Raising `max_steps` from 8 to 40
        - Removing timeouts from `httpx`
        - Disabling Pydantic validation
      answer: 0
      explanation: >-
        A circuit breaker fails fast while the dependency is unhealthy, letting
        the agent immediately tell the user the CRM is temporarily unavailable
        instead of burning retries and tokens.
    - question: >-
        Why should an external API wrapper map raw vendor pagination tokens and
        nested objects into a minimal flat schema?
      options:
        - HTTP clients cannot parse nested JSON objects
        - >-
          Raw vendor responses often contain dozens of unused metadata fields
          that bloat context and confuse the model
        - Models can only read flat CSV strings
        - Flattening automatically bypasses OAuth scopes
      answer: 1
      explanation: >-
        Trimming unused fields (`_links`, audit metadata, raw blobs) keeps tool
        outputs focused and dramatically lowers token usage per step.
scenario:
  prompt: >
    Your team is integrating a third-party ticketing API (rate limit: 60
    requests/min, occasional 503 blips, 50 KB JSON responses per ticket) as an
    agent tool.

    In load testing:

    - Concurrent agent users hit `429` errors and enter retry storms.

    - Each `get_ticket` call dumps 12,000 tokens of raw JSON into the
    conversation.

    - During a 2-minute vendor outage, agents keep retrying for 30 seconds per
    request before failing.


    Design the integration layer fixes.
  hints:
    - >-
      Combine client-side rate limiting, circuit breaking, response projection,
      and per-user auth injection.
  answer: >
    1. **Rate limiting & backoff:** Place a shared token-bucket rate limiter
    (e.g., Redis-backed at 50 req/min) in front of the vendor client, honor
    `Retry-After` on `429`, and cap retries to 1–2 attempts with jitter for
    idempotent reads only.

    2. **Circuit breaker:** Trip a circuit breaker after N consecutive
    `5xx`/timeout failures so subsequent tool calls fail fast in milliseconds
    with a clear `"Ticketing system temporarily unavailable"` message.

    3. **Response projection:** Map the 50 KB vendor payload down to essential
    fields (`id`, `title`, `status`, `assignee`, `latest_comment`) before
    returning it to the LLM.

    4. **Auth & idempotency:** Inject OAuth/API tokens server-side and attach
    idempotency keys to all mutating endpoints.
---

## Beginner

**External API integration** in AI agents means wrapping third-party services—like Stripe, GitHub, Slack, or a CRM—inside resilient, well-scoped tool adapters. Instead of letting the LLM craft raw HTTP requests or hold API keys, your backend owns authentication, rate limits, timeouts, retries, and response formatting.

**Analogy:** An embassy translator sits between a visiting diplomat (the LLM) and local government offices (third-party APIs). The translator holds the official credentials, knows the office hours and forms, translates requests into the exact local format, and summarizes long official documents back to the diplomat.

```mermaid
flowchart LR
  LLM["LLM Tool Call"] --> Wrapper["API Tool Wrapper"]
  Wrapper --> Auth["Inject Server-Side Token"]
  Auth --> Guard["Rate Limiter & Circuit Breaker"]
  Guard --> Vendor["Third-Party API"]
  Vendor --> Trim["Project Essential Fields"]
  Trim --> LLM
```

### When to build a custom API wrapper
- **Any production third-party integration:** Direct APIs almost always need credential injection, rate-limit protection, and smaller response payloads.
- **Mutating workflows:** Creating payments, tickets, or calendar events requires idempotency and strict validation.

### When an existing connector or MCP server fits
- **Standard SaaS tools in internal/dev setups:** Prebuilt MCP servers or SDK connectors can save boilerplate—provided you still enforce auth scopes and rate limits.

## Intermediate

Third-party APIs fail in ways LLMs do not naturally anticipate: rate limits (`429`), transient `5xx` outages, eventual consistency, and giant payloads. A resilient wrapper absorbs these operational realities deterministically.

### Trade-offs and failure modes
- **Retry resilience vs. tail latency:** Retrying a `503` with exponential backoff improves single-call success, but too many retries stall an interactive chat turn. Cap read retries tightly (`1–2`) and never blind-retry non-idempotent writes.
- **Shared rate limits across users:** One noisy tenant or parallel fan-out turn can exhaust your global vendor RPM quota for everyone unless you enforce per-tenant and global rate limits.
- **Schema drift:** Third-party APIs occasionally add or rename fields; validating vendor responses (or projecting defensively with `.get()`) prevents unexpected `KeyError` crashes.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Request timeout | `3–10 s` | Prevents hung vendor sockets from blocking agent turns |
| Read retries | `1–2` with jitter | Recovers from brief blips without long stalls |
| Circuit breaker threshold | `5` consecutive `5xx`/timeouts | Fails fast during vendor outages |
| Response field projection | `5–10` key fields | Cuts context bloat by 80–95% vs. raw vendor JSON |

### Common mistakes
- **Letting the model pass `api_key` or `base_url`:** Creates severe credential-leak and SSRF risks.
- **Exposing raw GraphQL or arbitrary HTTP request tools:** Gives the model far too much surface area to make syntax or security mistakes.
- **Forgetting idempotency on writes:** Leads to duplicate tickets, charges, or messages during retries.

## Worked Example

This Python wrapper integrates a third-party ticketing API with server-side credential injection, a simple circuit-breaker check, bounded read retries, and response projection.

```python
import time
import httpx

class SimpleCircuitBreaker:
    def __init__(self, failure_threshold: int = 5, reset_seconds: float = 30.0):
        self.failure_threshold = failure_threshold
        self.reset_seconds = reset_seconds
        self.failures = 0
        self.opened_at: float | None = None

    def allow_request(self) -> bool:
        if self.opened_at is None:
            return True
        if (time.monotonic() - self.opened_at) >= self.reset_seconds:
            return True  # Half-open probe
        return False

    def record_success(self) -> None:
        self.failures = 0
        self.opened_at = None

    def record_failure(self) -> None:
        self.failures += 1
        if self.failures >= self.failure_threshold:
            self.opened_at = time.monotonic()

breaker = SimpleCircuitBreaker()

async def get_ticket_summary(ticket_id: str, vendor_token: str) -> dict:
    if not breaker.allow_request():
        return {"error": "Ticketing API is temporarily unavailable (circuit open). Try again later."}

    async with httpx.AsyncClient(timeout=5.0) as client:
        try:
            resp = await client.get(
                f"https://api.vendor.example/v1/tickets/{ticket_id}",
                headers={"Authorization": f"Bearer {vendor_token}"},
            )
            if resp.status_code == 429:
                retry_after = resp.headers.get("Retry-After", "a few seconds")
                return {"error": f"Rate limited by ticketing API. Retry after {retry_after}."}
            resp.raise_for_status()
            breaker.record_success()
        except httpx.HTTPError as exc:
            breaker.record_failure()
            return {"error": f"Ticketing API request failed: {type(exc).__name__}"}

    raw = resp.json()
    return {
        "id": raw.get("id"),
        "subject": raw.get("subject"),
        "status": raw.get("status"),
        "priority": raw.get("priority"),
    }
```
