---
slug: fail-open-vs-fail-closed
number: 298
title: Fail-open vs Fail-closed
track: ai-security
summary: >-
  Deciding whether a guardrail outage should block requests (safe) or allow them
  (available).
prerequisites:
  - input-guardrails
related:
  - output-validation
  - content-moderation
  - circuit-breakers
  - authorization-for-agents
quiz:
  beginner:
    - question: >-
        What does "fail-closed" mean when an AI guardrail or authorization
        service times out or crashes?
      options:
        - The server disables TLS encryption
        - The request is automatically allowed without checks
        - >-
          The request is denied/blocked so unverified traffic cannot pass
          through
        - The database drops all indexes
      answer: 2
      explanation: >-
        Fail-closed prioritizes security over availability: if the safety or
        authorization check cannot complete, the system refuses to proceed.
    - question: What does "fail-open" mean during a guardrail outage?
      options:
        - Every request is blocked with HTTP 403
        - All user accounts are permanently deleted
        - The model switches to temperature 0
        - >-
          Requests bypass the unavailable guardrail so the product stays
          available, while alerting operators
      answer: 3
      explanation: >-
        Fail-open prioritizes availability over that specific check: traffic
        continues flowing if a non-critical classifier is down.
    - question: Which component should ALWAYS fail closed?
      options:
        - >-
          Agent authorization, RAG ACL enforcement, and human-approval
          verification
        - Optional response-tone suggestions
        - Non-critical UI telemetry counters
        - Marketing banner personalization
      answer: 0
      explanation: >-
        Access control, tenant isolation, and high-risk action approvals are
        hard security boundaries and must never be bypassed during an outage.
  intermediate:
    - question: >-
        How can a tiered guardrail architecture maintain high availability
        without blindly failing open?
      options:
        - Disable all security checks globally whenever p95 latency rises
        - >-
          Degrade to a fast local deterministic fallback (regex/size/blocklist)
          if the remote ML classifier times out, while keeping AuthZ strictly
          fail-closed
        - Retry the crashed classifier 50 times synchronously
        - Cache HTTP 500 errors as "allowed"
      answer: 1
      explanation: >-
        Graceful degradation uses lightweight local rules as a safety net when
        an external moderation API is slow, while keeping hard security checks
        fail-closed.
    - question: >-
        Why is an unintended fail-open bug in exception handling (`except
        Exception: return True`) dangerous?
      options:
        - It converts JSON into YAML
        - Python exceptions double GPU memory
        - >-
          Attackers can intentionally trigger parser errors or timeouts to
          bypass security checks completely
        - It speeds up DNS lookups
      answer: 2
      explanation: >-
        If a malformed payload causes a guardrail to throw an unhandled
        exception and the `except` block returns `True` (allow), attackers gain
        a reliable bypass.
    - question: >-
        What operational signals should alert immediately if a fail-open
        non-critical guardrail begins bypassing checks?
      options:
        - Model training loss from last year
        - CSS bundle size changes
        - Total disk space on developer laptops
        - Guardrail timeout/error rate and bypass-mode counter spikes
      answer: 3
      explanation: >-
        Silent fail-open modes can leave a system unprotected for days unless
        bypass counters and error rates trigger immediate on-call alerts.
scenario:
  prompt: |
    Your AI customer-support platform uses three checks on every request:
    1. RAG ACL lookup (determines which tenant docs the user can read)
    2. External content-moderation API (scores toxicity)
    3. Agent `issue_refund` authorization check

    Last night, the external moderation API had a 20-minute outage, and a
    developer proposes changing *all* `except TimeoutError:` blocks in the
    pipeline to fail open so uptime stays at 99.99%. Explain why that is
    dangerous and define the exact fail-open vs. fail-closed policy for each
    of the three checks.
  hints:
    - >-
      Separate hard authorization/isolation boundaries from probabilistic
      moderation classifiers.
    - Consider local fallback rules for moderation during an outage.
  answer: |
    1. **RAG ACL lookup -> Strictly FAIL-CLOSED:** If ACL resolution fails,
       abort retrieval and return `503`. Failing open would leak confidential
       cross-tenant or HR documents.
    2. **`issue_refund` authorization -> Strictly FAIL-CLOSED:** If the policy
       engine or approval store is unreachable, block the refund (`503`). Failing
       open allows unauthorized financial loss.
    3. **External content moderation -> Controlled fallback (or fail-closed for
       high-risk tiers):** Do *not* blindly fail open across all checks. If the
       external moderation API times out, trip a circuit breaker, fall back to
       local deterministic regex/blocklist checks + stricter rate limits, and
       page on-call—or fail closed if the product serves minors/regulated users.
---

## Beginner

