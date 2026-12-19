---
slug: model-fallbacks
number: 182
title: Model Fallbacks
track: ai-system-design
summary: >-
  Automatic failover to backup models or providers when the primary endpoint
  throttles or fails.
prerequisites:
  - circuit-breakers
  - retries
related:
  - llm-gateways
  - provider-rate-limits
  - model-routing
quiz:
  beginner:
    - question: What is a model fallback in an AI system?
      options:
        - Training a new model from scratch during an outage
        - Deleting the user's prompt when an error occurs
        - >-
          Routing a request to a secondary model or provider when the primary
          model fails, times out, or rate-limits
        - Retrying the exact same broken endpoint forever
      answer: 2
      explanation: >-
        A fallback chain defines an ordered list of backup models, regions, or
        providers so temporary outages or 429s do not break user-facing
        requests.
    - question: Which errors should trigger an immediate fallback to a backup model?
      options:
        - Client-side CSS syntax errors
        - HTTP 400 invalid JSON caused by a bug in your own request payload
        - Every successful HTTP 200 response
        - 'HTTP 429 rate limits, 5xx provider errors, or connect/TTFT timeouts'
      answer: 3
      explanation: >-
        Transient availability or quota errors (429, 502, 503, 504, timeouts)
        can succeed on a different region or provider, whereas a 400 validation
        error in your own payload will likely fail everywhere.
    - question: >-
        Why should a fallback model still be tested against your evaluation
        suite before production?
      options:
        - >-
          Different models may interpret prompts, tool schemas, or JSON
          formatting differently
        - Backup models automatically ignore all system prompts
        - Fallback models cannot use HTTPS
        - Providers charge 100x more for fallback calls
      answer: 0
      explanation: >-
        Swapping models mid-incident without prior eval verification can
        introduce subtle regressions in tool calling, tone, or JSON schema
        compliance.
  intermediate:
    - question: >-
        Why is pairing a circuit breaker with model fallbacks important during a
        sustained primary-provider outage?
      options:
        - Circuit breakers double the context window of the backup model
        - >-
          Without a circuit breaker, every request wastes full timeout seconds
          waiting on the dead primary before falling back
        - Circuit breakers eliminate the need for API keys
        - Circuit breakers convert synchronous calls into batch jobs
      answer: 1
      explanation: >-
        When the primary provider is down, a tripped circuit breaker routes
        traffic straight to the secondary endpoint immediately, avoiding
        multi-second timeout penalties on every user request.
    - question: What is the "model-vs-region" fallback hierarchy best practice?
      options:
        - Never use two regions of the same model
        - >-
          Always fall back from a frontier model to a regex script on the first
          429
        - >-
          Prefer failing over to another region/deployment of the same model
          first before degrading to a different model family
        - >-
          Fall back across all models simultaneously on every request (hedged
          fan-out of 5)
      answer: 2
      explanation: >-
        Same-model cross-region failover preserves identical prompt behavior and
        eval characteristics; cross-provider/cross-family fallback is the next
        step if the whole model family is unavailable.
    - question: >-
        What happens if a fallback chain fires AFTER streaming tokens have
        already started reaching the client?
      options:
        - The browser merges both responses alphabetically
        - >-
          The second model automatically finishes the exact same sentence
          invisibly
        - HTTP rewinds the already-sent TCP packets
        - >-
          You cannot seamlessly switch models mid-stream without confusing the
          user or corrupting partial output
      answer: 3
      explanation: >-
        Fallbacks are safe before the first token is emitted; once tokens have
        streamed, switching to a second model requires either an explicit client
        reset/retry event or failing cleanly.
