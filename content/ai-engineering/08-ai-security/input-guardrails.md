---
slug: input-guardrails
number: 286
title: Input Guardrails
track: ai-security
summary: >-
  Pre-LLM classifiers, regex, and policy checks that filter or flag risky
  prompts early.
prerequisites:
  - prompt-injection
related:
  - output-validation
  - content-moderation
  - pii-redaction
  - fail-open-vs-fail-closed
quiz:
  beginner:
    - question: What is the main purpose of an input guardrail in an LLM pipeline?
      options:
        - To replace HTTPS encryption
        - To train new model weights on every request
        - >-
          To inspect, sanitize, or block risky prompts before they reach the
          primary LLM
        - To increase the model's context window size
      answer: 2
      explanation: >-
        Input guardrails sit in front of the primary model to catch policy
        violations, prompt injections, PII, or oversized payloads early, saving
        cost and reducing risk.
    - question: >-
        Why do production systems often run fast deterministic checks (length,
        regex) before ML-based guardrail classifiers?
      options:
        - Regex checks can understand subtle sarcasm better than neural networks
        - Deterministic checks automatically fix hallucinations
        - ML classifiers cannot process UTF-8 strings
        - >-
          Deterministic checks cost microseconds and reject obvious bad inputs
          before paying for classifier inference
      answer: 3
      explanation: >-
        Layering cheap deterministic checks ahead of neural classifiers keeps
        latency and compute cost low while handling obvious boundary violations
        immediately.
    - question: >-
        What is a key benefit of blocking disallowed prompts at the input
        guardrail stage?
      options:
        - >-
          You avoid paying frontier LLM token costs and latency on requests you
          will reject anyway
        - It guarantees the user has a valid OAuth token
        - It eliminates the need for output validation
        - It disables prompt caching
      answer: 0
      explanation: >-
        Rejecting or routing bad inputs early saves expensive primary-model
        inference and prevents untrusted payloads from touching downstream
        tools.
  intermediate:
    - question: >-
        How can you minimize added Time to First Token (TTFT) when running an
        input guardrail classifier?
      options:
        - Run a 70B parameter judge synchronously before every request
        - >-
          Use a small specialized classifier or run lightweight checks in
          parallel with non-mutating retrieval where safe
        - Disable HTTP keep-alive connections
        - Wait 2 seconds between every guardrail rule
      answer: 1
      explanation: >-
        Small encoder-based classifiers add only a few milliseconds, and careful
        pipeline ordering keeps total TTFT within interactive budgets.
    - question: >-
        Which failure mode occurs when an input guardrail's threshold is tuned
        too aggressively without domain calibration?
      options:
        - Vector indexes lose cosine similarity
        - GPU VRAM usage drops to zero
        - False positives block legitimate user queries and hurt product utility
        - Database transactions lose ACID isolation
      answer: 2
      explanation: >-
        Overly sensitive thresholds flag benign domain terms (e.g., medical or
        security vocabulary), causing frustrating false refusals.
    - question: >-
        Why should input guardrails normalize text before applying rules or
        classifiers?
      options:
        - Normalization compresses JSON payloads by 90%
        - It prevents SQL deadlocks
        - Normalization converts images into embeddings
        - >-
          Obfuscations like zero-width characters or homoglyphs can evade raw
          pattern checks
      answer: 3
      explanation: >-
        Attackers insert invisible characters or lookalike Unicode letters to
        slip past naive string matching; NFKC normalization and stripping
        invisible characters closes that gap.
scenario:
  prompt: |
    Your internal enterprise Q&A bot sends every user query straight to a
    frontier LLM. Recently, users accidentally pasted customer SSNs into the
    chat, and automated bots sent 50,000-character prompts that spiked token
    bills and triggered rate limits.

    Design an input guardrail pipeline that addresses cost abuse, PII, and
    prompt-injection risk while keeping added latency under 30 ms.
  hints:
    - Order checks from cheapest/fastest to most expensive.
    - Decide what should be blocked vs. redacted vs. flagged.
  answer: |
    1. **Tier 1 — Deterministic checks (< 1 ms):** Enforce max character/token
       length (e.g., 4,000 chars), validate UTF-8, normalize Unicode (NFKC), and
       reject empty or malformed payloads immediately.
    2. **Tier 2 — Fast PII redaction (~5–10 ms):** Run regex + lightweight NER
       (e.g., Presidio-style patterns) to mask SSNs, credit cards, and API keys
       with placeholders before the prompt leaves your VPC.
    3. **Tier 3 — Lightweight classifier (~15–20 ms):** Run a small local
       prompt-injection/off-topic classifier; block high-confidence attacks and
       log medium-confidence ones for review.
    4. **Observability:** Emit metrics for block rate, redaction count, and
       guardrail p95 latency so thresholds can be tuned without blind spots.