When a security check—like a content-moderation API, a prompt-injection classifier, or an authorization service—crashes or times out, your system must make a choice: **fail closed** (block the request for safety) or **fail open** (let the request through to preserve availability).

**Analogy:** Think of a building's electronic badge reader during a power flicker. The vault door **fails closed** (stays locked so nobody walks off with valuables), while an internal hallway exit door **fails open** (unlocks so people aren't trapped inside). Different doors require opposite failure modes.

```mermaid
flowchart TD
  Call["Security / Guardrail Check"] --> Result{"Completed in Timeout?"}
  Result -- "Yes: Pass" --> Allow["Proceed"]
  Result -- "Yes: Fail" --> Block["403 / Safe Refusal"]
  Result -- "No: Timeout or Error" --> Policy{"Check Type?"}
  Policy -- "AuthZ / RAG ACL / PII" --> FailClosed["Fail-Closed (Block 503)"]
  Policy -- "Optional Classifier" --> Degrade["Fallback Rule + Alert + Proceed"]
```

### When to fail closed
- **Authorization and access control:** Agent tool permissions, RAG document ACLs, and human-approval verification.
- **Compliance boundaries:** PII redaction before sending data to external third-party APIs.
- **High-risk domains:** Youth-facing apps, healthcare, or financial transactions.

### When failing open (with fallback) can make sense
- **Non-critical quality/tone filters** or **secondary moderation APIs** in low-risk consumer apps, *provided* you degrade to local rules and alert on-call immediately.

## Intermediate

Choosing between fail-open and fail-closed is a deliberate **availability vs. security** trade-off. Worse than picking the wrong mode is picking one *by accident*—for example, a broad `try/except` block that silently returns `allowed = True` on any parsing error.

### Trade-offs and failure modes
- **Availability impact of fail-closed:** If an external moderation API has 99.5% uptime and you fail closed on it, your entire app inherits a 99.5% uptime ceiling unless you run a local fallback model or circuit breaker.
- **Adversarial DoS-to-bypass:** If attackers notice a guardrail fails open on timeouts or malformed Unicode, they can intentionally send slow or crash-inducing payloads to bypass safety checks.
- **Silent degradation:** Failing open without metrics or paging means your app could run unprotected for weeks after a silent credential expiry.

### Tunable knobs

| Check | Recommended Mode | Timeout | Fallback |
| --- | --- | --- | --- |
| RAG ACL / AuthZ | Fail-closed | `100–300` ms | Return `503` (never bypass) |
| PII Redaction | Fail-closed | `50–150` ms | Block external egress if redactor fails |
| External Moderation | Circuit breaker + local fallback | `150–400` ms | Local regex/classifier + alert |
| Cost / Rate Limiter | Fail-closed (or local token bucket) | `20–50` ms | In-memory conservative cap |

### Common mistakes
- **Catching `Exception` broadly and returning `allow`:** Always distinguish `TimeoutError`/`ConnectionError` from unexpected `ValueError` or parsing bugs (which should fail closed).
- **Applying one global policy to every check:** AuthZ and PII must fail closed; optional UX classifiers can degrade gracefully.
- **Forgetting circuit breakers:** Waiting 5 seconds per request on a dead guardrail stalls your entire worker pool.

## Worked Example

Below is a dangerous broad `except` block that accidentally fails open on any error, contrasted with an explicit policy-driven wrapper that fails closed on AuthZ/PII and uses a local fallback for optional moderation.

```python
# VULNERABLE: broad exception handler silently fails open on every error
def check_safety_vulnerable(prompt: str, mod_client) -> bool:
    try:
        return mod_client.is_safe(prompt)
    except Exception:
        # Malformed input or crashed client bypasses safety completely!
        return True


# DEFENSIVE: explicit fail-closed for AuthZ/PII; bounded fallback for moderation
def enforce_rag_acl_secure(user_id: str, doc_id: str, acl_service) -> None:
    try:
        allowed = acl_service.can_read(user_id=user_id, doc_id=doc_id, timeout_ms=150)
    except Exception as exc:
        # Hard security boundary: always fail closed
        raise PermissionError("ACL service unavailable; failing closed") from exc
    if not allowed:
        raise PermissionError("Access denied")

def check_moderation_with_fallback(prompt: str, mod_client, metrics) -> bool:
    try:
        return mod_client.is_safe(prompt, timeout_ms=250)
    except TimeoutError:
        # Degrade to local deterministic check + emit alert metric
        metrics.increment("moderation.fallback_used")
        return local_blocklist_check(prompt)
    except Exception:
        # Unexpected errors (e.g., invalid input) fail closed
        metrics.increment("moderation.unexpected_error_blocked")
        return False
```
