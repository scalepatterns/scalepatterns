---
slug: api-key-rotation
number: 301
title: API Key Rotation
track: ai-security
summary: >-
  Dual-key overlap and automated rotation for LLM provider and service
  credentials.
prerequisites:
  - secrets-management
related:
  - jwt-rotation
  - llm-gateways
  - audit-logging
  - data-leakage
quiz:
  beginner:
    - question: >-
        Why do production AI services use dual-key overlap (grace period) during
        API key rotation?
      options:
        - >-
          So both the old and new keys work simultaneously while all running
          workers reload config, preventing downtime
        - So two different users can share one password
        - To double the LLM provider's rate limit permanently
        - To disable TLS certificate checks
      answer: 0
      explanation: >-
        If you revoke the old key before every container or gateway instance
        picks up the new key, in-flight requests fail with 401 Unauthorized.
    - question: >-
        Where should LLM provider API keys be stored in a multi-service AI
        architecture?
      options:
        - Inside the system prompt so the model can use them
        - >-
          Centralized in a secrets manager / LLM gateway, never hardcoded in
          source code or frontend bundles
        - Committed to `.env` in Git for easy onboarding
        - Passed in browser query parameters
      answer: 1
      explanation: >-
        Keeping keys in a secrets manager and routing outbound calls through an
        LLM gateway limits key sprawl and makes rotation a single-point update.
    - question: >-
        What should happen immediately if an LLM API key is accidentally
        committed to a public repository or leaked in logs?
      options:
        - Delete the Git commit locally without revoking the key
        - Wait 90 days for the normal rotation schedule
        - >-
          Provision a replacement key, update secrets, and revoke the
          compromised key immediately (zero overlap for active leaks)
        - Rename the environment variable
      answer: 2
      explanation: >-
        Automated scanners scrape public repos within seconds; a leaked key must
        be revoked immediately once the replacement is live, not left active for
        a routine grace window.
  intermediate:
    - question: >-
        What is the main operational risk of issuing one global LLM API key
        shared across dev, staging, prod, and all microservices?
      options:
        - Shared keys prevent streaming responses
        - Shared keys reduce tokenization speed
        - Providers reject HTTPS requests from shared keys
        - >-
          Rotating or revoking the key after a leak in dev breaks production,
          and you cannot attribute spend or rate-limit abuse per service
      answer: 3
      explanation: >-
        Scoping separate keys per environment and service (or gateway virtual
        keys) isolates blast radius, spend attribution, and rotation schedules.
    - question: How do LLM gateways simplify API key rotation for downstream apps?
      options:
        - >-
          Apps authenticate to the gateway with short-lived internal
          tokens/virtual keys while the gateway holds and rotates upstream
          provider keys centrally
        - Gateways store provider keys in browser cookies
        - Gateways remove the need for authentication
        - Gateways convert API keys into embeddings
      answer: 0
      explanation: >-
        Virtual keys decouple internal services from upstream provider
        credentials, letting platform teams rotate provider keys without
        redeploying dozens of microservices.
    - question: >-
        Which telemetry verifies that an old key is safe to revoke at the end of
        a rotation overlap window?
      options:
        - Checking that GPU temperature is below 60C
        - >-
          Confirming zero requests are still authenticating with the old key ID
          (`key_version`) across gateway/provider metrics
        - Counting lines in `requirements.txt`
        - Waiting 5 seconds after editing `.env`
      answer: 1
      explanation: >-
        Tracking usage by non-secret `key_id` or version tag lets you verify all
        workers have drained off the old key before revoking it.
scenario:
  prompt: |
    Your startup has 6 backend microservices and a staging environment all
    sharing a single hardcoded `OPENAI_API_KEY` environment variable. Yesterday
    a contractor left the team, and when you tried to rotate the key by
    deleting the old one in the provider dashboard, production chat failed with
    `401` errors for 15 minutes during rolling restarts.

    Design a zero-downtime key management and rotation architecture.
  hints:
    - Separate keys by environment and route through an LLM gateway.
    - >-
      Describe the exact 4-step dual-key rotation lifecycle and emergency
      revocation path.
  answer: |
    1. **Isolate keys by environment and centralize in an LLM gateway:** Create
       separate upstream keys for `dev`, `staging`, and `prod`, stored in a
       secrets manager (AWS Secrets Manager / Vault) and read only by your LLM
       gateway. Issue per-service virtual keys to the 6 microservices.
    2. **Follow a 4-step dual-key rotation workflow:**
       - *Create:* Provision `key_v2` alongside `key_v1` in the provider/gateway.
       - *Deploy/Reload:* Push `key_v2` into the secrets manager and trigger
         gateway secret reload (without downtime).
       - *Verify drain:* Monitor `key_id` usage metrics until `key_v1` traffic
         drops to 0 across all instances (e.g., 15–60 min overlap).
       - *Revoke:* Disable and delete `key_v1`.
    3. **Emergency revocation:** For suspected leaks (or offboarding with raw
       key access), skip the long drain—deploy `key_v2` immediately and revoke
       `key_v1` within minutes, plus enforce secret scanning in CI.