scenario:
  prompt: |
    Your production AI gateway currently uses a single primary model endpoint in
    `us-east-1` with a 15-second timeout and 3 retries on the same endpoint.
    Yesterday, a 25-minute regional provider outage caused 100% of user requests
    to wait 45+ seconds (3 retries x 15 s) before failing with 500 errors.
    Design a model fallback strategy that keeps p95 TTFT acceptable during
    regional outages and 429 spikes without breaking JSON schema outputs.
  hints:
    - >-
      Consider a circuit breaker so requests do not wait 15 seconds per request
      during a 25-minute outage.
    - >-
      Distinguish same-model multi-region failover from cross-provider fallback,
      and account for streaming boundaries.
  answer: >
    1. **Ordered fallback chain:**
       - Primary: `model-A (us-east-1)`
       - Tier 1 fallback (same model, different region): `model-A (eu-west-1)` — preserves identical behavior.
       - Tier 2 fallback (compatible cross-provider model): `model-B` — pre-validated on your golden dataset and JSON schema tests.
    2. **Circuit breaker + tight TTFT timeout:**
       - Set a short connect/TTFT timeout (e.g., 2–3 s) instead of 15 s, with at most 1 quick retry on a *different* endpoint.
       - When primary error rate crosses threshold (e.g., > 20% over 30 s), trip the circuit breaker so traffic routes directly to Tier 1 fallback without paying timeout latency on every request.
    3. **Stream-safe boundary:** Only trigger fallback if the failure happens
    *before* the first token is forwarded to the client.

    4. **Alerting & drill:** Emit a fallback-rate metric/alert (so you notice
    when running on a degraded or pricier backup) and run periodic chaos tests
    to verify backup keys and quotas work.
---

## Beginner

**Model fallbacks** automatically route a failed or throttled LLM request to a backup deployment, region, or alternative model so a single provider hiccup does not cause a user-facing outage.

**Analogy:** If your regular highway bridge is closed for an accident, your GPS does not keep ramming into the barricade—it immediately detours you onto a secondary bridge so you still reach your destination.

```mermaid
flowchart TD
  Req["Incoming LLM request"] --> CB{"Primary circuit open?"}
  CB -- "Yes" --> Backup["Call Backup Region or Model"]
  CB -- "No" --> Primary["Call Primary Model"]
  Primary -- "200 OK" --> Done["Return response"]
  Primary -- "429 / 5xx / TTFT timeout" --> Backup
  Backup -- "200 OK" --> Done
  Backup -- "Fail" --> Err["Return graceful error"]
```

### When to use model fallbacks
- **User-facing production apps:** Whenever uptime and predictable latency matter more than staying locked to one endpoint.
- **Quota-constrained workloads:** When hitting TPM/RPM spikes on one deployment can overflow cleanly to another region or model.

### When not to use them
- **Strict reproducibility / regulated audits:** If every single response must come from one exact pinned model checkpoint, failing over to a different model family may violate audit rules (though same-model multi-region failover may still be allowed).

## Intermediate

Effective fallbacks balance **availability**, **behavioral consistency**, and **tail latency**. Poorly designed fallback chains can actually *worsen* outages by multiplying total wait time or silently breaking downstream parsers.

### Trade-offs and failure modes
- **Timeout stacking:** If Primary has a 15 s timeout + 2 retries (45 s) before calling Backup, users abandon the page long before Backup ever runs. Pair short TTFT timeouts with a **circuit breaker** so dead primaries are bypassed immediately.
- **Behavioral drift across models:** Backup models may have different context limits, tool-calling formats, or refusal rates. Every fallback model must pass your CI eval suite.
- **Cold backup quotas:** A backup provider that never receives traffic may have tiny default RPM/TPM limits—failing miserably the moment 100% of production traffic shifts onto it.
- **Mid-stream failure:** Fallbacks can only replay cleanly *before* the first token is sent to the client.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Primary TTFT timeout | `2–5 s` | Fails fast enough to leave budget for fallback |
| Circuit breaker open window | `30–60 s` | Avoids hammering a down provider on every request |
| Max fallback hops | `1–2` | Caps worst-case latency and cost |
| Canary traffic to backup | `1%–5%` (optional) | Keeps backup keys, quotas, and schemas continuously verified |

### Common mistakes
- **Falling back on `400 Bad Request`:** A malformed prompt or oversized context will fail on the backup too—or worse, mask a bug in your code.
- **Never testing backup keys/quotas:** Expired API keys or unraised tier limits on the backup provider are a classic incident surprise.
- **Hiding fallback activation:** Always log and alert when fallback traffic spikes so you do not unknowingly run for days on a costlier or lower-quality model.
