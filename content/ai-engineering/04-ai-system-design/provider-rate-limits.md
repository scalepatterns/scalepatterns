---
slug: provider-rate-limits
number: 178
title: Provider Rate Limits
track: ai-system-design
summary: 'Handling upstream RPM and TPM quotas across keys, regions, and providers.'
prerequisites:
  - rate-limiting
  - token-budgets
related:
  - model-fallbacks
  - exponential-backoff
  - llm-gateways
quiz:
  beginner:
    - question: >-
        What are the two primary rate-limit dimensions enforced by most LLM API
        providers?
      options:
        - TCP Ports and DNS Lookups Per Hour
        - Pixels Per Second and Disk IOPS
        - Requests Per Minute (RPM) and Tokens Per Minute (TPM)
        - CSS Rules and DOM Nodes Per Request
      answer: 2
      explanation: >-
        LLM APIs typically enforce both RPM (how many calls you make) and TPM
        (how many input plus estimated/actual output tokens you consume per
        minute).
    - question: >-
        Why can a single large-prompt request trigger a TPM 429 error even if
        your RPM is very low?
      options:
        - Because RPM and TPM are always numerically equal
        - Because TPM only counts requests that return HTTP 404
        - Because providers ignore prompt tokens and only count whitespace
        - >-
          Because 10 requests of 50,000 tokens each consume 500,000 TPM while
          using only 10 RPM
      answer: 3
      explanation: >-
        Even a handful of long-context requests can exhaust a Tokens Per Minute
        quota long before hitting the Requests Per Minute cap.
    - question: >-
        Which HTTP status code and header do LLM providers return when you
        exceed your rate limit?
      options:
        - >-
          HTTP 429 Too Many Requests, often with Retry-After or
          x-ratelimit-reset headers
        - HTTP 200 OK with Content-Length 0
        - HTTP 301 Moved Permanently
        - HTTP 418 I'm a Teapot
      answer: 0
      explanation: >-
        Providers signal throttling with HTTP 429 and usually include
        Retry-After or rate-limit reset headers indicating when quota refills.
  intermediate:
    - question: >-
        How do providers typically account for `max_tokens` against TPM before a
        request finishes?
      options:
        - They only count output tokens from the previous calendar month
        - >-
          They reserve `input_tokens + max_tokens` upfront and reconcile the
          unused output tokens after completion
        - They ignore `max_tokens` completely during rate-limit checks
        - They multiply `max_tokens` by the user's IP address
      answer: 1
      explanation: >-
        Many providers reserve input tokens plus `max_tokens` at admission time;
        setting `max_tokens` unnecessarily high (e.g., 8,192 for a 100-token
        classifier) artificially burns TPM headroom.
    - question: >-
        Why does multi-region or multi-deployment load balancing help avoid
        provider 429 errors?
      options:
        - Cross-region calls automatically compress tokens by 90%
        - Multi-region routing eliminates the need for TLS
        - >-
          Quotas are often scoped per region or deployment, so spreading traffic
          multiplies aggregate RPM/TPM capacity
        - Providers waive all billing in secondary regions
      answer: 2
      explanation: >-
        Distributing requests across multiple provisioned endpoints or regions
        combines their separate RPM/TPM buckets and isolates regional capacity
        crunches.
    - question: >-
        What happens when 500 workers ignore `Retry-After` and retry HTTP 429s
        immediately in a tight loop?
      options:
        - Tokens become free during the spike
        - The provider automatically upgrades their account tier
        - Latency drops to zero
        - >-
          They enter a retry storm that keeps the token bucket empty and extends
          the outage
      answer: 3
      explanation: >-
        Immediate retries keep hammering the exhausted bucket; some providers
        even count rejected or repeated attempts against RPM, prolonging the 429
        state unless backoff + jitter or client-side pacing is applied.