---

## Beginner

**API key rotation** is the practice of periodically replacing LLM provider keys and internal service credentials with fresh keys—using a **dual-key overlap window** so production traffic never drops during the switch.

**Analogy:** When a hotel upgrades the lock on a staff door, they don't throw away every old key while the night shift is still working. They issue new keys, let both keys open the door for a short handover window, verify everyone is using the new key, and only then deactivate the old one.

```mermaid
flowchart LR
  S1["1. Create New Key (v2)"] --> S2["2. Deploy v2 to Secrets Manager"]
  S2 --> S3["3. Overlap Window (v1 + v2 Active)"]
  S3 --> S4["4. Verify v1 Usage = 0"]
  S4 --> S5["5. Revoke Old Key (v1)"]
```

### Why rotation matters for AI apps
- **High financial blast radius:** A leaked LLM key can rack up thousands of dollars in GPU/token charges in minutes.
- **Zero-downtime updates:** Dual-key overlap prevents `401 Unauthorized` outages while containers reload.
- **Offboarding and hygiene:** Routine rotation limits how long an unnoticed leak stays valid.

## Intermediate

Managing raw provider keys in `.env` files across microservices breaks down quickly as teams grow. Modern AI platforms centralize upstream keys inside an **LLM gateway** backed by a secrets manager and issue scoped virtual keys to internal services.

### Trade-offs and failure modes
- **Overlap window length:** Too short (seconds) causes `401` errors on lagging pods or cached clients; too long (weeks) weakens security hygiene. For routine rotations, 15–60 minutes (or 24 hours for distributed cron jobs) is typical; for **confirmed leaks**, revoke immediately after emergency deploy.
- **Per-service vs. shared keys:** One global key makes blast-radius containment impossible—you cannot revoke staging without breaking prod. Separate keys per environment and service (or virtual gateway keys) isolate failures and attribute token spend cleanly.
- **Secret caching in workers:** If services read `os.environ` only at process startup, updating the secrets manager won't take effect until pods restart or use a background secret-refresh hook.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Routine rotation cadence | `30–90` days | Limits lifetime of undetected credential leaks |
| Dual-key overlap window | `15–60` minutes | Lets all pods/caches switch cleanly without `401`s |
| Leak revocation SLA | `< 5` minutes | Cuts off unauthorized token spend immediately on exposure |
| Virtual key spend cap | Per-service daily/monthly | Bounds financial damage if one microservice key leaks |

### Common mistakes
- **Revoking the old key before deploying the new one:** Always create -> deploy -> verify drain -> revoke.
- **Passing raw provider keys to browsers or mobile apps:** Client apps must call your backend, never the LLM provider directly with your master key.
- **Skipping CI secret scanning:** Enable pre-commit and GitHub secret scanning to catch accidental commits before push.

## Worked Example

Below is a single-key startup config that crashes on rotation, contrasted with a dual-key secret loader that prefers the active key, supports graceful fallback during overlap, and tracks usage by `key_id`.

```python
# VULNERABLE: single hardcoded/static env var; rotating breaks running pods
import os

API_KEY = os.environ["LLM_API_KEY"]

def call_provider_vulnerable(client, prompt: str):
    return client.generate(api_key=API_KEY, prompt=prompt)


# DEFENSIVE: dual-key overlap with dynamic secret lookup and key_id telemetry
from dataclasses import dataclass

@dataclass(frozen=True)
class KeyPair:
    primary_id: str
    primary_secret: str
    secondary_id: str | None = None
    secondary_secret: str | None = None

def call_provider_secure(client, prompt: str, secrets_mgr, metrics) -> str:
    keys: KeyPair = secrets_mgr.get_llm_keys()  # Cached with short TTL (e.g. 60s)
    try:
        metrics.increment(f"llm.key_used.{keys.primary_id}")
        return client.generate(api_key=keys.primary_secret, prompt=prompt)
    except PermissionError:
        # During overlap, fall back to secondary only if configured
        if keys.secondary_secret and keys.secondary_id:
            metrics.increment(f"llm.key_fallback.{keys.secondary_id}")
            return client.generate(api_key=keys.secondary_secret, prompt=prompt)
        raise
```
