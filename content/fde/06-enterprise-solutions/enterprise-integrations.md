---
slug: enterprise-integrations
number: 367
title: Enterprise Integrations
track: fde-enterprise-solutions
summary: >-
  Connecting AI systems with ERPs, CRMs, SSO/SAML, legacy SOAP/REST APIs, and
  event buses inside enterprise networks.
verifiedAt: "2026-12-04"
sources:
  - title: OpenID Connect Core 1.0 Specification
    org: OpenID Foundation
    url: https://openid.net/specs/openid-connect-core-1_0.html
    type: standard
    verifiedAt: "2026-12-04"
  - title: OAuth 2.0 RFC 6749
    org: IETF RFC Editor
    url: https://www.rfc-editor.org/info/rfc6749
    type: standard
    verifiedAt: "2026-12-04"
prerequisites:
  - external-api-integration
  - webhooks
related:
  - oauth
  - idempotency
  - solution-architecture
quiz:
  beginner:
    - question: Why do enterprise integrations require idempotency keys when writing to ERPs or CRMs?
      options:
        - Network timeouts and retries can replay the same POST request, which would otherwise create duplicate invoices or orders
        - ERPs only accept GET requests
        - Idempotency keys encrypt the payload
        - Retries are forbidden in REST
      answer: 0
      explanation: >-
        Idempotency ensures that retrying a timed-out write produces the exact
        same outcome instead of duplicating financial or CRM records.
    - question: What role does SSO (SAML 2.0 / OIDC) play in enterprise integrations?
      options:
        - It lets employees authenticate with their corporate identity provider (Okta, Entra ID) and enforces central deprovisioning
        - It replaces PostgreSQL indexes
        - It compresses JSON payloads
        - It bypasses TLS certificates
      answer: 0
      explanation: >-
        Enterprise IT requires central SSO so access is revoked automatically
        when an employee leaves the company.
    - question: Why should you wrap legacy ERP/CRM APIs behind an Anti-Corruption Layer (ACL) adapter?
      options:
        - To isolate messy vendor schemas, pagination quirks, and rate limits from your core domain and AI logic
        - To disable logging
        - To bypass authentication
        - To double database size
      answer: 0
      explanation: >-
        An adapter layer translates vendor-specific XML/SOAP/REST quirks into
        clean internal Pydantic models.
  intermediate:
    - question: A legacy ERP API allows only 5 requests/sec and returns 500 errors during nightly maintenance windows. How should your sync service integrate?
      options:
        - Call it synchronously from user browser requests
        - Buffer writes in a durable queue with a token-bucket rate limiter, exponential backoff, and a circuit breaker
        - Spawn 100 parallel threads
        - Drop failed writes silently
      answer: 1
      explanation: >-
        Queue-backed rate limiting and circuit breaking respect the ERP's
        capacity while guaranteeing eventual delivery after maintenance.
    - question: How do you keep data synchronized between an enterprise CRM and a RAG vector index without polling the entire database every minute?
      options:
        - Re-index all 10 million records every 60 seconds
        - Combine webhook/CDC event streams for near-real-time updates with a periodic incremental watermark (`updated_at >= last_sync`) reconciliation job
        - Ask users to re-upload CSVs manually
        - Disable updates after initial load
      answer: 1
      explanation: >-
        Webhooks/CDC give low-latency updates while incremental watermark
        reconciliation catches any missed webhook events.
    - question: Why must integration service accounts follow least-privilege OAuth scopes?
      options:
        - Compromising a read-only sync token should never allow deleting production ERP ledgers
        - Scopes make JSON smaller
        - OAuth requires admin access for all tokens
        - Least privilege disables rate limits
      answer: 0
      explanation: >-
        Scoping service tokens to the minimum required endpoints and objects
        contains blast radius during credential incidents.
scenario:
  prompt: >-
    Your AI workflow creates draft purchase orders in a customer's SAP/NetSuite
    instance, but during a network blip the retry logic creates two identical
    POs for $45,000 each.
  hints:
    - Look at idempotency keys and external reference IDs in the target ERP.
    - Check whether the adapter checks for an existing record before creating a new one.
  answer: >-
    Attach a deterministic `external_id` / `Idempotency-Key` (e.g., `workflow_run_id`)
    to every ERP write, enforce a unique constraint or pre-write lookup on
    `external_id` in the ERP adapter, and persist the ERP record ID locally
    immediately upon creation so retries are safe.
---

## Beginner

**Enterprise Integrations** connect your backend and AI agents to the customer's systems of record—Salesforce, ServiceNow, NetSuite, SAP, SharePoint, Jira, and corporate identity providers (Okta, Microsoft Entra ID). In most FDE engagements, reliable integration with existing systems matters more to customer adoption than any individual model tweak.

```mermaid
flowchart LR
  ERP["Customer ERP / CRM"] -->|Webhooks or CDC| Ingest["Ingestion Queue"]
  ERP -->|Watermark Poll| Ingest
  Ingest --> ACL["Anti-Corruption Layer"]
  ACL -->|Validated Domain Events| Core["App & Vector Index"]
  Core -->|Idempotency-Key| Worker["Rate-Limited Writer"]
  Worker -->|2-10 RPS| ERP
  Worker -->|Max Retries| DLQ["Dead-Letter Queue"]
```

### Common Enterprise Integration Patterns

- **Identity & Access**: SAML 2.0 or OpenID Connect (OIDC) for user login; SCIM for automated group/role sync; scoped OAuth2 service accounts for machine-to-machine sync.
- **Data Ingestion**: Webhooks or Change Data Capture (CDC) for near-real-time events, paired with incremental `updated_at` watermark polling as a reconciliation safety net.
- **System Writes**: Idempotent API calls wrapped in an Anti-Corruption Layer (ACL) so vendor schema quirks never leak into core domain code.

## Intermediate

### Handling Real-World Enterprise Quirks

1. **Strict Rate Limits & Maintenance Windows**: Legacy ERPs often throttle at 2–10 RPS or go offline for nightly batch windows. Use durable queues (SQS/Redis) with rate-limited workers, exponential backoff, circuit breakers, and dead-letter queues.
2. **Firewall / Private Networking**: Enterprises frequently restrict inbound traffic via IP allowlists, VPNs, or AWS PrivateLink. Design outbound-initiated workers or PrivateLink endpoints early rather than assuming public internet webhooks will be allowed.
3. **Schema Drift**: Customer custom fields (`custom_field_42__c`) change without notice; validate incoming payloads at the adapter boundary, log correlation IDs, and alert on schema mismatches before bad records corrupt downstream tables or vector indexes.
4. **Idempotent Write Reconciliation**: Always attach deterministic `external_id` or `Idempotency-Key` values to ERP/CRM mutations so network retries never create duplicate invoices, tickets, or purchase orders. Store the external record ID locally immediately upon creation, and run a periodic reconciliation check to catch any partial failures between your database and the customer's system of record before monthly financial close or compliance audit.

## Worked Example

```python
from pydantic import BaseModel


class ExternalOrderAdapter:
    def __init__(self, client) -> None:
        self.client = client

    def create_draft_idempotent(self, workflow_run_id: str, total: float) -> str:
        existing = self.client.find_by_external_id(workflow_run_id)
        if existing is not None:
            return existing["id"]

        created = self.client.post(
            "/purchase-orders",
            json={"external_id": workflow_run_id, "total": total, "status": "draft"},
            headers={"Idempotency-Key": workflow_run_id},
        )
        return created["id"]
```
