---
slug: ab-testing-models
number: 263
title: A/B Testing Models
track: ai-evals
summary: >-
  Splitting live traffic across candidate models to measure quality, latency,
  and cost.
verifiedAt: "2026-12-04"
sources:
  - title: "Model Optimization Guide"
    org: "OpenAI"
    url: "https://platform.openai.com/docs/guides/model-optimization"
    type: "official-doc"
    verifiedAt: "2026-12-04"
  - title: "LLM Evaluation Overview"
    org: "Langfuse"
    url: "https://langfuse.com/docs/evaluation/overview"
    type: "official-doc"
    verifiedAt: "2026-12-04"
prerequisites:
  - ab-testing-prompts
related:
  - model-selection
  - cost-per-request
  - p99-latency
  - llm-gateways
quiz:
  beginner:
    - question: >-
        Why might a team A/B test a smaller, cheaper model against a frontier
        model in production?
      options:
        - >-
          To verify whether the smaller model achieves comparable user-facing
          quality while cutting latency and cost per request
        - Because smaller models never hallucinate
        - Because frontier models cannot output JSON
        - To avoid writing golden datasets
      answer: 0
      explanation: >-
        Model A/B testing measures the real-world Pareto trade-off between
        quality, latency (TTFT / total), and cost across live traffic.
    - question: What is a "shadow deployment" (dark launch) when testing a new model?
      options:
        - Turning off logging for all users
        - >-
          Mirroring live requests asynchronously to the candidate model for
          offline/async comparison without showing its output to users
        - Running the model only at midnight
        - Replacing the primary model at 100% traffic with no fallback
      answer: 1
      explanation: >-
        Shadow traffic lets you measure the candidate model's latency, schema
        compliance, and async judge scores on real inputs with zero user risk
        before a live A/B split.
    - question: >-
        Which three metric pillars should every model A/B test evaluate
        together?
      options:
        - 'Font weight, CSS grid, and browser memory'
        - 'Git commit count, branch age, and PR comments'
        - 'Quality/task success, latency (TTFT & p95), and cost per request'
        - 'Disk IOPS, DNS TTL, and SSH keys'
      answer: 2
      explanation: >-
        A model change affects accuracy, speed, and unit economics
        simultaneously; evaluating only quality misses a 3x cost or latency
        regression.
  intermediate:
    - question: >-
        Why does switching models in a live A/B test often require checking
        whether the prompt or tool-calling format is model-specific?
      options:
        - A/B tests forbid system prompts
        - Models cannot share HTTP endpoints
        - Different models always use identical tokenizers
        - >-
          Prompts tuned for Model A's quirks (XML tags, verbosity, tool-call
          ordering) may underperform on Model B without light adaptation
      answer: 3
      explanation: >-
        Model families respond differently to formatting, few-shot examples, and
        reasoning instructions. Verify prompt compatibility on golden sets
        before attributing an A/B loss solely to model capability.
    - question: >-
        How can an LLM gateway or router make model A/B testing safer during a
        candidate provider outage?
      options:
        - >-
          By configuring automatic fallback to the control model on 429/5xx
          errors while logging fallback events separately
        - By dropping failed user requests silently
        - By retrying 50 times in a tight loop
        - By caching error 500 responses for 24 hours
      answer: 0
      explanation: >-
        Automatic fallback protects user experience during candidate throttling,
        while logging `fallback_triggered=true` prevents masking candidate
        reliability issues.
    - question: >-
        When evaluating a cheaper model that scores -0.5% on overall quality but
        saves 65% in cost and cuts p95 latency by 40%, what analysis should you
        run before shipping?
      options:
        - Delete the frontier model from the codebase immediately
        - >-
          Slice analysis across query difficulty/intents to see if the drop is
          concentrated in a high-risk slice that should stay routed to the
          frontier model
        - Average the cost across unrelated services
        - Disable async faithfulness monitoring
      answer: 1
      explanation: >-
        Aggregate averages can hide sharp drops on complex reasoning or
        high-value intents. Slice analysis often enables hybrid model routing
        (small model for 80% easy traffic, frontier for 20% hard traffic).
scenario:
  prompt: >
    Your company spends $40,000/month on a frontier model for a document Q&A and
    extraction service. A new mid-tier model is 4x cheaper and passed your
    offline golden dataset with only a 1% lower faithfulness score.


    Leadership wants to run a live A/B test to decide whether to switch. Design
    the rollout and evaluation plan, including safety, slice analysis, and
    unit-economics tracking.
  hints:
    - >-
      Start with shadow testing or a small canary split (e.g., 10%) with
      automatic fallback on schema/429 errors.
    - >-
      Track quality, p95 latency, fallback rate, and cost per request—and slice
      results by task type (simple Q&A vs. complex multi-doc extraction).
  answer: >
    1. **Pre-flight & Shadow phase (48 hours):** Mirror 5–10% of live requests
    asynchronously to the mid-tier model (zero user impact) to verify JSON
    schema validity, rate-limit headroom, and async LLM-judge scores on real
    inputs.

    2. **Controlled A/B split:** Route 50/50 (sticky by `tenant_id` or
    `user_id`) through the LLM gateway with automatic fallback to the frontier
    model on `429`/`5xx`/invalid JSON, logging `actual_model_used` and
    `fallback_triggered`.

    3. **Multi-pillar scorecard:** Measure primary outcome (user satisfaction /
    edit rate), guardrails (p95 TTFT, fallback rate, async faithfulness), and
    **cost per request** (accounting for any token-verbosity differences—cheaper
    per-token models sometimes output more tokens).

    4. **Slice decision:** Analyze results by task slice (e.g., simple Q&A vs.
    multi-hop extraction). If the mid-tier model matches on simple Q&A but lags
    on complex extraction, ship a **model router** rather than an all-or-nothing
    swap.