scenario:
  prompt: >
    Your background document-indexing pipeline runs 40 concurrent workers
    calling

    a managed LLM API with a 200,000 TPM and 500 RPM limit.

    During a bulk customer import, your logs fill with `429 Too Many Requests`

    errors, even though average throughput is only ~150 RPM and ~120,000 TPM.

    Each worker currently sets `max_tokens=4096` for a JSON extraction task that

    outputs ~250 tokens, and retries 429s after a fixed 1-second sleep.

    Diagnose the root causes and describe how to stabilize throughput.
  hints:
    - >-
      Look at how `max_tokens` affects upfront TPM reservation and how 40
      workers behave on a fixed 1-second sleep.
    - >-
      Consider client-side token-bucket pacing, `Retry-After` with jitter, and
      spreading load across regions or batch APIs.
  answer: >
    1. **Right-size `max_tokens`:** Lower `max_tokens` from `4096` to
    ~`400`–`512`. Providers often reserve `input + max_tokens` against TPM
    upfront, so 40 concurrent requests were reserving ~160k output tokens
    needlessly.

    2. **Add client-side TPM/RPM pacing:** Use a shared distributed token bucket
    (e.g., in Redis) that estimates `input + max_tokens` before dispatching,
    smoothing bursts instead of letting 40 workers spike simultaneously.

    3. **Honor `Retry-After` with jitter:** Replace the fixed 1-second sleep
    with `Retry-After` (or exponential backoff) plus random jitter so workers do
    not wake up in lockstep.

    4. **Scale quota or offload to Batch API:** For bulk imports that are not
    latency-sensitive, use the provider's Batch API (separate higher quotas,
    lower cost) or load-balance across multiple regional deployments.
---

## Beginner

**Provider rate limits** are hard quotas enforced by LLM APIs—primarily **Requests Per Minute (RPM)** and **Tokens Per Minute (TPM)**, plus sometimes concurrent requests—to protect shared GPU clusters and ensure fair usage across customers.

**Analogy:** A highway toll plaza has two limits: how many cars can pass per minute (RPM) and how much total cargo weight can cross the bridge per minute (TPM). Even a few oversized trucks can hit the weight limit before the car count looks high.

```mermaid
flowchart TD
  Worker["App sends LLM request"] --> Gateway["Client-side TPM/RPM limiter"]
  Gateway -- "Under quota" --> Provider["Provider API"]
  Gateway -- "Over local budget" --> Pace["Pace or queue locally"]
  Provider -- "200 OK" --> Done["Return response + reconcile tokens"]
  Provider -- "429 Too Many Requests" --> Backoff["Read Retry-After + jitter"]
  Backoff --> Gateway
```

### When you hit provider rate limits
- **Burst traffic or bulk backfills:** Launching 50 parallel embedding or extraction workers immediately exhausts per-minute token buckets.
- **Long-context prompts:** A small number of 50k-token prompts can burn through a 250k TPM quota in seconds.

### When rate limits are rarely an issue
- **Low-volume prototypes:** Single-user demos or low-QPS internal tools usually stay well below default tier quotas.

## Intermediate

Managing provider rate limits requires coordinating **proactive client-side pacing** with **reactive backpressure handling**. Relying solely on retries after hitting 429 wastes time and can trigger retry storms.

### Trade-offs and failure modes
- **Upfront `max_tokens` reservation:** Many providers reserve `input_tokens + max_tokens` from your TPM bucket when the request arrives and refund unused tokens afterward. Setting `max_tokens=4096` on a short 100-token classification call wastes ~40x output quota in flight.
- **Per-minute micro-bursts:** Even if your 1-minute average is under 500 RPM, sending 100 requests in the first 2 seconds can trip sub-second or 10-second sliding-window limiters.
- **Lockstep retry herds:** Fixed backoff intervals cause all throttled workers to retry at the exact same millisecond, repeatedly slamming the reset boundary.
- **Quota isolation:** Sharing one API key across interactive user chat and background batch jobs lets batch jobs starve live users with 429s.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Local TPM/RPM headroom | `80%–90%` of provider cap | Leaves buffer for estimation error and bursts |
| `max_tokens` cap | Tight to task (`256–2,048`) | Prevents inflated upfront TPM reservations |
| Backoff base + full jitter | `0.5–2 s` base, `30–60 s` cap | Spreads retries cleanly when `Retry-After` is absent |
| Concurrency semaphore | Tuned to `(TPM / avg_tokens) * latency` | Prevents unbounded in-flight requests |

### Common mistakes
- **Sharing one key/quota between interactive and batch workloads:** Always separate queues, keys, or deployments so batch backfills never cause 429s for live users.
- **Ignoring `x-ratelimit-remaining-*` headers:** Waiting until a 429 occurs instead of slowing down as remaining quota approaches zero increases tail latency.
- **Retrying 429s immediately without jitter:** Multiplies rejected traffic and delays recovery.
