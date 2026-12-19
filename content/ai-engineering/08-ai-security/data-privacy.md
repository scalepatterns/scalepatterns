---
slug: data-privacy
number: 291
title: Data Privacy
track: ai-security
summary: >-
  Zero-data-retention agreements, residency controls, and consent boundaries for
  AI pipelines.
prerequisites:
  - pii-redaction
related:
  - data-leakage
  - audit-logging
  - owasp-top-10-for-llms
  - open-vs-closed-models
quiz:
  beginner:
    - question: >-
        What does a Zero Data Retention (ZDR) agreement with an LLM provider
        typically guarantee?
      options:
        - >-
          The provider does not store prompts/responses on disk or use them to
          train future models
        - The provider deletes your local database every night
        - All responses are cached publicly on a CDN
        - API keys never expire
      answer: 0
      explanation: >-
        ZDR ensures inference payloads are processed in memory and not retained
        for logging, human review, or model training by the upstream provider.
    - question: >-
        Why do free-tier or consumer LLM web plans often conflict with
        enterprise data privacy requirements?
      options:
        - Free-tier APIs do not support UTF-8
        - >-
          Consumer/free tiers frequently allow the provider to retain
          conversations and train models on user inputs
        - Paid APIs disable TLS
        - Consumer plans only run on local CPUs
      answer: 1
      explanation: >-
        Many free or consumer plans opt users into training-data retention by
        default, whereas enterprise API tiers offer contractual non-training and
        ZDR terms.
    - question: What is data residency in an AI pipeline?
      options:
        - Running all models inside browser cookies
        - Keeping GPU temperatures below 70 degrees
        - >-
          Ensuring prompts, embeddings, and logs are processed and stored only
          within approved geographic regions (such as the EU or US)
        - Compressing JSON payloads with Brotli
      answer: 2
      explanation: >-
        Regulations like GDPR or industry contracts often require that customer
        data never leave a specified geographic region during inference or
        storage.
  intermediate:
    - question: >-
        If you enable a provider's Zero Data Retention (ZDR) mode, which
        provider features may become unavailable or require local alternatives?
      options:
        - Tokenization
        - HTTPS transport encryption
        - JSON output parsing
        - >-
          Server-side prompt/thread storage, provider-hosted fine-tuning logs,
          or abuse-monitoring dashboards
      answer: 3
      explanation: >-
        When the provider stores nothing after returning the response, stateful
        features like server-side assistant threads or hosted log viewers must
        be managed in your own infrastructure.
    - question: >-
        How should an AI system handle a user's "right to be forgotten" (data
        deletion request) across a RAG pipeline?
      options:
        - >-
          Delete or purge the user's records across the primary DB, vector store
          chunks, memory store, and caches
        - >-
          Delete only the SQL user row and leave vector chunks and caches
          untouched
        - Retrain the entire foundation model from scratch for every deletion
        - Return HTTP 403 to the user
      answer: 0
      explanation: >-
        RAG and agent memory duplicate user data across vector indexes,
        checkpoints, and logs; deletion workflows must cascade across every
        store.
    - question: >-
        Why is routing regional traffic through an LLM gateway helpful for data
        privacy compliance?
      options:
        - Gateways automatically sign GDPR treaties
        - >-
          The gateway can enforce regional endpoint pinning, ZDR headers, and
          PII scrubbing in one central place
        - Gateways remove the need for API keys
        - Gateways convert all text to images
      answer: 1
      explanation: >-
        Centralizing egress through an LLM gateway prevents individual services
        from accidentally calling unapproved regions or non-ZDR endpoints.
scenario:
  prompt: |
    Your healthcare startup is expanding to EU clinics. Currently, developers
    call a global US-based LLM API key directly from microservices, store full
    patient transcripts indefinitely in an observability SaaS, and copy
    transcripts into a shared spreadsheet for prompt tuning.

    List the concrete privacy architecture and policy changes required before
    onboarding EU clinics.
  hints:
    - >-
      Address provider contracts/endpoints, regional pinning, retention TTLs,
      and deletion workflows.
    - 'Check every place data is copied (LLM API, observability, eval sets).'
  answer: |
    1. **Enforce regional endpoints + ZDR:** Route all EU requests through an
       LLM gateway pinned to EU-hosted inference endpoints with contractual
       Zero Data Retention (no provider training or disk logging).
    2. **Scrub PII before egress and logging:** Redact patient identifiers
       before sending text to any external API or observability tool, and set
       short retention TTLs (e.g., 14–30 days) on traces.
    3. **Separate consent and eval workflows:** Stop copying raw patient
       transcripts into spreadsheets; use explicit consent or synthetic/anonymized
       datasets for prompt tuning.
    4. **Implement cascading deletion:** Build a deletion job keyed by
       `patient_id`/`tenant_id` that purges primary DB rows, vector chunks,
       agent checkpoints, and caches.