---

## Beginner

**Input guardrails** are automated checks that inspect user prompts *before* they reach the primary LLM. They act like an airport security checkpoint: catching oversized inputs, sensitive personal data (PII), off-topic abuse, or obvious prompt-injection attempts early so the main model never processes them.

**Analogy:** Before a chef starts cooking an order, the ticket passes through a quick counter check to make sure it isn't written in unreadable symbols, doesn't ask for something not on the menu, and isn't 50 pages long. Catching bad tickets at the counter saves kitchen time and ingredients.

```mermaid
flowchart LR
  Req["User Prompt"] --> Size["1. Length + Format Check"]
  Size --> PII["2. PII Redaction"]
  PII --> Cls["3. Injection / Policy Classifier"]
  Cls -- "Block" --> Err["400 / Safe Refusal"]
  Cls -- "Allow" --> LLM["Primary LLM"]
```

### When to use input guardrails
- **Cost and abuse protection:** Enforcing token/character caps and rejecting spam before calling expensive frontier models.
- **Compliance and privacy:** Redacting SSNs, API keys, or health data before prompts cross third-party API boundaries.
- **Early threat filtering:** Catching known prompt-injection or off-topic patterns cheaply.

### When input guardrails are not enough
- **Subtle or multi-turn attacks:** Clever phrasing may look harmless at the input stage, so you still need **output validation** and **tool authorization**.

## Intermediate

Designing input guardrails is an exercise in **latency budgeting and precision/recall balance**. A guardrail that takes 500 ms or blocks 10% of valid users will quickly be disabled by product teams.

### Trade-offs and failure modes
- **Layered latency vs. accuracy:** Deterministic rules (length, regex, blocklists) run in under 1 ms; small encoder classifiers take ~10–30 ms; LLM-as-a-guardrail judges are most flexible but add 200–800 ms and extra token cost.
- **False positives on domain terms:** A cybersecurity or medical app will legitimately mention words like "attack," "injection," or "overdose." Calibrate thresholds on real domain traffic rather than generic defaults.
- **Guardrail outage behavior:** You must explicitly decide whether a failing guardrail service **fails closed** (blocks requests for safety) or **fails open** (allows traffic with alerting for availability).

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Max prompt length | `2,000–8,000` chars | Prevents token-exhaustion DoS and context stuffing |
| Classifier block threshold | `0.80–0.92` | Blocks high-confidence threats while minimizing false refusals |
| Classifier flag/audit threshold | `0.50–0.79` | Logs borderline prompts for human review without blocking |
| Guardrail timeout | `50–150` ms | Bounds worst-case TTFT impact |

### Common mistakes
- **Running an LLM judge synchronously for simple checks:** Use regex for length/format/API-key patterns and reserve neural models for semantic intent.
- **No shadow mode before enforcement:** Always run new guardrail rules in log-only (shadow) mode on live traffic first to measure false-positive rates.
- **Forgetting non-chat entry points:** Guardrails must cover API endpoints, batch jobs, and file uploads—not just the web chat box.

## Worked Example

This example compares a raw unguarded endpoint with a tiered input guardrail pipeline that validates size, normalizes text, masks secrets, and runs a fast classifier with a bounded timeout.

```python
# VULNERABLE: forwards arbitrary-length, unredacted input straight to the LLM
def ask_llm_vulnerable(user_prompt: str, llm_client) -> str:
    return llm_client.generate(user_prompt)


# DEFENSIVE: tiered input guardrail (deterministic -> PII mask -> classifier)
import re
import unicodedata

API_KEY_PATTERN = re.compile(r"\bsk-[A-Za-z0-9]{20,}\b")
MAX_CHARS = 4000

def run_input_guardrails(raw_prompt: str, classifier) -> tuple[bool, str, str]:
    # Tier 1: Deterministic size & normalization
    if not raw_prompt or not raw_prompt.strip():
        return False, "", "empty_prompt"
    text = unicodedata.normalize("NFKC", raw_prompt).strip()
    if len(text) > MAX_CHARS:
        return False, "", "prompt_too_long"

    # Tier 2: Redact accidental secrets/PII before external API call
    sanitized = API_KEY_PATTERN.sub("[REDACTED_API_KEY]", text)

    # Tier 3: Fast classifier check for injection/policy violation
    score = classifier.score_risk(sanitized, timeout_ms=50)
    if score >= 0.85:
        return False, "", "policy_blocked"

    return True, sanitized, "allowed"
```