---

## Beginner

**A/B testing models** is the practice of splitting live production traffic across two or more candidate LLMs—such as a frontier model versus a smaller, faster, or open-weight model—to compare real-world quality, latency, reliability, and cost.

**Analogy:** Comparing two delivery fleets on a test track tells you their top speed, but running half your real packages on each fleet for two weeks tells you actual on-time rates, fuel cost per package, and how often trucks break down in traffic.

```mermaid
flowchart TD
  Traffic["Live Traffic"] --> Gateway["LLM Gateway: Sticky Split"]
  Gateway -- "Model A: Control" --> ModA["Frontier Model"]
  Gateway -- "Model B: Candidate" --> ModB["Mid-Tier Model"]
  ModB -- "429 / Schema Fail" --> Fallback["Fallback to Model A + Log"]
  ModA --> Metrics["Compare Quality, p95 Latency, Cost/Req"]
  ModB --> Metrics
```

### When to A/B test models
- **Cost or latency optimization:** Validating whether a smaller or distilled model can replace an expensive frontier model without hurting user satisfaction.
- **Model upgrades or provider migrations:** Testing a newly released model snapshot before cutting over 100% of production traffic.

### When to shadow-test first
- **Unproven reliability or new providers:** If a candidate endpoint might throttle under load or emit invalid JSON, mirror traffic asynchronously in **shadow mode** before letting users see its outputs.

## Intermediate

Model A/B tests differ from prompt A/B tests because **provider reliability, token verbosity, and latency distributions** change alongside answer quality.

### Trade-offs and failure modes
- **Per-token price vs. cost per request:** A model with 50% lower per-token pricing can still cost nearly as much if it generates 1.8x more output tokens or triggers more agent retry loops. Always compare **end-to-end cost per completed task**.
- **Prompt-model coupling:** Prompts heavily tuned for one model family may underperform on another. Run a quick prompt-adaptation pass on your dev set before concluding a candidate model is inferior.
- **Aggregate averages hiding slice regressions:** A candidate model might tie on 80% of simple queries while failing badly on 20% of complex multi-hop or non-English queries. Always slice A/B results by intent, language, and tenant tier.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Shadow / canary ramp | `5%–10%` initially | Catches provider throttling and schema errors safely |
| Main A/B split | `50% / 50%` | Maximizes statistical power once safety is verified |
| Fallback trigger | `429, 5xx`, schema fail | Protects user UX while tracking `fallback_rate` as a metric |
| Experiment window | `7–14` days | Captures weekly traffic patterns and peak-hour latency |

### Common mistakes
- **Attributing fallback responses to the candidate model:** If 8% of Model B requests silently fell back to Model A, reporting those successes as Model B's quality hides reliability problems.
- **Ignoring TTFT vs. total latency:** A streaming model with fast total time but slow Time to First Token (TTFT) can still feel sluggish to users.

## Worked Example

Here is a gateway routing and telemetry pattern for a model A/B test with safe fallback and accurate attribution:

```python
import hashlib
import time

def route_model_ab(user_id: str, experiment_id: str = "model_v2_test") -> str:
    bucket = int(hashlib.sha256(f"{experiment_id}:{user_id}".encode()).hexdigest()[:8], 16) % 100
    return "candidate-small" if bucket < 50 else "control-frontier"

def call_with_ab_telemetry(user_id: str, prompt: str, llm_client, logger):
    assigned_arm = route_model_ab(user_id)
    actual_model = assigned_arm
    fallback_used = False
    start = time.perf_counter()

    try:
        resp = llm_client.generate(model=assigned_arm, prompt=prompt, timeout_s=8.0)
    except Exception as exc:
        if assigned_arm == "candidate-small":
            # Protect user UX, but record that the candidate failed
            fallback_used = True
            actual_model = "control-frontier"
            resp = llm_client.generate(model=actual_model, prompt=prompt, timeout_s=10.0)
        else:
            raise exc

    latency_ms = round((time.perf_counter() - start) * 1000, 1)
    logger.log_trace({
        "assigned_arm": assigned_arm,
        "actual_model": actual_model,
        "fallback_used": fallback_used,
        "latency_ms": latency_ms,
        "cost_usd": resp.cost_usd,
    })
    return resp.text
```

By logging both `assigned_arm` and `actual_model` (plus `fallback_used`), your experiment dashboard accurately measures candidate reliability alongside cost and user satisfaction.