---

## Beginner

**Data privacy** in AI engineering governs how user data is collected, processed, retained, and deleted across models, vector databases, caches, and third-party APIs. Because AI pipelines send rich natural-language context to external inference providers and store embeddings long-term, privacy requires explicit boundaries around **consent, retention, and geography**.

**Analogy:** Mailing a confidential contract through a courier service requires three guarantees: the courier doesn't open and photocopy it (no training on your data), doesn't keep a spare copy in their warehouse (Zero Data Retention), and never routes the truck across unapproved borders (data residency).

```mermaid
flowchart LR
  EU["EU User Request"] --> GW["LLM Gateway (EU Region)"]
  GW --> Scrub["PII Redaction + Consent Check"]
  Scrub --> Provider["EU Endpoint (ZDR Enabled)"]
  Provider --> Resp["Response"]
  Resp --> Store["EU Vector / DB Store (TTL + Delete Hook)"]
```

### Core pillars of AI data privacy
- **No training on customer data:** Contractual guarantees (and API settings) that inputs/outputs are never used to train foundation models.
- **Zero Data Retention (ZDR):** Upstream providers process prompts in memory and do not persist them to disk.
- **Data residency:** Pinning inference, vector stores, and logs to approved regions (e.g., EU, US).
- **Consent and deletion:** Respecting opt-outs and cascading deletions across DBs, vector indexes, and memories.

## Intermediate

Privacy failures rarely happen in the model weights alone; they happen when engineers forget that **every downstream copy**—vector chunks, semantic caches, observability traces, and eval spreadsheets—carries the same privacy obligations as the primary database.

### Trade-offs and failure modes
- **ZDR vs. provider convenience:** Enabling ZDR disables provider-hosted thread histories, abuse-review logs, or batch-dashboard previews; you must host state and observability in your own compliant environment.
- **External APIs vs. self-hosting:** Self-hosting open-weight models inside your VPC gives full residency and zero third-party egress, at the cost of GPU operations and capacity planning.
- **Shadow copies in evals:** Exporting "interesting failures" from production logs into local CSVs or third-party labeling tools often violates residency and consent rules unless anonymized first.

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Provider retention | `0` days (ZDR) | Prevents upstream storage or training on prompts |
| Trace/log TTL | `7–30` days | Limits how long redacted operational telemetry is kept |
| Allowed inference regions | Explicit region allowlist | Enforces GDPR/contractual residency boundaries |
| Deletion SLA | `< 24–72` hours | Ensures user deletion propagates to DB, vectors, and caches |

### Common mistakes
- **Using personal/free-tier API keys in prototypes:** Consumer tiers often opt into model training by default.
- **Forgetting vector stores during deletion:** Deleting a user from Postgres while leaving their embedded chunks in Pinecone/pgvector leaves orphaned personal data behind.
- **Mixing regions in fallback chains:** Failing over an EU user's request to a US backup endpoint during an outage silently breaks residency guarantees.

## Worked Example

Below is a misconfigured model router that falls back across regions without checking residency, contrasted with a privacy-aware gateway configuration that enforces regional pinning and ZDR headers.

```python
# VULNERABLE: falls back from EU to US endpoint and omits ZDR/residency checks
def call_model_vulnerable(prompt: str, clients: dict):
    try:
        return clients["eu-primary"].generate(prompt)
    except TimeoutError:
        # Silently violates EU data residency!
        return clients["us-backup"].generate(prompt)


# DEFENSIVE: enforce tenant region pinning, ZDR flag, and same-region fallback
from dataclasses import dataclass

@dataclass(frozen=True)
class PrivacyPolicy:
    allowed_region: str
    require_zdr: bool
    allow_training: bool = False

def call_model_secure(prompt: str, policy: PrivacyPolicy, endpoints: list[dict]):
    eligible = [
        ep for ep in endpoints
        if ep["region"] == policy.allowed_region
        and (not policy.require_zdr or ep["zdr_supported"])
    ]
    if not eligible:
        raise RuntimeError(f"No compliant endpoints for region={policy.allowed_region}")

    for ep in eligible:
        try:
            return ep["client"].generate(
                prompt,
                extra_headers={"X-Zero-Data-Retention": "true"} if policy.require_zdr else {},
            )
        except TimeoutError:
            continue
    raise RuntimeError("All compliant regional endpoints timed out")
```
